import * as THREE from 'three';
import { WEAPONS } from '../../config/params';
import type { Projectile, ProjectileKind, SimEvent, SimView, V3 } from '../../core/types';
import type { RenderContext } from '../context';
import { enemyMaterial } from '../enemies/enemyMaterial';
import { InstancedPart } from '../enemies/InstancedPart';
import { PartBuilder } from '../enemies/PartBuilder';
import { GUNMETAL, LAMP, RED, STEEL, WHITE } from '../enemies/paints';
import type { Effects } from './Effects';
import type { GlowSprites } from './GlowSprites';
import type { Trails, TrailStyle } from './Trails';

const STYLE: Record<Exclude<ProjectileKind, 'missile'>, TrailStyle> = {
  machinegun: { core: [7, 4.7, 1.9], width: 0.055, coreTime: 0.075, tail: [0.66, 0.4, 0.15], tailTime: 0.42, gravity: -WEAPONS.machinegun.gravity, minPx: 2.8 },
  guardBullet: { core: [7, 0.62, 0.34], width: 0.085, coreTime: 0.08, tail: [1.1, 0.07, 0.045], tailTime: 0.3, gravity: 0, minPx: 4 },
  turretBullet: { core: [8.5, 0.95, 0.5], width: 0.19, coreTime: 0.11, tail: [1.7, 0.11, 0.07], tailTime: 0.42, gravity: 0, minPx: 7 },
};
/** 弾頭の光芒: 大きさ(m), 最小px, 色 */
const HEAD: Record<Exclude<ProjectileKind, 'missile'>, readonly [number, number, number, number, number]> = {
  machinegun: [0.26, 4, 1.6, 1.0, 0.4],
  guardBullet: [0.5, 10, 2.9, 0.34, 0.16],
  turretBullet: [1.1, 20, 3.8, 0.5, 0.24],
};
const MISSILE_CAPACITY = 8;
const MISSILE_TRAIL_STEP = 0.42;
/** ミサイルの噴射炎 */
const EXHAUST: TrailStyle = { core: [4.6, 1.9, 0.5], width: 0.13, coreTime: 0.06, tail: [1.4, 0.46, 0.1], tailTime: 0.13, gravity: 0, minPx: 4 };

interface Track {
  id: number; kind: ProjectileKind; seen: boolean;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number;
  /** 煙を最後に置いた位置 */
  ex: number; ey: number; ez: number;
  /** 消滅からの秒。飛行中は -1 */
  gone: number;
}

/** 実弾体に追従する光跡・弾頭・ミサイル本体（trails と glows は呼び出し側が毎フレーム開始・確定する）。消えた弾の航跡は短く残して薄める。 */
export class ProjectileView {
  readonly root = new THREE.Group();
  private readonly missiles: InstancedPart;
  private readonly live = new Map<number, Track>();
  private readonly fading: Track[] = [];
  private readonly free: Track[] = [];
  private readonly lastShot: V3 = { x: 0, y: 0, z: 0 };
  private readonly impacts: Extract<SimEvent, { type: 'impact' }>[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly dir = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private static readonly FORWARD = new THREE.Vector3(0, 0, -1);

  constructor(ctx: RenderContext, private readonly trails: Trails, private readonly glows: GlowSprites, private readonly fx: Effects) {
    this.missiles = new InstancedPart(buildMissile(), enemyMaterial(ctx), MISSILE_CAPACITY, false);
    this.root.add(this.missiles.mesh);
  }

  update(sim: SimView, alpha: number, dt: number, events: readonly SimEvent[]): void {
    this.impacts.length = 0;
    for (const e of events) {
      if (e.type === 'impact') this.impacts.push(e);
      else if (e.type === 'shot' && e.weapon === 'machinegun') { this.lastShot.x = e.pos.x; this.lastShot.y = e.pos.y; this.lastShot.z = e.pos.z; }
    }
    for (const t of this.live.values()) t.seen = false;
    for (const p of sim.projectiles) if (p.alive) this.follow(p, alpha);
    for (const t of this.live.values()) if (!t.seen) this.retire(t);
    this.fastHits();

    this.missiles.begin();
    for (const t of this.live.values()) this.draw(t);
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const t = this.fading[i];
      t.gone += dt;
      if (t.gone >= STYLE[t.kind as keyof typeof STYLE].tailTime) { this.fading.splice(i, 1); this.free.push(t); continue; }
      this.trails.add(t.x, t.y, t.z, t.vx, t.vy, t.vz, t.age, t.gone, STYLE[t.kind as keyof typeof STYLE]);
    }
    this.missiles.end();
  }

