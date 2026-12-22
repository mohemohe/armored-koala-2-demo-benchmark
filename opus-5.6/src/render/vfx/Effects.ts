import * as THREE from 'three';
import type { BarrierDef, EnemyKind, ProjectileKind, V3 } from '../../core/types';
import type { RenderContext } from '../context';
import type { Beams } from './Beams';
import { DecalKind, type Decals } from './Decals';
import type { Debris } from './Debris';
import type { LightPool } from './LightPool';
import { Mode, ParticleSpec, Shape, type ParticlePool } from './ParticlePool';
import type { SurfaceProbe } from './SurfaceProbe';

const rand = (a: number, b: number): number => a + (b - a) * Math.random();
const TAU = Math.PI * 2;
const UP: V3 = { x: 0, y: 1, z: 0 };

/** 粉塵の色（湿ったコンクリートと鉄粉） */
const DUST = [0.5, 0.45, 0.39] as const;
const SOOT = [0.045, 0.042, 0.04] as const;

export interface EffectPools {
  puffs: ParticlePool; sparks: ParticlePool; decals: Decals; debris: Debris; beams: Beams; lights: LightPool; probe: SurfaceProbe;
}

/** 個々の演出の組み立て。どの関数も確保を行わず、共有の ParticleSpec を書き換えて放出する。 */
export class Effects {
  time = 0;
  private readonly s = new ParticleSpec();
  private readonly d = new THREE.Vector3();

  constructor(private readonly ctx: RenderContext, private readonly p: EffectPools) {}

  // ───────── 基本要素 ─────────

  /** 品質設定に応じた放出数。端数は確率で切り上げる。 */
  private count(n: number): number {
    const k = n * this.ctx.quality.particles;
    return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
  }

  /** 軸 (x,y,z) のまわりに spread だけ散らした単位ベクトルを this.d に置く。 */
  private scatter(x: number, y: number, z: number, spread: number): THREE.Vector3 {
    const a = Math.random() * TAU, u = rand(-1, 1), r = Math.sqrt(1 - u * u) * spread;
    return this.d.set(x + Math.cos(a) * r, y + u * spread, z + Math.sin(a) * r).normalize();
  }

  private glow(x: number, y: number, z: number, size: number, life: number, r: number, g: number, b: number, k: number, minPx = 0): void {
    const s = this.s.reset().at(x, y, z).size(size, size * 0.7).color(r, g, b, k).colorEnd(r, g * 0.5, b * 0.35, k * 0.4).lasting(life);
    s.extra = minPx;
    this.p.sparks.emit(s);
  }

  private star(x: number, y: number, z: number, size: number, life: number, r: number, g: number, b: number, k: number, v?: V3, minPx = 0): void {
    const s = this.s.reset().at(x, y, z).size(size, size * 1.35).color(r, g, b, k).lasting(life);
    s.shape = Shape.Star; s.rot = Math.random() * TAU; s.extra = minPx;
    if (v) s.vel(v.x, v.y, v.z);
    this.p.sparks.emit(s);
  }

  private ring(x: number, y: number, z: number, n: V3, from: number, to: number, life: number, r: number, g: number, b: number, k: number, delay = 0): void {
    const s = this.s.reset().at(x, y, z).size(from, to).color(r, g, b, k).lasting(life);
    s.shape = Shape.Ring; s.mode = Mode.Plane; s.rot = Math.random(); s.delay = delay;
    s.nx = n.x; s.ny = n.y; s.nz = n.z;
    this.p.sparks.emit(s);
  }

  /** 進行方向へ伸びる噴炎1枚 */
  private flame(x: number, y: number, z: number, vx: number, vy: number, vz: number, width: number, stretch: number, life: number, r: number, g: number, b: number, k: number): void {
    const s = this.s.reset().at(x, y, z).vel(vx, vy, vz).size(width, width * 1.2).color(r, g, b, k).lasting(life);
    s.shape = Shape.Flame; s.mode = Mode.Stretch; s.stretch = stretch;
    this.p.sparks.emit(s);
  }

