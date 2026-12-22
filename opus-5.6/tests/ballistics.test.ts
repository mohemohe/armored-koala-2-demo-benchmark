import { describe, expect, it } from 'vitest';
import { realRoots, solveAim, solveIntercept } from '../src/sim/ballistics';

const O = { x: 0, y: 0, z: 0 };
describe('射撃解の境界条件', () => {
  it('符号が変わらない重根と区間端の根を検出する', () => {
    expect(realRoots([1, -2, 1], 0, 2)).toHaveLength(1);           // (t-1)^2
    expect(realRoots([1, -2, 1], 0, 2)[0]).toBeCloseTo(1, 8);
    expect(realRoots([4, -4, 1], 0, 2)[0]).toBeCloseTo(2, 8);      // t=2 で接する
    expect(realRoots([1, 0, -2, 0, 1], 0, 2)[0]).toBeCloseTo(1, 7); // (t^2-1)^2
  });
  it('最小の正の解を選ぶ（高弾道ではなく低弾道）', () => {
    const s = solveIntercept({ x: 0, y: 0, z: 30 }, O, 30, 18, 10)!;
    expect(s.dir.y).toBeLessThan(0.5);
    const c = realRoots([900, 0, -900, 0, 81], 0, 10);
    expect(s.t).toBeCloseTo(c[0], 9);
    expect(c.length).toBe(2);
  });
  it('寿命2秒の境界: ちょうど届く距離は解あり、超えると解なし', () => {
    // 静止・水平: R^2 = s^2 t^2 - 81 t^4, t=2 → R = sqrt(40000-1296)
    const R = Math.sqrt(40000 - 1296);
    expect(solveIntercept({ x: 0, y: 0, z: R }, O, 100, 18, 2)?.t).toBeCloseTo(2, 6);
    expect(solveIntercept({ x: 0, y: 0, z: R + 0.01 }, O, 100, 18, 2)).toBeNull();
  });
  it('解なしは直接照準、数値は常に有限', () => {
    const a = solveAim('machinegun', O, { x: 0, y: 0, z: 118 }, { x: 0, y: 0, z: 60 });
    expect(a.status).toBe('no_solution');
    expect(a.dir.z).toBeCloseTo(1, 9);
    expect(a.t).toBeNull(); expect(a.intercept).toBeNull(); expect(a.residual).toBeNull();
    for (const w of ['machinegun', 'beam', 'missile'] as const) for (const p of [O, { x: 1e-9, y: 0, z: 0 }, { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: 2.0001 }]) {
      const s = solveAim(w, O, p, { x: 8, y: 0, z: 0 });
      for (const v of [s.dir.x, s.dir.y, s.dir.z, s.muzzle.x, s.muzzle.y, s.muzzle.z]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.hypot(s.dir.x, s.dir.y, s.dir.z)).toBeCloseTo(1, 9);
    }
  });
  it('2次項が消える等速ミサイル解（対象が45m/s）', () => {
    const s = solveIntercept({ x: 0, y: 0, z: 60 }, { x: 0, y: 0, z: -45 }, 45, 0, 4)!;
    expect(s.t).toBeCloseTo(60 / 90, 9);
  });
  it('無作為な1万条件で残差0.01m以下かつ銃口と方向が一致する', () => {
    let seed = 7; const r = (a: number, b: number): number => { seed = (seed * 16807) % 2147483647; return a + ((b - a) * seed) / 2147483647; };
    let solved = 0;
    for (let i = 0; i < 10000; i++) {
      const piv = { x: r(-5, 5), y: r(0, 20), z: r(-5, 5) }, a = r(0, 6.283), d = r(4, 120);
      const p = { x: piv.x + Math.cos(a) * d, y: piv.y + r(-20, 20), z: piv.z + Math.sin(a) * d }, v = { x: r(-9, 9), y: r(-4, 4), z: r(-9, 9) };
      const s = solveAim('machinegun', piv, p, v);
      if (s.status !== 'solved') continue;
      solved++;
      // 仕様の式（最終銃口からの相対位置）でも同じ最小正根になる
      const q = solveIntercept({ x: p.x - s.muzzle.x, y: p.y - s.muzzle.y, z: p.z - s.muzzle.z }, v, 100, 18, 2)!;
      expect(Math.abs(q.t - s.t!)).toBeLessThan(1e-7);
      const t = s.t!;
      const e = Math.hypot(s.muzzle.x + s.dir.x * 100 * t - p.x - v.x * t, s.muzzle.y + s.dir.y * 100 * t - 9 * t * t - p.y - v.y * t, s.muzzle.z + s.dir.z * 100 * t - p.z - v.z * t);
      expect(e).toBeLessThan(1e-6);
      expect(Math.hypot(s.muzzle.x - piv.x - 2 * s.dir.x, s.muzzle.y - piv.y - 2 * s.dir.y, s.muzzle.z - piv.z - 2 * s.dir.z)).toBeLessThan(1e-6);
    }
    expect(solved).toBeGreaterThan(9900);
  });
});
