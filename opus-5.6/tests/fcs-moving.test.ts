import { describe, expect, it } from 'vitest';
import { bench, type Motion } from './fcsBench';

describe('自機の移動中（A05の相対条件）', () => {
  for (const m of ['glide', 'fly', 'quickboost'] as Motion[]) for (const w of ['machinegun', 'beam', 'missile'] as const) {
    it(`${m} / ${w}`, () => {
      const r = bench('A05', w, m);
      expect(r.maxSetupError).toBeLessThan(1e-6);
      expect(r.hits).toBe(20);
      expect(r.maxResidual).toBeLessThanOrEqual(0.01);
    });
  }
});
