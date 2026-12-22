/** 区画の主題ごとの配色と材質。同じ look でも区画が変われば印象が変わるようにする。 */
import type { SectorTheme } from '../../core/types';
import type { Surface } from './mesh';

export interface Theme {
  floor: Surface;
  /** look=wall の面 */
  wall: Surface;
  /** look=wallPanel の面 */
  panel: Surface;
  ceiling: Surface;
  /** 構造鋼材（柱・梁・枠） */
  steel: Surface;
  /** 腰帯や設備の差し色 */
  accent: number;
  /** 設備の塗装色の候補 */
  machines: readonly number[];
}

const steel = (tint: number): Surface => ({ layer: 'paint', tint });
const T = (floor: Surface, wall: Surface, panel: Surface, ceiling: number, beam: number, accent: number, machines: readonly number[]): Theme =>
  ({ floor, wall, panel, ceiling: { layer: 'ceilingDeck', tint: ceiling }, steel: steel(beam), accent, machines });

const CONCRETE: Surface = { layer: 'concreteFloor', wet: 0.5 };
const ASPHALT: Surface = { layer: 'asphalt', wet: 0.78 };
const WALL: Surface = { layer: 'concreteWall' };
const LINING: Surface = { layer: 'lining' };

export const THEMES: Record<SectorTheme, Theme> = {
  dock: T(CONCRETE, WALL, { layer: 'corrugated', tint: 0x7d9690 }, 0x8a9794, 0x5b7470, 0xd9982f, [0x6f8f88, 0xc08a35, 0x8b9197]),
  yard: T(ASPHALT, WALL, { layer: 'corrugated', tint: 0x8a9a8e }, 0x8a9490, 0x6a5a4c, 0xc9682f, [0x9a5b3c, 0x5f7f86, 0xa98d4c]),
  mill: T({ layer: 'concreteFloor', wet: 0.4, tint: 0xffffff }, { layer: 'concreteWall' }, { layer: 'corrugated', tint: 0xa08066 }, 0x8f847c, 0x7a4638, 0xd0562c, [0x5d7a72, 0x8c5240, 0x7d8386]),
  shaft: T(CONCRETE, { layer: 'concreteRough' }, { layer: 'panel', tint: 0x8c979a }, 0x868e90, 0xa07c2e, 0xe0a72e, [0x8b9197, 0xb58a35]),
  assembly: T({ layer: 'concreteFloor', wet: 0.36 }, WALL, { layer: 'panel', tint: 0xa7b6b2 }, 0x9aa5a6, 0x4f6f7c, 0xe2b13a, [0xc7a03c, 0x5f8794, 0xb8bdb8]),
  inspection: T({ layer: 'tile', wet: 0.3, uvScale: 2, tint: 0xa8b4b0 }, { layer: 'tile', tint: 0xcfd9d2 }, { layer: 'panel', tint: 0xb9c6c2 }, 0xa4afae, 0x7d918f, 0x37a896, [0xb9c4c0, 0x6d9a98, 0x8f9aa2]),
  pipes: T({ layer: 'checker', wet: 0.3, tint: 0x9aa09a }, LINING, { layer: 'rust' }, 0x7c7f7a, 0x7a5a42, 0xc87a34, [0x8a6a4c, 0x6b8078, 0x99593c]),
  power: T({ layer: 'concreteFloor', wet: 0.42 }, WALL, { layer: 'panel', tint: 0x8397a5 }, 0x87929a, 0x445c70, 0xf0b429, [0x5b7a90, 0xa9adb0, 0xc49a35]),
  cooling: T({ layer: 'concreteFloor', wet: 0.8 }, { layer: 'lining' }, { layer: 'corrugated', tint: 0x86a5a6 }, 0x84989a, 0x4c7276, 0x3fa7b5, [0x7fa3a4, 0x9bb0ae, 0x4f7f8a]),
  exhaust: T({ layer: 'concreteRough', wet: 0.5 }, { layer: 'firebrick' }, { layer: 'rust' }, 0x786f6a, 0x6c4a3a, 0xd46a2c, [0x7a5240, 0x6f7678]),
  underground: T({ layer: 'concreteFloor', wet: 0.76 }, LINING, { layer: 'concreteRough' }, 0x707a78, 0x6a6048, 0xd98a2b, [0x9a7434, 0x64787a, 0x7f8482]),
  mainhall: T({ layer: 'concreteFloor', wet: 0.46 }, WALL, { layer: 'corrugated', tint: 0x93806f }, 0x8c8580, 0x6e4436, 0xe0572a, [0x8d5140, 0x64777c, 0xb18a42]),
  warehouse: T({ layer: 'concreteFloor', wet: 0.38 }, WALL, { layer: 'corrugated', tint: 0x9aa39a }, 0x98a09c, 0x4d6a86, 0xe07f2a, [0x4d6a86, 0xc5762c, 0xa7aba6]),
  road: T({ layer: 'asphalt', wet: 0.82 }, WALL, { layer: 'corrugated', tint: 0x7f918f }, 0x818b8b, 0x5f6a66, 0xe5a52c, [0x7a8a86, 0xb06a34]),
  gate: T({ layer: 'concreteFloor', wet: 0.56 }, WALL, { layer: 'panel', tint: 0x94a39d }, 0x8f9b98, 0x46655f, 0x2fb8a0, [0x7f9a94, 0xc0943a, 0x8b9197]),
  smelter: T({ layer: 'concreteFloor', wet: 0.3 }, { layer: 'firebrick' }, { layer: 'rust' }, 0x857a74, 0x6e4436, 0xe0572a, [0x8d5140, 0x64777c]),
  corridor: T(CONCRETE, WALL, { layer: 'panel', tint: 0x93a09e }, 0x8a9492, 0x5b7470, 0xd9982f, [0x6f8f88, 0x8b9197]),
  control: T({ layer: 'tile', wet: 0.2, uvScale: 2, tint: 0x9fb0ae }, { layer: 'tile', tint: 0xc6d2cc }, { layer: 'panel', tint: 0xa9b9b6 }, 0x9ba7a6, 0x5f7f86, 0x37a896, [0xa9b9b6, 0x5f8794]),
};
