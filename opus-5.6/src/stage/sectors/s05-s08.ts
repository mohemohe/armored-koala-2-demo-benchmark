import type { SolidLook } from '../../core/types';
import { cutRects, type SectorBuilder } from '../builder';
import { doorSign, dress, edgeStripe, sectorNumber } from '../dressing';
import type { Range } from '../layout';
import { AMBER, COOL, GREEN, RED, SKY, SODIUM, WHITE, WORK } from './palette';

/** S05 組立ライン: 2本の組立コンベアと塗装ブース。西端の管制室の上に制御砲台 C2 */
export function buildS05(s: SectorBuilder): void {
  s.shell(0, { floor: 'floorPlate', wall: ['wallPanel', 'wall', 8] });
  s.frame('P04', 'pillar'); s.frame('P05', 'barrierFrame', 1, 0.4, 2);
  const F = 24;

  // A線（北側）: 組みかけの躯体を載せたコンベアと溶接腕
  for (const [a, b] of [[190, 212], [217, 243], [248, 276]] as Range[]) s.span('conveyor', [a, b], [F, F + 1.2], [21.4, 26.6]);
  for (const [x, h, v] of [[196, 5.4, 0], [207, 4.2, 1], [222, 6, 2], [237, 5.4, 0], [254, 4.6, 1], [268, 6, 2]]) s.block('machine', x, 24, 5.4, 4.4, F + 1.2, h, v);
  for (const [x, z] of [[201.5, 19.4], [201.5, 28.8], [229.5, 19.4], [231, 28.8], [261, 28.8], [261, 19.4]]) {
    s.block('pedestal', x, z, 3.4, 3, F, 0.9); s.block('robotArm', x, z, 2.4, 2.4, F + 0.9, 6);
  }
  // B線（南側）と塗装ブース。ブースは中を通れ、屋根にも乗れる
  for (const [a, b] of [[186, 234], [240, 256]] as Range[]) s.span('conveyor', [a, b], [F, F + 1.2], [51.4, 56.6]);
  for (const [x, h, v] of [[191, 4.6, 3], [213, 5, 4], [228, 5, 3], [248, 6, 4]]) s.block('machine', x, 54, 5.4, 4.4, F + 1.2, h, v);
  s.span('wallPanel', [206, 236], [F, F + 9], [43, 44]); s.span('wallPanel', [206, 236], [F, F + 9], [64, 65]);
  s.span('platform', [205, 237], [F + 9, F + 9.8], [42.4, 65.6]);
  s.block('robotArm', 198.6, 48.8, 2.4, 2.4, F, 6.4); s.block('robotArm', 255, 59.4, 2.4, 2.4, F, 6.4);

  // 中央通路をまたぐ門型架台と高架歩廊
  for (const x of [196, 246]) {
    for (const z of [13.6, 36, 67]) s.block('pillar', x, z, 1.8, 1.8, F, 16);
    s.span('beam', [x - 0.8, x + 0.8], [35.2, 36.8], [10, 70]);
  }
  s.span('catwalk', [197, 245], [31.4, 32], [33.6, 38.4]);

  // 西端の管制室: 屋上に制御砲台
  s.span('wallPanel', [164, 180], [F, F + 7], [46, 64], 2);
  s.span('platform', [164, 181], [F + 7, F + 7.6], [45, 65]);
  s.span('glass', [180, 180.6], [F + 3, F + 6], [48, 62]);
  s.block('generator', 167, 61, 4, 5, F + 7.6, 3);

  // 部品棚・荷・検査台
  s.span('rack', [262, 265.4], [F, F + 8], [32.6, 44.6]); s.span('rack', [268, 282], [F, F + 8], [66.4, 69.8]); s.span('rack', [242, 256], [F, F + 6], [66.6, 69.8]);
  s.span('rack', [212, 226], [F, F + 6.6], [10.4, 13.4]);
  s.block('lowWall', 217, 34, 1.2, 6, F, 5.2); s.block('lowWall', 184.6, 34, 1.2, 8, F, 5.2); s.block('console', 235, 31.4, 5, 1.6, F, 1.8);
  s.stack('crate', 240, 33, 3.2, 3.2, F, 2.6, 2, 1); s.block('crate', 259.6, 39, 3, 3, F, 2.6, 4); s.block('crate', 206, 40, 2.8, 2.8, F, 2.6, 0);
  s.stack('crate', 187, 14, 3.4, 3.4, F, 2.6, 2, 3); s.block('vehicle', 272, 37, 3, 6, F, 3.4, 2); s.block('container', 270, 13, 12, 3, F, 3, 5);
  s.block('crate', 196.6, 61.6, 3.4, 3.4, F, 5.2, 2); s.block('console', 278, 60, 2, 5, F, 2.2);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12, w: 1.4, d: 0.8 },
    runs: [
      { type: 'pipe', y: 10, size: 0.6, color: 0x4d7f78 }, { type: 'pipe', y: 10.9, size: 0.6 }, { type: 'duct', y: 13.6, size: 1.7 },
      { type: 'cable', y: 9.2, size: 0.4 }, { type: 'cable', y: 12.1, size: 0.4 },
    ],
    panels: [
      { type: 'window', w: [5, 7.5], h: [2.6, 3.4], y: [4.6, 5.2], depth: 0.2, weight: 3 },
      { type: 'stain', w: [2, 6], h: [2, 6], y: [1, 6], depth: 0.06, weight: 3 },
      { type: 'poster', w: [1.6, 2.6], h: [1.8, 2.6], y: [1.8, 2.6], depth: 0.05, weight: 2 },
      { type: 'vent', w: [2, 3], h: [1.4, 2], y: [7, 7.6], depth: 0.35, weight: 2 },
      { type: 'warningLight', w: [0.5, 0.6], h: [0.6, 0.7], y: [5, 7], depth: 0.4, weight: 1, color: RED },
    ],
    panelsPerBay: 2,
    truss: { every: 10, along: 'x', depth: 2.2 },
    ceiling: [
      { type: 'skylight', size: [8, 11], drop: 0.15, count: 8 }, { type: 'duct', size: [1.6, 2.2], drop: 1.6, count: 6 },
      { type: 'chain', size: [0.3, 0.4], drop: 5, count: 10 },
    ],
    grime: 1.2,
  });
  doorSign(s, 0, 'P04', false); doorSign(s, 0, 'P05', true);
  sectorNumber(s, 0, 'e', 30, 30, 8);
  s.decor('sign', [205.8, 205.98], [30, 32.4], [48, 58], '-x', { text: '塗装ブース 2\nPAINT BOOTH', color: 0xd9d2bd });
  s.decor('sign', [236.02, 236.2], [30, 32.4], [48, 58], '+x', { text: '塗装ブース 2\nPAINT BOOTH', color: 0xd9d2bd });
  for (const x of [201.5, 229.5, 261]) { s.decor('sparks', [x - 1, x + 1], [26, 29], [21, 23.4], '+y'); s.floorMark('hazardStripe', x, 32, 8, 0.7, F); }
  for (const x of [196, 246]) for (const z of [24, 54]) s.decor('hook', [x - 0.7, x + 0.7], [32, 35.2], [z - 0.7, z + 0.7], '-y');
  s.floorArrow(272, 48, F, '-x'); s.floorArrow(236, 36, F, '-x'); s.floorArrow(190, 38.6, F, '-x'); s.floorArrow(181, 26, F, '-z');
  edgeStripe(s, [180.4, 181], [45, 65], 31.6); edgeStripe(s, [205, 237], [42.4, 43], 33.8);

  for (const x of [186, 208, 236, 262]) s.lamp(x, 34.6, 30, WHITE, 1.4, 30);
  for (const x of [200, 246, 274]) s.lamp(x, 34.6, 52, SODIUM, 1.3, 28);
  for (const x of [214, 228]) s.lamp(x, 32, 48, COOL, 1.1, 18);
  s.light('work', 172, 35, 56, WORK, 1.1, 18); s.light('sky', 224, 38, 18, SKY, 1.1, 34); s.light('sky', 262, 38, 60, SKY, 1, 30); s.light('sign', 172, 34, 13, GREEN, 1, 14);
  s.beacon(168.4, 31.6, 47, AMBER, 1.6, 22); s.beacon(178.6, 31.6, 47, AMBER, 1.2, 16);
  s.light('work', 201.5, 28, 22, 0x9fd0ff, 0.9, 12); s.light('work', 261, 28, 22, 0x9fd0ff, 0.9, 12);

  s.enemy('C2', 175.5, 31.6, 53, [1, -0.3]);
  s.enemy('G05', 224, F, 37, [1, 0.2]); s.enemy('G06', 246, F, 16, [1, 0.6]); s.enemy('G07', 192, F, 42.6, [1, 0]);

  s.guide('move', [278, F, 48], '組立ラインへ進入');
  s.guide('move', [259, F, 48], '部品棚の陰');
  s.guide('move', [250, F, 39.6], '中央通路へ');
  s.guide('move', [222, F, 40], '塗装ブースの脇');
  s.guide('move', [212.6, F, 40], '遮蔽板の裏へ');
  s.guide('control', [209.6, F, 36], '制御砲台 C2 を破壊', { controlId: 'C2' });
  s.guide('move', [191, F, 31], '管制室の前');
  s.guide('move', [180, F, 25], '隔壁 B2 へ');
  s.guide('barrier', [172, F, 14.5], '隔壁 B2', { barrierId: 'B2' });
}

