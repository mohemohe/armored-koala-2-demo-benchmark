import type { SectorBuilder } from '../builder';
import { doorSign, dress, edgeStripe, sectorNumber } from '../dressing';
import type { Range } from '../layout';
import { AMBER, COOL, FURNACE, GREEN, RED, SKY, SODIUM, WHITE, WORK } from './palette';

/** S13 主製造ホール: 地下の鋳造ピット・主床・環状回廊の3層からなる最大の区画 */
export function buildS13(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallPanel', 25] });
  s.frame('P12', 'pillar'); s.frame('P13', 'barrierFrame', 1, 0.4, 2);
  const L = -14, T = 12;

  // 主床 (y0)。西寄りに2つの昇降口。上は回廊の床で塞がるため、主床へ出てから改めて上がる
  const north = { x: [66, 88] as Range, z: [88, 106] as Range };
  const south = { x: [64, 92] as Range, z: [140, 166] as Range };
  s.slab('floorPlate', [60, 196], [74, 184], 0, 1.5, [north, south]);
  // 昇降口の囲い壁: 北口は南から、南口は北から入る
  s.span('wallPanel', [88, 89.5], [L, -1.5], [87, 106]); s.span('wallPanel', [66, 89.5], [L, -1.5], [86.5, 88]);
  s.span('wallPanel', [92, 93.5], [L, -1.5], [140, 167.5]); s.span('wallPanel', [64, 93.5], [L, -1.5], [166, 167.5]);

  // 地下階: 溶解炉・取鍋・鋳型列を支柱の間に置く
  for (const x of [104, 122, 140, 158, 176]) for (const z of [96, 116, 136, 156, 174]) {
    if ((x === 140 && z === 96) || (x === 122 && z === 136)) continue;
    s.block('pillar', x, z, 2.6, 2.6, L, 12.5);
  }
  for (const [x, z, v] of [[131, 126, 0], [149, 146, 1], [167, 126, 2]] as const) { s.block('furnace', x, z, 11, 11, L, 9, v); s.cyl('silo', x, z, 1.8, L + 9, 3.5); }
  for (const [x, z] of [[113, 110.6], [113, 126], [150, 108]]) s.cyl('tank', x, z, 3.2, L, 5.6, 1);
  s.span('conveyor', [100, 126], [L, L + 1.4], [144, 149]); s.span('conveyor', [126, 131], [L, L + 1.4], [132, 149]);
  for (const x of [104, 112, 120]) s.block('crate', x, 146.5, 4, 3.6, L + 1.4, 2, 3);
  s.block('lowWall', 128, 88, 1.2, 12, L, 5.2); s.block('lowWall', 97, 128, 8, 1.2, L, 5.2); s.block('machine', 99, 114, 5, 8, L, 6, 1); s.block('machine', 74, 122, 10, 6, L, 6.4, 2); s.block('generator', 186, 104, 8, 6, L, 5.2, 0);
  s.block('debris', 184, 160, 8, 7, L, 2.4); s.block('crate', 78, 176, 4, 4, L, 5.2, 0); s.stack('crate', 110, 170, 3.2, 3.2, L, 2.6, 2, 2); s.cyl('tank', 170, 88, 4, L, 8, 0); s.block('pipeBox', 62.6, 128, 4, 14, L, 9, 1);

  // 主床: 大型プレス2基・鋳造ライン・中央管制塔
  s.block('pedestal', 124, 108, 18, 16, 0, 1); s.block('press', 124, 108, 14, 12, 1, 16, 0);
  s.block('pedestal', 160, 152, 18, 16, 0, 1); s.block('press', 160, 152, 14, 12, 1, 16, 1);
  s.block('wallPanel', 144, 128, 8, 8, 0, 15, 2); s.block('platform', 144, 128, 9, 9, 15, 0.8);
  s.span('conveyor', [108, 138], [0, 1.3], [138, 143]); s.span('conveyor', [150, 180], [0, 1.3], [118, 123]);
  for (const [x, z, v] of [[114, 140.5, 0], [124, 140.5, 1], [133, 140.5, 2], [157, 120.5, 0], [166, 120.5, 1], [175, 120.5, 2]] as const) s.block('machine', x, z, 4.4, 3.8, 1.3, 3.4, v);
  s.block('furnace', 124, 164, 12, 10, 0, 7.4, 1); s.cyl('silo', 124, 164, 2, 7.4, 16); s.cyl('tank', 171, 105, 4.4, 0, 7.4, 1); s.block('generator', 150, 91, 8, 5, 0, 5.2, 1);
  s.block('robotArm', 118.6, 134.4, 2.6, 2.6, 0, 6.6); s.block('robotArm', 162, 127, 2.6, 2.6, 0, 6.6);
  s.block('lowWall', 110, 122, 1.2, 9, 0, 5.2); s.block('lowWall', 176, 138, 9, 1.2, 0, 5.2); s.block('crate', 142, 172, 3.4, 3.4, 0, 5.2, 4); s.stack('crate', 108, 92, 3.2, 3.2, 0, 2.6, 2, 1); s.block('crate', 178, 172, 3.4, 3, 0, 2.6, 0); s.block('vehicle', 143, 107, 4, 9, 0, 3.8, 3);
  // 西の鋳造準備場（回廊の下）
  s.block('machine', 98, 88, 5, 7, 0, 6, 0); s.block('rack', 62.4, 120, 3, 20, 0, 7); s.stack('crate', 82, 118, 3.4, 3.4, 0, 2.6, 2, 5); s.block('crate', 78, 130, 6, 4, 0, 3, 2); s.cyl('tank', 99, 168, 3, 0, 7, 2); s.block('lowWall', 98, 130, 1.2, 10, 0, 5.2);
  for (const [x, z] of [[103, 86], [103, 104], [103, 126], [103, 148], [103, 170], [80, 112], [80, 134]]) s.block('pillar', x, z, 1.8, 1.8, 0, 11);

  // 環状回廊 (y12)。西側は広い点検床として2つの昇降口を覆う
  s.slab('catwalk', [60, 196], [74, 84], T, 1); s.slab('catwalk', [60, 196], [174, 184], T, 1);
  s.slab('floorGrate', [60, 104], [84, 174], T, 1); s.slab('catwalk', [184, 196], [84, 174], T, 1);
  for (const x of [120, 138, 156, 174]) for (const z of [83, 175]) s.block('pillar', x, z, 1.4, 1.4, 0, 11);
  for (const z of [118, 136, 154]) s.block('pillar', 185, z, 1.4, 1.4, 0, 11);
  // 出口下の制御室。西面に沿って飛んで回廊へ上がる
  s.span('wallPanel', [184, 196], [0, 11], [86, 104], 1); s.span('glass', [183.4, 184], [2.6, 6], [90, 94]);
  // 回廊上の遮蔽と設備
  s.block('machine', 74, 98, 8, 6, T, 5.2, 1); s.block('machine', 88, 140, 7, 9, T, 5.2, 2); s.cyl('tank', 72, 160, 4, T, 8, 0); s.block('lowWall', 124, 78, 1.2, 6, T, 5.2); s.block('lowWall', 160, 179, 1.2, 6, T, 5.2);
  s.stack('crate', 112, 180, 3.2, 3.2, T, 2.6, 2, 3); s.block('lowWall', 190, 128, 6, 1.2, T, 5.2); s.block('console', 170, 76.4, 6, 1.8, T, 1.8); s.block('generator', 98, 112, 5, 8, T, 4, 0);
  // 天井クレーン2基
  for (const x of [118, 172]) { s.span('beam', [x - 2.4, x - 1], [23, 25], [74, 184]); s.span('beam', [x + 1, x + 2.4], [23, 25], [74, 184]); }
  s.span('machine', [114.6, 121.4], [25, 26.6], [146, 153], 2); s.span('machine', [168.6, 175.4], [25, 26.6], [106, 113], 2);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 13.6, w: 1.8, d: 0.8 },
    runs: [
      { type: 'pipe', y: 10.4, size: 1 }, { type: 'pipe', y: 22, size: 1.1 }, { type: 'pipe', y: 23.4, size: 0.7, color: 0x4d7f78 }, { type: 'pipe', y: 33.6, size: 1 },
      { type: 'duct', y: 38, size: 2.2 }, { type: 'cable', y: 32, size: 0.5 }, { type: 'cable', y: 9, size: 0.4 },
    ],
    panels: [
      { type: 'stain', w: [3, 7], h: [4, 9], y: [0.5, 30], depth: 0.06, weight: 5 }, { type: 'window', w: [6, 9], h: [3, 4.4], y: [34, 35], depth: 0.2, weight: 3 },
      { type: 'vent', w: [2, 3.4], h: [1.8, 2.6], y: [18, 30], depth: 0.4, weight: 2 }, { type: 'crack', w: [2, 5], h: [3, 7], y: [1, 30], depth: 0.06, weight: 2 },
      { type: 'fan', w: [3.4, 4.2], h: [3.4, 4.2], y: [28, 30], depth: 0.5, weight: 1 }, { type: 'warningLight', w: [0.5, 0.6], h: [0.6, 0.7], y: [19, 21], depth: 0.4, weight: 1, color: RED },
    ],
    panelsPerBay: 4,
    truss: { every: 13.6, along: 'x', depth: 2.6 },
    ceiling: [{ type: 'skylight', size: [10, 14], drop: 0.15, count: 12 }, { type: 'chain', size: [0.3, 0.45], drop: 9, count: 12 }],
    grime: 1.2,
  });
  doorSign(s, 0, 'P12', false); doorSign(s, 0, 'P13', true);
  s.onWall(0, 'n', 'sign', [82, 96], [1.6, 7], 0.15, { text: 'S13\nMAIN FOUNDRY HALL', color: 0xd9d2bd, variant: 1 }); s.onWall(0, 's', 'sign', [130, 146], [14, 20], 0.15, { text: 'S13\nMAIN FOUNDRY HALL', color: 0xd9d2bd, variant: 1 });
  s.decor('sign', [89.55, 89.75], [-6, -3.4], [90, 104], '+x', { text: '第1昇降口\nLIFT N', color: GREEN }); s.decor('sign', [93.55, 93.75], [-6, -3.4], [144, 160], '+x', { text: '第2昇降口\nLIFT S', color: GREEN });
  s.decor('arrow', [183.86, 183.96], [6.6, 10.4], [96, 98], '-x', { variant: 4, color: AMBER });
  for (const h of [north, south]) { edgeStripe(s, [h.x[0], h.x[1]], [h.z[0] - 0.8, h.z[0]], 0); edgeStripe(s, [h.x[0], h.x[1]], [h.z[1], h.z[1] + 0.8], 0); edgeStripe(s, [h.x[1], h.x[1] + 0.8], h.z, 0); }
  edgeStripe(s, [104, 184], [83.3, 84], T); edgeStripe(s, [104, 184], [174, 174.7], T); edgeStripe(s, [103.3, 104], [84, 174], T); edgeStripe(s, [184, 184.7], [84, 174], T);
  s.floorArrow(120, 92, L, '-x'); s.floorArrow(94, 110, L, '-x'); s.floorArrow(77, 109, L, '-z', 4); s.floorArrow(94, 97, 0, '+x'); s.floorArrow(136, 98, 0, '+x'); s.floorArrow(176, 97, 0, '+x');
  for (const [x, z] of [[131, 126], [149, 146], [167, 126]]) { s.light('furnace', x - 7, L + 3, z, FURNACE, 1.8, 24); s.decor('sparks', [x - 6.4, x - 5.6], [L + 1, L + 5], [z - 2, z + 2], '+y'); }
  s.decor('sparks', [116, 132], [3, 9], [113.6, 114.4], '+y'); s.decor('steam', [118, 130], [8, 20], [158, 170], '+y'); s.decor('dust', [106, 182], [0, 26], [86, 172], '+y');
  for (const x of [118, 172]) s.decor('hook', [x - 1, x + 1], [16, 23], [x === 118 ? 148 : 108, x === 118 ? 151 : 111], '-y');

  for (const [x, z] of [[118, 98], [150, 100], [176, 110], [116, 128], [150, 138], [176, 160], [134, 168], [112, 156]]) s.lamp(x, 21, z, SODIUM, 1.7, 38);
  for (const [x, z] of [[95, 98], [80, 126], [97, 156]]) s.lamp(x, 9.6, z, COOL, 1.2, 24);
  for (const [x, z] of [[146, 84], [108, 90], [78, 110], [104, 136], [180, 100], [130, 168]]) s.lamp(x, -3, z, SODIUM, 1.3, 26);
  for (const [x, z] of [[184, 134], [174, 170], [88, 168], [66, 86]]) s.lamp(x, -3, z, COOL, 1.3, 28);
  s.light('furnace', 124, 4, 157, FURNACE, 1.6, 24); s.light('sky', 144, 26, 116, SKY, 1.4, 50); s.light('sky', 130, 26, 150, SKY, 1.1, 40); s.light('work', 144, 19, 128, WORK, 1.2, 20);
  s.beacon(147.6, 15.8, 131.6, AMBER, 1.7, 26); s.light('sign', 192, 23, 92, GREEN, 1, 14); s.lamp(82, 24, 126, COOL, 1.2, 34);

  s.enemy('C5', 142.4, 15.8, 126.6, [-1, -0.4]); s.enemy('T06', 146, T, 180, [-0.3, -1]);
  s.enemy('G21', 108, L, 116, [1, -1]); s.enemy('G22', 112, 0, 100, [-1, 0]); s.enemy('G23', 172, 0, 112, [-1, -0.4]); s.enemy('G24', 150, T, 79, [-1, 0.2]);

  s.guide('move', [146, L, 82], '主製造ホール 地下階');
  s.guide('move', [124, L, 101], '溶解炉の北を西へ');
  s.guide('move', [95, L, 108.6], '第1昇降口へ');
  s.guide('move', [80, L, 110], '第1昇降口の南');
  s.guide('move', [83, L, 97], '第1昇降口');
  s.guide('climb', [94, 0, 97], '主床へ飛行');
  s.guide('move', [106.4, 0, 98], '点検床の下を出る');
  s.guide('control', [106.6, 0, 112], '制御砲台 C5 を破壊', { controlId: 'C5' });
  s.guide('move', [108, 0, 97.2], '大型プレスの北へ');
  s.guide('move', [160, 0, 97.2], '主床を東へ');
  s.guide('move', [180, 0, 96], '制御室の壁際');
  s.guide('climb', [188, T, 93], '環状回廊へ飛行');
  s.guide('barrier', [192, T, 92], '隔壁 B5', { barrierId: 'B5' });
  s.climb('K5', [83, L, 97], [94, 0, 97]); s.climb('K6', [180, 0, 96], [188, T, 93]);
}

