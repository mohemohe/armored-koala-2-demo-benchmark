import { AABB, makeBox } from '../core/physics';
import { Vec3, v3 } from '../core/math';

export interface SectorDef {
  id: string;
  name: string;
  kind: string;
  center: Vec3; // center.y is walk floor height
  size: Vec3;   // interior x/y/z size; y is clear height
  min: Vec3;
  max: Vec3;
}

export interface HoleSpec {
  side: 'east' | 'west' | 'north' | 'south';
  at: number;
  width: number;
  y0: number;
  y1: number;
}

export interface BarrierDef {
  id: string;
  label: string;
  controlTurretId: string | null;
  box: AABB;
  axis: 'x' | 'z';
  open: boolean;
}

export interface EnemySpawn {
  id: string;
  kind: 'guard' | 'turret';
  sectorId: string;
  position: Vec3;
  isGateControl: boolean;
  facingYaw?: number;
}

export interface Stage {
  sectors: SectorDef[];
  boxes: AABB[];
  barriers: BarrierDef[];
  finalGate: BarrierDef;
  enemySpawns: EnemySpawn[];
  playerSpawn: Vec3;
  escapeZone: AABB;
  routeWaypoints: Vec3[];
  designNotes: string[];
}

interface RoomSpec {
  id: string;
  name: string;
  kind: string;
  cx: number;
  cz: number;
  floor: number;
  w: number;
  d: number;
  h: number;
  holes: HoleSpec[];
}

const WALL_T = 0.8;

function roomBounds(spec: RoomSpec): SectorDef {
  const min = v3(spec.cx - spec.w / 2, spec.floor, spec.cz - spec.d / 2);
  const max = v3(spec.cx + spec.w / 2, spec.floor + spec.h, spec.cz + spec.d / 2);
  return {
    id: spec.id,
    name: spec.name,
    kind: spec.kind,
    center: v3(spec.cx, spec.floor, spec.cz),
    size: v3(spec.w, spec.h, spec.d),
    min,
    max,
  };
}

function pushBox(boxes: AABB[], id: string, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, kind = 'structure', sectorId?: string): void {
  if (x2 - x1 <= 0.01 || y2 - y1 <= 0.01 || z2 - z1 <= 0.01) return;
  boxes.push(makeBox(id, x1, y1, z1, x2, y2, z2, kind, sectorId));
}

function addWallWithHoles(boxes: AABB[], sector: SectorDef, side: HoleSpec['side'], holes: HoleSpec[]): void {
  const relevant = holes.filter((h) => h.side === side).sort((a, b) => a.at - b.at);
  const vertical0 = sector.min.y;
  const vertical1 = sector.max.y;
  let uMin: number;
  let uMax: number;
  if (side === 'east' || side === 'west') {
    uMin = sector.min.z;
    uMax = sector.max.z;
  } else {
    uMin = sector.min.x;
    uMax = sector.max.x;
  }

  const makeWallBox = (a0: number, a1: number, y0: number, y1: number, suffix: string) => {
    if (side === 'east') pushBox(boxes, `${sector.id}-wall-e-${suffix}`, sector.max.x, y0, a0, sector.max.x + WALL_T, y1, a1, 'wall', sector.id);
    if (side === 'west') pushBox(boxes, `${sector.id}-wall-w-${suffix}`, sector.min.x - WALL_T, y0, a0, sector.min.x, y1, a1, 'wall', sector.id);
    if (side === 'north') pushBox(boxes, `${sector.id}-wall-n-${suffix}`, a0, y0, sector.max.z, a1, y1, sector.max.z + WALL_T, 'wall', sector.id);
    if (side === 'south') pushBox(boxes, `${sector.id}-wall-s-${suffix}`, a0, y0, sector.min.z - WALL_T, a1, y1, sector.min.z, 'wall', sector.id);
  };

  let cursor = uMin;
  let index = 0;
  for (const hole of relevant) {
    const h0 = Math.max(uMin, hole.at - hole.width / 2);
    const h1 = Math.min(uMax, hole.at + hole.width / 2);
    if (h0 > cursor) makeWallBox(cursor, h0, vertical0, vertical1, `s${index}`);
    if (h1 > h0) {
      makeWallBox(h0, h1, vertical0, Math.max(vertical0, hole.y0), `b${index}`);
      makeWallBox(h0, h1, Math.min(vertical1, hole.y1), vertical1, `a${index}`);
    }
    cursor = Math.max(cursor, h1);
    index++;
  }
  if (cursor < uMax) makeWallBox(cursor, uMax, vertical0, vertical1, 'end');
}

