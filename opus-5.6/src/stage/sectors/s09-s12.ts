import { cutRects, type SectorBuilder } from '../builder';
import { doorSign, dress, edgeStripe, sectorNumber } from '../dressing';
import { AMBER, COOL, GREEN, RED, SKY, SODIUM, WORK } from './palette';

/** S09 冷却設備: ポンプ室から遮熱壁の低い開口を抜け、冷却塔と浅水槽の屋内広場を西へ */
export function buildS09(s: SectorBuilder): void {
  // 浅水槽: 床より0.5m低い。段差は歩いて越えられる
  const basins = s.plan.pits!;
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallPanel', 10], floorHoles: basins });
  for (const b of basins) s.span('pool', b.x, [-2, b.y[0]], b.z);
  s.frame('P08', 'barrierFrame', 1, 0.4, 2); s.frame('P09', 'pillar');

  // 東のポンプ室。y12 の踊り場に着く
  s.deck('catwalk', [252, 284], [-110, -94], 12, 1, 0, [[253, -109], [268, -109], [283, -109], [253, -95.6]]);
  for (const [x, z, v] of [[272, -158, 0], [272, -144, 1], [272, -130, 2]] as const) { s.block('pedestal', x, z, 9, 8, 0, 0.8); s.block('machine', x, z, 6.4, 5.6, 0.8, 5, v); s.cyl('tank', x + 7.6, z, 2.2, 0, 7.6); }
  s.span('pipeBox', [262, 264], [6.6, 8.6], [-172, -122], 1); for (const z of [-168, -151, -124]) s.block('pillar', 263, z, 1.6, 1.6, 0, 6.6);
  s.block('generator', 247, -100, 7, 5, 0, 4.6, 1); s.block('lowWall', 249, -122, 1.2, 8, 0, 5.2); s.stack('crate', 259, -160, 3.2, 3.2, 0, 2.6, 2, 2); s.block('pipeBox', 250, -166, 3, 10, 0, 5.6, 2);

  // 遮熱壁: 踊り場の高さでは塞がり、床際の南北2か所だけが抜けている
  for (const r of cutRects({ x: [-180, -94], z: [0, 30] }, [{ x: [-177, -165], z: [0, 9] }, { x: [-123, -111], z: [0, 9] }])) s.span('wallPanel', [238, 241], r.z, r.x, 1);
  for (const z of [-177.4, -164.6, -123.4, -110.6]) s.block('pillar', 239.5, z, 4.2, 1.6, 0, 10);

  // 冷却塔3基と送風ダクト
  for (const [x, z, r, h] of [[214, -146, 11, 24], [184, -164, 11, 22], [200, -112, 10, 23]]) { s.cyl('pedestal', x, z, r + 1.4, 0, 1); s.cyl('coolingTower', x, z, r, 1, h); }
  s.span('pipeBox', [199, 206], [12, 14], [-155, -152], 2); s.span('pipeBox', [198.6, 200.6], [14, 16], [-141, -121.6], 2);

  // 水槽の縁石・仕切り・取水塔
  for (const [x, z, w, d, h] of [[168, -117, 14, 1.2, 1.4], [151, -139, 1.2, 9, 1.4], [168, -132, 1.2, 12, 5.2], [160, -147.4, 12, 1.2, 5.2]]) s.block('lowWall', x, z, w, d, -0.5, h);
  s.cyl('tank', 177, -124, 3, -0.5, 7); s.block('machine', 174, -140, 5, 4, -0.5, 5.6, 1); s.block('beam', 160, -126, 1.6, 1.6, -0.5, 14); s.block('catwalk', 160, -132, 3, 26, 13.5, 0.6);

  // 北西: 薬注室と屋根の砲台。南西: 出口下の弁室（壁沿いに y14 へ飛ぶ）
  s.span('wallPanel', [132, 150], [0, 6], [-178, -164], 2); s.span('platform', [131.4, 151], [6, 6.6], [-178.6, -163.4]);
  s.span('wallPanel', [130, 145], [0, 13], [-117, -97], 1); s.span('platform', [130, 145], [13, 14], [-117, -97]);
  s.block('generator', 135, -152, 6, 8, 0, 4.4, 0); s.cyl('tank', 136, -140, 3.4, 0, 9); s.cyl('tank', 136, -131, 3.4, 0, 7); s.block('pipeBox', 146, -156, 3, 8, 0, 5.4, 0);
  s.block('machine', 226, -118, 6, 8, 0, 5.6, 2); s.block('lowWall', 222, -104, 8, 1.2, 0, 5.2); s.block('machine', 180, -100, 9, 5, 0, 5.4, 0); s.stack('crate', 166, -101, 3.2, 3.2, 0, 2.6, 2, 3);
  s.block('crate', 187, -143, 3, 3, 0, 2.6, 1); s.block('pipeBox', 199, -174, 12, 3, 0, 5.2, 1); s.block('crate', 165, -157, 3.4, 3.4, 0, 2.6, 4); s.block('crate', 159, -165, 3, 3, 0, 5.2, 2);
  for (const x of [172, 206]) s.span('beam', [x - 1, x + 1], [25.6, 27.4], [-180, -94]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 14, w: 1.6, d: 0.8 },
    runs: [
      { type: 'pipe', y: 11, size: 1.2, color: 0x4d7f78 }, { type: 'pipe', y: 12.8, size: 0.8, color: 0x3f6f74 }, { type: 'pipe', y: 5.4, size: 0.6 },
      { type: 'duct', y: 26, size: 2 }, { type: 'cable', y: 10, size: 0.4 },
    ],
    panels: [
      { type: 'stain', w: [3, 7], h: [4, 9], y: [0.5, 14], depth: 0.06, weight: 5 }, { type: 'vent', w: [2.4, 3.6], h: [2, 3], y: [15, 18], depth: 0.4, weight: 2 },
      { type: 'fan', w: [3.4, 4.2], h: [3.4, 4.2], y: [19, 20], depth: 0.5, weight: 2 }, { type: 'crack', w: [2, 5], h: [2, 6], y: [1, 14], depth: 0.06, weight: 2 },
    ],
    panelsPerBay: 3,
    truss: { every: 14, along: 'x', depth: 2.6 },
    ceiling: [{ type: 'skylight', size: [9, 13], drop: 0.15, count: 10 }, { type: 'fan', size: [5, 6], drop: 0.8, count: 4 }],
    grime: 1.4,
  });
  doorSign(s, 0, 'P08', false); doorSign(s, 0, 'P09', true); sectorNumber(s, 0, 'n', 160, 9, 10);
  s.decor('sign', [241.05, 241.3], [9.8, 12], [-122, -112], '+x', { text: '冷却塔 南口\nCOOLING TOWERS', color: GREEN });
  s.decor('sign', [241.05, 241.3], [9.8, 12], [-176, -166], '+x', { text: '冷却塔 北口\nCOOLING TOWERS', color: 0xd9d2bd });
  s.decor('arrow', [145.02, 145.12], [4, 9], [-107, -105], '+x', { variant: 4, color: AMBER });
  edgeStripe(s, [252, 284], [-110, -109.3], 12); edgeStripe(s, [252, 252.7], [-109.3, -94], 12); edgeStripe(s, [144.3, 145], [-117, -97], 14);
  for (const [x, z] of [[214, -146], [184, -164], [200, -112]]) s.decor('steam', [x - 5, x + 5], [24, 30], [z - 5, z + 5], '+y');
  s.floorArrow(246, -117, 0, '-x', 4); s.floorArrow(222, -128, 0, '-x'); s.floorArrow(162, -110, 0, '-x'); s.floorArrow(151, -106, 0, '-x', 4);

  for (const [x, z] of [[262, -140], [256, -168], [266, -118]]) s.lamp(x, 20, z, COOL, 1.3, 28);
  for (const [x, z] of [[226, -132], [220, -168], [196, -130], [168, -152], [160, -108], [140, -142], [180, -108]]) s.lamp(x, 22, z, COOL, 1.5, 34);
  s.lamp(270, 21, -102, SODIUM, 1.2, 24); s.lamp(150, 20.6, -106, SODIUM, 1.4, 22);
  s.light('sky', 168, 28, -132, SKY, 1.4, 44); s.light('sky', 228, 28, -156, SKY, 1.2, 38); s.light('work', 141, 9.6, -170, WORK, 1, 18);
  s.beacon(131.4, 24, -98.6, AMBER); s.light('sign', 134, 23.6, -106, GREEN, 1, 14); s.beacon(145, 6.6, -178, RED, 1.1, 16);

  s.enemy('T03', 141, 6.6, -168, [1, 0.6]); s.enemy('G14', 222, 0, -134, [1, 0.3]); s.enemy('G15', 164, -0.5, -124, [1, 0]);

  s.guide('move', [266, 12, -99], '踊り場');
  s.guide('drop', [256, 0, -115], 'ポンプ室の床へ降りる');
  s.guide('move', [245, 0, -113], '遮熱壁 南口');
  s.guide('move', [233, 0, -116], '遮熱壁を抜ける');
  s.guide('move', [231.6, 0, -126.6], '冷却塔の広場');
  s.guide('move', [214, 0, -127], '冷却塔の間');
  s.guide('move', [190, 0, -127], '浅水槽の脇');
  s.guide('move', [186, 0, -112], '浅水槽の脇');
  s.guide('move', [150, 0, -107], '弁室の壁際');
  s.guide('climb', [138, 14, -106], '弁室の屋上へ飛行');
  s.climb('K4', [150, 0, -107], [138, 14, -106]);
}

