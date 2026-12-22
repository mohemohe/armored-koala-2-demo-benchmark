import * as THREE from 'three';
import { ENEMY } from '../../config/params';
import type { EnemySpawnDef, StageDef, V3 } from '../../core/types';
import { CollisionWorld } from '../../sim/collision';
import type { RenderContext } from '../context';
import { after, hookMaterial } from '../vfx/materialHook';
import { barrierTerminal, cabinetFoot, hanging, routeCable } from './cableRoute';

const RUBBER = [0.016, 0.017, 0.019] as const;
const AMBER = [0.5, 0.23, 0.02] as const;
const METAL = [0.085, 0.092, 0.1] as const;
const CABLES = [{ off: -0.075, r: 0.05, color: RUBBER }, { off: 0.05, r: 0.034, color: AMBER }] as const;
const SIDES = 6;
const CLAMP_SPACING = 2.8;
/** 壁に沿わない縦の区間がこの長さを超えたら支柱を立てる(m) */
const MAX_FREE_DROP = 1.6;
/** 配線が壁に留まっていると見える、壁までの距離(m)。床板の張り出しで離れていれば宙吊りとみなす */
const WALL_REACH = 0.4;

/** 縦の配線を留める支柱。(x,z) は配線の位置、(ox,oz) は足場から離れる向き */
interface Post { x: number; z: number; y0: number; y1: number; ox: number; oz: number }

/**
 * 制御砲台から対応する隔壁へ伸びる送電ケーブル。
 * 留め具の琥珀灯が隔壁の方向へ流れ、砲台を破壊すると消える。
 */
export class ControlCables {
  readonly root = new THREE.Group();
  private readonly uTime = { value: 0 };
  /** 制御砲台ごとの通電 0..1 */
  private readonly uLive = { value: new Float32Array(6).fill(1) };

  constructor(ctx: RenderContext, stage: StageDef, controls: readonly EnemySpawnDef[]) {
    const world = new CollisionWorld(stage.solids);
    for (const e of stage.enemies) { // 砲台の台座は迂回する
      if (e.kind !== 'turret') continue;
      const r = ENEMY.turret.radius - 0.25, [x, y, z] = e.pos;
      world.add({ shape: 'cyl', min: [x - r, y, z - r], max: [x + r, y + 1, z + r], sector: e.sector, look: 'turret' });
    }
    const material = this.createMaterial(ctx);
    controls.forEach((c, i) => {
      const barrier = stage.barriers.find((b) => b.id === c.barrierId);
      if (!barrier) return;
      const from = cabinetFoot(c), path = routeCable(world, from, barrierTerminal(barrier, from));
      if (path.length < 2) return;
      const { points, posts } = supportDrops(world, path);
      const mesh = new THREE.Mesh(buildCable(points, posts, i), material);
      mesh.receiveShadow = ctx.quality.shadows;
      this.root.add(mesh);
    });
  }

  private createMaterial(ctx: RenderContext): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2, envMap: ctx.envMap });
    material.name = 'control-cable';
    return hookMaterial(ctx, material, 'ak2-cable', (shader) => {
      shader.uniforms.uCableTime = this.uTime;
      shader.uniforms.uLive = this.uLive;
      shader.vertexShader = after(shader.vertexShader, 'common', 'attribute vec3 run; varying vec3 vRun; // 始点からの距離, 発光, 制御砲台の番号');
      shader.vertexShader = after(shader.vertexShader, 'begin_vertex', 'vRun = run;');
      shader.fragmentShader = after(shader.fragmentShader, 'common', 'uniform float uCableTime; uniform float uLive[6]; varying vec3 vRun;');
      shader.fragmentShader = after(shader.fragmentShader, 'emissivemap_fragment', /* glsl */`
        float wave = pow(0.5 + 0.5 * cos((vRun.x * 0.075 - uCableTime * 0.55) * 6.2831853), 10.0);
        totalEmissiveRadiance += vec3(1.0, 0.5, 0.08) * vRun.y * (0.9 + 7.0 * wave) * uLive[int(vRun.z + 0.5)];`);
    });
  }

  update(dt: number): void { this.uTime.value += dt; }
  reset(): void { this.uTime.value = 0; this.uLive.value.fill(1); }
  setLive(index: number, live: number): void { this.uLive.value[index] = live; }
}

