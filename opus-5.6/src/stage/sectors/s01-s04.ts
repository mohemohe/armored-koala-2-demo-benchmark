import type { SectorBuilder } from '../builder';
import type { Range } from '../layout';
import { doorSign, dress, edgeStripe, sectorNumber } from '../dressing';
import { AMBER, COOL, FURNACE, GREEN, RED, SKY, SODIUM, WHITE, WORK } from './palette';

/** S01 搬入口: 西奥の袋状の荷捌き区画から出発し、トラックヤードを東へ抜ける */
export function buildS01(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallPanel', 5] });
  s.frame('P01', 'barrierFrame');

  // 袋状の荷捌き区画（出発点）。北の開口以外は天井まで塞がる
  s.span('wallBrick', [18, 20], [0, 13], [26, 44]);
  s.span('wallBrick', [0, 4], [0, 13], [24, 26]);
  s.span('wallBrick', [14, 20], [0, 13], [24, 26]);
  s.span('wallPanel', [4, 14], [8.5, 13], [24, 26]);
  s.block('platform', 9, 38, 7, 7, 0, 0.3);
  s.block('console', 3.2, 35, 1.6, 4, 0, 2.2);
  s.block('machine', 2.4, 40.5, 3.6, 4, 0, 5.4, 1);
  s.stack('crate', 15.6, 41.4, 3, 3, 0, 2.2, 2);
  s.block('crate', 15.8, 37.8, 2.4, 2.6, 0, 2.2, 2);
  s.block('rack', 16.6, 30, 2.2, 6, 0, 6.4);

  // 南側: 荷台を付けた3台のトレーラーと荷役プラットフォーム
  s.span('platform', [21, 56], [0, 1.4], [37, 44]);
  for (const [x, v] of [[27, 0], [37, 2], [48, 1]] as const) {
    s.block('vehicle', x, 31.5, 3.8, 10.6, 0, 4.8, v);
    s.block('beam', x - 2.8, 36.4, 0.7, 1.2, 0, 2.1);
    s.block('beam', x + 2.8, 36.4, 0.7, 1.2, 0, 2.1);
  }
  s.stack('crate', 32, 41.5, 3.2, 3, 1.4, 2.4, 2, 1);
  s.block('crate', 35.6, 41.8, 2.6, 2.6, 1.4, 2.4, 4);
  s.stack('crate', 52.6, 41.2, 3.4, 3.4, 1.4, 2.4, 3, 2);
  s.block('conveyor', 43, 41, 7, 2, 1.4, 1.1);

  // 中央の車路: 荷の山と柱。QB で縫って抜けられる幅を残す
  for (const x of [22.5, 32, 42.5, 53]) s.block('pillar', x, 23.4, 1.6, 1.6, 0, 10.6);
  s.span('beam', [20, 56], [10.6, 12], [22.8, 24]);
  s.stack('container', 29, 5, 12, 3, 0, 3, 2, 1);
  s.block('container', 31, 8.2, 12, 3, 0, 3, 4);
  s.stack('crate', 41, 16.5, 3.4, 3.4, 0, 2.6, 2, 0);
  s.block('crate', 44.6, 17.4, 2.8, 2.8, 0, 2.6, 3);
  s.block('vehicle', 25.6, 18.8, 5, 2.8, 0, 3.4, 5);
  s.block('rack', 45.5, 1.9, 13, 3, 0, 7.6);
  s.block('crate', 2.6, 4, 3, 3, 0, 2.6, 5);
  s.block('crate', 3, 19.6, 3.4, 2.6, 0, 2.6, 1);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 11, w: 1.3, d: 0.8 },
    runs: [
      { type: 'pipe', y: 9.6, size: 0.7 }, { type: 'pipe', y: 10.6, size: 0.45, color: 0x4d7f78 },
      { type: 'duct', y: 11.9, size: 1.2, sides: ['n', 'w'] }, { type: 'cable', y: 8.6, size: 0.4 },
    ],
    panels: [
      { type: 'stain', w: [2, 5], h: [2, 5], y: [2, 6], depth: 0.06, weight: 3 },
      { type: 'crack', w: [1.5, 4], h: [2, 4], y: [1, 5], depth: 0.06, weight: 2 },
      { type: 'vent', w: [1.6, 2.4], h: [1.2, 1.8], y: [5.5, 6.5], depth: 0.35, weight: 2 },
      { type: 'poster', w: [1.4, 2.2], h: [1.8, 2.4], y: [2, 3], depth: 0.05, weight: 1 },
    ],
    panelsPerBay: 2,
    truss: { every: 9, along: 'x', depth: 1.6 },
    ceiling: [{ type: 'skylight', size: [5, 7], drop: 0.15, count: 4 }],
    grime: 1.6,
  });
  doorSign(s, 0, 'P01', true);
  sectorNumber(s, 0, 'n', 9, 3.4, 7);
  s.onWall(0, 'n', 'arrow', [5.5, 12.5], [7.4, 8.4], 0.1, { variant: 0, color: AMBER });
  for (const x of [27, 37, 48]) {
    s.onWall(0, 's', 'poster', [x - 3.4, x + 3.4], [1.6, 7.4], 0.12, { variant: 5 });
    s.onWall(0, 's', 'hazardStripe', [x - 3.6, x + 3.6], [7.5, 8.1], 0.12);
  }
  s.floorArrow(9, 30, 0, '-z'); s.floorArrow(9, 18, 0, '-z'); s.floorArrow(16, 12, 0, '+x'); s.floorArrow(37, 13, 0, '+x');
  edgeStripe(s, [21, 56], [37, 37.5], 1.4);

  s.lamp(9, 11.2, 36, COOL, 1.3, 22); s.lamp(9, 11.2, 14, SODIUM, 1.4, 28);
  s.lamp(26, 11.2, 15, SODIUM, 1.3, 26); s.lamp(41, 11.2, 11, SODIUM, 1.3, 26); s.lamp(52, 11.2, 14, WHITE, 1.2, 24);
  s.lamp(32, 9.6, 39.5, COOL, 1, 20); s.lamp(48, 9.6, 39.5, COOL, 1, 20);
  s.light('sky', 37, 10, 30, SKY, 1, 26); s.light('sign', 9, 6, 2, GREEN, 0.9, 12);
  s.light('work', 3.6, 3, 35, WORK, 0.7, 9);
  s.beacon(54.6, 10.5, 6, AMBER); s.beacon(54.6, 10.5, 22, AMBER);

  s.guide('move', [9, 0, 25], '荷捌き区画を出る');
  s.guide('move', [12, 0, 12.6], 'トラックヤードへ');
  s.guide('move', [52, 0, 12.8], '搬入口 東出口');
}

