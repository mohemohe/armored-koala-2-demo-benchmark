import type { BarrierDef, SectorDef, StageDef, Vec3Tuple } from '../core/types';
import { SectorBuilder } from './builder';
import { BARRIERS, INNER_OPENINGS, PORTALS, SECTORS, type OpeningPlan, type Room } from './layout';
import { BRANCHES, LOOPS } from './routes';
import { buildS01, buildS02, buildS03, buildS04 } from './sectors/s01-s04';
import { buildS05, buildS06, buildS07, buildS08 } from './sectors/s05-s08';
import { buildS09, buildS10, buildS11, buildS12 } from './sectors/s09-s12';
import { buildS13, buildS14, buildS15, buildS16 } from './sectors/s13-s16';

const BUILD: [string, (s: SectorBuilder) => void][] = [
  ['S01', buildS01], ['S02', buildS02], ['S03', buildS03], ['S04', buildS04], ['S05', buildS05], ['S06', buildS06], ['S07', buildS07], ['S08', buildS08],
  ['S09', buildS09], ['S10', buildS10], ['S11', buildS11], ['S12', buildS12], ['S13', buildS13], ['S14', buildS14], ['S15', buildS15], ['S16', buildS16],
];

/** 隔壁の板厚 */
const BARRIER_THICKNESS = 2;

const minOf = (r: Room): Vec3Tuple => [r.x[0], r.y[0], r.z[0]];
const maxOf = (r: Room): Vec3Tuple => [r.x[1], r.y[1], r.z[1]];

/** 区画の境界 = 各部屋の内法 + 床下の凹部 + その区画が受け持つ開口（壁厚部分） */
function sectorBounds(id: string): SectorDef['bounds'] {
  const plan = SECTORS.find((s) => s.id === id)!;
  const doors = [...PORTALS, ...INNER_OPENINGS.filter((o) => o.id !== 'I15')].filter((o) => o.a === id);
  return [...plan.rooms, ...(plan.pits ?? []), ...doors].map((r) => ({ min: minOf(r), max: maxOf(r) }));
}

function barrierOf(b: (typeof BARRIERS)[number]): BarrierDef {
  const o: OpeningPlan = [...PORTALS, ...INNER_OPENINGS].find((p) => p.id === b.opening)!;
  const min = minOf(o), max = maxOf(o), k = o.axis === 'x' ? 0 : 2, c = (min[k] + max[k]) / 2;
  min[k] = c - BARRIER_THICKNESS / 2; max[k] = c + BARRIER_THICKNESS / 2;
  return { id: b.id, name: b.name, min, max, lift: o.y[1] - o.y[0], controlId: b.controlId, sector: o.a };
}

/** 廃工場ステージを組み立てる。副作用はなく、常に同じ結果を返す。 */
export function buildStage(): StageDef {
  const barriers = BARRIERS.map(barrierOf);
  const stage: StageDef = {
    name: '第七コアラ重工 廃工場',
    sectors: SECTORS.map(({ rooms: _rooms, pits: _pits, ...s }) => ({ ...s, bounds: sectorBounds(s.id) })),
    solids: [], enemies: [], lights: [], decor: [], guide: [], climbs: [],
    portals: PORTALS.map((p) => ({ id: p.id, a: p.a, b: p.b, min: minOf(p), max: maxOf(p), ...(p.barrierId ? { barrierId: p.barrierId } : {}) })),
    barriers: barriers.filter((b) => b.controlId !== null),
    finalGate: barriers.find((b) => b.controlId === null)!,
    exitZone: { min: [71, 0, 216], max: [89, 13, 236] },
    start: { pos: [9, 0.3, 38], yaw: 0 },
    branches: BRANCHES,
    loops: LOOPS,
  };
  for (const [id, build] of BUILD) build(new SectorBuilder(stage, id));
  return stage;
}
