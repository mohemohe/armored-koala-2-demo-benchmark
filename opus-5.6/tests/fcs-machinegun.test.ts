import { describe, expect, it } from 'vitest';
import { bench, CASES } from './fcsBench';

describe('§4.6 マシンガン A01〜A13（通常のロック・射撃・弾体・衝突処理）', () => {
  for (const c of CASES) it(`${c.id}: 20発中20発命中、残差0.01m以下`, () => {
    const r = bench(c.id, 'machinegun');
    expect(r.maxSetupError).toBeLessThan(1e-6);
    expect(r.hits).toBe(20);
    expect(r.maxResidual).toBeLessThanOrEqual(0.01);
    const v = r.v0!;
    expect(Math.abs(Math.hypot(v.x, v.y, v.z) - 100)).toBeLessThan(0.001);
    if (c.id === 'A03') { expect(r.flight).toBeCloseTo(1.004108529, 7); expect(v.y).toBeCloseTo(9.036976765, 5); expect(v.z).toBeCloseTo(99.590828147, 5); }
    if (c.id === 'A05') { expect(r.flight).toBeCloseTo(1.007391236, 7); expect(v.x).toBeCloseTo(8, 5); expect(v.y).toBeCloseTo(9.066521121, 5); expect(v.z).toBeCloseTo(99.266299391, 5); }
    if (c.id === 'A13') expect(r.flight).toBeCloseTo(1.266137996, 7);
  });
});