/** S06 検査棟: 連絡橋を渡った先の検査ブース群。ブース屋上が歩ける上階になる */
export function buildS06(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wall', 'wallPanel', 7] });
  s.shell(1, { floor: 'floorGrate', wall: ['wallPanel', 'wallPanel', 5] });
  s.lining('I06', 'floorPlate', 'wallPanel');
  s.frame('P05', 'barrierFrame', 0.6, 0.4, 0.01); s.frame('I06', 'pillar');
  const F = 24, D = 31;

  // 連絡橋: 筋交い柱と積み残しの荷
  for (const z of [-26, -16, -6]) for (const x of [166.5, 177.5]) s.block('beam', x, z, 1, 1.4, F, 10);
  s.block('crate', 168, -2.4, 3.2, 3.2, F, 2.6, 2); s.stack('crate', 176.2, -11, 3.2, 3.2, F, 2.6, 2, 4); s.block('machine', 168, -21.4, 3.2, 4, F, 5, 1);

  // 北ブース列（3室）。屋上は斜路で上がれる
  const walls = (xs: number[], z: Range, front: number, doors: [number, number][]): void => {
    for (const x of xs) s.span('wallPanel', [x - 0.6, x + 0.6], [F, D - 0.8], z);
    for (const [a, b] of doors) { s.span('glass', [a, b], [F + 2.2, D - 0.8], [front - 0.4, front + 0.4]); s.span('lowWall', [a, b], [F, F + 2.2], [front - 0.6, front + 0.6]); }
  };
  walls([82, 100, 118, 136], [-84, -62], -62.4, [[82.6, 90], [108.6, 117.4], [118.6, 126.4]]);
  s.slab('platform', [81, 138], [-84, -61.4], D, 0.8, [{ x: [104, 113], z: [-78, -69] }]);
  s.ramp([138, 157], [F, D], [-83.4, -75.4], '-x');
  // 南ブース列（2室）
  walls([92, 112, 132], [-43, -24], -43, [[100.6, 111.4], [112.6, 122.4]]);
  s.slab('platform', [91, 133], [-44, -24], D, 0.8);

  // ブースの中身: 検査台に載った部材と計測腕
  for (const [x, z, w, d, h, v] of [[91, -74, 6, 5, 3.4, 0], [109, -80, 7, 4, 2.8, 1], [127, -72, 5, 6, 4, 2], [102, -31, 6, 5, 3, 3], [122, -32, 7, 4, 3.6, 4]]) {
    s.block('pedestal', x, z, w + 2, d + 2, F, 0.5); s.block('machine', x, z, w, d, F + 0.5, h, v);
  }
  s.block('robotArm', 97.4, -79, 2.2, 2.2, F, 5.4); s.block('robotArm', 133, -80, 2.2, 2.2, F, 5.4); s.block('robotArm', 129, -27.4, 2.2, 2.2, F, 5.4);
  s.block('console', 114.6, -66, 2, 4, F, 1.8); s.block('console', 95, -38, 2, 4, F, 1.8);

  // 中央の透過検査ライン: コンベアと3基の走査門
  for (const [a, b] of [[80, 87], [93, 104], [110, 121], [127, 134]] as Range[]) s.span('conveyor', [a, b], [F, F + 1.1], [-56.2, -51.4]);
  for (const x of [90, 107, 124]) {
    s.span('machine', [x - 1.6, x + 1.6], [F, F + 6.4], [-57.9, -56.3]); s.span('machine', [x - 1.6, x + 1.6], [F, F + 6.4], [-51.3, -49.7]);
    s.span('beam', [x - 1.6, x + 1.6], [F + 6.4, F + 8], [-57.9, -49.7]);
  }
  s.stack('crate', 98.6, -53.8, 3, 3, F + 1.1, 2, 2, 1); s.block('crate', 115.4, -53.8, 3.4, 3, F + 1.1, 2.4, 3);

  // 東の受入ロビーと西の投入口まわり
  s.block('lowWall', 150, -38, 1.2, 10, F, 5.2); s.block('pillar', 146, -56, 2.2, 2.2, F, 13); s.block('pillar', 146, -72, 2, 2, F, 13); s.stack('crate', 154, -62, 3.4, 3.4, F, 2.6, 2, 0);
  s.block('console', 141, -58, 2, 6, F, 1.8); s.block('container', 145, -27, 12, 3, F, 3, 2);
  s.block('pillar', 70, -52, 2.2, 2.2, F, 13); s.block('pillar', 78, -40, 2.2, 2.2, F, 13); s.stack('crate', 66, -32, 3.4, 3.4, F, 2.6, 2, 5); s.block('machine', 72, -29, 5, 6, F, 5, 0);
  s.block('lowWall', 71, -58, 9, 1.2, F, 1.4); s.block('machine', 64, -46, 4, 7, F, 5.6, 2);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 12.5, w: 1.3, d: 0.7 },
    runs: [
      { type: 'pipe', y: 9.4, size: 0.5, color: 0x4d7f78 }, { type: 'pipe', y: 10.1, size: 0.5 }, { type: 'duct', y: 11.6, size: 1.5 }, { type: 'cable', y: 8.6, size: 0.4 },
    ],
    panels: [
      { type: 'window', w: [6, 8], h: [2, 2.8], y: [4.2, 4.6], depth: 0.2, weight: 3 },
      { type: 'stain', w: [2, 4], h: [2, 4], y: [0.6, 4], depth: 0.06, weight: 2 },
      { type: 'poster', w: [1.6, 2.6], h: [1.8, 2.4], y: [1.8, 2.4], depth: 0.05, weight: 2 },
      { type: 'vent', w: [1.8, 2.6], h: [1.2, 1.6], y: [7.2, 7.6], depth: 0.3, weight: 2 },
      { type: 'crack', w: [1.6, 3], h: [2, 4], y: [1, 4], depth: 0.06, weight: 1 },
    ],
    panelsPerBay: 2,
    truss: { every: 10, along: 'x', depth: 1.4 },
    ceiling: [{ type: 'skylight', size: [7, 10], drop: 0.12, count: 6 }, { type: 'vent', size: [2, 2.6], drop: 0.4, count: 10 }],
    grime: 1.1,
  });
  dress(s, 1, {
    runs: [{ type: 'pipe', y: 8.8, size: 0.6 }, { type: 'cable', y: 9.5, size: 0.35 }, { type: 'pipe', y: 0.5, size: 0.5, color: 0x4d7f78 }],
    panels: [{ type: 'window', w: [5, 6.5], h: [3, 3.6], y: [3, 3.6], depth: 0.2, weight: 4 }, { type: 'stain', w: [2, 4], h: [2, 5], y: [1, 4], depth: 0.06, weight: 1 }],
    panelsPerBay: 1, truss: { every: 8, along: 'z', depth: 1.1 }, grime: 1,
  });
  doorSign(s, 1, 'P05', false);
  s.decor('sign', [157, 158.6], [33.6, 35.4], [-40, -32], '-x', { text: 'S06\n検査棟', color: GREEN });
  sectorNumber(s, 0, 's', 143, 28.4, 7); sectorNumber(s, 0, 'w', -40, 30, 7);
  s.onWall(0, 'n', 'sign', [63, 75], [30, 33], 0.2, { text: '投入シュート ▼\nS07 保守用配管区画', color: GREEN });
  s.onWall(0, 'w', 'arrow', [-77, -75], [26, 30], 0.12, { variant: 5, color: AMBER });
  edgeStripe(s, [61, 77], [-68, -67], F); edgeStripe(s, [76, 77], [-82, -68], F);
  edgeStripe(s, [81, 138], [-62, -61.4], D); edgeStripe(s, [91, 133], [-45, -44.4], D);
  s.floorArrow(172, -14, F, '-z'); s.floorArrow(154, -36, F, '-x'); s.floorArrow(130, -46, F, '-x'); s.floorArrow(84, -47, F, '-x'); s.floorArrow(74, -62, F, '-z');

  for (const [x, z] of [[152, -36], [140, -46], [115, -47.5], [98, -47.5], [80, -47.5], [140, -68]]) s.lamp(x, 34.8, z, WHITE, 1.2, 24);
  for (const [x, z] of [[91, -72], [109, -66], [127, -72], [102, -34], [122, -34]]) s.lamp(x, 29.4, z, COOL, 1, 14);
  s.light('sky', 69, 35, -75, SKY, 1.3, 20); s.light('sky', 108, 36, -73.5, SKY, 1.2, 20); s.light('work', 107, 28, -53, 0x9fd0ff, 1, 14);
  s.lamp(172, 32.6, -4, SODIUM, 1.1, 18); s.lamp(172, 32.6, -20, SODIUM, 1.1, 18); s.lamp(172, 32.6, -36, SODIUM, 1.1, 18);
  s.beacon(62, 28, -66.4, AMBER); s.light('sign', 69, 30, -80, GREEN, 0.9, 14);

  s.enemy('G08', 118, D, -72, [1, 0.3]); s.enemy('G09', 100, F, -46.6, [1, 0]);

  s.guide('move', [172, F, 1], '連絡橋を渡る');
  s.guide('move', [172, F, -34], '検査棟の入口');
  s.guide('move', [155, F, -36], '受入ロビー');
  s.guide('move', [154, F, -46.6], '検査ラインへ');
  s.guide('move', [77.4, F, -46.6], '走査門の脇を西へ');
  s.guide('move', [77.4, F, -65], '投入シュートの縁');
  s.guide('drop', [70, 12, -75], '投入シュートから配管区画へ降下');
}