/** S14 出荷倉庫: 南北に延びる高層ラックの間を縫って東へ抜ける */
export function buildS14(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallPanel', 'wall', 9] });
  s.frame('P13', 'barrierFrame', 1, 0.4, 2); s.frame('P14', 'pillar');

  // 入荷側の中二階 (y12)
  s.deck('platform', [200, 214], [78, 106], 12, 1, 0, [[213, 79], [213, 92], [213, 105]]);
  s.block('crate', 203, 81.4, 3.4, 3.4, 12, 2.6, 1); s.block('lowWall', 211, 101, 1.2, 6, 12, 1.4);
  s.block('machine', 206, 92, 8, 12, 0, 6, 1); s.block('generator', 206, 80.6, 8, 4, 0, 4.4, 0);

  // 高層ラック [x, z範囲, 高さ]。列ごとに切れ目をずらし、直進できないようにする
  const racks: [number, Range, number][] = [
    [224, [78, 100], 13], [224, [109, 134], 15.6], [224, [143, 160], 13],
    [236.5, [86, 118], 15.6], [236.5, [127, 152], 13],
    [249, [78, 94], 10.4], [249, [103, 128], 15.6], [249, [137, 160], 15.6],
    [261.5, [86, 112], 13], [261.5, [121, 146], 10.4],
    [274, [78, 102], 15.6], [274, [111, 130], 13], [274, [139, 160], 13],
  ];
  racks.forEach(([x, z, h], i) => s.span('rack', [x - 2.2, x + 2.2], [0, h], z, i % 4));
  for (const [x, z, y, v] of [[224, 90, 13, 0], [236.5, 100, 15.6, 2], [249, 116, 15.6, 4], [261.5, 134, 10.4, 1], [274, 146, 13, 3]]) s.block('container', x, z, 3, 10, y, 3, v);

  // 通路の荷・仕分けコンベア・無人搬送車
  s.span('conveyor', [284, 288], [0, 1.3], [84, 130]); for (const z of [92, 104, 118]) s.block('crate', 286, z, 2.8, 2.8, 1.3, 2.4, z % 5);
  for (const [x, z, h, v] of [[227.8, 97, 2.6, 1], [240.4, 112, 2.6, 0], [253, 99, 5.2, 3], [265.4, 141, 2.6, 2], [230, 139, 5.2, 4], [280, 124, 2.6, 5]]) s.block('crate', x, z, 3, 3, 0, h, v);
  s.block('vehicle', 217, 128, 3.4, 6, 0, 3.6, 1); s.block('vehicle', 267.4, 90, 3.4, 6, 0, 3.6, 4); s.block('vehicle', 255.4, 154, 3.4, 6, 0, 3.6, 2);
  s.stack('crate', 210, 154, 3.4, 3.4, 0, 2.6, 3, 0); s.stack('crate', 206, 140, 3.4, 3.4, 0, 2.6, 2, 3); s.block('container', 208, 118, 12, 3, 0, 3, 5); s.block('lowWall', 289, 148.6, 1.2, 9, 0, 5.2);
  // 自動倉庫クレーンの櫓（砲台）と走行桁
  s.block('machine', 288, 80.4, 9, 7, 0, 7.4, 2); s.block('platform', 288, 80.6, 10.4, 8.4, 7.4, 0.6);
  for (const z of [98, 132]) s.span('beam', [200, 296], [20.4, 22], [z - 0.8, z + 0.8]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12, w: 1.4, d: 0.7 },
    runs: [{ type: 'pipe', y: 17.2, size: 0.7 }, { type: 'pipe', y: 18.2, size: 0.5, color: 0x4d7f78 }, { type: 'duct', y: 23, size: 1.8 }, { type: 'cable', y: 16.2, size: 0.4 }],
    panels: [
      { type: 'window', w: [5, 8], h: [2.4, 3.2], y: [18.8, 19.2], depth: 0.2, weight: 2 }, { type: 'stain', w: [2, 6], h: [3, 7], y: [0.5, 9], depth: 0.06, weight: 3 },
      { type: 'poster', w: [1.8, 2.8], h: [1.8, 2.6], y: [2, 3], depth: 0.05, weight: 2 }, { type: 'vent', w: [2, 3], h: [1.6, 2.2], y: [10, 13], depth: 0.4, weight: 1 },
    ],
    panelsPerBay: 3, truss: { every: 12, along: 'x', depth: 2.4 },
    ceiling: [{ type: 'skylight', size: [8, 11], drop: 0.15, count: 9 }], grime: 1.2,
  });
  doorSign(s, 0, 'P13', false); doorSign(s, 0, 'P14', true); sectorNumber(s, 0, 's', 214, 5, 9);
  racks.forEach(([x, z], i) => { s.decor('sign', [x - 1.6, x + 1.6], [6.4, 8.4], [z[1] + 0.02, z[1] + 0.16], '+z', { text: `${'ABCDE'[Math.floor((x - 224) / 12.4)]}-${i + 1}`, color: AMBER }); s.decor('hazardStripe', [x - 2.2, x + 2.2], [0, 0.04], [z[0] - 1, z[0]], '+y'); });
  edgeStripe(s, [213.3, 214], [78, 106], 12);
  s.floorArrow(219, 104, 0, '+z'); s.floorArrow(230, 122, 0, '+x', 4); s.floorArrow(243, 132, 0, '+x', 4); s.floorArrow(268, 116, 0, '+x', 4); s.floorArrow(281, 142, 0, '+x');
  for (const [x, z] of [[218, 92], [218, 136], [230.4, 110], [230.4, 146], [242.8, 98], [242.8, 134], [255, 112], [255, 146], [267.8, 100], [267.8, 128], [284, 146], [286, 104]]) s.lamp(x, 19, z, WHITE, 1.3, 26);
  s.lamp(207, 22, 92, SODIUM, 1.2, 22); s.light('sky', 246, 24, 120, SKY, 1, 46); s.beacon(283.4, 8, 84, RED, 1.2, 18); s.light('sign', 292, 13, 146, GREEN, 1, 14); s.light('work', 288, 11, 80, WORK, 0.9, 14);

  s.enemy('T07', 287, 8, 80.6, [-1, 0.5]); s.enemy('G25', 243, 0, 103, [-1, 0]); s.enemy('G26', 269, 0, 152, [-1, -0.3]);

  s.guide('move', [207, 12, 92], '中二階');
  s.guide('drop', [218.6, 0, 104.6], '倉庫の床へ降りる');
  s.guide('move', [230.4, 0, 104.6], 'ラックA列の切れ目');
  s.guide('move', [230.4, 0, 122.5], 'A-B間の通路');
  s.guide('move', [242.8, 0, 122.5], 'ラックB列の切れ目');
  s.guide('move', [242.8, 0, 132.5], 'B-C間の通路');
  s.guide('move', [255.2, 0, 132.5], 'ラックC列の切れ目');
  s.guide('move', [255.2, 0, 116.5], 'C-D間の通路');
  s.guide('move', [267.8, 0, 116.5], 'ラックD列の切れ目');
  s.guide('move', [267.8, 0, 134.5], 'D-E間の通路');
  s.guide('move', [281, 0, 134.8], '東の出荷口へ');
  s.guide('move', [294, 0, 143], '出荷倉庫 東出口');
}

