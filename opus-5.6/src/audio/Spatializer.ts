import { clamp } from '../core/math';
import type { BarrierState, SimView, StageDef, V3, ViewPose } from '../core/types';
import { CollisionWorld, type Solid } from '../sim/collision';

export interface Placement { gain: number; pan: number; cutoff: number; wet: number; distance: number }

const SILENT: Placement = { gain: 0, pan: 0, cutoff: 400, wet: 0, distance: Infinity };
const AUDIBLE_RANGE = 170;

/** カメラを耳として、距離・方向・遮蔽から音量と定位、こもり具合を決める */
export class Spatializer {
  private stage: StageDef | null = null;
  private world = new CollisionWorld();
  private barriers = new Map<string, Solid>();
  private ear: V3 = { x: 0, y: 0, z: 0 };
  private rightX = 1;
  private rightZ = 0;

  listen(sim: SimView, pose: ViewPose): void {
    if (this.stage !== sim.stage) this.build(sim.stage);
    for (const b of sim.barriers) this.syncBarrier(b);
    this.syncBarrier(sim.finalGate);
    this.ear = pose.pos;
    this.rightX = Math.cos(pose.yaw);
    this.rightZ = -Math.sin(pose.yaw);
  }

  /** 位置 pos の音の聞こえ方。ref(m) までは減衰しない */
  place(pos: V3, ref: number): Placement {
    const dx = pos.x - this.ear.x, dy = pos.y - this.ear.y, dz = pos.z - this.ear.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance > AUDIBLE_RANGE) return SILENT;
    const beyond = Math.max(0, distance - ref), flat = Math.hypot(dx, dz);
    let gain = (ref / (ref + beyond)) * (1 - (distance / AUDIBLE_RANGE) ** 3);
    let cutoff = 18000 * Math.exp(-beyond / 48) + 900;
    // 至近では左右に振り切らない
    const side = flat > 0.01 ? (dx * this.rightX + dz * this.rightZ) / flat : 0;
    const pan = side * 0.85 * clamp(flat / 8, 0, 1);
    const ahead = flat > 0.01 ? (dx * this.rightZ - dz * this.rightX) / flat : 1;
    if (ahead < 0) cutoff *= 1 + 0.35 * ahead;
    const wall = this.wallThickness(pos, dx, dy, dz, distance);
    if (wall > 0) {
      gain *= wall > 6 ? 0.28 : 0.45;
      cutoff = Math.min(cutoff, wall > 6 ? 520 : 1100);
    }
    return { gain, pan, cutoff, wet: 1 + Math.min(1.5, beyond / 40) + (wall > 0 ? 0.6 : 0), distance };
  }

  /** 足元の支持物の見た目。足音の材質に使う */
  surfaceBelow(feet: V3): Solid['look'] | null {
    return this.world.raycast(feet.x, feet.y + 0.6, feet.z, 0, -1, 0, 2)?.solid.look ?? null;
  }

  /** 耳と音源の間を塞ぐ物の厚み。両側から測った最初の面の間隔で近似する */
  private wallThickness(pos: V3, dx: number, dy: number, dz: number, distance: number): number {
    if (distance < 1) return 0;
    const ux = dx / distance, uy = dy / distance, uz = dz / distance;
    // 着弾点など、表面上の音源が自身の面に遮られないよう少し手前で測る
    const reach = distance - 0.6;
    const near = this.world.raycast(this.ear.x, this.ear.y, this.ear.z, ux, uy, uz, reach);
    if (!near) return 0;
    const sx = pos.x - ux * 0.6, sy = pos.y - uy * 0.6, sz = pos.z - uz * 0.6;
    const far = this.world.raycast(sx, sy, sz, -ux, -uy, -uz, reach);
    return far ? Math.max(0.1, reach - near.t - far.t) : 0;
  }

  /** 開いた隔壁は音も通す */
  private syncBarrier(b: BarrierState): void {
    const solid = this.barriers.get(b.id);
    if (solid) solid.enabled = b.openness < 0.35;
  }

  private build(stage: StageDef): void {
    this.stage = stage;
    this.world = new CollisionWorld(stage.solids);
    this.barriers = new Map([...stage.barriers, stage.finalGate].map((b) => [b.id, this.world.add({ shape: 'box', min: b.min, max: b.max, look: 'barrier', sector: b.sector })]));
  }
}