/** S10 排気縦坑: y14 から地下 y-14 まで、途中足場を伝って降りる */
export function buildS10(s: SectorBuilder): void {
  s.shell(0, { floor: 'floorGrate', wall: ['wallBrick', 'wallPanel', 16] });
  s.frame('P09', 'pillar'); s.frame('P10', 'pillar'); s.lining('P10', 'floorPlate', 'wallBrick');

  s.slab('catwalk', [112, 126], [-117, -94], 14, 1); s.block('beam', 119, -116.4, 13, 1, 11.4, 1.6);
  s.slab('floorGrate', [90, 103], [-130, -113], 4, 1); s.slab('floorGrate', [109, 126], [-104, -94], -4, 1);
  for (const [x, z] of [[102.4, -113.6], [102.4, -129.4]]) s.block('pillar', x, z, 1.2, 1.2, -14, 17);
  s.block('pillar', 109.6, -103.4, 1.2, 1.2, -14, 9);
  // 排気筒と送風機
  s.cyl('silo', 116, -123, 5.4, -14, 40); s.span('pipeBox', [104, 111], [8, 10.6], [-124.4, -121.6], 2); s.block('machine', 98, -124, 7, 6, -14, 6, 0);
  s.block('generator', 121.4, -108, 6, 6, -14, 4.6, 1); s.cyl('tank', 94, -97.6, 2.6, -14, 6.4); s.block('crate', 105, -97, 3.2, 3.2, -14, 2.6, 3);
  s.block('crate', 123.6, -97, 3, 3, -4, 2.6, 1); s.block('console', 123.4, -114.6, 3, 1.6, 14, 1.8); s.block('pipeBox', 91.6, -121, 2.4, 6, 4, 4, 1);
  for (const y of [18, -7]) s.span('beam', [90, 126], [y, y + 1.4], [-112.6, -111.4]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12, w: 1.4, d: 0.7 },
    runs: [
      { type: 'pipe', y: 10.6, size: 0.9 }, { type: 'pipe', y: 24.6, size: 1.1, color: 0x8a5a2c }, { type: 'duct', y: 41, size: 2.2 }, { type: 'cable', y: 12, size: 0.4 }, { type: 'pipe', y: 38, size: 0.7 },
    ],
    panels: [
      { type: 'stain', w: [2, 6], h: [5, 11], y: [1, 32], depth: 0.06, weight: 5 }, { type: 'vent', w: [2.4, 3.6], h: [2, 3], y: [12.8, 22], depth: 0.4, weight: 2 }, { type: 'crack', w: [2, 4], h: [3, 7], y: [1, 34], depth: 0.06, weight: 2 },
    ],
    panelsPerBay: 5,
    truss: { every: 9, along: 'z', depth: 1.6 },
    ceiling: [{ type: 'fan', size: [9, 10], drop: 1, count: 1 }, { type: 'skylight', size: [6, 7], drop: 0.12, count: 2 }],
    grime: 1.8,
  });
  doorSign(s, 0, 'P09', false); doorSign(s, 0, 'P10', true); sectorNumber(s, 0, 'w', -122, 10, 7);
  s.onWall(0, 'w', 'sign', [-111, -101], [-0.6, 3.4], 0.15, { text: '-14m\n地下搬送階 B2', color: 0xd9d2bd, variant: 1 });
  s.onWall(0, 'w', 'arrow', [-107, -105], [7, 12], 0.12, { variant: 5, color: AMBER });
  edgeStripe(s, [112, 112.7], [-117, -94], 14); edgeStripe(s, [102.3, 103], [-130, -113], 4); edgeStripe(s, [90, 102.3], [-113.7, -113], 4); edgeStripe(s, [109, 126], [-104, -103.3], -4);
  s.decor('dust', [94, 122], [-14, 30], [-126, -98], '+y'); s.decor('steam', [103, 107], [-14, -4], [-122, -118], '+y');
  for (const x of [84, 74, 64]) s.lamp(x, -6.6, -106, SODIUM, 0.9, 16);
  s.floorArrow(100, -106, -14, '-x'); s.floorArrow(76, -106, -14, '-x');

  s.light('sky', 106, 28, -110, SKY, 1.6, 34); s.lamp(118, 21, -100, COOL, 1.2, 22); s.lamp(97, 12, -118, SODIUM, 1.2, 22); s.lamp(118, 4, -99, COOL, 1.1, 18);
  s.lamp(100, -5.4, -103, SODIUM, 1.3, 20); s.lamp(110, -3, -118, SODIUM, 1.1, 20); s.beacon(112.6, 14, -116.6, RED, 1.1, 14); s.beacon(102.4, 4, -113.6, RED, 1, 12);

  s.enemy('T04', 96, 4, -119, [1, 0.4]);

  s.guide('move', [116, 14, -106], '縦坑の縁');
  s.guide('drop', [104, -14, -106.5], '排気縦坑を降下');
  s.guide('move', [62, -14, -106], '地下連絡路');
}

