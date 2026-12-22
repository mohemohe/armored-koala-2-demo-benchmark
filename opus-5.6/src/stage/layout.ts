import type { SectorDef } from '../core/types';

/**
 * 工場全体の区画割り・開口・隔壁の寸法表。
 * 各区画の外殻（床・壁・天井）はこの表から自動で組み立て、開口も同じ値で切り抜くため、
 * 図面と衝突形状がずれない。x=東, z=南, y=上。
 */
export type Range = [number, number];
export interface Room { x: Range; y: Range; z: Range }
export type Axis = 'x' | 'y' | 'z';

export interface SectorPlan extends Omit<SectorDef, 'bounds'> {
  /** 内法（床の上面〜天井の下面）。複数の部屋からなる区画は順に並べる */
  rooms: Room[];
  /** 床面より下がる範囲（浅水槽・崩落穴）。底から天井までの柱状に書き、区画の境界に含める */
  pits?: Room[];
}

export interface OpeningPlan extends Room {
  id: string;
  a: string;
  b: string;
  /** 通り抜ける向き */
  axis: Axis;
  barrierId?: string;
}

/** 外殻の壁厚。隣り合う区画がそれぞれ自分の壁を持つので、区画間は実質4m厚になる */
export const WALL = 2;

export const SECTORS: SectorPlan[] = [
  { id: 'S01', name: '搬入口', nameEn: 'RECEIVING DOCK', theme: 'dock', space: 'plaza', floorY: 0, largeCombat: false,
    rooms: [{ x: [0, 56], y: [0, 13], z: [0, 44] }] },
  { id: 'S02', name: '資材ヤード', nameEn: 'MATERIAL YARD', theme: 'yard', space: 'plaza', floorY: 0, largeCombat: true,
    rooms: [{ x: [60, 160], y: [0, 28], z: [-20, 64] }] },
  { id: 'S03', name: '圧延棟', nameEn: 'ROLLING MILL', theme: 'mill', space: 'machine', floorY: 0, largeCombat: false,
    rooms: [{ x: [164, 284], y: [0, 20], z: [10, 70] }] },
  { id: 'S04', name: '搬送縦坑', nameEn: 'FREIGHT SHAFT', theme: 'shaft', space: 'shaft', floorY: 0, largeCombat: false,
    rooms: [{ x: [288, 324], y: [0, 36], z: [20, 56] }] },
  { id: 'S05', name: '組立ライン', nameEn: 'ASSEMBLY LINE', theme: 'assembly', space: 'machine', floorY: 24, largeCombat: false,
    rooms: [{ x: [164, 284], y: [24, 40], z: [10, 70] }] },
  { id: 'S06', name: '検査棟', nameEn: 'INSPECTION WING', theme: 'inspection', space: 'multilevel', floorY: 24, largeCombat: false,
    rooms: [{ x: [60, 160], y: [24, 37], z: [-84, -24] }, { x: [166, 178], y: [24, 34], z: [-44, 6] }] },
  { id: 'S07', name: '保守用配管区画', nameEn: 'PIPE MAZE', theme: 'pipes', space: 'maze', floorY: 12, largeCombat: false,
    rooms: [{ x: [60, 160], y: [12, 21], z: [-84, -24] }] },
  { id: 'S08', name: '動力棟', nameEn: 'POWER HOUSE', theme: 'power', space: 'multilevel', floorY: 0, largeCombat: true,
    rooms: [{ x: [184, 284], y: [0, 26], z: [-90, 4] }] },
  { id: 'S09', name: '冷却設備', nameEn: 'COOLING PLANT', theme: 'cooling', space: 'plaza', floorY: 0, largeCombat: true,
    rooms: [{ x: [130, 284], y: [0, 30], z: [-180, -94] }], pits: [{ x: [152, 184], y: [-0.5, 30], z: [-146, -118] }, { x: [206, 230], y: [-0.5, 30], z: [-176, -164] }, { x: [250, 262], y: [-0.5, 30], z: [-150, -126] }] },
  { id: 'S10', name: '排気縦坑', nameEn: 'EXHAUST SHAFT', theme: 'exhaust', space: 'shaft', floorY: -14, largeCombat: false,
    rooms: [{ x: [90, 126], y: [-14, 32], z: [-130, -94] }] },
  { id: 'S11', name: '地下搬送区画', nameEn: 'UNDERGROUND LINE', theme: 'underground', space: 'tunnel', floorY: -14, largeCombat: false,
    rooms: [{ x: [4, 56], y: [-14, -4], z: [-116, 44] }] },
  { id: 'S12', name: '地下貯留槽', nameEn: 'UNDERGROUND RESERVOIR', theme: 'underground', space: 'maze', floorY: -14, largeCombat: false,
    rooms: [{ x: [60, 160], y: [-14, -4], z: [-20, 64] }], pits: [{ x: [90, 110], y: [-14.5, -4], z: [-16, 8] }, { x: [110, 130], y: [-14.5, -4], z: [48, 62] }] },
  { id: 'S13', name: '主製造ホール', nameEn: 'MAIN FOUNDRY HALL', theme: 'mainhall', space: 'multilevel', floorY: -14, largeCombat: true,
    rooms: [{ x: [60, 196], y: [-14, 28], z: [74, 184] }] },
  { id: 'S14', name: '出荷倉庫', nameEn: 'SHIPPING WAREHOUSE', theme: 'warehouse', space: 'warehouse', floorY: 0, largeCombat: true,
    rooms: [{ x: [200, 296], y: [0, 26], z: [76, 162] }] },
  { id: 'S15', name: '外周搬送路', nameEn: 'PERIMETER ROAD', theme: 'road', space: 'corridor', floorY: 0, largeCombat: false,
    rooms: [{ x: [300, 328], y: [0, 24], z: [130, 190] }, { x: [184, 328], y: [0, 24], z: [190, 216] }], pits: [{ x: [244, 266], y: [-6, 24], z: [190, 216] }] },
  { id: 'S16', name: '搬出ゲート', nameEn: 'DISPATCH GATE', theme: 'gate', space: 'arena', floorY: 0, largeCombat: true,
    rooms: [{ x: [100, 180], y: [0, 30], z: [190, 260] }, { x: [70, 94], y: [0, 14], z: [215, 237] }] },
];