/**
 * S07 の平面図。1文字 = 4m 角、左上が (60, -84)。
 * '.'=通路 'P'=配管束 'W'=壁 'M'=機械室 'T'=設備棚。文字の塊が床から天井までの遮蔽になる。
 */
const PIPE_MAZE = [
  '....PPPPPP........WWWWWWW',
  '....PPPPPP........WWWWWWW',
  '..........MMMM..........W',
  '..........MMMM..........W',
  '..PPPP..WWMMMM..PPPP..WWW',
  '..PPPP..WWWWWW..PPPP..WWW',
  '..TTTT..........PPPP..WWW',
  '..TTTT..........PPPP....W',
  '......MMMM..PPPPPPPP....W',
  '......MMMM..PPPPPPPP..MMM',
  '..WWWWWWWW....TTTTTT..MMM',
  '..WWWWWWWW....TTTTTT..MMM',
  '.........................',
  '.........................',
  'MMMM..PPPP....TTTTTT.....',
];

/** S07 保守用配管区画: 配管束の間を縫う迷路。3つの環状路がつながる */
export function buildS07(s: SectorBuilder): void {
  s.shell(0, { floor: 'floorGrate', wall: ['wallBrick', 'wallPanel', 4] });
  s.lining('P07', 'floorGrate', 'wallPanel');
  s.frame('P07', 'pillar');
  const F = 12, C = 4, X0 = 60, Z0 = -84;
  const LOOKS: Record<string, SolidLook> = { P: 'pipeBox', W: 'wallPanel', M: 'machine', T: 'pipeBox' };

  // 平面図の文字の塊を、重ならない長方形へまとめて立ち上げる
  const used = PIPE_MAZE.map((r) => [...r].map(() => false));
  let v = 0;
  PIPE_MAZE.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.' || used[j][i]) return;
    let w = 1, h = 1;
    while (i + w < row.length && row[i + w] === ch && !used[j][i + w]) w++;
    while (j + h < PIPE_MAZE.length && [...PIPE_MAZE[j + h].slice(i, i + w)].every((c, k) => c === ch && !used[j + h][i + k])) h++;
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[j + b][i + a] = true;
    s.span(LOOKS[ch], [X0 + i * C, X0 + (i + w) * C], [F, F + 9], [Z0 + j * C, Z0 + (j + h) * C], v++ % 4);
  }));

  // 通路の頭上を横切る配管橋と、角の弁・ポンプ
  for (const [x, z, w, d] of [[82, -72, 1.6, 8], [122, -80, 1.6, 8], [120, -64, 8, 1.6], [144, -62, 8, 1.6], [64, -52, 8, 1.6], [92, -56, 1.6, 8], [102, -46, 8, 1.6], [90, -32, 1.6, 8], [118, -32, 1.6, 8], [134, -32, 1.6, 8]]) {
    s.block('pipeBox', x, z, w, d, F + 6.6, 1.5, 3);
  }
  for (const [x, z, r, h] of [[131, -82, 1.6, 3.2], [74, -46.4, 1.7, 3.4], [153.6, -53.4, 1.8, 5.2], [78, -26, 1.6, 2.8], [102.4, -25.8, 1.6, 4], [110, -45.6, 1.5, 3]]) s.cyl('tank', x, z, r, F, h);
  s.block('console', 105, -82.6, 5, 1.8, F, 2); s.block('crate', 127.4, -74, 2.6, 2.6, F, 2.6, 2); s.block('machine', 62, -62, 2.6, 5, F, 5.2, 1);
  s.block('generator', 110, -58.4, 3, 2.8, F, 3, 0); s.block('lowWall', 154, -38.6, 5, 1, F, 1.4); s.block('crate', 142, -25.6, 2.6, 2.6, F, 2.6, 4);

  dress(s, 0, {
    runs: [{ type: 'pipe', y: 7.6, size: 0.8 }, { type: 'pipe', y: 6.6, size: 0.5, color: 0x4d7f78 }, { type: 'cable', y: 8.4, size: 0.35 }],
    panels: [
      { type: 'stain', w: [2, 5], h: [2, 5], y: [0.5, 3], depth: 0.06, weight: 3 }, { type: 'vent', w: [1.6, 2.2], h: [1.2, 1.6], y: [4, 5], depth: 0.3, weight: 2 },
      { type: 'crack', w: [1.4, 3], h: [2, 4], y: [0.5, 4], depth: 0.06, weight: 1 },
    ],
    panelsPerBay: 2, truss: { every: 8, along: 'x', depth: 0.8 }, grime: 1.4,
  });
  // 塊の側面に走る配管・弁・番号札
  const strips: [Range, Range, '+x' | '+z'][] = [
    [[76.4, 99.6], [-68.4, -68.05], '+x'], [[84.4, 99.6], [-75.95, -75.6], '+x'], [[68.4, 83.6], [-35.95, -35.6], '+x'], [[116.4, 139.6], [-35.95, -35.6], '+x'],
    [[84.05, 84.4], [-67.6, -60.4], '+z'], [[139.6, 139.95], [-67.6, -44.4], '+z'], [[115.6, 115.95], [-75.6, -68.4], '+z'], [[124.4, 139.6], [-52.4, -52.05], '+x'],
  ];
  for (const [x, z, dir] of strips) for (const [y, h, c] of [[2.2, 0.35, 0x7a4a30], [3, 0.35, 0x4d7f78], [5.4, 0.35, 0x8a5a2c]]) s.decor('pipe', x, [F + y, F + y + h], z, dir, { color: c });
  s.onWall(0, 'n', 'sign', [102, 112], [16, 18.6], 0.15, { text: '配管区画 A環状路\nRING A', color: 0xd9d2bd, variant: 1 });
  sectorNumber(s, 0, 'w', -74, 14.5, 7); doorSign(s, 0, 'P07', true);
  for (const [x, z] of [[90, -72], [124, -60], [104, -40], [148, -72], [64, -36]]) s.decor('steam', [x - 1, x + 1], [F, F + 6], [z - 1, z + 1], '+y');
  s.floorArrow(82, -72, F, '+x'); s.floorArrow(88, -62, F, '+z'); s.floorArrow(104, -44, F, '+z'); s.floorArrow(126, -32, F, '+x'); s.floorArrow(172, -31, F, '+x');

  s.light('sky', 69, 20, -75, SKY, 1.4, 16);
  for (const [x, z, c] of [[90, -72, SODIUM], [116, -80, COOL], [120, -66, SODIUM], [88, -62, COOL], [100, -56, SODIUM], [144, -72, COOL], [144, -56, SODIUM], [104, -44, COOL], [64, -56, SODIUM], [68, -32, COOL], [96, -32, SODIUM], [109, -30, SODIUM], [122, -32, SODIUM], [150, -30, COOL], [172, -31, SODIUM]]) s.lamp(x, 19.2, z, c, 1, 15);
  s.beacon(153.6, 17.3, -53.4, RED, 1, 12); s.beacon(105, 14.1, -82.6, AMBER, 0.8, 10);

  s.enemy('G10', 116, F, -56.4, [-1, 0]); s.enemy('G11', 144, F, -40, [-0.4, 0.6]);

  s.guide('move', [84, F, -72], '配管の迷路へ');
  s.guide('move', [88.6, F, -64], 'A環状路');
  s.guide('move', [90, F, -56], '中央の弁室へ');
  s.guide('move', [103.6, F, -53.6], '中央の弁室');
  s.guide('move', [104, F, -38], '南の幹線へ');
  s.guide('move', [108, F, -32], '南の幹線');
  s.guide('move', [156, F, -31.4], '動力棟への連絡路');
}

