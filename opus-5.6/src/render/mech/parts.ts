/** 機体の全部品の形状一式。詳細度ごとに作り、長い処理を小分けにして進められる。 */
import type * as THREE from 'three';
import type { LegsId } from '../../core/types';
import { buildEar, buildHead } from './head';
import { OcclusionField, mirrorGeometry, withDetail, type Detail, type Geo, type P3 } from './kit';
import {
  buildFootBiped, buildFootQuad, buildForearm, buildGripHand, buildMetaBiped, buildOpenHand, buildShinBiped, buildShinQuad, buildThighBiped, buildThighQuad,
  buildUpperArm,
} from './limbs';
import { SHOULDER, buildMainNozzle, buildPauldron, buildPelvisBiped, buildPelvisQuad, buildSidePod, buildTorso } from './torso';
import { buildBeamRifle, buildMachinegun, buildMissileLauncher } from './weapons';

/** 胴体の旋回・傾きの中心 */
export const WAIST: P3 = [0, 2.1, 0];

/** 右側の形状を作り、R / L / 両側のどれに使うか */
interface PartDef { build: () => Geo; pivot?: P3; side?: 'left' | 'both' }
const PARTS = {
  torso: { build: buildTorso, pivot: WAIST },
  head: { build: buildHead },
  ear: { build: buildEar, side: 'both' },
  pauldronR: { build: () => buildPauldron(1), pivot: SHOULDER },
  pauldronL: { build: () => buildPauldron(-1), pivot: SHOULDER, side: 'left' },
  nozzle: { build: buildMainNozzle, side: 'both' },
  pod: { build: buildSidePod, side: 'both' },
  upper: { build: buildUpperArm, side: 'both' },
  foreR: { build: () => buildForearm(false) },
  foreL: { build: () => buildForearm(true), side: 'left' },
  handR: { build: buildGripHand },
  handL: { build: buildOpenHand, side: 'left' },
  machinegun: { build: buildMachinegun },
  beam: { build: buildBeamRifle },
  missile: { build: buildMissileLauncher },
  pelvisB: { build: buildPelvisBiped, pivot: WAIST },
  thighB: { build: buildThighBiped, side: 'both' },
  shinB: { build: buildShinBiped, side: 'both' },
  metaB: { build: buildMetaBiped, side: 'both' },
  footB: { build: buildFootBiped, side: 'both' },
  pelvisQ: { build: buildPelvisQuad, pivot: WAIST },
  thighQ: { build: buildThighQuad },
  shinQ: { build: buildShinQuad },
  footQ: { build: buildFootQuad },
} satisfies Record<string, PartDef>;

type Name = keyof typeof PARTS;
/** 描画部品の名前。両側に使う部品は末尾に R / L が付く */
export type PartKey = Name | `${Name}${'R' | 'L'}`;
export type PartSet = Map<PartKey, THREE.BufferGeometry>;
/** 遮蔽を焼き込む時の並び。同じ形状を複数置くときは最初の1つだけを焼く */
export interface Placement { key: PartKey; matrix: THREE.Matrix4; bake: boolean }
export interface BakePose { legs: LegsId; parts: Placement[] }

const GUNS: PartKey[] = ['machinegun', 'beam', 'missile'];

/** 形状一式を作る。yield ごとに中断でき、値として完成した一式を返す */
export function* buildParts(detail: Detail, poses: readonly BakePose[], identity: THREE.Matrix4): Generator<void, PartSet> {
  const set: PartSet = new Map();
  for (const [name, def] of Object.entries(PARTS) as [Name, PartDef][]) {
    const g = withDetail(detail, () => def.build().build(def.pivot));
    if (def.side === 'left') set.set(name, mirrorGeometry(g));
    else if (def.side === 'both') { set.set(`${name}R`, g); set.set(`${name}L`, mirrorGeometry(g)); } else set.set(name, g);
    yield;
  }
  for (const { parts } of poses) {
    const all = parts.map((p) => ({ geometry: set.get(p.key)!, matrix: p.matrix, bake: p.bake })), field = new OcclusionField(all);
    yield;
    for (const p of all) if (p.bake) { field.bake(p); yield; }
  }
  for (const k of GUNS) { const p = { geometry: set.get(k)!, matrix: identity }; new OcclusionField([p], 0.35).bake(p); yield; }
  return set;
}