/**
 * 壁や柱に沿わない縦の区間へ支柱を添え、上端と下端の配線をたるませる。
 * 足場の縁から外へ膨らんで垂れ、支柱に留められて降り、床の手前でもう一度たわむ。
 */
function supportDrops(world: CollisionWorld, path: readonly V3[]): { points: V3[]; posts: Post[] } {
  const points: V3[] = [path[0]], posts: Post[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const vertical = Math.hypot(b.x - a.x, b.z - a.z) < 0.05 && y1 - y0 > 2.4;
    if (vertical && hanging(world, a.x, a.z, y0, y1, WALL_REACH) > MAX_FREE_DROP) {
      // 低い側の配線が続く向き＝足場から離れる向き
      const down = a.y > b.y, next = down ? path[i + 1] ?? b : path[i - 2] ?? a, l = Math.hypot(next.x - a.x, next.z - a.z);
      const ox = l > 0.05 ? (next.x - a.x) / l : 1, oz = l > 0.05 ? (next.z - a.z) / l : 0;
      const at = (out: number, y: number): V3 => ({ x: a.x + ox * out, y, z: a.z + oz * out });
      const slack = [at(0.16, y1 + 0.05), at(0.46, y1 - 0.42), at(0.3, y1 - 1.0), at(0.14, y1 - 1.5)];
      const n = Math.max(1, Math.round((y1 - y0 - 2.4) / 1.3));
      // 留め具の間はわずかに外へ膨らむ
      for (let k = 1; k <= n; k++) { const h = (y1 - y0 - 2.4) / n; slack.push(at(0.21, y1 - 1.5 - h * (k - 0.5)), at(0.14, y1 - 1.5 - h * k)); }
      slack.push(at(0.34, y0 + 0.42), at(0.72, y0 + 0.02));
      if (!down) slack.reverse();
      points.pop();
      points.push(...slack);
      posts.push({ x: a.x, z: a.z, y0, y1, ox, oz });
      continue;
    }
    points.push(b);
  }
  return { points, posts };
}

/** 角を丸めた折れ線を一定間隔で刻む */
function smoothPath(path: readonly V3[]): THREE.Vector3[] {
  const p = path.map((v) => new THREE.Vector3(v.x, v.y, v.z)).filter((v, i, a) => i === 0 || v.distanceTo(a[i - 1]) > 0.02);
  const out = [p[0]];
  const run = (to: THREE.Vector3): void => {
    const from = out[out.length - 1], n = Math.ceil(from.distanceTo(to) / 1.4);
    for (let k = 1; k <= n; k++) out.push(from.clone().lerp(to, k / n));
  };
  for (let i = 1; i < p.length - 1; i++) {
    const cut = Math.min(0.28, p[i].distanceTo(p[i - 1]) * 0.45, p[i].distanceTo(p[i + 1]) * 0.45);
    const a = p[i].clone().add(p[i - 1].clone().sub(p[i]).setLength(cut)), b = p[i].clone().add(p[i + 1].clone().sub(p[i]).setLength(cut));
    run(a);
    out.push(a.clone().lerp(p[i], 0.5).lerp(b, 0.25), b);
  }
  run(p[p.length - 1]);
  return out;
}

