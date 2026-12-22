import type { Rng } from '../../core/math';
import type { Samples } from './dsp';

/** 1つの効果音の作り方。variants 個の微妙に異なる波形を用意し、繰り返し感を避ける。 */
export interface Recipe {
  variants: number;
  render(rng: Rng, variant: number): Samples[];
}
export const recipe = (variants: number, render: Recipe['render']): Recipe => ({ variants, render });
