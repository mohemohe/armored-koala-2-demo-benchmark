import { Rng } from '../../core/math';
import type { Samples } from './dsp';
import { drumSounds } from './drums';
import { impactSounds } from './impacts';
import { loopSounds } from './loops';
import { mobilitySounds } from './mobility';
import type { Recipe } from './recipe';
import { signalSounds } from './signals';
import { weaponSounds } from './weapons';
import { worldSounds } from './world';

/** 全素材。先に必要になる順（操作音 → 楽曲 → 戦闘 → 環境）に並べる。 */
const CATALOG = {
  ...signalSounds, ...drumSounds, ...weaponSounds, ...mobilitySounds, ...impactSounds, ...loopSounds, ...worldSounds,
};
export type SoundId = keyof typeof CATALOG;
export type LoopId = keyof typeof loopSounds;
export type DrumId = keyof typeof drumSounds;
export const SOUND_IDS = Object.keys(CATALOG) as SoundId[];
export const VARIANTS = Object.fromEntries(SOUND_IDS.map((id) => [id, CATALOG[id].variants])) as Record<SoundId, number>;

/** 素材1つ分の波形を計算する。乱数は素材ごとに固定し、毎回同じ音にする。 */
export function renderSound(id: SoundId, variant: number): Samples[] {
  const source: Recipe = CATALOG[id];
  return source.render(new Rng(SOUND_IDS.indexOf(id) * 7919 + variant * 104729 + 17), variant);
}
