/**
 * 歩容。接地中の足はワールド座標に固定し（滑らない）、遊脚だけを次の着地点へ運ぶ。
 * 座標は全てワールド。空中・滑走中は body 側が与える姿勢目標へ追従する。
 */
import * as THREE from 'three';

export interface GaitSpec {
  /** 腰座標系での足の基準位置（x, z） */
  homes: readonly { x: number; z: number }[];
  /** 歩行位相のずれ 0..1 */
  offsets: readonly number[];
  /** 接地中に体が進む最大距離 */
  stance: number;
  /** 最高速での接地率 */
  duty: number;
  /** 遊脚の持ち上げ高さ */
  lift: number;
  /** その場で踏み直すときに同時に動かせる足の数 */
  concurrent: number;
}

export class Foot {
  /** 接地点（ワールド） */
  readonly pos = new THREE.Vector3();
  readonly from = new THREE.Vector3();
  /** 遊脚の進行 0..1。-1 は接地 */
  swing = -1;
  duration = 0.3;
  yaw = 0;
  fromYaw = 0;
  /** つま先下がりを正とする足の傾き */
  pitch = 0;
  phase = 0;
}

export interface GaitInput {
  dt: number;
  /** 足元中心（ワールド） */
  x: number; y: number; z: number;
  vx: number; vz: number;
  /** 進行方向に沿った接地面の勾配 */
  slope: number;
  /** 腰の向き */
  yaw: number;
  /** その場足踏みの強さ（格納庫の動作試験） */
  march: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Gait {
  readonly feet: Foot[];
  phase = 0;
  /** このフレームで接地した足の数（沈み込み演出用） */
  landed = 0;

  constructor(readonly spec: GaitSpec) { this.feet = spec.homes.map(() => new Foot()); }

  private homeX(i: number, yaw: number): number { const h = this.spec.homes[i]; return h.x * Math.cos(yaw) + h.z * Math.sin(yaw); }
  private homeZ(i: number, yaw: number): number { const h = this.spec.homes[i]; return -h.x * Math.sin(yaw) + h.z * Math.cos(yaw); }

  /** 全ての足を基準位置へ置き直す */
  reset(x: number, y: number, z: number, yaw: number): void {
    this.feet.forEach((f, i) => {
      f.pos.set(x + this.homeX(i, yaw), y, z + this.homeZ(i, yaw));
      f.swing = -1; f.yaw = yaw; f.pitch = 0; f.phase = this.spec.offsets[i];
    });
    this.phase = 0; this.landed = 0;
  }

  private lift(f: Foot, duration: number): void {
    f.from.copy(f.pos); f.fromYaw = f.yaw; f.swing = 0; f.duration = duration;
  }

  /** 接地歩行 */
  walk(g: GaitInput): void {
    const { spec, feet } = this, speed = Math.hypot(g.vx, g.vz);
    this.landed = 0;
        const moving = speed > 0.6;
    const pace = Math.min(1, speed / 9);
    const duty = 0.62 + (spec.duty - 0.62) * pace;
    const cycle = moving ? Math.min(0.95, Math.max(0.3, spec.stance * (0.45 + 0.55 * pace) / (speed * duty))) : 0.95;
    const stepping = moving || g.march > 0.05;
    if (stepping) this.phase = (this.phase + g.dt / cycle) % 1;
    let airborne = 0;
    for (const f of feet) if (f.swing >= 0) airborne++;

    feet.forEach((f, i) => {
      const hx = this.homeX(i, g.yaw), hz = this.homeZ(i, g.yaw);
      const errX = g.x + hx - f.pos.x, errZ = g.z + hz - f.pos.z, err = Math.hypot(errX, errZ);
      f.phase = (this.phase + spec.offsets[i]) % 1;
      if (f.swing < 0) {
        // 遊脚の時間帯に入ったら離地し、位相がちょうど一巡したときに着地させる（足同士の位相は常に保たれる）
        const left = 1 - f.phase, due = stepping && f.phase >= duty && left > 0.18;
        const twist = Math.abs(Math.atan2(Math.sin(g.yaw - f.yaw), Math.cos(g.yaw - f.yaw)));
        if (due) { this.lift(f, left * cycle); airborne++; }
        else if (moving && err > spec.stance * 0.75) { this.lift(f, Math.min(0.22, left * cycle)); airborne++; }
        else if (!stepping && (err > 0.2 || twist > 0.45) && airborne < spec.concurrent) { this.lift(f, 0.26); airborne++; }
      }
      if (f.swing >= 0) {
        f.swing = Math.min(1, f.swing + g.dt / f.duration);
        const s = f.swing, rest = (1 - s) * f.duration, lead = moving ? rest + (duty * cycle) / 2 : 0;
        const tx = g.x + hx + g.vx * lead, tz = g.z + hz + g.vz * lead, ty = g.y + g.slope * speed * lead;
        const e = smooth(s), arc = Math.sin(Math.PI * Math.min(1, s * 1.04));
        const h = spec.lift * (moving ? 0.55 + 0.45 * pace : Math.max(0.45, g.march));
        f.pos.set(f.from.x + (tx - f.from.x) * e, f.from.y + (ty - f.from.y) * e + arc * h, f.from.z + (tz - f.from.z) * e);
        f.yaw = f.fromYaw + Math.atan2(Math.sin(g.yaw - f.fromYaw), Math.cos(g.yaw - f.fromYaw)) * e;
        f.pitch = moving ? (0.75 * Math.sin(Math.PI * Math.min(1, s * 1.5)) - 0.3 * smooth(Math.max(0, s * 2 - 1))) * (0.3 + 0.7 * pace) * (s < 1 ? 1 : 0) : 0.3 * arc;
        if (s >= 1) { f.swing = -1; f.pitch = 0; f.pos.y = ty; this.landed++; }
      } else {
        // 後ろへ残った足は踵から離れる
        const behind = (errX * g.vx + errZ * g.vz) / (speed || 1);
        f.pitch = moving ? 0.55 * smooth(Math.min(1, Math.max(0, behind - 0.15) / (spec.stance * 0.5))) : f.pitch * Math.exp(-g.dt * 12);
        // 段差や斜面で体が沈んだとき、足を床より下へ残さない
        f.pos.y += (Math.max(f.pos.y, g.y - 0.25) - f.pos.y) * Math.min(1, g.dt * 20);
      }
    });
  }

  /** 姿勢目標（ワールド）への追従。滑走・空中で使う */
  follow(i: number, x: number, y: number, z: number, yaw: number, pitch: number, rate: number, dt: number, carryX: number, carryY: number, carryZ: number): void {
    const f = this.feet[i], k = 1 - Math.exp(-rate * dt);
    // 体の移動分は先に運び、体に対する相対位置だけを滑らかに寄せる
    f.pos.x += carryX; f.pos.y += carryY; f.pos.z += carryZ;
    f.pos.x += (x - f.pos.x) * k; f.pos.y += (y - f.pos.y) * k; f.pos.z += (z - f.pos.z) * k;
    f.yaw += Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw)) * k;
    f.pitch += (pitch - f.pitch) * k;
    f.swing = -1;
  }
}