  /** 面で跳ねる火花。n は面法線（床なら (0,1,0)）。 */
  private sparkBurst(x: number, y: number, z: number, nx: number, ny: number, nz: number, count: number, spread: number, v0: number, v1: number, width: number, life: number, r: number, g: number, b: number, k: number, plane = true): void {
    for (let i = this.count(count); i > 0; i--) {
      const d = this.scatter(nx, ny, nz, spread), v = rand(v0, v1);
      const s = this.s.reset().at(x, y, z).vel(d.x * v, d.y * v, d.z * v).size(width, width * 0.5)
        .color(r, g, b, k).colorEnd(r, g * 0.35, b * 0.12, k * 0.6).lasting(life * rand(0.45, 1.25));
      s.shape = Shape.Streak; s.mode = Mode.Stretch; s.stretch = 0.028; s.drag = 1.6; s.accel = -18; s.extra = 0.9;
      if (plane) s.plane(nx, ny, nz, x, y, z);
      this.p.sparks.emit(s);
    }
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, s0: number, s1: number, life: number, c: readonly number[], shade: number, alpha: number): ParticleSpec {
    const s = this.s.reset().at(x, y, z).vel(vx, vy, vz).size(s0, s1).color(c[0], c[1], c[2], shade).lasting(life);
    s.alpha = alpha; s.rot = Math.random() * TAU; s.spin = rand(-0.7, 0.7); s.drag = 2.2; s.shape = Math.floor(Math.random() * 8);
    return s;
  }

  /** 面に沿って広がる粉塵 */
  private dustOn(x: number, y: number, z: number, nx: number, ny: number, nz: number, count: number, size: number, life: number, alpha: number): void {
    for (let i = this.count(count); i > 0; i--) {
      const d = this.scatter(nx, ny, nz, 0.8), v = rand(0.8, 3.4) * size;
      const s = this.puff(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, d.x * v, d.y * v + 0.3, d.z * v, size * 0.28, size * rand(0.8, 1.3), life * rand(0.7, 1.25), DUST, rand(0.8, 1.1), alpha);
      s.accel = 0.4;
      this.p.puffs.emit(s.plane(nx, ny, nz, x, y, z));
    }
  }

  // ───────── 自機の武器 ─────────

  machinegunShot(pos: V3, dir: V3, carrier: V3): void {
    const { x, y, z } = pos;
    this.star(x + dir.x * 0.12, y + dir.y * 0.12, z + dir.z * 0.12, rand(0.42, 0.6), 0.05, 1, 0.56, 0.2, 4.2, carrier);
    this.flame(x, y, z, carrier.x + dir.x * 16, carrier.y + dir.y * 16, carrier.z + dir.z * 16, rand(0.11, 0.17), 0.05, 0.05, 1, 0.5, 0.16, 5);
    this.sparkBurst(x, y, z, dir.x, dir.y, dir.z, 1.5, 0.22, 14, 26, 0.012, 0.12, 1, 0.6, 0.25, 3.5, false);
    if (Math.random() < 0.5) this.p.puffs.emit(this.puff(x, y, z, carrier.x * 0.5 + dir.x * 3, 0.6 + dir.y * 3, carrier.z * 0.5 + dir.z * 3, 0.1, 0.42, 0.42, DUST, 0.8, 0.14));
    this.p.lights.flash(x + dir.x * 0.4, y + dir.y * 0.4, z + dir.z * 0.4, 1, 0.62, 0.3, 26, 13, 0.07);
    // 薬莢は機関部から右後方へ
    const rx = -dir.z, rz = dir.x, l = Math.hypot(rx, rz) || 1;
    this.p.debris.casing(x - dir.x * 1.35 + rx / l * 0.16, y - dir.y * 1.35 + 0.08, z - dir.z * 1.35 + rz / l * 0.16,
      carrier.x * 0.9 + rx / l * rand(2.4, 3.8) - dir.x * rand(0.4, 1.4), rand(2.2, 3.6), carrier.z * 0.9 + rz / l * rand(2.4, 3.8) - dir.z * rand(0.4, 1.4));
  }

  beamShot(from: V3, to: V3, hit: 'none' | 'stage' | 'enemy', carrier: V3): void {
    this.p.beams.fire(from, to, this.time);
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const n = { x: dx / l, y: dy / l, z: dz / l };
    this.star(from.x, from.y, from.z, 0.6, 0.12, 0.16, 1, 0.8, 3.2, carrier);
    this.ring(from.x + n.x * 0.25, from.y + n.y * 0.25, from.z + n.z * 0.25, n, 0.08, 0.72, 0.16, 0.12, 0.9, 0.72, 2.2);
    // 射線に沿って漂う残光粒子
    for (let i = this.count(Math.min(16, 5 + l * 0.16)); i > 0; i--) {
      const t = Math.random() ** 1.4, d = this.scatter(0, 0.25, 0, 1);
      const s = this.s.reset().at(from.x + dx * t + d.x * 0.08, from.y + dy * t + d.y * 0.08, from.z + dz * t + d.z * 0.08)
        .vel(d.x * 1.1, d.y * 1.1, d.z * 1.1).size(0.05, 0.02).color(0.12, 0.95, 0.75, 2.4).lasting(rand(0.18, 0.5));
      s.extra = 1; s.drag = 2;
      this.p.sparks.emit(s);
    }
    this.p.lights.flash(from.x, from.y, from.z, 0.25, 1, 0.82, 34, 15, 0.16);
    if (hit !== 'none') this.p.lights.flash(to.x - n.x * 0.5, to.y - n.y * 0.5, to.z - n.z * 0.5, 0.3, 1, 0.82, 40, 13, 0.24);
  }