  private obtain(id: number, kind: ProjectileKind): Track {
    const t = this.free.pop() ?? { id, kind, seen: true, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, ex: 0, ey: 0, ez: 0, gone: -1 };
    t.id = id; t.kind = kind; t.gone = -1; t.age = 0; t.seen = true;
    return t;
  }

  private follow(p: Projectile, alpha: number): void {
    let t = this.live.get(p.id);
    const x = p.prev.x + (p.pos.x - p.prev.x) * alpha, y = p.prev.y + (p.pos.y - p.prev.y) * alpha, z = p.prev.z + (p.pos.z - p.prev.z) * alpha;
    if (!t) {
      t = this.obtain(p.id, p.kind);
      // 生成位置（銃口）まで遡って煙の起点にする
      t.ex = x - p.vel.x * p.age; t.ey = y - p.vel.y * p.age; t.ez = z - p.vel.z * p.age;
      this.live.set(p.id, t);
    }
    t.seen = true;
    t.x = x; t.y = y; t.z = z; t.vx = p.vel.x; t.vy = p.vel.y; t.vz = p.vel.z; t.age = p.age;
    if (t.kind === 'missile') this.smoke(t);
  }

  private smoke(t: Track): void {
    let dx = t.x - t.ex, dy = t.y - t.ey, dz = t.z - t.ez;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz), n = Math.min(60, Math.floor(l / MISSILE_TRAIL_STEP));
    if (n < 1) return;
    dx /= l; dy /= l; dz /= l;
    for (let i = 1; i <= n; i++) {
      const s = i * MISSILE_TRAIL_STEP;
      this.fx.missileTrail(t.ex + dx * s, t.ey + dy * s, t.ez + dz * s, t.vx, t.vy, t.vz);
    }
    t.ex += dx * n * MISSILE_TRAIL_STEP; t.ey += dy * n * MISSILE_TRAIL_STEP; t.ez += dz * n * MISSILE_TRAIL_STEP;
  }

  /** 進行方向の先にある命中点を探し、使った命中は除く。 */
  private takeImpact(t: Track): V3 | null {
    const v2 = t.vx * t.vx + t.vy * t.vy + t.vz * t.vz || 1;
    let best = -1, bestD = 1.6;
    for (let i = 0; i < this.impacts.length; i++) {
      const e = this.impacts[i];
      if (e.source !== t.kind) continue;
      const dx = e.pos.x - t.x, dy = e.pos.y - t.y, dz = e.pos.z - t.z;
      const s = (dx * t.vx + dy * t.vy + dz * t.vz) / v2;
      if (s < -0.05 || s > 0.6) continue;
      const d = Math.hypot(dx - t.vx * s, dy - t.vy * s, dz - t.vz * s);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) return null;
    const p = this.impacts[best].pos;
    this.impacts[best] = this.impacts[this.impacts.length - 1]; this.impacts.pop();
    return p;
  }

  private retire(t: Track): void {
    this.live.delete(t.id);
    const hit = this.takeImpact(t);
    if (hit) {
      t.age += Math.hypot(hit.x - t.x, hit.y - t.y, hit.z - t.z) / (Math.hypot(t.vx, t.vy, t.vz) || 1);
      t.x = hit.x; t.y = hit.y; t.z = hit.z;
    }
    if (t.kind === 'missile') {
      if (hit) this.smoke(t); else this.fx.explosion(t.x, t.y, t.z, 0.6, null); // 寿命切れの自爆
      this.free.push(t);
      return;
    }
    t.gone = 0;
    this.fading.push(t);
  }

  /** 1描画フレーム内で発射から命中まで終わった弾にも光跡を残す。 */
  private fastHits(): void {
    for (const e of this.impacts) {
      if (e.source !== 'machinegun') continue;
      const s = this.lastShot, dx = e.pos.x - s.x, dy = e.pos.y - s.y, dz = e.pos.z - s.z, l = Math.hypot(dx, dy, dz);
      if (l < 0.5 || l > 60) continue;
      const t = this.obtain(-1, 'machinegun'), v = WEAPONS.machinegun.speed / l;
      t.x = e.pos.x; t.y = e.pos.y; t.z = e.pos.z; t.vx = dx * v; t.vy = dy * v; t.vz = dz * v; t.age = l / WEAPONS.machinegun.speed; t.gone = 0;
      this.fading.push(t);
    }
  }

  private draw(t: Track): void {
    if (t.kind === 'missile') {
      this.dir.set(t.vx, t.vy, t.vz).normalize();
      this.q.setFromUnitVectors(ProjectileView.FORWARD, this.dir);
      this.m.compose(this.pos.set(t.x, t.y, t.z), this.q, this.one);
      this.missiles.push(this.m, 9, 4.2, 1.3, 0);
      const f = 1 + 0.15 * Math.sin(t.age * 97), bx = t.x - this.dir.x * 0.5, by = t.y - this.dir.y * 0.5, bz = t.z - this.dir.z * 0.5;
      this.glows.add(bx, by, bz, 0.95 * f, 2.6 * f, 1.15 * f, 0.36 * f, 13);
      this.trails.add(bx, by, bz, t.vx, t.vy, t.vz, t.age, 0, EXHAUST);
      return;
    }
    this.trails.add(t.x, t.y, t.z, t.vx, t.vy, t.vz, t.age, 0, STYLE[t.kind]);
    const h = HEAD[t.kind];
    this.glows.add(t.x, t.y, t.z, h[0], h[2], h[3], h[4], h[1]);
  }

  reset(): void {
    for (const t of this.live.values()) this.free.push(t);
    this.free.push(...this.fading);
    this.live.clear(); this.fading.length = 0;
    this.missiles.begin(); this.missiles.end();
  }
}