/** S02 資材ヤード: コンテナ山の広場。門型クレーンの台上から制御砲台 C1 が見下ろす */
export function buildS02(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallPanel', 9] });
  s.frame('P01', 'pillar'); s.frame('P02', 'barrierFrame', 1, 0.4, 2);

  // コンテナ山 [中心x, 中心z, 長手方向, 段数, 色]。段差3mなので1段ずつ跳び乗れる
  const L = 12, W = 3, H = 3;
  const piles: [number, number, 'x' | 'z', number, number][] = [
    [76, 13, 'z', 3, 0], [79.2, 14.5, 'z', 2, 2],
    [70, -13, 'x', 2, 1], [83, -13, 'x', 3, 3], [72, -9.8, 'x', 1, 4],
    [92, -4, 'x', 2, 5], [92, -0.8, 'x', 1, 0], [103, -12, 'z', 3, 2], [106.2, -11, 'z', 1, 4],
    [72, 33, 'x', 3, 2], [72, 36.2, 'x', 2, 0], [85, 34, 'x', 2, 5],
    [70, 55, 'x', 1, 3], [82.5, 55, 'x', 3, 1], [84, 58.2, 'x', 2, 4], [97, 48, 'z', 2, 0], [100.2, 47, 'z', 3, 3],
    [131, 5, 'z', 2, 1], [134.2, 4, 'z', 3, 5], [146, 17, 'z', 3, 0], [149.2, 16, 'z', 1, 2],
    [130, 43, 'x', 2, 4], [142.5, 43, 'x', 1, 1], [130, 46.2, 'x', 1, 0],
  ];
  for (const [x, z, dir, n, v] of piles) s.stack('container', x, z, dir === 'x' ? L : W, dir === 'x' ? W : L, 0, H, n, v);
  // 山から滑り落ちて2段の間に渡った1本
  s.block('container', 77.6, 6, 6.2, 3, 0, 3, 5);

  // 門型クレーン: 脚・桁・運転台
  for (const x of [108.5, 119.5]) {
    for (const z of [-1, 51]) { s.block('pillar', x, z, 2.4, 2.4, 0, 15); s.block('pedestal', x, z, 4, 4, 0, 1); }
    s.span('beam', [x - 0.9, x + 0.9], [15, 17], [-3, 53]);
  }
  for (const z of [-1, 51]) s.span('beam', [109.4, 118.6], [15.3, 16.7], [z - 0.7, z + 0.7]);
  s.span('platform', [106.5, 121.5], [17, 18.2], [16.5, 31.5]);
  s.block('generator', 118.6, 29, 4, 3.4, 18.2, 3);
  s.block('beam', 114, 24, 5, 5, 14.6, 2.4);

  // 天井走行クレーンの桁
  for (const x of [82, 142]) s.span('beam', [x - 1, x + 1], [22, 24], [-20, 64]);

  // 北東: 骨材サイロ群と投入機
  s.cyl('silo', 146, -11, 5.5, 0, 19); s.cyl('silo', 133.5, -13, 4.5, 0, 15); s.cyl('silo', 155, -15, 3.4, 0, 12);
  s.block('machine', 139.8, -8, 3.4, 5, 0, 5.5);
  s.span('beam', [130, 150], [15.2, 16], [-12.4, -11.2]);

  // 南東: 高床の検収事務所。斜路で上がれる
  s.deck('platform', [141, 160], [51, 64], 7, 0.8, 0, [[142, 52], [150, 52], [159, 52], [142, 63]]);
  s.ramp([121, 141], [0, 7], [57, 64], '+x');
  s.span('glass', [150, 160], [7, 11.5], [58, 59]); s.block('console', 154, 61.6, 6, 1.6, 7, 1.6);
  s.span('lowWall', [141, 149], [7, 8.2], [51, 51.5]);
  s.stack('crate', 156.6, 54.4, 3, 3, 0, 2.6, 2);

  // 車両・コイル・瓦礫
  s.block('vehicle', 98, 12, 12, 3.6, 0, 4.6, 3); s.block('vehicle', 137, 26, 4, 9, 0, 3.6, 1);
  for (const [x, z] of [[89, 4.5], [92.4, 5.2], [90.6, 8.2]]) s.cyl('crate', x, z, 1.55, 0, 2.2, 2);
  for (const [x, z, w, d, h] of [[118, 58, 7, 5, 1.6], [115.6, 56.4, 3, 3, 2.8], [106, 60, 4, 3, 1.1], [124, -16, 6, 4, 1.8]]) s.block('debris', x, z, w, d, 0, h);
  for (const [x, z, w, d] of [[152, 22.6, 1.2, 6], [152, 38, 1.2, 6], [63.4, 23.6, 5.6, 1.2]]) s.block('lowWall', x, z, w, d, 0, 1.4);
  s.block('lowWall', 124, 17, 1.4, 9, 0, 5.2); s.block('pillar', 124, 33.6, 2, 2, 0, 28); s.block('pillar', 100, 28.6, 2, 2, 0, 28);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 14, w: 1.8, d: 1 },
    runs: [
      { type: 'pipe', y: 13, size: 1.1 }, { type: 'pipe', y: 14.6, size: 0.6, color: 0x4d7f78 },
      { type: 'duct', y: 19, size: 1.8, sides: ['n', 's'] }, { type: 'cable', y: 11.6, size: 0.5 }, { type: 'cable', y: 20.5, size: 0.4, sides: ['e', 'w'] },
    ],
    panels: [
      { type: 'window', w: [6, 8.5], h: [3, 4], y: [21, 22], depth: 0.2, weight: 3 },
      { type: 'stain', w: [3, 7], h: [4, 8], y: [3, 10], depth: 0.06, weight: 3 },
      { type: 'crack', w: [2, 5], h: [3, 6], y: [2, 8], depth: 0.06, weight: 2 },
      { type: 'vent', w: [2, 3.4], h: [1.6, 2.4], y: [8, 9], depth: 0.4, weight: 1 },
      { type: 'fan', w: [3, 3.6], h: [3, 3.6], y: [15.5, 16.5], depth: 0.5, weight: 1 },
    ],
    panelsPerBay: 3,
    truss: { every: 14, along: 'x', depth: 2.8 },
    ceiling: [
      { type: 'skylight', size: [9, 13], drop: 0.15, count: 9 },
      { type: 'chain', size: [0.3, 0.4], drop: 7, count: 8 },
    ],
    grime: 1.5,
  });
  doorSign(s, 0, 'P01', false); doorSign(s, 0, 'P02', true);
  sectorNumber(s, 0, 'w', 38, 6, 9); sectorNumber(s, 0, 'n', 88, 7, 10);
  s.decor('hook', [113, 115], [9.6, 14.6], [23, 25], '-y');
  edgeStripe(s, [106.5, 121.5], [16.5, 17], 18.2); edgeStripe(s, [106.5, 121.5], [31, 31.5], 18.2);
  s.floorArrow(70, 25.5, 0, '+x'); s.floorArrow(100, 24, 0, '+x'); s.floorArrow(130, 30, 0, '+x');

  for (const [x, z] of [[70, 2], [92, 20], [70, 45], [95, 58], [118, 8], [118, 42], [142, 34], [140, 6]]) s.lamp(x, 20.5, z, SODIUM, 1.6, 40);
  s.light('sky', 88, 25, -8, SKY, 1.2, 40); s.light('sky', 112, 25, 30, SKY, 1.3, 44); s.light('sky', 146, 25, 52, SKY, 1.1, 40);
  s.light('work', 114, 21, 24, WORK, 1.2, 20); s.light('work', 154, 10.6, 61, WORK, 0.8, 14);
  s.beacon(108.5, 18.2, 17.6, AMBER, 1.6, 22); s.beacon(158.6, 11, 22, RED); s.beacon(158.6, 11, 38, RED);
  s.light('sign', 158, 12.5, 30, GREEN, 1.1, 14);

  s.enemy('C1', 108.3, 18.2, 22, [-1, 0]);
  s.enemy('G01', 118, 0, -8, [-1, 0.3]); s.enemy('G02', 112, 0, 40, [-1, -0.3]);

  s.guide('move', [69, 0, 14], 'コンテナ山の陰へ');
  s.guide('move', [69, 0, 26.6], 'コンテナ山を南から回り込む');
  s.guide('control', [86, 0, 27], '制御砲台 C1 を破壊', { controlId: 'C1' });
  s.guide('move', [120, 0, 23], '門型クレーンの下を抜ける');
  s.guide('move', [133, 0, 34.5], '隔壁 B1 へ');
  s.guide('barrier', [156, 0, 30], '隔壁 B1', { barrierId: 'B1' });
}