  missileLaunch(pos: V3, dir: V3, carrier: V3): void {
    const { x, y, z } = pos;
    this.star(x, y, z, 0.8, 0.09, 1, 0.52, 0.18, 4, carrier);
    this.ring(x, y, z, dir, 0.12, 1.1, 0.2, 1, 0.55, 0.25, 1.3);
    // 後方噴射と発射煙
    for (let i = this.count(8); i > 0; i--) {
      const d = this.scatter(-dir.x, -dir.y, -dir.z, 0.45), v = rand(2, 9);
      const s = this.puff(x, y, z, d.x * v + carrier.x * 0.4, d.y * v + 0.5, d.z * v + carrier.z * 0.4, 0.16, rand(0.5, 0.95), rand(0.45, 0.9), DUST, 1.15, 0.3);
      s.extra = 0.5;
      this.p.puffs.emit(s);
    }
    this.sparkBurst(x, y, z, -dir.x, -dir.y, -dir.z, 8, 0.5, 5, 14, 0.02, 0.3, 1, 0.55, 0.2, 4, false);
    this.p.lights.flash(x, y, z, 1, 0.6, 0.3, 60, 18, 0.2);
  }

  /** ミサイルの航跡。区間 a→b を等間隔に埋める。 */
  missileTrail(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const s = this.puff(x, y, z, vx * -0.05 + rand(-0.3, 0.3), vy * -0.05 + rand(-0.1, 0.5), vz * -0.05 + rand(-0.3, 0.3), 0.17, rand(0.42, 0.62), rand(0.6, 1.0), DUST, 1.4, 0.4);
    s.extra = 0.36;
    this.p.puffs.emit(s);
  }

  // ───────── 敵の射撃 ─────────

  enemyShot(kind: EnemyKind, pos: V3, dir: V3): void {
    const { x, y, z } = pos, big = kind === 'turret';
    this.star(x + dir.x * 0.1, y, z + dir.z * 0.1, big ? 1.7 : 0.85, big ? 0.12 : 0.07, 1, 0.16, 0.07, big ? 4.4 : 3.8, undefined, big ? 30 : 15);
    this.flame(x, y, z, dir.x * 18, dir.y * 18, dir.z * 18, big ? 0.42 : 0.18, big ? 0.08 : 0.05, big ? 0.1 : 0.06, 1, 0.18, 0.08, 5.5);
    if (big) {
      this.ring(x, y, z, dir, 0.3, 2.4, 0.22, 1, 0.24, 0.12, 2);
      for (let i = this.count(4); i > 0; i--) {
        const d = this.scatter(dir.x, dir.y, dir.z, 0.6), v = rand(2, 7);
        const s = this.puff(x, y, z, d.x * v, d.y * v + 0.4, d.z * v, 0.2, rand(0.6, 1.0), rand(0.5, 0.95), DUST, 0.9, 0.26);
        s.extra = 0.45;
        this.p.puffs.emit(s);
      }
    }
    this.p.lights.flash(x, y, z, 1, 0.28, 0.12, big ? 60 : 22, big ? 18 : 11, big ? 0.14 : 0.07);
  }

  // ───────── 命中 ─────────