/** S08 動力棟: 防火壁の低い開口をくぐり、タービン列を抜けて回廊へ上がる */
export function buildS08(s: SectorBuilder): void {
  s.shell(0, { floor: 'floor', wall: ['wallBrick', 'wallPanel', 11] });
  s.frame('P07', 'pillar'); s.frame('P08', 'barrierFrame', 1, 0.4, 2);

  // 西の配電室。回廊 (y12) に着き、床へ降りる
  s.deck('catwalk', [184, 195], [-46, -16], 12, 1, 0, [[194.2, -45], [194.2, -31], [194.2, -17]]);
  for (const [x, z, w, d, h, v] of [[199, -56, 4, 9, 6.2, 0], [189, -60, 5, 7, 6.2, 1], [188, -78, 6, 8, 6.8, 2], [200.6, -34, 3.4, 8, 6.2, 1], [187.4, -6, 5, 8, 6.2, 0], [199, -20, 3.6, 5, 6.2, 2]]) s.block('generator', x, z, w, d, 0, h, v);
  s.block('console', 190.5, -68, 5, 1.8, 0, 2); s.block('crate', 186.6, -30, 3.2, 3.2, 0, 2.4, 1); s.block('crate', 187, -26.4, 2.6, 2.6, 0, 2.4, 3); s.cyl('tank', 196, 0, 2.2, 0, 6.4);

  // 防火壁: 回廊の高さでは完全に塞がり、床の高さ (9m 以下) に南北2つの開口だけがある
  for (const r of cutRects({ x: [-90, 4], z: [0, 26] }, [{ x: [-82, -70], z: [0, 9] }, { x: [-13, -1], z: [0, 9] }])) s.span('wallBrick', [204, 207], r.z, r.x);
  for (const z of [-82.4, -69.6, -13.4, -0.6]) s.block('barrierFrame', 205.5, z, 4.4, 1.6, 0, 10);

  // タービン発電機3基
  for (const [z, v] of [[-66, 0], [-42, 1], [-18, 2]] as const) {
    s.span('pedestal', [217, 258], [0, 1.2], [z - 6, z + 6]);
    s.span('turbine', [220, 243], [1.2, 9], [z - 4.2, z + 4.2], v); s.span('generator', [245, 256], [1.2, 7.4], [z - 3.4, z + 3.4], v);
    s.span('pipeBox', [229, 232], [9, 11], [z - 1.6, z + 1.6], 0); s.span('pipeBox', [229, 232], [11, 26], [z - 1.6, z + 1.6], 0);
  }

  // y12 の環状回廊と中央の渡り廊下
  const T = 12;
  s.slab('catwalk', [207, 284], [-90, -82], T, 1); s.slab('catwalk', [207, 284], [-4, 4], T, 1);
  s.slab('catwalk', [207, 215], [-82, -4], T, 1); s.slab('catwalk', [276, 284], [-82, -4], T, 1);
  s.slab('catwalk', [215, 276], [-57, -51], T, 1);
  for (const x of [222, 238, 252]) { s.block('pillar', x, -83, 1.2, 1.2, 0, 11); s.block('pillar', x, -5 + 1.8, 1.2, 1.2, 0, 11); }
  for (const z of [-66, -30, -16]) { s.block('pillar', 214, z, 1.2, 1.2, 0, 11); s.block('pillar', 277, z, 1.2, 1.2, 0, 11); }
  for (const x of [225, 262]) s.block('pillar', x, -54, 1.4, 1.4, 0, 11);
  // 出口下の開閉器室。北面の壁沿いに飛んで回廊へ上がる
  s.span('wallPanel', [256, 280], [0, 11], [-90, -82], 1);

  // 制御砲台 C3 の監視塔
  s.block('wallPanel', 268, -40, 9, 9, 0, 9.4, 2); s.block('platform', 268, -40, 10.6, 10.6, 9.4, 0.8);
  // 遮蔽と設備
  s.block('machine', 212, -58, 4, 6, 0, 6.2, 0); s.block('lowWall', 238, -75.4, 9, 1.2, 0, 6); s.block('crate', 270, -69, 3.2, 3.2, 0, 6, 2);
  s.block('pipeBox', 250, -30, 12, 2.4, 0, 6.2, 1); s.block('machine', 272, -14, 6, 6, 0, 6.6, 2); s.block('crate', 214, -8, 3, 3, 0, 6, 4);
  s.cyl('tank', 280, -64, 2.6, 0, 7.4); s.cyl('tank', 280, -57.6, 2.6, 0, 7.4); s.block('console', 238, -30, 6, 1.8, 0, 2); s.block('crate', 262, -22, 3, 3, 0, 2.4, 0);
  s.block('lowWall', 236, -87.6, 1, 4.6, T, 1.3); s.block('crate', 280.6, -26, 3, 3, T, 2.6, 3); s.block('console', 240, 1.6, 6, 1.8, T, 2);
  // 天井クレーン
  for (const x of [226, 262]) s.span('beam', [x - 1, x + 1], [20.6, 22.6], [-90, 4]);

  dress(s, 0, {
    pilaster: { look: 'pillar', every: 13.4, w: 1.6, d: 0.7 },
    runs: [
      { type: 'pipe', y: 17.4, size: 1 }, { type: 'pipe', y: 18.8, size: 0.7, color: 0x4d7f78 }, { type: 'pipe', y: 9.6, size: 0.8 }, { type: 'duct', y: 23.4, size: 1.8 },
      { type: 'cable', y: 16.2, size: 0.4 }, { type: 'cable', y: 8.6, size: 0.4 },
    ],
    panels: [
      { type: 'stain', w: [2, 6], h: [3, 6], y: [1, 14], depth: 0.06, weight: 3 }, { type: 'vent', w: [2, 3], h: [1.6, 2.4], y: [5, 6.6], depth: 0.4, weight: 2 },
      { type: 'window', w: [5, 7], h: [2.6, 3.4], y: [19.6, 20], depth: 0.2, weight: 2 }, { type: 'poster', w: [1.6, 2.4], h: [1.6, 2.4], y: [2, 3], depth: 0.05, weight: 1 },
      { type: 'warningLight', w: [0.5, 0.6], h: [0.6, 0.7], y: [14.6, 15.4], depth: 0.4, weight: 1, color: RED }, { type: 'crack', w: [2, 4], h: [2, 5], y: [1, 14], depth: 0.06, weight: 1 },
    ],
    panelsPerBay: 3,
    truss: { every: 12, along: 'x', depth: 2.4 },
    ceiling: [{ type: 'skylight', size: [8, 11], drop: 0.15, count: 6 }, { type: 'fan', size: [4, 5], drop: 0.8, count: 4 }],
    grime: 1.6,
  });
  doorSign(s, 0, 'P07', false); doorSign(s, 0, 'P08', true);
  sectorNumber(s, 0, 'w', -72, 13.4, 9);
  s.decor('sign', [203.7, 203.95], [9.8, 11.8], [-81, -71], '-x', { text: 'タービン室 北口\nTURBINE HALL', color: GREEN });
  s.decor('sign', [203.7, 203.95], [9.8, 11.8], [-12, -2], '-x', { text: 'タービン室 南口\nTURBINE HALL', color: 0xd9d2bd });
  s.decor('arrow', [265, 267], [3, 8], [-81.98, -81.88], '+z', { variant: 4, color: AMBER });
  edgeStripe(s, [207, 284], [-82.7, -82], T); edgeStripe(s, [215, 276], [-57, -56.4], T); edgeStripe(s, [215, 276], [-51.6, -51], T); edgeStripe(s, [194.3, 195], [-46, -16], T);
  edgeStripe(s, [214.3, 215], [-82, -4], T); edgeStripe(s, [276, 276.7], [-82, -4], T);
  s.floorArrow(200, -66, 0, '-z'); s.floorArrow(212, -76, 0, '+x'); s.floorArrow(248, -76, 0, '+x'); s.floorArrow(266, -78, 0, '-z');
  for (const z of [-66, -42, -18]) s.decor('steam', [221, 224], [9, 15], [z - 1.5, z + 1.5], '+y');

  for (const [x, z] of [[194, -66], [198, -30], [196, -8]]) s.lamp(x, 21, z, COOL, 1.2, 26);
  for (const [x, z] of [[218, -76], [246, -76], [218, -30], [246, -30], [270, -62], [270, -20], [236, -8]]) s.lamp(x, 19.6, z, SODIUM, 1.5, 34);
  for (const [x, z] of [[230, -87], [280, -40], [211, -40]]) s.lamp(x, 10.2, z, COOL, 0.9, 16);
  s.light('work', 268, 13.4, -40, WORK, 1.2, 18); s.beacon(264, 10.2, -36, AMBER, 1.6, 24); s.beacon(272, 10.2, -36, AMBER, 1.2, 16);
  s.light('sky', 244, 24, -54, SKY, 1.1, 36); s.light('sign', 266, 22, -87, GREEN, 1, 16); s.beacon(258.6, 20.6, -88.6, RED); s.beacon(273.4, 20.6, -88.6, RED);

  s.enemy('C3', 268, 10.2, -40, [-1, -0.6]); s.enemy('T02', 209.4, 12, -79, [1, 0.1]);
  s.enemy('G12', 230, 0, -79, [-1, 0]); s.enemy('G13', 248, 0, -78, [-1, 0]);

  s.guide('move', [190, 12, -31], '配電室の回廊');
  s.guide('drop', [198.6, 0, -44], '配電室の床へ降りる');
  s.guide('move', [194.6, 0, -50], '開閉器盤の間');
  s.guide('move', [194.6, 0, -64], '開閉器盤の間');
  s.guide('move', [200, 0, -76], 'タービン室 北口');
  s.guide('move', [230, 0, -79.6], 'タービン列の北通路');
  s.guide('control', [259.6, 0, -78.4], '制御砲台 C3 を破壊', { controlId: 'C3' });
  s.guide('move', [266, 0, -78.6], '開閉器室の前');
  s.guide('climb', [266, 12, -84.6], '回廊へ飛行');
  s.guide('barrier', [266, 12, -87], '隔壁 B3', { barrierId: 'B3' });
  s.climb('K3', [266, 0, -78.6], [266, 12, -84.6]);
}
