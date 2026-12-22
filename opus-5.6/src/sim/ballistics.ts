import { GUN_LENGTH, WEAPONS } from '../config/params';
import type { SolutionStatus, V3, Weapon } from '../core/types';
import { addScaled, len, normalize, sub } from '../core/math';

/**
 * 射撃解。照準・弾体・HUD・診断APIの全てがこの結果を共有する。
 * マシンガン: |r + v t - g t^2/2|^2 = s^2 t^2 の最小正根（0 < t <= 2）
 * ミサイル  : |r + v t|^2 = s^2 t^2 の最小正根（0 < t <= 4）
 * ビーム    : t = 0
 */
export interface Intercept { t: number; dir: V3; residual: number }

const polyEval = (c: readonly number[], x: number): number => {
  let y = 0;
  for (let i = c.length - 1; i >= 0; i--) y = y * x + c[i];
  return y;
};
/** 評価誤差の尺度 Σ|c_i| x^i */
const polyScale = (c: readonly number[], x: number): number => {
  let y = 0;
  for (let i = c.length - 1; i >= 0; i--) y = y * x + Math.abs(c[i]);
  return y;
};
const ROOT_TOL = 1e-12;

/**
 * [lo, hi] 内の実根を昇順で全て返す（係数は昇冪）。
 * 導関数の根で単調区間へ分割してから二分法で求めるため、符号が変わらない重根（極値での接触）と
 * 区間端の根も取りこぼさない。
 */
export function realRoots(coeffs: readonly number[], lo: number, hi: number): number[] {
  const c = coeffs.slice();
  const mag = Math.max(...c.map(Math.abs), 0);
  if (!(mag > 0) || !Number.isFinite(mag)) return [];
  while (c.length > 1 && Math.abs(c[c.length - 1]) * Math.max(1, hi) ** (c.length - 1) <= mag * 1e-15) c.pop();
  if (c.length <= 1) return [];
  if (c.length === 2) {
    const x = -c[0] / c[1];
    const pad = 1e-12 * Math.max(1, Math.abs(hi));
    return x >= lo - pad && x <= hi + pad ? [Math.min(hi, Math.max(lo, x))] : [];
  }
  const deriv = c.slice(1).map((v, i) => v * (i + 1));
  const knots = [lo, ...realRoots(deriv, lo, hi).filter((x) => x > lo && x < hi), hi];
  const out: number[] = [];
  const push = (x: number): void => { if (!out.length || Math.abs(out[out.length - 1] - x) > 1e-10 * Math.max(1, Math.abs(x))) out.push(x); };
  for (let i = 0; i < knots.length; i++) {
    const a = knots[i], fa = polyEval(c, a);
    if (Math.abs(fa) <= ROOT_TOL * polyScale(c, Math.abs(a))) push(a);
    if (i === knots.length - 1) break;
    const b = knots[i + 1], fb = polyEval(c, b);
    if (fa === 0 || fb === 0 || fa > 0 === fb > 0) continue;
    let x0 = a, x1 = b;
    for (let k = 0; k < 200; k++) {
      const m = 0.5 * (x0 + x1);
      if (m === x0 || m === x1) break;
      const fm = polyEval(c, m);
      if (fm === 0) { x0 = x1 = m; break; }
      if (fm > 0 === fa > 0) x0 = m; else x1 = m;
    }
    push(0.5 * (x0 + x1));
  }
  return out;
}

/**
 * 重力 g（下向き、g>=0）を受ける初速 s の弾が、等速の対象へ届く最小正の時刻と射出方向。
 * barrel > 0 のとき r は銃の回転軸から対象への相対位置で、銃口は射出方向へ barrel だけ先にある。
 * 弾は軸から d*(barrel + s t) の位置を通るので |r + v t - g t^2/2| = barrel + s t を直接解けば、
 * 銃口と射出方向が互いに依存する構造でも反復なしで両者が一致する。
 */
export function solveIntercept(r: V3, v: V3, s: number, g: number, tMax: number, barrel = 0): Intercept | null {
  const c0 = r.x * r.x + r.y * r.y + r.z * r.z - barrel * barrel;
  if (!(c0 > 1e-12) || !Number.isFinite(c0)) return null;
  const a = 0.5 * g; // -g t^2/2 を移項した上向きの項
  const c = [
    c0,
    2 * (r.x * v.x + r.y * v.y + r.z * v.z) - 2 * barrel * s,
    v.x * v.x + v.y * v.y + v.z * v.z + 2 * a * r.y - s * s,
    2 * a * v.y,
    a * a,
  ];
  for (const t of realRoots(c, 0, tMax)) {
    if (!(t > 0)) continue;
    const w = { x: r.x + v.x * t, y: r.y + v.y * t + a * t * t, z: r.z + v.z * t };
    const l = len(w);
    const residual = Math.abs(l - barrel - s * t);
    if (!(l > 0) || !(residual <= 1e-3)) continue;
    return { t, dir: { x: w.x / l, y: w.y / l, z: w.z / l }, residual };
  }
  return null;
}

export interface AimSolution {
  status: Exclude<SolutionStatus, 'inactive'>;
  muzzle: V3;
  dir: V3;
  t: number | null;
  intercept: V3 | null;
  aimPoint: V3;
  residual: number | null;
}

/** 銃の回転軸 pivot と対象の現在位置・速度から、最終的な銃口位置と射出方向を求める。 */
export function solveAim(weapon: Weapon, pivot: V3, p: V3, v: V3): AimSolution {
  const r = sub(p, pivot);
  const direct = normalize(r);
  // 銃身の長さ以内に対象中心がある場合は直接照準（命中は銃身区間の衝突で処理）
  const spec = weapon === 'beam' ? null : WEAPONS[weapon];
  const hit = spec ? solveIntercept(r, v, spec.speed, spec.gravity, spec.life, GUN_LENGTH) : null;
  if (!hit) {
    const muzzle = addScaled(pivot, direct, GUN_LENGTH);
    if (!spec) return { status: 'solved', muzzle, dir: direct, t: 0, intercept: { ...p }, aimPoint: { ...p }, residual: 0 };
    return { status: 'no_solution', muzzle, dir: direct, t: null, intercept: null, aimPoint: { ...p }, residual: null };
  }
  const intercept = addScaled(p, v, hit.t);
  return {
    status: 'solved', muzzle: addScaled(pivot, hit.dir, GUN_LENGTH), dir: hit.dir, t: hit.t, intercept,
    aimPoint: { x: intercept.x, y: intercept.y + 0.5 * spec!.gravity * hit.t * hit.t, z: intercept.z }, residual: hit.residual,
  };
}