/** S11 地下搬送区画: 本線軌道と、壁を隔てた西の保守坑に分かれる */
export function buildS11(s: SectorBuilder): void {
  // 軌道の路盤は床と面一に埋め込み、レールは装飾で示す（足を取られない）
  const beds = [31, 46].map((x) => ({ x: [x - 2.2, x + 2.2] as [number, number], z: [-114, 42] as [number, number] }));
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallBrick', 4], floorHoles: beds });
  s.frame('P10', 'pillar'); s.frame('P11', 'barrierFrame', 0.8, 0.4, 1.6);
  const F = -14, H = 10;

  // 本線と保守坑の隔壁。中ほどに1か所だけ抜け道
  s.span('wallBrick', [18, 20], [F, F + H], [-92, -44]); s.span('wallBrick', [18, 20], [F, F + H], [-32, 18]); s.span('wallBrick', [18, 20], [F + 8, F + H], [-44, -32]);
  for (const z of [-92, -44, -32, 18]) s.block('pillar', 19, z, 3, 2, F, H);

  // 軌道2条と車両
  for (const b of beds) s.span('floorPlate', b.x, [F - 2, F], b.z, 1);
  for (const x of [31, 46]) for (const o of [-0.95, 0.85]) s.decor('pipe', [x + o, x + o + 0.1], [F, F + 0.1], [-114, 42], '+z', { color: 0x8f9a98 });
  for (const [x, z, h, v, look] of [[31, -95, 5, 0, 'vehicle'], [46, -88, 5.2, 1, 'container'], [31, -58, 5, 2, 'vehicle'], [46, -50, 5, 3, 'vehicle'], [31, -4, 5, 4, 'vehicle'], [46, 10, 5.2, 5, 'container']] as const) s.block(look, x, z, 3.8, 14, F, h, v);
  // 防水隔壁: 左右互い違いに塞ぎ、長い見通しを切る
  s.span('wallBrick', [36, 56], [F, F + H], [-77, -75]); s.span('wallBrick', [20, 40], [F, F + H], [-25, -23]);
  s.block('pillar', 36, -76, 2.4, 3, F, H); s.block('pillar', 40, -24, 2.4, 3, F, H);
  // 積替えホームと荷
  s.span('platform', [20, 26], [F, F + 1.4], [-68, -46]); s.stack('crate', 23, -64, 3, 3, F + 1.4, 2.4, 2, 1); s.block('crate', 23, -51, 3, 3, F + 1.4, 2.4, 3);
  s.span('platform', [50.6, 56], [F, F + 1.4], [-20, 4]); s.block('machine', 53.6, -16, 3.6, 5, F + 1.4, 4.6, 1); s.block('crate', 53.4, 0, 3, 3, F + 1.4, 2.4, 0);
  for (const [x, z] of [[52, -84], [51.6, -60], [51.6, -36], [22.4, 8], [43, 39]]) s.block('pillar', x, z, 1.8, 1.8, F, H);
  s.block('crate', 26, -34, 3.2, 3.2, F, 5.2, 2); s.block('lowWall', 52, -44, 5, 1.2, F, 1.4); s.block('lowWall', 25, 14, 7, 1.2, F, 5.2); s.block('debris', 52, -92, 6, 4, F, 2.4); s.block('debris', 53.6, -96, 3, 3, F, 1.4);
  s.block('generator', 53, -66, 4, 8, F, 4.6, 0); s.block('crate', 35, 24, 3, 3, F, 2.6, 5);

  // 保守坑: 左右互い違いの配管束・集水槽・盤
  s.block('pipeBox', 7.6, -82, 7.2, 5, F, H, 0); s.block('pipeBox', 14.4, -66, 7.2, 5, F, H, 1); s.block('machine', 7, -52, 6, 6, F, 6.4, 0); s.block('pipeBox', 14.6, -22, 6.8, 6, F, H, 2);
  s.cyl('tank', 7.6, -9, 3.4, F, 8); s.block('pipeBox', 14.4, 4, 7.2, 4, F, H, 0); s.block('generator', 6.6, 12, 5, 6, F, 4.6, 1); s.block('console', 5.4, -38, 1.8, 5, F, 2.2); s.block('crate', 6.4, -96, 3, 3, F, 2.6, 4); s.stack('crate', 8, 34, 3.2, 3.2, F, 2.6, 2, 0);
  for (const z of [-74, -58, -30, -2]) s.span('beam', [4, 18], [F + 8.4, F + 9.6], [z - 0.6, z + 0.6]);

  // 南端の信号扱所の上に制御砲台
  s.block('wallPanel', 27, 36, 10, 9, F, 3.8, 3); s.block('platform', 27, 36, 11, 10, F + 3.8, 0.5);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 13.3, w: 1.6, d: 0.6 },
    runs: [{ type: 'pipe', y: 8.6, size: 0.9 }, { type: 'pipe', y: 7.6, size: 0.5, color: 0x4d7f78 }, { type: 'cable', y: 6.8, size: 0.35 }, { type: 'cable', y: 6.3, size: 0.35 }],
    panels: [
      { type: 'stain', w: [3, 7], h: [3, 6], y: [0.2, 3], depth: 0.06, weight: 5 }, { type: 'crack', w: [2, 5], h: [2, 5], y: [0.5, 4], depth: 0.06, weight: 3 },
      { type: 'vent', w: [1.8, 2.6], h: [1.2, 1.8], y: [4, 4.6], depth: 0.3, weight: 1 }, { type: 'warningLight', w: [0.5, 0.6], h: [0.6, 0.7], y: [4.6, 5.4], depth: 0.35, weight: 1, color: RED },
    ],
    panelsPerBay: 2, truss: { every: 8, along: 'z', depth: 0.9 }, grime: 1.6,
  });
  doorSign(s, 0, 'P10', false); doorSign(s, 0, 'P11', true); sectorNumber(s, 0, 'n', 40, -11, 8);
  s.decor('sign', [20.05, 20.25], [-9, -6.8], [-90, -80], '+x', { text: '本線軌道\nMAIN TRACK', color: SODIUM });
  s.decor('sign', [14, 18], [-7.4, -5.6], [-93.3, -93.05], '-z', { text: '保守坑\nSERVICE DRIFT', color: GREEN });
  for (const x of [31, 46]) for (const z of [-104, -30, 32]) s.floorMark('hazardStripe', x, z, 6, 0.8, F);
  s.floorArrow(38.6, -84, F, '+z'); s.floorArrow(38.6, -34, F, '+z', 4); s.floorArrow(11, -92, F, '+z'); s.floorArrow(12, 20, F, '+z'); s.floorArrow(38.6, 16, F, '+z');
  s.decor('steam', [5, 9], [F, F + 7], [-72, -68], '+y'); s.decor('steam', [11, 15], [F, F + 7], [-16, -12], '+y'); s.decor('dust', [22, 54], [F, F + 9], [-70, 0], '+y');

  for (const z of [-104, -88, -62, -40, -8, 10, 30]) s.lamp(38.6, -5.6, z, SODIUM, 1.3, 24);
  for (const z of [-88, -60, -38, -14, 8, 30]) s.lamp(11, -5.6, z, COOL, 0.9, 16);
  s.light('work', 27, -6, 36, WORK, 1, 14); s.beacon(22.4, -9.7, 32, AMBER, 1.5, 18); s.beacon(31.6, -9.7, 32, AMBER, 1.2, 14); s.beacon(54.8, -8, 20.4, RED); s.beacon(54.8, -8, 35.6, RED);

  s.enemy('C4', 27, F + 4.3, 36, [0.3, -1]); s.enemy('G16', 39, F, -56, [0, -1]); s.enemy('G17', 38.6, F, -4 + 14, [0, -1]);

  s.guide('move', [50, F, -106], '地下搬送区画へ');
  s.guide('move', [38.6, F, -98], '本線軌道を南へ');
  s.guide('move', [38.6, F, -84], '本線軌道');
  s.guide('move', [30, F, -77.6], '防水隔壁の抜け口');
  s.guide('move', [30, F, -72], '防水隔壁を抜ける');
  s.guide('move', [38.6, F, -68], '積替えホームの脇');
  s.guide('move', [38.6, F, -34], '本線軌道');
  s.guide('move', [46, F, -26.4], '防水隔壁の抜け口');
  s.guide('move', [46, F, -20], '防水隔壁を抜ける');
  s.guide('move', [39.4, F, -10], '本線軌道');
  s.guide('control', [39.4, F, 6], '制御砲台 C4 を破壊', { controlId: 'C4' });
  s.guide('move', [40, F, 24], '信号扱所の前');
  s.guide('barrier', [52, F, 28], '隔壁 B4', { barrierId: 'B4' });
}