function addRoom(boxes: AABB[], spec: RoomSpec): SectorDef {
  const sector = roomBounds(spec);
  // Floor and ceiling slabs deliberately extend over the wall thickness, so wall/floor seams have no gaps.
  pushBox(boxes, `${spec.id}-floor`, sector.min.x - WALL_T, spec.floor - 0.65, sector.min.z - WALL_T, sector.max.x + WALL_T, spec.floor, sector.max.z + WALL_T, 'floor', spec.id);
  pushBox(boxes, `${spec.id}-ceiling`, sector.min.x - WALL_T, spec.floor + spec.h, sector.min.z - WALL_T, sector.max.x + WALL_T, spec.floor + spec.h + 0.65, sector.max.z + WALL_T, 'ceiling', spec.id);
  addWallWithHoles(boxes, sector, 'east', spec.holes);
  addWallWithHoles(boxes, sector, 'west', spec.holes);
  addWallWithHoles(boxes, sector, 'north', spec.holes);
  addWallWithHoles(boxes, sector, 'south', spec.holes);
  return sector;
}

function addCorridorX(boxes: AABB[], id: string, x1: number, x2: number, z: number, width: number, floor: number, height: number, sectorId: string): void {
  const xa = Math.min(x1, x2);
  const xb = Math.max(x1, x2);
  pushBox(boxes, `${id}-floor`, xa, floor - 0.55, z - width / 2, xb, floor, z + width / 2, 'floor', sectorId);
  pushBox(boxes, `${id}-ceiling`, xa, floor + height, z - width / 2, xb, floor + height + 0.55, z + width / 2, 'ceiling', sectorId);
  pushBox(boxes, `${id}-side-s`, xa, floor, z - width / 2 - WALL_T, xb, floor + height, z - width / 2, 'wall', sectorId);
  pushBox(boxes, `${id}-side-n`, xa, floor, z + width / 2, xb, floor + height, z + width / 2 + WALL_T, 'wall', sectorId);
}

function addCorridorZ(boxes: AABB[], id: string, z1: number, z2: number, x: number, width: number, floor: number, height: number, sectorId: string): void {
  const za = Math.min(z1, z2);
  const zb = Math.max(z1, z2);
  pushBox(boxes, `${id}-floor`, x - width / 2, floor - 0.55, za, x + width / 2, floor, zb, 'floor', sectorId);
  pushBox(boxes, `${id}-ceiling`, x - width / 2, floor + height, za, x + width / 2, floor + height + 0.55, zb, 'ceiling', sectorId);
  pushBox(boxes, `${id}-side-w`, x - width / 2 - WALL_T, floor, za, x - width / 2, floor + height, zb, 'wall', sectorId);
  pushBox(boxes, `${id}-side-e`, x + width / 2, floor, za, x + width / 2 + WALL_T, floor + height, zb, 'wall', sectorId);
}

function addObstacle(boxes: AABB[], sector: SectorDef, id: string, cx: number, cz: number, w: number, d: number, h: number, kind = 'machinery', y0?: number): void {
  const base = y0 ?? sector.min.y;
  pushBox(boxes, `${sector.id}-${id}`, cx - w / 2, base, cz - d / 2, cx + w / 2, base + h, cz + d / 2, kind, sector.id);
}

function addPlatform(boxes: AABB[], sector: SectorDef, id: string, cx: number, cz: number, w: number, d: number, y: number): void {
  pushBox(boxes, `${sector.id}-${id}`, cx - w / 2, y - 0.45, cz - d / 2, cx + w / 2, y, cz + d / 2, 'platform', sector.id);
}

function hole(side: HoleSpec['side'], at: number, width: number, y0: number, y1: number): HoleSpec {
  return { side, at, width, y0, y1 };
}