/** S15 外周搬送路: 屋根付きの広い搬送路。南西の高架は途中で崩落している */
export function buildS15(s: SectorBuilder): void {
  // 高架 x[184,244] は盛土、x[244,266] は崩落穴。その範囲の路面は張らない
  const gone = { x: [182, 266] as Range, z: [188, 218] as Range };
  s.shell(0, { floor: 'floor', wall: ['wallPanel', 'wall', 6] });
  s.shell(1, { floor: 'floor', wall: ['wallPanel', 'wall', 12], floorHoles: [gone] });
  s.frame('P14', 'pillar'); s.frame('P15', 'barrierFrame', 1, 0.4, 2);
  const D = 9, P = -6;

  // 盛土の高架と崩落穴（底 y-6）
  s.span('wall', [182, 244], [P - 2, D - 1], [188, 218], 1); s.span('floor', [182, 244], [D - 1, D], [190, 216], 1);
  s.span('floor', [244, 268], [P - 2, P], [188, 218]); s.span('wallBrick', [266, 268], [P, -2], [190, 216]);
  s.span('wallBrick', [244, 268], [P, 0], [188, 190]); s.span('wallBrick', [244, 268], [P, 0], [216, 218]);
  s.block('pillar', 255, 197, 3.4, 5, P, 7.4); s.block('pillar', 255, 210, 3.4, 5, P, 5); s.block('debris', 250, 203, 8, 7, P, 1.8); s.block('debris', 261, 206, 5, 9, P, 2.6); s.block('debris', 248, 212, 5, 5, P, 2.8); s.block('beam', 258, 201, 1, 9, P, 3);

  // 東区間: 検問・乗り捨てられた車列・コンクリート防護柵
  s.block('lowWall', 302.6, 157, 5.2, 1.4, 0, 1.4); for (const [x, z, d] of [[319, 172, 12], [309, 184, 8]]) s.block('lowWall', x, z, 1.4, d, 0, 1.4);
  s.block('vehicle', 316, 144, 4, 12, 0, 4.8, 0); s.block('vehicle', 305, 172, 4, 10, 0, 4.6, 2); s.block('container', 324, 163, 3, 12, 0, 3, 1); s.block('container', 324, 148, 3, 12, 0, 3, 4); s.block('machine', 324.4, 134, 5, 5, 0, 5.4, 1); s.stack('crate', 304, 134, 3.4, 3.4, 0, 2.6, 2, 3);
  s.span('wallPanel', [313, 319], [0, 4.8], [154, 160], 2); s.span('platform', [312.4, 319.6], [4.8, 5.4], [153.4, 160.6]);
  // 南区間（路面 y0）
  s.block('vehicle', 296, 195.4, 12, 4, 0, 4.8, 3); s.block('vehicle', 283, 209.6, 12, 4, 0, 4.6, 5); s.block('lowWall', 303, 209, 1.4, 10, 0, 5.2); s.block('lowWall', 274, 197, 1.4, 8, 0, 1.4); s.stack('crate', 292, 213, 3.2, 3.2, 0, 2.6, 2, 0); s.block('debris', 270.4, 211, 5, 5, 0, 1.6);
  s.block('pedestal', 322, 208, 7, 7, 0, 2.8);
  // 高架上
  s.block('vehicle', 232, 195.4, 12, 4, D, 4.6, 1); s.block('lowWall', 222, 209.6, 1.4, 9, D, 5.2); s.block('lowWall', 210, 197.4, 9, 1.4, D, 1.4); s.block('container', 206, 211.6, 12, 3, D, 3, 2); s.block('crate', 238, 211, 3.2, 3.2, D, 2.6, 4); s.block('crate', 214, 193, 3, 3, D, 5.2, 0);
  s.block('pedestal', 191, 212, 6, 6, D, 2.4); s.block('machine', 187, 193, 4.4, 4.4, D, 4.6, 0);
  // 屋根の門型柱と案内標識の桁
  for (const z of [142, 166]) s.span('beam', [300, 328], [17, 18.6], [z - 0.8, z + 0.8]);
  for (const x of [204, 234, 272, 300]) s.span('beam', [x - 0.8, x + 0.8], [18.6, 20.2], [190, 216]);

  const panels = [
    { type: 'window' as const, w: [7, 9.5] as Range, h: [4, 5.4] as Range, y: [11, 12] as Range, depth: 0.2, weight: 4 }, { type: 'stain' as const, w: [2, 6] as Range, h: [2, 5] as Range, y: [0.5, 5] as Range, depth: 0.06, weight: 3 },
    { type: 'crack' as const, w: [2, 5] as Range, h: [2, 5] as Range, y: [0.5, 8] as Range, depth: 0.06, weight: 2 }, { type: 'poster' as const, w: [2, 3] as Range, h: [1.8, 2.4] as Range, y: [2, 3] as Range, depth: 0.05, weight: 1 },
  ];
  const runs = [{ type: 'pipe' as const, y: 19.4, size: 0.8 }, { type: 'cable' as const, y: 18.2, size: 0.4 }, { type: 'duct' as const, y: 21.8, size: 1.6 }];
  dress(s, 0, { pilaster: { look: 'pillar', every: 12, w: 1.8, d: 0.9, sides: ['w', 'e', 'n'] }, runs: runs.map((r) => ({ ...r, sides: ['w', 'e'] })), panels, panelsPerBay: 2, truss: { every: 10, along: 'z', depth: 1.8 }, ceiling: [{ type: 'skylight', size: [8, 10], drop: 0.15, count: 3 }], grime: 1.6 });
  dress(s, 1, { pilaster: { look: 'pillar', every: 12, w: 1.8, d: 0.9, sides: ['s', 'n'] }, runs: runs.map((r) => ({ ...r, sides: ['s', 'n'] })), panels: panels.map((p) => ({ ...p, y: [p.y[0] + 9, p.y[1] + 6] as Range })).filter((p) => p.type !== 'window'), panelsPerBay: 1, truss: { every: 12, along: 'x', depth: 1.8 }, ceiling: [{ type: 'skylight', size: [8, 10], drop: 0.15, count: 6 }], grime: 0 });
  doorSign(s, 0, 'P14', false); doorSign(s, 1, 'P15', true); sectorNumber(s, 0, 'e', 150, 6.4, 9);
  s.decor('sign', [271.05, 271.2], [14.4, 18.4], [196, 210], '+x', { text: '搬出ゲート この先▲\nDISPATCH GATE', color: GREEN });
  s.decor('sign', [307, 321], [13.4, 17], [165, 165.15], '-z', { text: '高架 通行止\nROAD CLOSED', color: AMBER });
  edgeStripe(s, [266, 266.8], [190, 216], 0); edgeStripe(s, [243.2, 244], [190, 216], D);
  for (let z = 134; z < 188; z += 9) s.decor('hazardStripe', [313.8, 314.2], [0, 0.03], [z, z + 4], '+y', { variant: 2 });
  for (let x = 274; x < 326; x += 9) s.decor('hazardStripe', [x, x + 4], [0, 0.03], [202.8, 203.2], '+y', { variant: 2 });
  for (let x = 188; x < 242; x += 9) s.decor('hazardStripe', [x, x + 4], [D, D + 0.03], [202.8, 203.2], '+y', { variant: 2 });
  s.floorArrow(311.6, 166, 0, '+z'); s.floorArrow(312, 194, 0, '-x'); s.floorArrow(276, 203, 0, '-x'); s.floorArrow(216, 201, D, '-x', 4); s.floorArrow(192, 203, D, '-x');
  for (const [x, z] of [[262, 194], [247, 206]]) { s.decor('sparks', [x - 1, x + 1], [P + 2, 0], [z - 1, z + 1], '+y'); s.decor('dust', [x - 6, x + 6], [P, 8], [z - 5, z + 5], '+y'); }

  for (const z of [138, 154, 170, 186]) s.lamp(312, 16, z, SODIUM, 1.5, 28);
  for (const x of [318, 296, 276]) s.lamp(x, 16.6, 203, SODIUM, 1.5, 28);
  for (const x of [238, 218, 196]) s.lamp(x, 17.4, 203, WHITE, 1.3, 26);
  s.light('sky', 255, 14, 203, SKY, 1.6, 34); s.light('work', 255, -2, 194, WORK, 1, 14); s.beacon(267.4, 0, 192, RED, 1.2, 16); s.beacon(267.4, 0, 214, RED, 1.2, 16); s.beacon(188.6, 11.4, 209.6, AMBER, 1.5, 20); s.light('sign', 188, 20, 203, GREEN, 1, 14); s.beacon(316, 5.4, 157, AMBER, 1, 14);

  s.enemy('C6', 191, D + 2.4, 212, [1, -0.3]); s.enemy('T08', 322, 2.8, 208, [-0.3, -1]); s.enemy('G27', 217, D, 201, [1, 0]);

  s.guide('move', [304.6, 0, 146], '外周搬送路へ');
  s.guide('move', [310.4, 0, 166], '車列の間を南へ');
  s.guide('move', [313.6, 0, 190], '南の角へ');
  s.guide('move', [308, 0, 199], '高架の手前へ');
  s.guide('move', [290, 0, 202], '車列の脇');
  s.guide('move', [269, 0, 204], '崩落箇所の縁');
  s.guide('climb', [240, D, 204], '高架へ飛行');
  s.guide('control', [226, D, 201.6], '制御砲台 C6 を破壊', { controlId: 'C6' });
  s.guide('move', [202, D, 203], '高架を西へ');
  s.guide('barrier', [188, D, 203], '隔壁 B6', { barrierId: 'B6' });
  s.climb('K7', [269, 0, 204], [240, D, 204]);
}