/** S12 地下貯留槽: 丸柱の森と越流壁。見通しが細切れになる */
export function buildS12(s: SectorBuilder): void {
  const sumps = s.plan.pits!;
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wall', 5], floorHoles: sumps });
  for (const b of sumps) s.span('pool', b.x, [-16, b.y[0]], b.z);
  s.frame('P11', 'barrierFrame', 0.8, 0.4, 1.6); s.frame('P12', 'pillar'); s.lining('P12', 'floor', 'wallBrick');
  const F = -14, H = 10;

  // 丸柱の森: 行ごとに半スパンずらす。大型設備と動線に掛かる柱は省く
  const skip = (x: number, z: number): boolean => (x < 75 && z > 18 && z < 38) || (x > 98 && x < 118 && z > 20 && z < 40) || (x > 138 && z > 50) || (x > 116 && x < 136 && z > 6 && z < 24);
  for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) {
    const x = 66 + i * 13.4 + (j % 2 ? 6.7 : 0), z = -13 + j * 13.6;
    if (x > 156 || skip(x, z)) continue;
    s.cyl('pillar', x, z, (i + j) % 3 === 0 ? 2.1 : 1.6, sumps.some((b) => x > b.x[0] && x < b.x[1] && z > b.z[0] && z < b.z[1]) ? -14.5 : F, H, (i + j) % 4);
  }
  // 中央のポンプ棟と沈殿槽
  s.span('wallPanel', [101, 114], [F, F + H], [24, 36], 1); s.block('machine', 107.5, 21.6, 6, 3.4, F, 4.4, 1);
  s.cyl('tank', 78, 10, 5.4, F, 7.4, 0); s.cyl('tank', 148, 22, 5.4, F, 7.4, 1); s.cyl('tank', 141, -10, 4.6, F, 6.4, 2);
  // 越流壁: 2.2m は跳び越え、5.2m は身を隠す
  for (const [x, z, w, d, h] of [[74, 46, 16, 1.2, 5.2], [88, 20, 1.2, 12, 2.2], [91.4, 47, 1.2, 11, 5.2], [118, 34, 1.2, 14, 2.2], [122, -4, 12, 1.2, 5.2], [134, 32, 1.2, 12, 5.2], [100, 55, 12, 1.2, 2.2], [66, -4, 9, 1.2, 2.2], [146, 40, 10, 1.2, 2.2]]) s.block('lowWall', x, z, w, d, F, h);
  // 砲座・配管・瓦礫
  s.block('pedestal', 126, 15, 7, 7, F, 2.6); s.block('platform', 126, 15, 7.8, 7.8, F + 2.6, 0.4);
  for (const z of [2, 50]) s.span('pipeBox', [60, 160], [F + 7.4, F + 8.6], [z - 0.6, z + 0.6], 2);
  s.block('debris', 68, 56, 6, 5, F, 2); s.block('debris', 86, -8, 4, 3, F, 1.2); s.block('crate', 156, 2, 3, 3, F, 2.6, 2); s.block('generator', 155, -15, 6, 5, F, 4, 0); s.block('machine', 96, -17.4, 6, 4, F, 5.4, 2);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 14, w: 1.6, d: 0.7 },
    runs: [{ type: 'pipe', y: 8.8, size: 0.8, color: 0x4d7f78 }, { type: 'pipe', y: 7.8, size: 0.5 }, { type: 'cable', y: 6.8, size: 0.35 }],
    panels: [
      { type: 'stain', w: [4, 8], h: [4, 7], y: [0.2, 2], depth: 0.06, weight: 6 }, { type: 'crack', w: [2, 5], h: [2, 6], y: [0.5, 3], depth: 0.06, weight: 3 },
      { type: 'vent', w: [2, 3], h: [1.6, 2.2], y: [3.6, 4.4], depth: 0.4, weight: 2 },
    ],
    panelsPerBay: 2, truss: { every: 12.5, along: 'x', depth: 0.8 }, grime: 2,
  });
  doorSign(s, 0, 'P11', false); doorSign(s, 0, 'P12', true); sectorNumber(s, 0, 'w', 6, -11, 7);
  s.onWall(0, 'e', 'sign', [20, 30], [-9.4, -6.4], 0.12, { text: '貯留水位 危険\nDANGER DEEP', color: AMBER, variant: 1 });
  s.floorArrow(76, 29, F, '+x'); s.floorArrow(100, 45, F, '+x'); s.floorArrow(138, 46, F, '+x'); s.floorArrow(146, 58, F, '+z');
  for (const [x, z] of [[84, 30], [120, 6], [148, 34], [104, -14]]) s.decor('steam', [x - 1, x + 1], [F, F + 7], [z - 1, z + 1], '+y');

  for (const [x, z, c] of [[68, 28, SODIUM], [90, 48, COOL], [84, 0, COOL], [112, 44, SODIUM], [112, 8, COOL], [138, 6, COOL], [142, 44, SODIUM], [152, -12, COOL], [126, 24, SODIUM], [98, 14, COOL], [70, 54, COOL], [72, -8, SODIUM], [122, 58, COOL]] as const) s.lamp(x, -5.4, z, c, 1.2, 24);
  s.light('sky', 100, -6, -4, SKY, 1.1, 24); s.light('work', 146, -7, 62, WORK, 1, 14); s.light('sign', 146, -6, 60, GREEN, 0.8, 12);

  s.enemy('T05', 126, F + 3, 15, [-1, 0.4]); s.enemy('G18', 98, F, 48, [-1, -0.4]); s.enemy('G19', 128, F, 38, [-1, 0]); s.enemy('G20', 112, F, 4, [-1, 0.6]);

  s.guide('move', [65, F, 28], '地下貯留槽へ');
  s.guide('move', [79, F, 34.6], '柱の森を東へ');
  s.guide('move', [95, F, 35.4], 'ポンプ棟の西');
  s.guide('move', [99.6, F, 45.4], 'ポンプ棟の南');
  s.guide('move', [136.6, F, 46], '沈殿槽の縁');
  s.guide('move', [146, F, 58], '南東の出口へ');
  s.guide('move', [146, F, 69], '主製造ホールへの連絡路');
}