export function createStage(): Stage {
  const specs: RoomSpec[] = [
    { id: 'S01', name: '搬入口格納庫', kind: 'hangar', cx: -180, cz: 0, floor: 0, w: 70, d: 50, h: 14, holes: [hole('east', 5, 8, 0, 5.6)] },
    { id: 'S02', name: '資材ヤード', kind: 'open-yard', cx: -60, cz: 0, floor: 0, w: 85, d: 60, h: 18, holes: [hole('west', 5, 8, 0, 5.6), hole('east', -12, 8, 0, 5.6)] },
    { id: 'S03', name: '圧延棟', kind: 'manufacturing', cx: 60, cz: 0, floor: 0, w: 80, d: 55, h: 18, holes: [hole('west', -12, 8, 0, 5.6), hole('east', 0, 8, 0, 5.6)] },
    { id: 'S04', name: '搬送縦坑', kind: 'vertical-shaft', cx: 180, cz: 0, floor: 0, w: 45, d: 50, h: 24, holes: [hole('west', 0, 8, 0, 5.6), hole('north', 180, 8, 8, 13.8)] },
    { id: 'S05', name: '組立ライン', kind: 'assembly', cx: 180, cz: 130, floor: 8, w: 85, d: 65, h: 22, holes: [hole('south', 180, 8, 8, 13.8), hole('west', 138, 8, 8, 13.8)] },
    { id: 'S06', name: '検査棟', kind: 'inspection', cx: 60, cz: 130, floor: 8, w: 75, d: 60, h: 18, holes: [hole('east', 138, 8, 8, 13.8), hole('west', 122, 8, 8, 13.8)] },
    { id: 'S07', name: '保守用配管区画', kind: 'pipe-gallery', cx: -60, cz: 130, floor: 8, w: 90, d: 45, h: 15, holes: [hole('east', 122, 8, 8, 13.8), hole('west', 130, 8, 8, 13.8)] },
    { id: 'S08', name: '動力棟', kind: 'power-plant', cx: -180, cz: 130, floor: 16, w: 75, d: 65, h: 22, holes: [hole('east', 130, 8, 16, 21.8), hole('north', -180, 8, 16, 21.8)] },
    { id: 'S09', name: '冷却設備', kind: 'cooling', cx: -180, cz: 260, floor: 16, w: 80, d: 70, h: 22, holes: [hole('south', -180, 8, 16, 21.8), hole('east', 250, 8, 16, 21.8)] },
    { id: 'S10', name: '地下搬送区画', kind: 'narrow-conveyor', cx: -60, cz: 260, floor: 16, w: 85, d: 50, h: 16, holes: [hole('west', 250, 8, 16, 21.8), hole('east', 270, 8, 16, 21.8)] },
    { id: 'S11', name: '主製造ホール', kind: 'main-hall', cx: 60, cz: 260, floor: 16, w: 90, d: 70, h: 24, holes: [hole('west', 270, 8, 16, 21.8), hole('east', 260, 8, 16, 21.8)] },
    { id: 'S12', name: '排気縦坑', kind: 'vertical-shaft', cx: 180, cz: 260, floor: 16, w: 45, d: 55, h: 28, holes: [hole('west', 260, 8, 16, 21.8), hole('north', 180, 8, 26, 31.8)] },
    { id: 'S13', name: '出荷倉庫', kind: 'warehouse', cx: 180, cz: 390, floor: 26, w: 80, d: 65, h: 20, holes: [hole('south', 180, 8, 26, 31.8), hole('west', 388, 8, 26, 31.8)] },
    { id: 'S14', name: '外周搬送路', kind: 'perimeter-conveyor', cx: 60, cz: 390, floor: 26, w: 85, d: 55, h: 18, holes: [hole('east', 388, 8, 26, 31.8), hole('west', 400, 8, 26, 31.8)] },
    { id: 'S15', name: '最終制御ホール', kind: 'control-hall', cx: -60, cz: 390, floor: 26, w: 90, d: 60, h: 20, holes: [hole('east', 400, 8, 26, 31.8), hole('west', 386, 8, 26, 31.8)] },
    { id: 'S16', name: '搬出ゲート棟', kind: 'gatehouse', cx: -180, cz: 390, floor: 26, w: 70, d: 50, h: 16, holes: [hole('east', 386, 8, 26, 31.8), hole('west', 390, 10, 26, 33.5)] },
    { id: 'S17', name: '脱出領域', kind: 'escape-apron', cx: -255, cz: 390, floor: 26, w: 70, d: 45, h: 14, holes: [hole('east', 390, 10, 26, 33.5)] },
  ];

  const boxes: AABB[] = [];
  const sectors = specs.map((spec) => addRoom(boxes, spec));
  const byId = new Map(sectors.map((s) => [s.id, s]));
  const sector = (id: string) => {
    const s = byId.get(id);
    if (!s) throw new Error(`missing sector ${id}`);
    return s;
  };

  // Enclosed connectors.  Coordinates overlap room interiors slightly, while the connector
  // ends themselves are open; the room-wall holes above are the actual visible apertures.
  addCorridorX(boxes, 'C01', sector('S01').max.x - 0.5, sector('S02').min.x + 0.5, 5, 8, 0, 6, 'S02');
  addCorridorX(boxes, 'C02', sector('S02').max.x - 0.5, sector('S03').min.x + 0.5, -12, 8, 0, 6, 'S03');
  addCorridorX(boxes, 'C03', sector('S03').max.x - 0.5, sector('S04').min.x + 0.5, 0, 8, 0, 6, 'S04');
  // Elevated conveyor bridges leaving the two vertical shafts.  Their overlap inside the
  // shaft forms the required recovery landing at the upper level.
  addCorridorZ(boxes, 'C04', 19, sector('S05').min.z + 0.5, 180, 8, 8, 6, 'S05');
  addCorridorX(boxes, 'C05', sector('S06').max.x - 0.5, sector('S05').min.x + 0.5, 138, 8, 8, 6, 'S06');
  addCorridorX(boxes, 'C06', sector('S07').max.x - 0.5, sector('S06').min.x + 0.5, 122, 8, 8, 6, 'S07');
  // Tall service trunk: floor remains at y=8, but the high eastern aperture enters S08 at y=16.
  addCorridorX(boxes, 'C07', sector('S08').max.x - 0.5, sector('S07').min.x + 0.5, 130, 8, 8, 15, 'S08');
  addCorridorZ(boxes, 'C08', sector('S08').max.z - 0.5, sector('S09').min.z + 0.5, -180, 8, 16, 6, 'S09');
  addCorridorX(boxes, 'C09', sector('S09').max.x - 0.5, sector('S10').min.x + 0.5, 250, 8, 16, 6, 'S10');
  addCorridorX(boxes, 'C10', sector('S10').max.x - 0.5, sector('S11').min.x + 0.5, 270, 8, 16, 6, 'S11');
  addCorridorX(boxes, 'C11', sector('S11').max.x - 0.5, sector('S12').min.x + 0.5, 260, 8, 16, 6, 'S12');
  addCorridorZ(boxes, 'C12', 281, sector('S13').min.z + 0.5, 180, 8, 26, 6, 'S13');
  addCorridorX(boxes, 'C13', sector('S14').max.x - 0.5, sector('S13').min.x + 0.5, 388, 8, 26, 6, 'S14');
  addCorridorX(boxes, 'C14', sector('S15').max.x - 0.5, sector('S14').min.x + 0.5, 400, 8, 26, 6, 'S15');
  addCorridorX(boxes, 'C15', sector('S16').max.x - 0.5, sector('S15').min.x + 0.5, 386, 8, 26, 6, 'S16');
  addCorridorX(boxes, 'C16', sector('S17').max.x - 0.5, sector('S16').min.x + 0.5, 390, 10, 26, 8, 'S17');

  // --- Mandatory flight obstacles and multi-level structure ---
  const s05 = sector('S05');
  pushBox(boxes, 'S05-main-assembly-divider', s05.min.x, 8, 128, s05.max.x, 16, 131, 'flight-divider', 'S05');
  addPlatform(boxes, s05, 'upper-inspection-catwalk', 202, 145, 28, 9, 16);
  const s09 = sector('S09');
  pushBox(boxes, 'S09-cooling-divider', s09.min.x, 16, 245, s09.max.x, 24, 248, 'flight-divider', 'S09');
  addPlatform(boxes, s09, 'north-service-catwalk', -196, 277, 28, 8, 22);
  const s14 = sector('S14');
  pushBox(boxes, 'S14-perimeter-divider', 58, 26, s14.min.z, 62, 32, s14.max.z, 'flight-divider', 'S14');

  // Multi-storey catwalks and industrial cover.  Large pieces are real collision geometry.
  const s02 = sector('S02');
  pushBox(boxes, 'S02-central-scrap-conveyor', -86, 0, -7, -34, 4.8, 7, 'branch-divider', 'S02');
  addObstacle(boxes, s02, 'crane-base', -72, 20, 12, 8, 5);
  addObstacle(boxes, s02, 'scrap-bin-a', -40, -20, 8, 8, 3.4, 'crate');
  addObstacle(boxes, s02, 'scrap-bin-b', -88, -20, 7, 9, 3.2, 'crate');
  addObstacle(boxes, s02, 'sheet-stack', -48, 20, 10, 5, 2.8, 'crate');

  const s03 = sector('S03');
  addObstacle(boxes, s03, 'rolling-mill-a', 42, 10, 15, 10, 5.5);
  addObstacle(boxes, s03, 'rolling-mill-b', 74, -14, 18, 9, 5.0);
  addObstacle(boxes, s03, 'coil-stack-a', 31, -18, 7, 7, 3.5, 'crate');
  addObstacle(boxes, s03, 'coil-stack-b', 88, 15, 7, 7, 3.5, 'crate');

  const s04 = sector('S04');
  addObstacle(boxes, s04, 'lift-counterweight', 194, -14, 5, 8, 15);
  addPlatform(boxes, s04, 'midtenance-platform', 168, 8, 12, 10, 5.5);

  addObstacle(boxes, s05, 'robot-arm-base-a', 158, 108, 10, 9, 4.5);
  addObstacle(boxes, s05, 'robot-arm-base-b', 204, 112, 12, 8, 4.8);
  addObstacle(boxes, s05, 'parts-cage', 153, 150, 9, 9, 3.4, 'crate');
  addObstacle(boxes, s05, 'press-housing', 213, 151, 11, 8, 5.2);

  const s06 = sector('S06');
  pushBox(boxes, 'S06-inspection-machine', 38, 8, 124, 82, 12.5, 146, 'branch-divider', 'S06');
  addObstacle(boxes, s06, 'scanner-pillar-a', 32, 111, 6, 6, 5);
  addObstacle(boxes, s06, 'scanner-pillar-b', 88, 151, 6, 6, 5);
  addObstacle(boxes, s06, 'sample-crates', 47, 154, 10, 5, 3, 'crate');

  const s07 = sector('S07');
  // Parallel pipe racks leave narrow but genuinely passable lanes.
  addObstacle(boxes, s07, 'pipe-rack-a', -83, 121, 32, 4, 3.8, 'pipes');
  addObstacle(boxes, s07, 'pipe-rack-b', -40, 139, 34, 4, 3.8, 'pipes');
  addObstacle(boxes, s07, 'valve-cluster', -62, 130, 7, 7, 4.2, 'machinery');

  const s08 = sector('S08');
  addObstacle(boxes, s08, 'turbine-a', -198, 119, 17, 13, 8);
  addObstacle(boxes, s08, 'turbine-b', -162, 143, 16, 13, 8);
  addObstacle(boxes, s08, 'transformer-a', -203, 151, 9, 8, 5);
  addPlatform(boxes, s08, 'turbine-catwalk', -180, 130, 30, 9, 24);

  addObstacle(boxes, s09, 'coolant-tank-a', -207, 230, 13, 13, 8);
  addObstacle(boxes, s09, 'coolant-tank-b', -157, 230, 13, 13, 8);
  addObstacle(boxes, s09, 'pump-row', -180, 275, 28, 7, 4.5);
  addObstacle(boxes, s09, 'condenser-block', -151, 269, 9, 10, 6);

  const s10 = sector('S10');
  addObstacle(boxes, s10, 'conveyor-spine', -61, 260, 58, 5, 3.5, 'pipes');
  addObstacle(boxes, s10, 'ore-hopper-a', -88, 244, 8, 8, 5);
  addObstacle(boxes, s10, 'ore-hopper-b', -34, 277, 8, 8, 5);

  const s11 = sector('S11');
  addObstacle(boxes, s11, 'forge-a', 34, 238, 14, 11, 8);
  addObstacle(boxes, s11, 'forge-b', 83, 281, 15, 12, 8);
  addObstacle(boxes, s11, 'stamping-press', 62, 258, 12, 9, 7);
  addObstacle(boxes, s11, 'raw-stock', 28, 282, 9, 7, 4, 'crate');
  addPlatform(boxes, s11, 'crane-bridge-low', 60, 232, 55, 8, 23);
  addPlatform(boxes, s11, 'crane-bridge-high', 60, 289, 55, 8, 27);

  const s12 = sector('S12');
  addObstacle(boxes, s12, 'fan-housing', 194, 246, 6, 10, 18);
  addPlatform(boxes, s12, 'mid-platform', 168, 274, 12, 10, 21.5);

  const s13 = sector('S13');
  // Container walls form two substantial warehouse aisles that split and rejoin.
  pushBox(boxes, 'S13-container-wall-a', 155, 26, 374, 205, 31.5, 380, 'branch-divider', 'S13');
  pushBox(boxes, 'S13-container-wall-b', 155, 26, 402, 205, 31.5, 408, 'branch-divider', 'S13');
  addObstacle(boxes, s13, 'container-stack-c', 214, 374, 8, 11, 5);
  addObstacle(boxes, s13, 'container-stack-d', 148, 408, 8, 10, 5);

  addObstacle(boxes, s14, 'perimeter-machine-a', 35, 374, 9, 8, 5);
  addObstacle(boxes, s14, 'perimeter-machine-b', 85, 407, 10, 7, 5);

  const s15 = sector('S15');
  addObstacle(boxes, s15, 'control-console-a', -82, 376, 13, 7, 4.5);
  addObstacle(boxes, s15, 'control-console-b', -38, 406, 13, 7, 4.5);
  addObstacle(boxes, s15, 'power-column-a', -96, 405, 6, 6, 8);
  addObstacle(boxes, s15, 'power-column-b', -24, 375, 6, 6, 8);

  const s16 = sector('S16');
  addObstacle(boxes, s16, 'gate-crate-a', -197, 374, 8, 7, 3.5, 'crate');
  addObstacle(boxes, s16, 'gate-crate-b', -164, 405, 8, 7, 3.5, 'crate');

  // Start-area protective masonry: it breaks immediate lines of fire without blocking the exit.
  const s01 = sector('S01');
  addObstacle(boxes, s01, 'start-blast-wall', -196, 4, 4, 15, 5.5);
  addObstacle(boxes, s01, 'start-crate', -188, -12, 7, 6, 3.2, 'crate');

  const barrierSpecs: Array<Omit<BarrierDef, 'box' | 'open'> & { x1: number; y1: number; z1: number; x2: number; y2: number; z2: number }> = [
    { id: 'barrier-1', label: '圧延棟東隔壁', controlTurretId: 'turret-control-1', axis: 'x', x1: 128.8, y1: 0, z1: -4.2, x2: 130.0, y2: 6.2, z2: 4.2 },
    { id: 'barrier-2', label: '検査棟西隔壁', controlTurretId: 'turret-control-2', axis: 'x', x1: 0.8, y1: 8, z1: 117.8, x2: 2.0, y2: 14.2, z2: 126.2 },
    { id: 'barrier-3', label: '動力棟北隔壁', controlTurretId: 'turret-control-3', axis: 'z', x1: -184.2, y1: 16, z1: 193.8, x2: -175.8, y2: 22.2, z2: 195.0 },
    { id: 'barrier-4', label: '主製造ホール東隔壁', controlTurretId: 'turret-control-4', axis: 'x', x1: 128.8, y1: 16, z1: 255.8, x2: 130.0, y2: 22.2, z2: 264.2 },
    { id: 'barrier-5', label: '出荷倉庫西隔壁', controlTurretId: 'turret-control-5', axis: 'x', x1: 120.8, y1: 26, z1: 383.8, x2: 122.0, y2: 32.2, z2: 392.2 },
    { id: 'barrier-6', label: '最終制御ホール西隔壁', controlTurretId: 'turret-control-6', axis: 'x', x1: -124.8, y1: 26, z1: 381.8, x2: -123.6, y2: 32.2, z2: 390.2 },
  ];
  const barriers: BarrierDef[] = barrierSpecs.map((b) => ({
    id: b.id,
    label: b.label,
    controlTurretId: b.controlTurretId,
    axis: b.axis,
    open: false,
    box: makeBox(b.id, b.x1, b.y1, b.z1, b.x2, b.y2, b.z2, 'barrier'),
  }));
  const finalGate: BarrierDef = {
    id: 'final-gate',
    label: '最終搬出ゲート',
    controlTurretId: null,
    axis: 'x',
    open: false,
    box: makeBox('final-gate', -215.4, 26, 384.5, -214.2, 34.2, 395.5, 'final-gate'),
  };

  const enemySpawns: EnemySpawn[] = [];
  const guard = (n: number, sectorId: string, x: number, z: number, floor: number) => {
    enemySpawns.push({ id: `guard-${String(n).padStart(2, '0')}`, kind: 'guard', sectorId, position: v3(x, floor + 1.18, z), isGateControl: false });
  };
  const turret = (n: number, sectorId: string, x: number, z: number, floor: number, control = false) => {
    enemySpawns.push({
      id: control ? `turret-control-${n}` : `turret-${String(n).padStart(2, '0')}`,
      kind: 'turret', sectorId, position: v3(x, floor + 1.35, z), isGateControl: control,
    });
  };

  // 30 mobile guards, distributed through reachable play space.
  guard(1, 'S02', -86, 20, 0); guard(2, 'S02', -48, -20, 0); guard(3, 'S02', -36, 17, 0);
  guard(4, 'S03', 28, 18, 0); guard(5, 'S03', 84, -16, 0);
  guard(6, 'S05', 152, 116, 8); guard(7, 'S05', 204, 151, 8); guard(8, 'S05', 213, 108, 8);
  guard(9, 'S06', 28, 105, 8); guard(10, 'S06', 78, 153, 8);
  guard(11, 'S07', -88, 139, 8); guard(12, 'S07', -34, 121, 8);
  guard(13, 'S08', -211, 143, 16); guard(14, 'S08', -158, 119, 16); guard(15, 'S08', -181, 151, 16);
  guard(16, 'S09', -207, 275, 16); guard(17, 'S09', -144, 238, 16); guard(18, 'S09', -155, 277, 16);
  guard(19, 'S10', -88, 276, 16); guard(20, 'S10', -34, 245, 16);
  guard(21, 'S11', 22, 288, 16); guard(22, 'S11', 88, 239, 16); guard(23, 'S11', 96, 288, 16);
  guard(24, 'S12', 168, 246, 16);
  guard(25, 'S13', 151, 374, 26); guard(26, 'S13', 211, 407, 26);
  guard(27, 'S14', 34, 406, 26); guard(28, 'S14', 86, 374, 26);
  guard(29, 'S15', -91, 407, 26); guard(30, 'S15', -29, 375, 26);

  // 15 fixed turrets.  Six are barrier-control units and are distributed across the route.
  turret(1, 'S02', -34, -22, 0, false);
  turret(1, 'S03', 95, 21, 0, true);
  turret(2, 'S03', 23, -22, 0, false);
  turret(3, 'S05', 143, 154, 8, false);
  turret(4, 'S05', 214, 107, 8, false);
  turret(2, 'S06', 32, 151, 8, true);
  turret(5, 'S07', -20, 143, 8, false);
  turret(3, 'S08', -213, 112, 16, true);
  turret(6, 'S09', -144, 222, 16, false);
  turret(7, 'S10', -25, 280, 16, false);
  turret(4, 'S11', 96, 292, 16, true);
  turret(8, 'S11', 22, 232, 16, false);
  turret(5, 'S13', 214, 365, 26, true);
  turret(9, 'S14', 27, 370, 26, false);
  turret(6, 'S15', -29, 406, 26, true);

  const routeWaypoints = [
    // Required shortest-route reconstruction.  Points are walk-surface heights; vertical
    // triples are deliberate fly-up / cross / fly-down sequences at the six mandatory climbs.
    v3(-205, 0, 0), v3(-202, 0, 14), v3(-190, 0, 14), v3(-170, 0, 5), v3(-146, 0, 5),
    v3(-103, 0, 5), v3(-96, 0, 5), v3(-96, 0, -12), v3(-30, 0, -12), v3(-18, 0, -12),
    v3(20, 0, -12), v3(55, 0, -5), v3(99, 0, 0), v3(157, 0, 0), v3(180, 0, 4),
    v3(180, 8, 10), v3(180, 8, 22), v3(180, 8, 97), v3(180, 8, 123),
    v3(180, 16, 124), v3(180, 16, 134), v3(180, 8, 145), v3(138, 8, 138), v3(88, 8, 138),
    v3(88, 8, 116), v3(45, 8, 116), v3(25, 8, 122), v3(-15, 8, 122),
    v3(-22, 8, 116), v3(-103, 8, 116), v3(-103, 8, 130), v3(-110, 8, 130), v3(-138, 8, 130),
    v3(-140, 16, 130), v3(-146, 16, 130), v3(-150, 16, 155), v3(-180, 16, 160),
    v3(-180, 16, 163), v3(-180, 16, 225), v3(-180, 16, 235),
    v3(-180, 24, 244), v3(-180, 24, 251), v3(-180, 16, 255), v3(-140, 16, 250),
    v3(-102, 16, 250), v3(-95, 16, 268), v3(-20, 16, 270), v3(15, 16, 270),
    v3(24, 16, 262), v3(46, 16, 246), v3(72, 16, 246), v3(100, 16, 260), v3(157, 16, 260),
    v3(180, 16, 260), v3(180, 26, 270), v3(180, 26, 284), v3(180, 26, 358),
    v3(180, 26, 360), v3(148, 26, 376), v3(148, 26, 390), v3(140, 26, 388), v3(103, 26, 388),
    v3(80, 26, 388), v3(64, 26, 388), v3(64, 32, 388), v3(56, 32, 388), v3(56, 26, 396), v3(42, 26, 398), v3(18, 26, 400),
    v3(-15, 26, 400), v3(-60, 26, 393), v3(-105, 26, 386), v3(-145, 26, 386),
    v3(-180, 26, 390), v3(-215, 26, 390), v3(-240, 26, 390),
  ];


  const escapeZone = makeBox('escape-zone', -286, 26, 372, -232, 38, 408, 'escape-zone');

  return {
    sectors,
    boxes,
    barriers,
    finalGate,
    enemySpawns,
    playerSpawn: v3(-205, 1.33, 0),
    escapeZone,
    routeWaypoints,
    designNotes: [
      'S02中央のスクラップ搬送機を北側の短い露出経路か南側の遮蔽経路で迂回し、東側で再合流する分岐/環状経路。',
      'S06中央の検査機械を北回り・南回りの2通路で迂回し、西側で再合流する分岐。北は短く射線が通り、南は長いが遮蔽が多い。',
      'S13倉庫の2列のコンテナ壁が南北2本の長い aisle を形成し、両端で再合流する分岐/環状経路。',
      '必須飛行箇所: S04縦坑0→8m、S05隔壁8→16m、S07-S08動力 trunk 8→16m、S09冷却隔壁16→24m、S12排気縦坑16→26m、S14外周隔壁26→32m。',
    ],
  };
}

export function staticCollisionBoxes(stage: Stage, openBarrierIds: ReadonlySet<string>, finalGateOpen: boolean): AABB[] {
  const out = stage.boxes.slice();
  for (const barrier of stage.barriers) if (!openBarrierIds.has(barrier.id)) out.push(barrier.box);
  if (!finalGateOpen) out.push(stage.finalGate.box);
  return out;
}

export function sectorAt(stage: Stage, position: Vec3): string | null {
  for (const s of stage.sectors) {
    if (position.x >= s.min.x && position.x <= s.max.x
      && position.z >= s.min.z && position.z <= s.max.z
      && position.y >= s.min.y - 0.8 && position.y <= s.max.y + 0.8) return s.id;
  }
  return null;
}
