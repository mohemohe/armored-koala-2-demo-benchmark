import { describe, expect, it } from 'vitest';
import { bench, CASES } from './fcsBench';
import { QUAD } from './helpers';

describe('ビームとミサイル', () => {
  for (const c of CASES) it(`ビーム ${c.id}`, () => { expect(bench(c.id, 'beam').hits).toBe(20); });
  for (const id of ['A05', 'A06', 'A07']) it(`ミサイル ${id}`, () => {
    const r = bench(id, 'missile');
    expect(r.hits).toBe(20);
    expect(r.maxResidual).toBeLessThanOrEqual(0.01);
  });
  it('4脚・狭範囲FCSでも補正精度は同じ', () => { expect(bench('A09', 'machinegun', 'static', 20, { ...QUAD, fcs: 'narrow' }).hits).toBe(20); });
});
