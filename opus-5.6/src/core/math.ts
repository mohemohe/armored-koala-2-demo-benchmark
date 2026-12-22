import type { V3, Vec3Tuple } from './types';

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const clone = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const copy = (out: V3, a: V3): V3 => { out.x = a.x; out.y = a.y; out.z = a.z; return out; };
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const addScaled = (a: V3, b: V3, s: number): V3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len = (a: V3): number => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const normalize = (a: V3, fallback: V3 = { x: 0, y: 0, z: -1 }): V3 => {
  const l = len(a);
  return l > 1e-12 ? { x: a.x / l, y: a.y / l, z: a.z / l } : clone(fallback);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpV = (a: V3, b: V3, t: number): V3 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const tuple = (a: V3): Vec3Tuple => [a.x, a.y, a.z];
export const fromTuple = (a: readonly [number, number, number]): V3 => ({ x: a[0], y: a[1], z: a[2] });
export const DEG = Math.PI / 180;
/** (-π, π] へ正規化した角度差 b - a */
export const angleDelta = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
};

/** ヨー・ピッチから前方ベクトル（yaw=0 → -Z、pitch 上が正） */
export const forwardFrom = (yaw: number, pitch: number): V3 => {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
};
export const rightFrom = (yaw: number): V3 => ({ x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) });
export const yawOf = (d: { x: number; z: number }): number => Math.atan2(-d.x, -d.z);
export const pitchOf = (d: V3): number => Math.asin(clamp(d.y / (len(d) || 1), -1, 1));

/** シード付き乱数 (mulberry32) */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  sign(): 1 | -1 { return this.next() < 0.5 ? -1 : 1; }
}

/**
 * ワールド座標を画面のCSSピクセル（中央原点、右+、上+）へ投影。
 * 前方距離 depth <= 0 は背後。ロック判定とHUDマーカーの両方がこの関数を使う。
 */
export function projectToScreen(
  pose: { pos: V3; yaw: number; pitch: number; fovYDeg: number }, p: V3, width: number, height: number,
): { x: number; y: number; depth: number } {
  const dx = p.x - pose.pos.x, dy = p.y - pose.pos.y, dz = p.z - pose.pos.z;
  const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch);
  // カメラ基底: right=(cy,0,-sy), fwd=(-sy*cp, sp, -cy*cp), up=(sy*sp, cp, cy*sp)
  const x = dx * cy - dz * sy;
  const depth = -dx * sy * cp + dy * sp - dz * cy * cp;
  const y = dx * sy * sp + dy * cp + dz * cy * sp;
  const f = (height / 2) / Math.tan((pose.fovYDeg * DEG) / 2);
  const d = Math.abs(depth) < 1e-6 ? 1e-6 : depth;
  return { x: (x / d) * f, y: (y / d) * f, depth };
}