  impactStage(pos: V3, n: V3, source: ProjectileKind | 'beam', decal: boolean): void {
    const x = pos.x + n.x * 0.03, y = pos.y + n.y * 0.03, z = pos.z + n.z * 0.03;
    if (source === 'missile') {
      this.explosion(x + n.x * 0.4, y + n.y * 0.4, z + n.z * 0.4, 1, n);
      if (decal) this.p.decals.add(DecalKind.Scorch, x, y, z, n.x, n.y, n.z, 1.15, this.time);
      return;
    }
    if (source === 'beam') {
      this.glow(x, y, z, 0.95, 0.24, 0.16, 1, 0.8, 2.8);
      this.glow(x, y, z, 0.42, 0.5, 1, 0.6, 0.25, 2.6);
      this.sparkBurst(x, y, z, n.x, n.y, n.z, 11, 0.85, 4, 13, 0.018, 0.42, 1, 0.72, 0.4, 4.5);
      this.dustOn(x, y, z, n.x, n.y, n.z, 2, 0.7, 0.7, 0.3);
      if (decal) this.p.decals.add(DecalKind.Melt, x, y, z, n.x, n.y, n.z, 0.34, this.time);
      return;
    }
    if (source === 'machinegun') {
      this.star(x, y, z, 0.42, 0.07, 1, 0.68, 0.34, 3.6, undefined, 7);
      this.sparkBurst(x, y, z, n.x, n.y, n.z, 7, 0.95, 5, 15, 0.013, 0.32, 1, 0.68, 0.32, 4);
      this.dustOn(x, y, z, n.x, n.y, n.z, 2.4, 0.72, 0.65, 0.4);
    } else {
      const big = source === 'turretBullet', k = big ? 1.7 : 1;
      this.star(x, y, z, 0.42 * k, 0.08, 1, 0.24, 0.1, 3.6);
      this.sparkBurst(x, y, z, n.x, n.y, n.z, 6 * k, 0.95, 5, 13 * k, 0.015 * k, 0.32, 1, 0.3, 0.12, 4.2);
      this.dustOn(x, y, z, n.x, n.y, n.z, 2 * k, 0.75 * k, 0.75, 0.42);
      if (big) this.p.lights.flash(x + n.x * 0.4, y + n.y * 0.4, z + n.z * 0.4, 1, 0.35, 0.15, 24, 10, 0.12);
    }
    if (decal) this.p.decals.add(DecalKind.Hole, x, y, z, n.x, n.y, n.z, source === 'turretBullet' ? 0.3 : 0.17, this.time);
  }

  impactEnemy(pos: V3, n: V3, source: ProjectileKind | 'beam'): void {
    const { x, y, z } = pos;
    if (source === 'missile') { this.explosion(x + n.x * 0.3, y + n.y * 0.3, z + n.z * 0.3, 1.05, null); return; }
    if (source === 'beam') {
      this.star(x, y, z, 1.3, 0.15, 0.2, 1, 0.82, 3.6, undefined, 20);
      this.glow(x, y, z, 0.55, 0.34, 1, 0.66, 0.34, 3);
      this.sparkBurst(x, y, z, n.x, n.y, n.z, 15, 0.9, 6, 17, 0.02, 0.45, 1, 0.74, 0.42, 5, false);
    } else {
      this.star(x, y, z, rand(0.6, 0.85), 0.085, 1, 0.76, 0.42, 4.2, undefined, 12);
      this.sparkBurst(x, y, z, n.x, n.y, n.z, 9, 0.85, 7, 19, 0.02, 0.36, 1, 0.76, 0.42, 5, false);
    }
    const s = this.puff(x, y, z, n.x * 2, n.y * 2 + 0.6, n.z * 2, 0.14, 0.62, 0.5, SOOT, 1.6, 0.34);
    this.p.puffs.emit(s);
  }

  /** 自機への着弾。照準のすぐ脇なので小さく短く、赤で区別する。 */
  impactPlayer(pos: V3, n: V3, source: ProjectileKind | 'beam', carrier: V3): void {
    const { x, y, z } = pos, big = source === 'turretBullet';
    this.star(x, y, z, big ? 0.95 : 0.6, big ? 0.11 : 0.08, 1, 0.16, 0.06, 4, carrier);
    this.sparkBurst(x, y, z, n.x, n.y, n.z, big ? 16 : 9, 0.95, 5, big ? 17 : 13, big ? 0.022 : 0.016, 0.34, 1, 0.2, 0.08, 5, false);
    this.p.puffs.emit(this.puff(x, y, z, carrier.x * 0.6 + n.x * 2, 0.8, carrier.z * 0.6 + n.z * 2, 0.12, big ? 0.7 : 0.45, 0.42, SOOT, 1.6, 0.3));
    this.p.lights.flash(x + n.x * 0.5, y + n.y * 0.5, z + n.z * 0.5, 1, 0.2, 0.08, big ? 40 : 22, 9, 0.12);
  }

  // ───────── 爆発 ─────────