/** S03 圧延棟: 圧延スタンドの並ぶ主ラインと、全高の壁で隔てた南の保守側廊に分かれる */
export function buildS03(s: SectorBuilder): void {
  s.shell(0, { floor: 'floorPlate', wall: ['wallPanel', 'wall', 7] });
  s.frame('P02', 'barrierFrame', 1, 0.4, 2); s.frame('P03', 'pillar');

  // 主ラインと側廊を隔てる全高の壁
  s.span('wallPanel', [182, 266], [0, 20], [47, 49]);
  s.block('pillar', 182, 48, 2.4, 3.2, 0, 20); s.block('pillar', 266, 48, 2.4, 3.2, 0, 20);

  // 加熱炉 → 圧延スタンド3基 → 剪断機 → 冷却床。間をローラーテーブルが結ぶ
  s.block('furnace', 192, 26, 14, 12, 0, 10); s.cyl('silo', 188, 22, 1.6, 10, 10); s.cyl('silo', 196, 22, 1.6, 10, 10);
  for (const [x, v] of [[210, 0], [225, 1], [240, 2]] as const) {
    s.block('rollStand', x, 26, 6.5, 13, 0, 10.5, v);
    s.block('generator', x, 13, 5.5, 4.6, 0, 3.6, v);
    s.block('beam', x, 17.4, 1.2, 4.4, 1.4, 1.2);
  }
  for (const [a, b] of [[199, 206.6], [213.4, 221.6], [228.4, 236.6], [243.4, 249]]) s.span('conveyor', [a, b], [0, 1.3], [23.4, 28.6]);
  s.block('press', 252.5, 26, 6, 10, 0, 8, 1);
  s.span('conveyor', [255.6, 268], [0, 1.3], [22, 30]);
  // 屑鉄受けと操作盤
  s.block('crate', 218, 31, 4, 3, 0, 2.4, 2); s.block('console', 210, 44.6, 7, 2.4, 0, 2.6); s.span('glass', [205.5, 214.5], [0, 5.4], [42, 42.4]);
  s.cyl('crate', 232, 41, 2.6, 0, 5.4, 1); s.cyl('crate', 236.4, 43.4, 1.9, 0, 3, 1); s.cyl('crate', 229, 44.6, 1.6, 0, 3, 2);
  s.block('crate', 245, 41, 3.6, 3.6, 0, 5.2, 4); s.block('lowWall', 199, 43, 1.2, 7.6, 0, 5.2); s.block('lowWall', 260, 42, 1.2, 6, 0, 1.5);
  s.block('machine', 175, 14, 8, 5, 0, 6, 2); s.block('crate', 169, 20, 3, 3, 0, 2.6);

  // 東の合流部: 砲座と荷
  s.block('pedestal', 277, 45, 5.4, 5.4, 0, 2.6);
  s.block('container', 276, 62, 12, 3, 0, 3, 1); s.stack('crate', 272.4, 15, 3.2, 3.2, 0, 2.6, 2, 3);

  // 南の保守側廊: 左右互い違いの油圧機器と配管束。上には点検歩廊
  s.block('pipeBox', 190, 55, 4, 12, 0, 9.4, 0); s.block('machine', 194.6, 53, 5, 7, 0, 5.2, 0);
  s.cyl('tank', 207, 65.6, 3.6, 0, 8.4); s.cyl('tank', 214.4, 66, 3.2, 0, 6.2); s.block('pipeBox', 207, 60.4, 3, 2.6, 0, 6.4, 1);
  s.block('machine', 224, 53, 8, 7.6, 0, 6.6, 1); s.block('pipeBox', 229.4, 54, 2.8, 9.6, 0, 9.4, 2);
  s.block('generator', 240, 66, 9, 7, 0, 5.4, 1); s.block('pipeBox', 246, 64, 3, 11.6, 0, 9.4, 0);
  s.cyl('tank', 257, 53.4, 4, 0, 9); s.block('machine', 262.6, 53, 4.6, 7.6, 0, 5.2, 2);
  s.block('pipeBox', 178, 65, 10, 3, 0, 5.4, 1); s.block('crate', 200, 67.6, 3, 3, 0, 2.6, 5); s.block('crate', 218, 60.4, 2.6, 2.6, 0, 2.6, 0);
  for (const x of [198, 234, 252]) s.span('pipeBox', [x - 1, x + 1], [10.4, 12.4], [49, 70], 3);
  s.span('catwalk', [184, 266], [12.4, 12.9], [66.6, 70]);

  // 天井クレーンの桁
  for (const x of [202, 233, 263]) s.span('beam', [x - 0.9, x + 0.9], [15.4, 17.2], [10, 47]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12, w: 1.6, d: 0.9 },
    runs: [
      { type: 'pipe', y: 12, size: 1 }, { type: 'pipe', y: 13.4, size: 0.7, color: 0x8a5a2c }, { type: 'pipe', y: 14.4, size: 0.4, color: 0x4d7f78 },
      { type: 'duct', y: 17.6, size: 1.8 }, { type: 'cable', y: 10.6, size: 0.5 },
    ],
    panels: [
      { type: 'stain', w: [3, 7], h: [3, 7], y: [1, 7], depth: 0.06, weight: 4 },
      { type: 'vent', w: [2, 3], h: [1.6, 2.4], y: [7, 8], depth: 0.4, weight: 2 },
      { type: 'warningLight', w: [0.5, 0.6], h: [0.6, 0.7], y: [6, 7], depth: 0.4, weight: 1, color: RED },
      { type: 'poster', w: [1.6, 2.4], h: [1.6, 2.4], y: [2, 3], depth: 0.05, weight: 1 },
      { type: 'crack', w: [2, 4], h: [2, 5], y: [2, 6], depth: 0.06, weight: 1 },
    ],
    panelsPerBay: 2,
    truss: { every: 10, along: 'x', depth: 2 },
    ceiling: [
      { type: 'vent', size: [2.4, 3.6], drop: 0.5, count: 8 }, { type: 'chain', size: [0.3, 0.4], drop: 4, count: 10 },
      { type: 'skylight', size: [6, 9], drop: 0.12, count: 4 },
    ],
    grime: 2,
  });
  doorSign(s, 0, 'P02', false); doorSign(s, 0, 'P03', true);
  sectorNumber(s, 0, 'w', 52, 4, 8);
  s.decor('sign', [181.7, 181.95], [8, 10.4], [44, 47], '-x', { text: '主圧延ライン\nMAIN LINE', color: SODIUM });
  s.decor('sign', [180.55, 180.8], [8, 10.4], [49.8, 55], '-x', { text: '保守側廊\nSERVICE AISLE', color: GREEN });
  for (const x of [202, 233, 263]) s.decor('hook', [x - 0.8, x + 0.8], [11, 15.4], [36, 37.6], '-y');
  for (const x of [205, 220, 245]) s.floorMark('hazardStripe', x, 34.6, 9, 0.8, 0);
  s.floorArrow(190, 36.5, 0, '+x'); s.floorArrow(224, 37, 0, '+x'); s.floorArrow(184, 59, 0, '+x'); s.floorArrow(258, 64, 0, '+x'); s.floorArrow(273, 33, 0, '+x');
  s.decor('sparks', [243, 246], [2, 5], [24, 28], '+y'); s.decor('steam', [255, 266], [1.4, 8], [22, 30], '+y'); s.decor('steam', [205, 209], [8.4, 15], [63, 68], '+y');

  s.light('furnace', 192, 5, 34, FURNACE, 2.2, 26); s.light('furnace', 218, 3, 26, FURNACE, 1.4, 18); s.light('furnace', 246, 3, 26, FURNACE, 1.2, 16);
  for (const [x, z] of [[172, 30], [206, 38], [232, 36], [256, 36], [276, 32]]) s.lamp(x, 14.6, z, SODIUM, 1.4, 30);
  for (const [x, z] of [[182, 59], [204, 56], [222, 63], [240, 57], [258, 62], [276, 57]]) s.lamp(x, 9.8, z, COOL, 1.1, 22);
  s.lamp(226, 9.6, 17, COOL, 0.8, 18); s.light('work', 210, 4.6, 43.6, WORK, 0.8, 10); s.beacon(282.6, 11, 22, AMBER); s.beacon(282.6, 11, 38, AMBER);

  s.enemy('T01', 277, 2.6, 45, [-1, 0]);
  s.enemy('G03', 252, 0, 40, [-1, -0.2]); s.enemy('G04', 236, 0, 58, [-1, 0]);

  s.guide('move', [170, 0, 30], '圧延棟へ進入');
  s.guide('move', [181, 0, 37], '主ラインを東へ');
  s.guide('move', [226, 0, 36.4], '圧延スタンドの脇');
  s.guide('move', [252, 0, 35], '冷却床の脇');
  s.guide('move', [276, 0, 31.5], '圧延棟 東出口');
}