/** ハンドミサイルの弾体（全長約0.95m、前方 -Z、重心原点） */
function buildMissile(): THREE.BufferGeometry {
  const z: [number, number, number] = [-Math.PI / 2, 0, 0];
  const b = new PartBuilder()
    .use(WHITE).lathe([[0.085, -0.4], [0.085, 0.2]], 14, { rot: z })
    .use(RED).lathe([[0.087, 0.02], [0.087, 0.1]], 14, { rot: z })
    .use(GUNMETAL).lathe([[0.085, 0.2], [0.08, 0.3], [0.05, 0.42], [0, 0.5]], 14, { rot: z })
    .use(STEEL).lathe([[0.05, -0.46], [0.075, -0.4], [0.085, -0.4]], 14, { rot: z })
    .use(LAMP).lathe([[0, -0.43], [0.055, -0.44]], 12, { rot: z });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.use(GUNMETAL).plate([[0.07, -0.02], [0.24, -0.1], [0.24, -0.2], [0.07, -0.2]], 0.02, 0.005, { at: [0, 0, 0.18], rot: [-Math.PI / 2, 0, a] })
      .plate([[0.07, 0.06], [0.16, 0], [0.16, -0.05], [0.07, -0.06]], 0.016, 0.004, { at: [0, 0, -0.16], rot: [-Math.PI / 2, 0, a] });
  }
  return b.build();
}