  /** 閃光 → 火球 → 煙 → 火花。scale=1 がミサイル。n があれば面に沿って衝撃波を出す。 */
  explosion(x: number, y: number, z: number, scale: number, n: V3 | null): void {
    const k = scale;
    this.glow(x, y, z, 2.6 * k, 0.17, 1, 0.42, 0.12, 1.7, 34 * k);
    this.star(x, y, z, 2.2 * k, 0.11, 1, 0.6, 0.28, 3, undefined, 38 * k);
    for (let i = this.count(9); i > 0; i--) {
      const d = this.scatter(n?.x ?? 0, n?.y ?? 0.2, n?.z ?? 0, 1), v = rand(1.5, 6.5) * k;
      const s = this.puff(x + d.x * 0.25 * k, y + d.y * 0.25 * k, z + d.z * 0.25 * k, d.x * v, d.y * v + 0.8, d.z * v, 0.42 * k, rand(1.05, 1.65) * k, rand(0.55, 0.95), SOOT, 0.8, 0.95);
      s.extra = rand(1.1, 1.45); s.drag = 4; s.accel = 2.4;
      if (n) s.plane(n.x, n.y, n.z, x - n.x * 0.4, y - n.y * 0.4, z - n.z * 0.4);
      this.p.puffs.emit(s);
    }
    for (let i = this.count(6); i > 0; i--) {
      const d = this.scatter(0, 0.5, 0, 1), v = rand(1, 3.4) * k;
      const s = this.puff(x + d.x * 0.4 * k, y + d.y * 0.4 * k, z + d.z * 0.4 * k, d.x * v, d.y * v + 1.1, d.z * v, 0.5 * k, rand(1.3, 2.1) * k, rand(1.0, 1.8), SOOT, rand(0.9, 1.6), 0.72);
      s.extra = 0.42; s.delay = 0.05; s.accel = 1.3;
      this.p.puffs.emit(s);
    }
    if (n) this.ring(x, y, z, n, 0.4 * k, 3.4 * k, 0.24, 1, 0.6, 0.32, 0.9);
    this.sparkBurst(x, y, z, 0, 0.35, 0, 30, 1, 9 * k, 26 * k, 0.034, 0.6, 1, 0.6, 0.24, 5, false);
    this.p.lights.flash(x, y + 0.4, z, 1, 0.5, 0.2, 115 * k, 26 + 6 * k, 0.42);
  }

  enemyDestroyed(kind: EnemyKind, control: boolean, pos: V3, floorY: number | null): void {
    const { x, y, z } = pos, k = control ? 3 : kind === 'turret' ? 2.25 : 1.8;
    this.explosion(x, y, z, k, null);
    // 遅れて続く誘爆
    for (let i = this.count(control ? 14 : 6); i > 0; i--) {
      const d = this.scatter(0, 0.3, 0, 1);
      const s = this.puff(x + d.x * k * 0.9, y + d.y * k * 0.9, z + d.z * k * 0.9, d.x * 1.6, 1.4, d.z * 1.6, 0.35 * k, rand(0.9, 1.4) * k, rand(0.5, 0.8), SOOT, 0.8, 0.92);
      s.extra = rand(1.0, 1.35); s.delay = rand(0.1, control ? 0.55 : 0.28); s.drag = 3;
      this.p.puffs.emit(s);
    }
    for (let i = this.count(control ? 20 : kind === 'turret' ? 13 : 10); i > 0; i--) {
      const d = this.scatter(0, 0.75, 0, 1), v = rand(4, 12) * Math.sqrt(k);
      this.p.debris.chunk(x + d.x * 0.5, y + d.y * 0.4, z + d.z * 0.5, d.x * v, Math.abs(d.y) * v + 2, d.z * v, rand(0.7, 1.5) * Math.sqrt(k));
    }
    if (floorY !== null) {
      this.ring(x, floorY + 0.12, z, UP, 0.8, 4.2 * k, 0.32, 1, 0.42, 0.12, 0.9);
      this.groundRing(x, floorY, z, 8 * k, 0.9, 5.5 * k, 1.1 * k, 1.0, 0.2);
      if (this.p.probe.flat(x, floorY, z, 1.4 * k)) this.p.decals.add(DecalKind.Scorch, x, floorY, z, 0, 1, 0, 1.55 * k, this.time);
    }
    if (control) {
      // 制御砲台だけ: 琥珀の二重衝撃波、上へ抜ける火柱、送電が切れる青白い放電
      this.ring(x, y + 0.6, z, UP, 1, 15, 0.55, 1, 0.55, 0.1, 2.6, 0.06);
      this.ring(x, y + 0.6, z, UP, 1, 9, 0.5, 1, 0.66, 0.24, 2.0, 0.26);
      this.glow(x, y + 1, z, 7, 0.34, 1, 0.42, 0.06, 1.3, 90);
      for (let i = this.count(16); i > 0; i--) {
        const s = this.puff(x + rand(-0.5, 0.5), y, z + rand(-0.5, 0.5), rand(-1, 1), rand(8, 21), rand(-1, 1), 0.7, rand(1.7, 2.8), rand(0.8, 1.5), SOOT, 0.9, 0.95);
        s.extra = rand(1.05, 1.45); s.drag = 2.2; s.delay = rand(0, 0.18);
        this.p.puffs.emit(s);
      }
      this.sparkBurst(x, y + 0.8, z, 0, 1, 0, 46, 0.8, 10, 30, 0.045, 1.0, 1, 0.62, 0.16, 5, false);
      for (let j = 0; j < 4; j++) {
        const d = this.scatter(0, 0.4, 0, 1), px = x + d.x * 1.4, py = y + d.y * 1.2, pz = z + d.z * 1.4, wait = 0.1 + j * 0.13;
        const s = this.s.reset().at(px, py, pz).size(1.5, 2.1).color(0.5, 0.78, 1, 3.4).lasting(0.09);
        s.shape = Shape.Star; s.rot = Math.random() * TAU; s.delay = wait; s.extra = 26;
        this.p.sparks.emit(s);
      }
      this.p.lights.flash(x, y + 3, z, 1, 0.56, 0.16, 300, 48, 0.8);
    }
  }