/** S04 搬送縦坑: 中間床と上床で区切られた2段の昇降 */
export function buildS04(s: SectorBuilder): void {
  s.shell(0, { floor: 'floorPlate', wall: ['wallPanel', 'wallBrick', 12] });
  s.frame('P03', 'pillar'); s.frame('P04', 'pillar');

  // 昇降口: 1段目は東側、2段目は北西側。互い違いなので必ず中間床を横切る
  const lower = { x: [307, 322] as Range, z: [23, 39] as Range };
  const upper = { x: [290, 304] as Range, z: [22, 36] as Range };
  s.slab('floorPlate', [288, 324], [20, 56], 12, 1.5, [lower]);
  s.slab('floorPlate', [288, 324], [20, 56], 24, 1.5, [upper]);
  // 昇降路の囲い壁。1段目は南から、2段目は東から入り、囲い壁に沿って上がる
  s.span('wallPanel', [305.5, 307], [0, 10.5], [21.5, 39]); s.span('wallPanel', [307, 324], [0, 10.5], [21.5, 23]);
  s.span('wallPanel', [290, 304], [12, 22.5], [36, 37.5]);

  // 昇降機の案内支柱・釣合い錘・止まったままの荷台
  for (const [x, z] of [[306.4, 39.9], [322.8, 39.9]]) s.block('pillar', x, z, 1.4, 1.4, 0, 36);
  for (const [x, z] of [[304.8, 21.2], [304.8, 36.8]]) s.block('pillar', x, z, 1.4, 1.4, 12, 24);
  s.block('machine', 321, 47.6, 4, 5, 0, 6.4, 1); s.block('generator', 313, 53.4, 8, 4, 0, 4.4);
  s.block('platform', 295, 50.4, 11, 8, 0, 1.1); s.stack('crate', 293, 51, 3.4, 3.4, 1.1, 2.6, 2, 2); s.block('crate', 297.6, 52.2, 2.8, 2.8, 1.1, 2.6, 4);
  s.block('console', 304, 32, 1.6, 4, 0, 2.4); s.block('crate', 291.4, 22.4, 3.4, 3, 0, 2.6, 1);
  // 中間床
  s.block('machine', 292.4, 50.4, 6.6, 8.4, 12, 6.4, 0); s.block('container', 312, 51.6, 12, 3, 12, 3, 3); s.block('crate', 319.8, 46, 3.2, 3.2, 12, 2.6, 1);
  s.cyl('tank', 301.6, 52, 2.6, 12, 7); s.block('console', 299.6, 43, 4, 1.4, 12, 1.6);
  // 上床: 巻上機室
  s.block('machine', 314.4, 30, 9, 11, 24, 6, 2); s.cyl('tank', 319.6, 41.4, 2.4, 24, 5.4); s.stack('crate', 320, 52, 3.4, 3.4, 24, 2.6, 2, 0);
  s.block('generator', 308.4, 52.6, 6, 3.4, 24, 3.6, 1);
  s.span('beam', [288, 324], [31, 32.6], [28, 29.6]); s.span('beam', [288, 324], [31, 32.6], [45.2, 46.8]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12, w: 1.4, d: 0.7 },
    runs: [
      { type: 'pipe', y: 8.4, size: 0.9 }, { type: 'cable', y: 9.4, size: 0.4 }, { type: 'pipe', y: 20.6, size: 0.7, color: 0x4d7f78 },
      { type: 'cable', y: 21.6, size: 0.4 }, { type: 'duct', y: 33.4, size: 1.6 }, { type: 'pipe', y: 30.6, size: 0.6 },
    ],
    panels: [
      { type: 'stain', w: [2, 5], h: [4, 8], y: [1, 26], depth: 0.06, weight: 4 },
      { type: 'vent', w: [1.8, 2.6], h: [1.4, 2], y: [17, 18.4], depth: 0.35, weight: 2 },
      { type: 'crack', w: [1.5, 3], h: [2, 5], y: [2, 28], depth: 0.06, weight: 2 },
    ],
    panelsPerBay: 4,
    truss: { every: 9, along: 'z', depth: 1.6 },
    ceiling: [{ type: 'skylight', size: [7, 8], drop: 0.12, count: 2 }, { type: 'fan', size: [4, 5], drop: 0.8, count: 1 }],
    grime: 1.6,
  });
  doorSign(s, 0, 'P03', false); doorSign(s, 0, 'P04', true);
  s.onWall(0, 'e', 'sign', [27, 35], [14.6, 18.6], 0.15, { text: '12m\n中間床 2F', color: 0xd9d2bd, variant: 1 });
  s.onWall(0, 'n', 'sign', [293, 301], [27, 31], 0.15, { text: '24m\n組立階 3F', color: 0xd9d2bd, variant: 1 });
  s.onWall(0, 'e', 'arrow', [30, 32], [5, 9.6], 0.12, { variant: 4, color: AMBER }); s.onWall(0, 'n', 'arrow', [296, 298], [16, 20.4], 0.12, { variant: 4, color: AMBER });
  for (const [h, y] of [[lower, 12], [upper, 24]] as const) {
    edgeStripe(s, [h.x[0] - 0.9, h.x[1] + 0.9], [h.z[0] - 0.9, h.z[0]], y); edgeStripe(s, [h.x[0] - 0.9, h.x[1] + 0.9], [h.z[1], h.z[1] + 0.9], y);
    edgeStripe(s, [h.x[0] - 0.9, h.x[0]], h.z, y);
  }
  s.floorArrow(308, 44, 0, '+x'); s.floorArrow(314.5, 41.5, 0, '-z', 4); s.floorArrow(301, 28, 12, '-x', 4); s.floorArrow(296, 41, 24, '+z');
  for (const [x, z] of [[310, 26], [319, 36]]) s.decor('chain', [x - 0.15, x + 0.15], [13, 35], [z - 0.15, z + 0.15], '+y');

  s.lamp(296, 9.4, 34, SODIUM, 1.2, 22); s.lamp(314, 9.6, 46, SODIUM, 1.1, 20); s.lamp(314.5, 21.6, 31, COOL, 1.3, 24);
  s.lamp(300, 21.4, 47, SODIUM, 1.2, 22); s.lamp(297, 34, 29, WHITE, 1.4, 26); s.lamp(300, 30, 49, SODIUM, 1.2, 24); s.lamp(316, 30, 44, COOL, 1, 22);
  s.light('sky', 310, 33, 38, SKY, 1.1, 28); s.beacon(306.3, 9, 24, AMBER, 1, 14); s.beacon(304.4, 21, 38, AMBER, 1, 14);

  s.guide('move', [295, 0, 31], '縦坑の底');
  s.guide('move', [302, 0, 43], '昇降路の南へ');
  s.guide('move', [314.5, 0, 43], '1段目の昇降口');
  s.guide('move', [312, 0, 31], '昇降路の中');
  s.guide('climb', [302, 12, 30], '中間床へ飛行');
  s.guide('move', [297, 12, 31], '2段目の昇降口');
  s.guide('climb', [297, 24, 41], '上床へ飛行');
  s.guide('move', [294, 24, 48], '組立階へ');
  s.climb('K1', [312, 0, 31], [302, 12, 30]);
  s.climb('K2', [297, 12, 31], [297, 24, 41]);
}