/** 区画間の開口（壁厚を含む直方体） */
export const PORTALS: OpeningPlan[] = [
  { id: 'P01', a: 'S01', b: 'S02', axis: 'x', x: [56, 60], y: [0, 9], z: [8, 20] },
  { id: 'P02', a: 'S02', b: 'S03', axis: 'x', x: [160, 164], y: [0, 9], z: [24, 36], barrierId: 'B1' },
  { id: 'P03', a: 'S03', b: 'S04', axis: 'x', x: [284, 288], y: [0, 9], z: [24, 36] },
  { id: 'P04', a: 'S04', b: 'S05', axis: 'x', x: [284, 288], y: [24, 33], z: [42, 54] },
  { id: 'P05', a: 'S05', b: 'S06', axis: 'z', x: [166, 178], y: [24, 32], z: [6, 10], barrierId: 'B2' },
  { id: 'P06', a: 'S06', b: 'S07', axis: 'y', x: [62, 76], y: [21, 24], z: [-82, -68] },
  { id: 'P07', a: 'S07', b: 'S08', axis: 'x', x: [160, 184], y: [12, 20], z: [-36, -26] },
  { id: 'P08', a: 'S08', b: 'S09', axis: 'z', x: [260, 272], y: [12, 20], z: [-94, -90], barrierId: 'B3' },
  { id: 'P09', a: 'S09', b: 'S10', axis: 'x', x: [126, 130], y: [14, 23], z: [-112, -100] },
  { id: 'P10', a: 'S10', b: 'S11', axis: 'x', x: [56, 90], y: [-14, -5.5], z: [-112, -100] },
  { id: 'P11', a: 'S11', b: 'S12', axis: 'x', x: [56, 60], y: [-14, -6], z: [22, 34], barrierId: 'B4' },
  { id: 'P12', a: 'S12', b: 'S13', axis: 'z', x: [140, 152], y: [-14, -6], z: [64, 74] },
  { id: 'P13', a: 'S13', b: 'S14', axis: 'x', x: [196, 200], y: [12, 21], z: [86, 98], barrierId: 'B5' },
  { id: 'P14', a: 'S14', b: 'S15', axis: 'x', x: [296, 300], y: [0, 9], z: [140, 152] },
  { id: 'P15', a: 'S15', b: 'S16', axis: 'x', x: [180, 184], y: [9, 18], z: [197, 209], barrierId: 'B6' },
];

/** 同一区画内の部屋同士をつなぐ開口（区画境界ではないので portals には載せない） */
export const INNER_OPENINGS: OpeningPlan[] = [
  { id: 'I06', a: 'S06', b: 'S06', axis: 'x', x: [160, 166], y: [24, 33], z: [-42, -30] },
  { id: 'I15', a: 'S15', b: 'S15', axis: 'z', x: [300, 328], y: [0, 24], z: [188, 192] },
  { id: 'I16', a: 'S16', b: 'S16', axis: 'x', x: [94, 100], y: [0, 12], z: [219, 233], barrierId: 'GATE' },
];

/** 隔壁の対応表。板の寸法は対応する開口から決まる */
export const BARRIERS: { id: string; name: string; controlId: string | null; opening: string }[] = [
  { id: 'B1', name: '隔壁 B1', controlId: 'C1', opening: 'P02' },
  { id: 'B2', name: '隔壁 B2', controlId: 'C2', opening: 'P05' },
  { id: 'B3', name: '隔壁 B3', controlId: 'C3', opening: 'P08' },
  { id: 'B4', name: '隔壁 B4', controlId: 'C4', opening: 'P11' },
  { id: 'B5', name: '隔壁 B5', controlId: 'C5', opening: 'P13' },
  { id: 'B6', name: '隔壁 B6', controlId: 'C6', opening: 'P15' },
  { id: 'GATE', name: '最終搬出ゲート', controlId: null, opening: 'I16' },
];