  /** 残骸のくすぶり */
  smolder(x: number, y: number, z: number, strength: number): void {
    const s = this.puff(x + rand(-0.4, 0.4), y + 0.35, z + rand(-0.4, 0.4), rand(-0.2, 0.2), rand(0.9, 1.6), rand(-0.2, 0.2), 0.22, rand(0.7, 1.1), rand(1.1, 1.8), SOOT, 1.5, 0.36 * strength);
    s.drag = 0.7; s.accel = 0.5; s.extra = Math.random() < 0.4 ? 0.8 * strength : 0;
    this.p.puffs.emit(s);
    if (Math.random() < 0.25) this.sparkBurst(x, y + 0.4, z, 0, 1, 0, 3, 0.7, 2, 6, 0.012, 0.4, 1, 0.55, 0.2, 4, false);
  }

  // ───────── 自機の機動 ─────────

  /** 円状に床を走る粉塵 */
  private groundRing(x: number, y: number, z: number, count: number, r0: number, speed: number, size: number, life: number, alpha: number): void {
    const n = this.count(count), a0 = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU + rand(-0.15, 0.15), c = Math.cos(a), q = Math.sin(a), v = speed * rand(0.7, 1.15);
      const s = this.puff(x + c * r0, y + 0.12, z + q * r0, c * v, rand(0.2, 0.9), q * v, size * 0.26, size * rand(0.75, 1.1), life * rand(0.7, 1.2), DUST, rand(0.8, 1.05), alpha);
      s.drag = 3.4; s.accel = 0.3;
      this.p.puffs.emit(s.plane(0, 1, 0, x, y, z));
    }
  }

  quickBoost(pos: V3, dir: { x: number; z: number }, floorY: number | null): void {
    const x = pos.x - dir.x * 1.1, y = pos.y + 0.45, z = pos.z - dir.z * 1.1;
    const n = { x: dir.x, y: 0, z: dir.z };
    this.glow(x, y, z, 1.9, 0.14, 0.28, 0.58, 1, 0.9);
    this.ring(x - dir.x * 0.4, y, z - dir.z * 0.4, n, 0.6, 4.0, 0.28, 0.32, 0.64, 1, 2.2);
    this.ring(x - dir.x * 1.8, y, z - dir.z * 1.8, n, 0.4, 2.8, 0.28, 0.32, 0.64, 1, 1.6, 0.05);
    for (let i = this.count(14); i > 0; i--) {
      const d = this.scatter(-dir.x, 0, -dir.z, 0.2), v = rand(12, 34), side = i % 2 ? 0.45 : -0.45;
      this.flame(x - dir.z * side, y + rand(-0.15, 0.15), z + dir.x * side, d.x * v, d.y * v, d.z * v, rand(0.12, 0.24), 0.08, rand(0.12, 0.28), 0.22, 0.55, 1, 1.5);
    }
    this.p.lights.flash(x - dir.x * 1.2, y - 0.6, z - dir.z * 1.2, 0.5, 0.78, 1, 60, 22, 0.28);
    if (floorY === null) return;
    for (let i = this.count(20); i > 0; i--) {
      const side = Math.random() < 0.5 ? -1 : 1, out = rand(2, 8), back = rand(2, 10);
      const s = this.puff(pos.x - dir.x * rand(0, 1.6) - dir.z * side * 0.6, floorY + 0.15, pos.z - dir.z * rand(0, 1.6) + dir.x * side * 0.6,
        -dir.x * back - dir.z * side * out, rand(0.5, 2.2), -dir.z * back + dir.x * side * out, 0.4, rand(1.3, 2.2), rand(0.7, 1.25), DUST, rand(0.95, 1.2), 0.55);
      s.accel = 0.3;
      this.p.puffs.emit(s.plane(0, 1, 0, pos.x, floorY, pos.z));
    }
  }

  /** QB の通り道に短く残る青白い光 */
  afterglow(x: number, y: number, z: number, vx: number, vz: number): void {
    const l = Math.hypot(vx, vz) || 1;
    const s = this.s.reset().at(x, y + rand(-0.05, 0.05), z).vel(vx / l * 5, 0, vz / l * 5).size(0.13, 0.03).color(0.24, 0.55, 1, 1.5).colorEnd(0.1, 0.3, 0.9, 0.5).lasting(rand(0.22, 0.42));
    s.shape = Shape.Streak; s.mode = Mode.Stretch; s.stretch = 0.12; s.drag = 2;
    this.p.sparks.emit(s);
  }

  /** 視界の縁を後ろへ流れる気流の線。世界に置かれた細い線の脇を機体が通り過ぎる */
  windStreak(x: number, y: number, z: number, v: V3, speed: number, boost: number): void {
    const k = 1 / speed, w = -0.18 * speed;
    const s = this.s.reset().at(x, y, z).vel(v.x * k * w, v.y * k * w, v.z * k * w).size(0.014, 0.01).color(0.5, 0.72, 0.85, 0.24 + 0.5 * boost).lasting(rand(0.14, 0.26));
    s.shape = Shape.Streak; s.mode = Mode.Stretch; s.stretch = 0.2; s.extra = 1;
    this.p.sparks.emit(s);
  }

  /** 落下中、機体のまわりを上へ抜ける気流 */
  updraft(x: number, y: number, z: number, vy: number): void {
    const a = Math.random() * TAU, r = rand(1.5, 4.2);
    const s = this.s.reset().at(x + Math.cos(a) * r, y + rand(-4.5, 0.5), z + Math.sin(a) * r).vel(0, 6, 0).size(0.026, 0.016).color(0.6, 0.8, 0.9, 1.0).lasting(rand(0.18, 0.32));
    s.shape = Shape.Streak; s.mode = Mode.Stretch; s.stretch = 0.16 + Math.min(0.34, -vy * 0.024); s.extra = 1.3;
    this.p.sparks.emit(s);
  }

  glideDust(x: number, floorY: number, z: number, vx: number, vz: number): void {
    const l = Math.hypot(vx, vz) || 1, sx = -vz / l, sz = vx / l;
    for (let k = -1; k <= 1; k += 2) {
      if (Math.random() > this.ctx.quality.particles) continue;
      const lag = rand(-0.2, 0.9), wide = rand(0.6, 1.1) * k;
      const px = x + sx * wide - vx / l * lag, pz = z + sz * wide - vz / l * lag, out = rand(1.6, 4.2) * k;
      const s = this.puff(px, floorY + 0.12, pz, vx * 0.22 + sx * out, rand(0.6, 1.9), vz * 0.22 + sz * out, 0.5, rand(1.2, 2.0), rand(0.6, 1.1), DUST, rand(0.95, 1.2), 0.5);
      this.p.puffs.emit(s.plane(0, 1, 0, px, floorY, pz));
      if (Math.random() < 0.45) this.sparkBurst(px, floorY + 0.03, pz, -vx / l * 0.7 + sx * k * 0.4, 0.35, -vz / l * 0.7 + sz * k * 0.4, 2, 0.4, 3, 9, 0.014, 0.3, 1, 0.6, 0.26, 3.4, false);
    }
  }

  /** 制動中の1つの足。進む先と両脇へ火花と粉塵を噴く */
  skid(x: number, floorY: number, z: number, vx: number, vz: number): void {
    const l = Math.hypot(vx, vz) || 1, dx = vx / l, dz = vz / l, k = Math.min(1, l / 18);
    this.sparkBurst(x + dx * 0.4, floorY + 0.05, z + dz * 0.4, dx * 0.8, 0.45, dz * 0.8, 3 * k, 0.75, 7, 18, 0.02, 0.36, 1, 0.62, 0.26, 4.6, false);
    if (Math.random() > 0.7 * this.ctx.quality.particles) return;
    const s = this.puff(x + dx * 0.3, floorY + 0.12, z + dz * 0.3, vx * 0.5 + rand(-3, 3), rand(0.6, 2.2), vz * 0.5 + rand(-3, 3), 0.45, rand(1.2, 2.1), rand(0.6, 1.1), DUST, rand(0.95, 1.2), 0.5 * k);
    this.p.puffs.emit(s.plane(0, 1, 0, x, floorY, z));
  }

  /** 飛行推進の排気。(x,y,z) は噴流の先。床が近ければ吹き付けた粉塵が広がる。 */
  thrustSmoke(x: number, y: number, z: number, feet: number, vx: number, vz: number, floorY: number | null): void {
    const s = this.puff(x + rand(-0.2, 0.2), y, z + rand(-0.2, 0.2), vx * 0.35 + rand(-0.6, 0.6), rand(-9, -6), vz * 0.35 + rand(-0.6, 0.6), 0.4, rand(1.2, 1.9), rand(0.5, 0.9), DUST, 1.1, 0.24);
    if (floorY !== null) s.plane(0, 1, 0, x, floorY, z);
    this.p.puffs.emit(s);
    if (floorY !== null && feet - floorY < 7) {
      const near = 1 - (feet - floorY) / 7;
      this.groundRing(x, floorY, z, 1.6 * near + 0.3, 0.8, 9 * near + 2, 1.5, 0.85, 0.42 * near);
    }
  }

  land(x: number, floorY: number, z: number, speed: number): void {
    const k = Math.min(1, Math.max(0.25, speed / 15));
    this.groundRing(x, floorY, z, 10 + 20 * k, 1.1, 6 + 9 * k, 1.2 + 1.1 * k, 0.8 + 0.5 * k, 0.36 + 0.26 * k);
    // 足元から跳ね上がる塵
    this.dustOn(x, floorY, z, 0, 1, 0, 6 * k, 1.5, 0.7, 0.3 * k);
    if (k > 0.4) {
      this.ring(x, floorY + 0.08, z, UP, 0.8, 5.5 * k, 0.26, 0.9, 0.8, 0.65, 0.8);
      this.sparkBurst(x, floorY + 0.05, z, 0, 0.35, 0, 18 * k, 1, 6, 15, 0.018, 0.4, 1, 0.62, 0.28, 4.2, false);
    }
  }

  jump(x: number, floorY: number, z: number): void { this.groundRing(x, floorY, z, 11, 0.6, 5.5, 1.15, 0.65, 0.38); }

  step(x: number, floorY: number, z: number): void {
    this.dustOn(x, floorY, z, 0, 1, 0, 1.6, 0.6, 0.55, 0.22);
  }

  // ───────── 隔壁 ─────────

  /** 解錠の瞬間: 縁の火花と足元の粉塵 */
  barrierUnlock(b: BarrierDef): void {
    const alongX = b.max[0] - b.min[0] > b.max[2] - b.min[2];
    for (let i = 0; i < 12; i++) {
      const t = i / 11, x = alongX ? b.min[0] + (b.max[0] - b.min[0]) * t : (b.min[0] + b.max[0]) / 2, z = alongX ? (b.min[2] + b.max[2]) / 2 : b.min[2] + (b.max[2] - b.min[2]) * t;
      for (let side = -1; side <= 1; side += 2) {
        const nx = alongX ? 0 : side, nz = alongX ? side : 0, half = alongX ? (b.max[2] - b.min[2]) / 2 : (b.max[0] - b.min[0]) / 2;
        this.dustOn(x + nx * half, b.min[1] + 0.05, z + nz * half, nx * 0.5, 0.86, nz * 0.5, 1.4, 1.5, 1.4, 0.36);
      }
    }
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    this.p.lights.flash(cx, b.min[1] + 1, cz, 1, 0.66, 0.25, 120, 26, 0.6);
  }

  /** 上昇中: 両脇のレールから火花、上枠から塵が落ちる */
  barrierMoving(b: BarrierDef, openness: number): void {
    const alongX = b.max[0] - b.min[0] > b.max[2] - b.min[2], bottom = b.min[1] + openness * b.lift;
    const mx = (b.min[0] + b.max[0]) / 2, mz = (b.min[2] + b.max[2]) / 2;
    const side = Math.random() < 0.5 ? 0 : 1, face = Math.random() < 0.5 ? -1 : 1;
    const x = alongX ? (side ? b.max[0] : b.min[0]) : mx + face * ((b.max[0] - b.min[0]) / 2 + 0.05);
    const z = alongX ? mz + face * ((b.max[2] - b.min[2]) / 2 + 0.05) : (side ? b.max[2] : b.min[2]);
    const inward = side ? -1 : 1;
    this.sparkBurst(x, Math.min(b.max[1], bottom + rand(0, 2.5)), z, alongX ? inward * 0.7 : face * 0.7, -0.4, alongX ? face * 0.7 : inward * 0.7, 6, 0.6, 3, 10, 0.02, 0.7, 1, 0.66, 0.28, 4.6, false);
    const t = Math.random();
    const px = alongX ? b.min[0] + (b.max[0] - b.min[0]) * t : x, pz = alongX ? z : b.min[2] + (b.max[2] - b.min[2]) * t;
    const s = this.puff(px, b.max[1], pz, rand(-0.4, 0.4), rand(-3, -1), rand(-0.4, 0.4), 0.25, rand(0.8, 1.3), rand(1.0, 1.7), DUST, 0.9, 0.24);
    s.accel = -1.5; s.drag = 1;
    this.p.puffs.emit(s);
  }
}