/** S16 搬出ゲート: 高台から見下ろす最終戦闘区画と、その西奥の脱出口 */
export function buildS16(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallPanel', 'wallPanel', 13] });
  s.shell(1, { floor: 'floorPlate', wall: ['wall', 'wallPanel', 7] });
  s.lining('I16', 'floorPlate', 'wallPanel');
  s.frame('P15', 'barrierFrame', 1, 0.4, 2); s.frame('I16', 'barrierFrame', 1.6, 0.5, 3);

  // 入口の高台 (y9) と、床へ降りる斜路
  s.span('wallPanel', [163, 180], [0, 8.4], [190, 220], 1); s.span('platform', [162, 180], [8.4, 9], [190, 220]);
  s.ramp([137, 162], [0, 9], [190, 199], '+x', 'ramp');
  s.block('lowWall', 163, 212, 1, 9, 9, 1.3); s.block('crate', 175, 216, 3.4, 3.4, 9, 2.6, 1); s.block('machine', 166, 216.6, 4, 4, 9, 5, 0);

  // 中央の検収島と防爆壁。左右どちらからでもゲートへ回り込める
  s.span('platform', [128, 146], [0, 2.4], [220, 234]); s.ramp([146, 153], [0, 2.4], [223, 231], '-x'); s.ramp([121, 128], [0, 2.4], [223, 231], '+x');
  s.block('console', 137, 227, 4, 6, 2.4, 3.2); s.span('beam', [129, 145], [10, 11], [221, 222.4]); s.span('beam', [129, 145], [10, 11], [231.6, 233]);
  for (const [x, z] of [[129.4, 221.4], [144.6, 221.4], [129.4, 232.6], [144.6, 232.6]]) s.block('pillar', x, z, 1.4, 1.4, 2.4, 7.6); s.span('platform', [128, 146], [11, 11.6], [220, 234]);
  for (const [x, z, w, d, h] of [[114, 210, 1.4, 12, 6], [114, 243, 1.4, 11, 6], [154, 238, 1.4, 10, 5.2], [127, 211, 12, 1.4, 5.2], [130, 247, 12, 1.4, 5.2], [151, 215, 8, 1.4, 1.4], [120, 256, 1.4, 7, 5.2], [106, 208, 7, 1.4, 1.4]]) s.block('lowWall', x, z, w, d, 0, h);
  // 出荷を待つ大型車両・荷・燃料槽
  s.block('vehicle', 168, 232, 4.2, 14, 0, 5, 0); s.block('vehicle', 160, 252, 14, 4.2, 0, 5, 2); s.block('vehicle', 124, 200, 13, 4.2, 0, 5, 4); s.stack('container', 174, 248, 3, 12, 0, 3, 3, 1); s.stack('container', 141, 256.6, 12, 3, 0, 3, 2, 3); s.block('container', 106, 197, 3, 12, 0, 3, 5);
  s.cyl('tank', 104.6, 248, 3.2, 0, 8.4, 0); s.cyl('tank', 104.6, 256, 3.2, 0, 8.4, 1); s.block('crate', 146, 242, 3.4, 3.4, 0, 2.6, 2); s.stack('crate', 118, 226, 3, 3, 0, 2.6, 1, 4); s.stack('crate', 172, 224, 3, 3, 0, 2.6, 1, 3);
  // ゲート脇の砲台櫓
  s.block('wallPanel', 105, 239, 7, 7, 0, 7, 2); s.block('platform', 105, 239, 8.4, 8.4, 7, 0.6); s.block('wallPanel', 105, 213.6, 7, 6, 0, 7, 2);
  for (const x of [118, 156]) s.span('beam', [x - 1, x + 1], [23, 25], [190, 260]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 13, w: 2, d: 1 },
    runs: [{ type: 'pipe', y: 15, size: 1 }, { type: 'pipe', y: 16.4, size: 0.6, color: 0x4d7f78 }, { type: 'duct', y: 26, size: 2 }, { type: 'cable', y: 14, size: 0.5 }],
    panels: [
      { type: 'window', w: [7, 9], h: [4, 5], y: [19, 20], depth: 0.2, weight: 3 }, { type: 'stain', w: [3, 7], h: [3, 7], y: [0.5, 8], depth: 0.06, weight: 3 }, { type: 'poster', w: [2, 3], h: [2, 2.8], y: [2, 3], depth: 0.05, weight: 1 },
      { type: 'warningLight', w: [0.6, 0.7], h: [0.7, 0.8], y: [11, 12], depth: 0.4, weight: 2, color: RED }, { type: 'crack', w: [2, 5], h: [2, 5], y: [1, 8], depth: 0.06, weight: 1 },
    ],
    panelsPerBay: 3, truss: { every: 12, along: 'x', depth: 2.6 },
    ceiling: [{ type: 'skylight', size: [10, 13], drop: 0.15, count: 8 }, { type: 'fan', size: [5, 6], drop: 0.8, count: 2 }], grime: 1.5,
  });
  dress(s, 1, { runs: [{ type: 'pipe', y: 11.4, size: 0.8 }, { type: 'cable', y: 10.4, size: 0.4 }], panels: [{ type: 'warningLight', w: [0.6, 0.7], h: [0.7, 0.8], y: [8, 9], depth: 0.4, weight: 2, color: GREEN }, { type: 'stain', w: [2, 4], h: [2, 4], y: [1, 5], depth: 0.06, weight: 1 }], panelsPerBay: 1, truss: { every: 6, along: 'x', depth: 1.2 }, grime: 1 });
  doorSign(s, 0, 'P15', false);
  s.onWall(0, 'w', 'sign', [217, 235], [16, 21], 0.3, { text: '搬出ゲート\nEXIT', color: GREEN }); sectorNumber(s, 0, 's', 128, 7, 11);
  s.onWall(1, 'w', 'sign', [220, 232], [5, 9], 0.2, { text: '工場外周 出口\nWAY OUT', color: GREEN });
  s.decor('lightShaft', [72, 94], [0, 12], [218, 234], '+x', { color: 0xbfe6f0 }); s.decor('dust', [102, 178], [0, 20], [192, 258], '+y');
  s.floorArrow(156, 208, 9, '-x', 4); s.floorArrow(122, 236, 0, '-x'); s.floorArrow(108, 226, 0, '-x', 7); s.floorArrow(88, 226, 0, '-x', 7);
  edgeStripe(s, [162, 162.7], [199, 220], 9); s.floorMark('hazardStripe', 102, 226, 2, 14, 0);

  for (const [x, z] of [[170, 205], [150, 204], [126, 206], [112, 226], [128, 240], [152, 232], [152, 252], [170, 240], [110, 250]]) s.lamp(x, 21.4, z, SODIUM, 1.6, 34);
  s.lamp(137, 9.4, 227, COOL, 1.2, 16); s.light('sky', 140, 28, 226, SKY, 1.5, 54); s.light('sign', 104, 17, 226, GREEN, 1.8, 26); s.light('sky', 80, 8, 226, 0xbfe6f0, 2.6, 34); s.light('work', 105, 11, 239, WORK, 0.9, 14);
  s.beacon(103, 15.4, 217, AMBER, 1.5, 20); s.beacon(103, 15.4, 235, AMBER, 1.5, 20); s.beacon(101.6, 7.6, 242, RED, 1.1, 16);

  s.enemy('T09', 105, 7.6, 239, [1, -0.4]); s.enemy('G28', 134, 0, 206, [1, 0]); s.enemy('G29', 121, 0, 239, [1, -0.4]); s.enemy('G30', 158, 0, 243, [1, -1]);

  s.guide('move', [174, 9, 203], '搬出ゲートの高台');
  s.guide('drop', [156, 0, 204.6], '最終区画へ降りる');
  s.guide('move', [136, 0, 215.4], '防爆壁の陰');
  s.guide('move', [118.6, 0, 217.4], '検収島の北側');
  s.guide('move', [111, 0, 226], '最終搬出ゲート');
  s.guide('exit', [82, 0, 226], '工場を脱出');
}
