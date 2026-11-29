import { Vec3, add, clone, dot, len, scale, sub, v3 } from './math';

export interface MachinegunSolution {
  time: number;
  direction: Vec3;
  initialVelocity: Vec3;
  interceptPosition: Vec3;
  aimPoint: Vec3;
  residualMeters: number;
}

function polyEval(coeffs: number[], x: number): number {
  // coeffs are ascending powers.
  let out = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) out = out * x + coeffs[i];
  return out;
}

function polyDerivative(coeffs: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < coeffs.length; i++) out.push(coeffs[i] * i);
  return out.length ? out : [0];
}

function bisectRoot(coeffs: number[], a: number, b: number): number {
  let fa = polyEval(coeffs, a);
  let lo = a;
  let hi = b;
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) * 0.5;
    const fm = polyEval(coeffs, mid);
    if ((fa <= 0 && fm <= 0) || (fa >= 0 && fm >= 0)) {
      lo = mid;
      fa = fm;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

function newtonPolish(coeffs: number[], x: number, lo: number, hi: number): number {
  const d = polyDerivative(coeffs);
  let r = x;
  for (let i = 0; i < 20; i++) {
    const f = polyEval(coeffs, r);
    const df = polyEval(d, r);
    if (Math.abs(df) < 1e-12) break;
    const nr = r - f / df;
    if (!Number.isFinite(nr) || nr < lo || nr > hi) break;
    if (Math.abs(nr - r) < 1e-13) {
      r = nr;
      break;
    }
    r = nr;
  }
  return Math.min(hi, Math.max(lo, r));
}

/**
 * Positive real root isolation for a small real polynomial.  Derivative roots split
 * the interval into monotonic segments; this also retains tangential double roots,
 * which pure sign-change scanning would miss.
 */
export function positivePolynomialRoots(coefficients: number[], maxX: number): number[] {
  let coeffs = coefficients.slice();
  while (coeffs.length > 1 && Math.abs(coeffs[coeffs.length - 1]) < 1e-14) coeffs.pop();
  if (coeffs.length <= 1) return [];

  function rootsInInterval(c: number[], a: number, b: number, depth: number): number[] {
    if (c.length === 2) {
      const root = -c[0] / c[1];
      return root > a && root < b ? [root] : [];
    }
    if (depth > 8) return [];
    const d = polyDerivative(c);
    const inner = rootsInInterval(d, a, b, depth + 1).filter((x) => x > a + 1e-11 && x < b - 1e-11);
    const points = [a, ...inner, b];
    const roots: number[] = [];
    const scaleAt = (x: number) => {
      let scale = 1;
      for (let i = 0; i < c.length; i++) scale += Math.abs(c[i]) * Math.pow(Math.max(1, x), i);
      return scale;
    };
    const addRoot = (x: number) => {
      const px = newtonPolish(c, x, a, b);
      if (!roots.some((r) => Math.abs(r - px) < 1e-8)) roots.push(px);
    };
    for (const p of points) {
      const fp = polyEval(c, p);
      if (Math.abs(fp) <= 1e-9 * scaleAt(p)) addRoot(p);
    }
    for (let i = 0; i < points.length - 1; i++) {
      const x0 = points[i];
      const x1 = points[i + 1];
      if (x1 - x0 < 1e-12) continue;
      const f0 = polyEval(c, x0);
      const f1 = polyEval(c, x1);
      if ((f0 < 0 && f1 > 0) || (f0 > 0 && f1 < 0)) addRoot(bisectRoot(c, x0, x1));
    }
    return roots;
  }

  const raw = rootsInInterval(coeffs, 0, maxX, 0);
  return raw
    .filter((x) => x > 1e-10 && x <= maxX + 1e-9 && Number.isFinite(x))
    .sort((a, b) => a - b)
    .filter((x, i, xs) => i === 0 || Math.abs(x - xs[i - 1]) > 1e-8);
}

export function solveMachinegunBallistics(
  muzzle: Vec3,
  targetPosition: Vec3,
  targetVelocity: Vec3,
  speed = 100,
  gravityY = -18,
  maxTime = 2,
): MachinegunSolution | null {
  const r = sub(targetPosition, muzzle);
  const v = targetVelocity;
  const g = gravityY;
  // Expand |r+v*t-0.5*g*t^2|^2 - s^2*t^2 = 0.  g=(0,gravityY,0).
  const a4 = 0.25 * g * g;
  const a3 = -g * v.y;
  const a2 = dot(v, v) - speed * speed - g * r.y;
  const a1 = 2 * dot(r, v);
  const a0 = dot(r, r);
  if (a0 < 1e-12) {
    return {
      time: 0,
      direction: v3(0, 0, 1),
      initialVelocity: v3(0, 0, speed),
      interceptPosition: clone(targetPosition),
      aimPoint: clone(targetPosition),
      residualMeters: 0,
    };
  }
  const roots = positivePolynomialRoots([a0, a1, a2, a3, a4], maxTime);
  for (const t of roots) {
    if (!(t > 0) || t > maxTime || !Number.isFinite(t)) continue;
    const gravityComp = v3(0, -0.5 * g * t * t, 0);
    const displacement = add(add(r, scale(v, t)), gravityComp);
    const direction = scale(displacement, 1 / (speed * t));
    const dl = len(direction);
    if (!(dl > 0) || !Number.isFinite(dl)) continue;
    const unit = scale(direction, 1 / dl);
    const initialVelocity = scale(unit, speed);
    const bulletAtT = add(add(muzzle, scale(initialVelocity, t)), v3(0, 0.5 * g * t * t, 0));
    const intercept = add(targetPosition, scale(v, t));
    const residual = len(sub(bulletAtT, intercept));
    if (residual <= 0.01 && Math.abs(len(initialVelocity) - speed) <= 0.001) {
      return {
        time: t,
        direction: unit,
        initialVelocity,
        interceptPosition: intercept,
        aimPoint: add(muzzle, scale(initialVelocity, t)),
        residualMeters: residual,
      };
    }
  }
  return null;
}

export function solveLeadQuadratic(
  muzzle: Vec3,
  targetPosition: Vec3,
  targetVelocity: Vec3,
  projectileSpeed: number,
  maxTime: number,
): number | null {
  const r = sub(targetPosition, muzzle);
  const v = targetVelocity;
  const a = dot(v, v) - projectileSpeed * projectileSpeed;
  const b = 2 * dot(r, v);
  const c = dot(r, r);
  if (c <= 1e-12) return 0;
  const candidates: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) candidates.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= -1e-9) {
      const q = Math.sqrt(Math.max(0, disc));
      candidates.push((-b - q) / (2 * a), (-b + q) / (2 * a));
    }
  }
  const valid = candidates.filter((t) => Number.isFinite(t) && t > 1e-9 && t <= maxTime).sort((x, y) => x - y);
  return valid.length ? valid[0] : null;
}

export function missileAimDirection(
  muzzle: Vec3,
  targetPosition: Vec3,
  targetVelocity: Vec3,
  projectileSpeed: number,
  maxTime: number,
): { direction: Vec3; time: number | null; intercept: Vec3 | null; aimPoint: Vec3 } {
  const t = solveLeadQuadratic(muzzle, targetPosition, targetVelocity, projectileSpeed, maxTime);
  if (t !== null) {
    const intercept = add(targetPosition, scale(targetVelocity, t));
    const delta = sub(intercept, muzzle);
    const l = len(delta);
    if (l > 1e-12) return { direction: scale(delta, 1 / l), time: t, intercept, aimPoint: intercept };
  }
  const direct = sub(targetPosition, muzzle);
  const l = len(direct);
  return {
    direction: l > 1e-12 ? scale(direct, 1 / l) : v3(0, 0, 1),
    time: null,
    intercept: null,
    aimPoint: clone(targetPosition),
  };
}