function buildCable(path: readonly V3[], posts: readonly Post[], index: number): THREE.BufferGeometry {
  const pts = smoothPath(path);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], run: number[] = [], idx: number[] = [];
  const vert = (p: THREE.Vector3, n: THREE.Vector3, c: readonly number[], s: number, lamp: number): number => {
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c[0], c[1], c[2]); run.push(s, lamp, index);
    return pos.length / 3 - 1;
  };
  const t = new THREE.Vector3(), right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), n = new THREE.Vector3();
  const at = (p: THREE.Vector3, r: number, u: number, f: number): THREE.Vector3 => v.copy(p).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(t, f);
  /** 進行方向 t・右 right・面の外向き up を軸とする直方体 */
  const block = (p: THREE.Vector3, hw: number, hl: number, u0: number, u1: number, c: readonly number[], s: number, lamp: number): void => {
    const faces: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [fr, fu, ff] of faces) {
      n.set(0, 0, 0).addScaledVector(right, fr).addScaledVector(up, fu).addScaledVector(t, ff);
      const o = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
        const r = fr ? fr : a, f = ff ? ff : b, u = fu ? 1 : fr ? a : b;
        return vert(at(p, r * hw, u > 0 ? u1 : u0, f * hl), n, c, s, lamp);
      });
      const flip = fu || fr > 0 ? 1 : 0;
      if (flip !== (ff > 0 || fr > 0 ? 1 : 0)) idx.push(o[0], o[2], o[1], o[0], o[3], o[2]); else idx.push(o[0], o[1], o[2], o[0], o[2], o[3]);
    }
  };
  let dist = 0, clamp = 0;
  let prev: number[][] = [];
  pts.forEach((p, i) => {
    if (i > 0) dist += p.distanceTo(pts[i - 1]);
    t.copy(pts[Math.min(pts.length - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    // 縦の区間では直前の右方向を引き継ぎ、面から離れる向きを保つ
    if (Math.abs(t.y) < 0.75) right.set(-t.z, 0, t.x).normalize(); else right.addScaledVector(t, -right.dot(t)).normalize();
    up.crossVectors(right, t).normalize();
    const sway = Math.sin(dist * 1.3) * 0.03;
    const rings = CABLES.map((cable) => {
      const ring: number[] = [];
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        n.set(0, 0, 0).addScaledVector(right, c).addScaledVector(up, s);
        ring.push(vert(at(p, cable.off + sway + c * cable.r, cable.r * (1 + s), 0), n, cable.color, dist, 0));
      }
      return ring;
    });
    if (i > 0) rings.forEach((ring, c) => {
      for (let k = 0; k < SIDES; k++) idx.push(prev[c][k], prev[c][k + 1], ring[k], prev[c][k + 1], ring[k + 1], ring[k]);
    });
    prev = rings;
    if (dist >= clamp && i < pts.length - 1) {
      clamp = dist + CLAMP_SPACING;
      block(p, 0.18, 0.13, 0, 0.13, METAL, dist, 0);
      block(p, 0.12, 0.06, 0.13, 0.16, AMBER, dist, 1);
    }
  });
  // 終端の接続箱
  const end = pts[pts.length - 1];
  block(end, 0.3, 0.24, 0, 0.34, METAL, dist, 0);
  block(end, 0.2, 0.06, 0.34, 0.37, AMBER, dist, 1);
  // 支柱: 床板・柱・配線を抱える腕・足場の縁を掴む受け
  for (const { x, z, y0, y1, ox, oz } of posts) {
    right.set(oz, 0, -ox); t.set(0, 1, 0); up.set(ox, 0, oz);
    const seat = (y: number): THREE.Vector3 => new THREE.Vector3(x, y, z), mid = (y0 + y1) / 2;
    block(seat(mid), 0.075, (y1 - y0) / 2, -0.06, 0.09, METAL, 0, 0);
    block(seat(y0 + 0.03), 0.24, 0.03, -0.2, 0.3, METAL, 0, 0);
    block(seat(y1 - 0.1), 0.2, 0.1, -0.12, 0.1, METAL, 0, 0);
    const n = Math.max(1, Math.round((y1 - y0 - 2.4) / 1.3));
    for (let k = 0; k <= n; k++) {
      const y = y1 - 1.5 - ((y1 - y0 - 2.4) / n) * k;
      block(seat(y), 0.17, 0.045, 0.06, 0.27, METAL, 0, 0);
      block(seat(y), 0.13, 0.02, 0.27, 0.29, AMBER, y1 - y, 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('run', new THREE.Float32BufferAttribute(run, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
