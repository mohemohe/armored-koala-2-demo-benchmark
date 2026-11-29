export interface Vec3 { x: number; y: number; z: number }
export type Vec3Tuple = [number, number, number];

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z });
export const arr = (a: Vec3): Vec3Tuple => [a.x, a.y, a.z];
export const fromArr = (a: readonly number[]): Vec3 => ({ x: a[0], y: a[1], z: a[2] });
export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const mad = (a: Vec3, b: Vec3, s: number): Vec3 => ({ x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s });
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const lenSq = (a: Vec3): number => dot(a, a);
export const len = (a: Vec3): number => Math.sqrt(lenSq(a));
export const horizontalLen = (a: Vec3): number => Math.hypot(a.x, a.z);
export const normalize = (a: Vec3): Vec3 => {
  const l = len(a);
  if (!(l > 0) || !Number.isFinite(l)) return v3();
  return scale(a, 1 / l);
};
export const normalizeHorizontal = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.z);
  if (!(l > 0) || !Number.isFinite(l)) return v3();
  return { x: a.x / l, y: 0, z: a.z / l };
};
export const distance = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const nearlyZero = (x: number, eps = 1e-9): boolean => Math.abs(x) <= eps;

export function moveVecToward(current: Vec3, target: Vec3, maxDelta: number): Vec3 {
  const d = sub(target, current);
  const l = len(d);
  if (l <= maxDelta || l <= 1e-12) return clone(target);
  return add(current, scale(d, maxDelta / l));
}

export function rotateTowardsDirection(current: Vec3, target: Vec3, maxRadians: number): Vec3 {
  const cl = len(current);
  const tl = len(target);
  if (cl <= 1e-12 || tl <= 1e-12) return clone(current);
  const cn = scale(current, 1 / cl);
  const tn = scale(target, 1 / tl);
  const cosang = clamp(dot(cn, tn), -1, 1);
  const angle = Math.acos(cosang);
  if (angle <= maxRadians || angle <= 1e-10) return scale(tn, cl);
  const axis = cross(cn, tn);
  const al = len(axis);
  if (al <= 1e-10) return clone(current);
  const an = scale(axis, 1 / al);
  const a = maxRadians;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  // Rodrigues rotation of cn around an.
  const term1 = scale(cn, ca);
  const term2 = scale(cross(an, cn), sa);
  const term3 = scale(an, dot(an, cn) * (1 - ca));
  return scale(normalize(add(add(term1, term2), term3)), cl);
}

export function finiteOrZero(x: number): number {
  return Number.isFinite(x) ? x : 0;
}

export function sanitizeVec(a: Vec3): Vec3 {
  return v3(finiteOrZero(a.x), finiteOrZero(a.y), finiteOrZero(a.z));
}
