/** コアラの頭部と耳。原点は頭の中心、正面は -Z。 */
import { CAVITY, EDGE, Geo, Prim, StarSurface, bolt, box, cyl, ellipsoid, lathe, louver, panel, plate, roundPoly, smin, tube, type P2, type P3, type Sdf } from './kit';
import { DECAL, PAINT } from './materials';

const FRONT: P3 = [0, 0, -1], BACK: P3 = [0, 0, 1], RIGHT: P3 = [1, 0, 0];
const CENTER: P3 = [0, -0.02, 0];

/** 装甲を巻く面: 幅広の頭頂・張り出した頬・鼻先のふくらみ・眉の庇を滑らかに融合 */
const shellSdf: Sdf = (() => {
  const dome = ellipsoid(0, 0.06, 0.05, 0.5, 0.43, 0.47);
  const cheek = ellipsoid(0.27, -0.17, -0.1, 0.27, 0.25, 0.29);
  const muzzle = ellipsoid(0, -0.16, -0.36, 0.23, 0.24, 0.19);
  const brow = ellipsoid(0.2, 0.17, -0.33, 0.2, 0.09, 0.13);
  const jaw = ellipsoid(0, -0.34, -0.2, 0.25, 0.13, 0.25);
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = smin(dome(x, y, z), cheek(ax, y, z), 0.14);
    d = smin(d, muzzle(x, y, z), 0.12);
    d = smin(d, brow(ax, y, z), 0.09);
    return smin(d, jaw(x, y, z), 0.12);
  };
})();
const SHELL = new StarSurface(shellSdf, CENTER, 1);
/** 内部骨格: 眼窩を彫り込んだ面 */
const eyeSocket = ellipsoid(0.235, 0.05, -0.5, 0.105, 0.085, 0.14);
const SKULL = new StarSurface((x, y, z) => Math.max(shellSdf(x, y, z) + 0.012, -eyeSocket(Math.abs(x), y, z)), CENTER, 1);

/** 角の丸い縦長の超楕円体（上端も幅を保つ） */
const superNose: Sdf = (x, y, z) => ((Math.abs(x / 0.115) ** 2.5 + Math.abs(y / 0.215) ** 2.5) ** 0.8 + (z / 0.105) ** 2) ** 0.5 * 0.11 - 0.11;
/** 鼻: 縦長で下がふくらみ、左右に鼻孔を持つ黒い光沢部品 */
const NOSE = new StarSurface((() => {
  const bulb = ellipsoid(0.055, -0.105, -0.01, 0.082, 0.092, 0.1);
  const hole = ellipsoid(0.07, -0.135, -0.108, 0.03, 0.021, 0.045);
  return (x, y, z) => {
    const ax = Math.abs(x), w = 1.05 - y * 0.55;
    const body = superNose(x / w, y, z);
    return Math.max(smin(body, bulb(ax, y, z), 0.06), -hole(ax, y, z));
  };
})(), [0, 0, 0], 0.5);

const wrapSym = (dir: P3, shape: readonly P2[], o: Parameters<typeof panel>[1]): Prim =>
  SHELL.wrap(panel(shape, o), dir).symmetric();

export function buildHead(): Geo {
  const g = new Geo();
  g.add(SKULL.mesh(20, 34), PAINT.frame, 60);

  // ── 前面装甲 ──
  const crest: P2[] = [[-0.1, 0.27], [0.1, 0.27], [0.17, 0.52], [0.21, 0.95], [0.16, 1.62], [-0.16, 1.62], [-0.21, 0.95], [-0.17, 0.52]];
  g.add(SHELL.wrap(panel(crest, { t: 0.062, b: 0.03, groove: 0.055, r: 0.03 }), FRONT), PAINT.light);
  const crestInlay: P2[] = [[-0.045, 0.42], [0.045, 0.42], [0.075, 0.95], [0.05, 1.45], [-0.05, 1.45], [-0.075, 0.95]];
  g.add(SHELL.wrap(plate(crestInlay, [{ d: 0, z: 0.05 }, { d: 0, z: 0.068 }, { d: 0.016, z: 0.075, k: EDGE }]), FRONT), PAINT.teal);
  // 眉: 内側が低い鋭い庇
  const brow: P2[] = [[0.155, 0.2], [0.36, 0.225], [0.66, 0.3], [0.98, 0.29], [1.14, 0.36], [1.16, 0.62], [0.95, 0.98], [0.62, 1.28], [0.25, 1.44], [0.27, 0.95], [0.225, 0.52]];
  g.add(wrapSym(FRONT, brow, { t: 0.05, b: 0.026, groove: 0.075, r: 0.03 }), PAINT.light);
  const browRim: P2[] = [[0.145, 0.165], [0.36, 0.185], [0.68, 0.255], [1.0, 0.245], [1.14, 0.3], [1.1, 0.36], [0.98, 0.31], [0.66, 0.325], [0.36, 0.25], [0.16, 0.235]];
  g.add(wrapSym(FRONT, browRim, { t: 0.082, b: 0.02 }), PAINT.dark);
  // 頬: 丸く大きい主装甲＋下縁の段
  const cheek: P2[] = [[0.47, -0.17], [0.62, -0.06], [0.86, 0.06], [1.14, 0.17], [1.4, 0.1], [1.52, -0.16], [1.42, -0.46], [1.12, -0.72], [0.74, -0.86], [0.52, -0.7], [0.55, -0.45]];
  g.add(wrapSym(FRONT, cheek, { t: 0.052, b: 0.03, groove: 0.085, r: 0.06, seg: 3 }), PAINT.light);
  const cheekTuft: P2[] = [[0.78, -0.9], [1.14, -0.77], [1.44, -0.52], [1.6, -0.2], [1.72, -0.42], [1.55, -0.62], [1.5, -0.82], [1.28, -0.88], [1.16, -1.04], [0.94, -1.0]];
  g.add(wrapSym(FRONT, cheekTuft, { t: 0.036, b: 0.024 }), PAINT.mid);
  // 口元: 鼻の左右の淡色板と顎。隙間が口の線になる
  const muzzle: P2[] = [[0.022, -0.565], [0.17, -0.54], [0.29, -0.38], [0.3, -0.12], [0.41, -0.15], [0.5, -0.42], [0.46, -0.66], [0.3, -0.7], [0.16, -0.655], [0.022, -0.69]];
  g.add(wrapSym(FRONT, muzzle, { t: 0.045, b: 0.022, r: 0.02 }), PAINT.cream);
  const chin: P2[] = [[0, -0.765], [0.15, -0.735], [0.32, -0.78], [0.47, -0.76], [0.5, -0.9], [0.36, -1.12], [-0.36, -1.12], [-0.5, -0.9], [-0.47, -0.76], [-0.32, -0.78], [-0.15, -0.735]];
  g.add(SHELL.wrap(panel(chin, { t: 0.058, b: 0.026, groove: 0.06 }), FRONT), PAINT.cream);
  for (const x of [-0.2, 0, 0.2]) g.add(SHELL.wrap(plate(roundPoly([[x - 0.05, -0.99], [x + 0.05, -0.99], [x + 0.05, -0.9], [x - 0.05, -0.9]], 0.02), [{ d: 0, z: 0.061 }, { d: 0.012, z: 0.048, k: CAVITY }], { top: CAVITY }), FRONT), PAINT.dark);

  // ── 鼻 ──
  const seat = roundPoly([[-0.2, -0.5], [0.2, -0.5], [0.275, -0.3], [0.21, 0.12], [0.13, 0.245], [-0.13, 0.245], [-0.21, 0.12], [-0.275, -0.3]], 0.07, 3);
  g.add(SHELL.wrap(plate(seat, [{ d: 0, z: 0 }, { d: 0, z: 0.03 }, { d: 0.022, z: 0.045, k: EDGE }, { d: 0.055, z: 0.045 }, { d: 0.07, z: 0.0, k: CAVITY }], { top: null }), FRONT), PAINT.gun);
  g.add(NOSE.mesh(22, 30).rot(-7).move(0, -0.085, -0.535), PAINT.gloss, 80);

  // ── 眼: 奥まった小さな光学素子 ──
  const eye = new Prim(), lens = new Prim(), ring = new Prim();
  const eyeAt: P3 = [0.236, 0.043, -0.425], eyeDir: P3 = [0.3, 0.02, -1];
  eye.join(lathe([[0.078, -0.06], [0.082, 0], [0.074, 0.016, EDGE], [0.058, 0.016], [0.05, -0.004, CAVITY]], 28).orient(eyeAt, eyeDir));
  ring.join(lathe([[0.05, -0.004], [0.05, 0.004], [0.043, 0.006]], 28).orient(eyeAt, eyeDir));
  lens.join(lathe([[0.043, 0], [0.034, 0.014], [0.018, 0.021], [0, 0.023]], 24).orient(eyeAt, eyeDir));
  g.add(eye.symmetric(), PAINT.steel).add(ring.symmetric(), PAINT.gun).add(lens.symmetric(), PAINT.glowTeal, 80);
  // 目尻の補助センサー
  const aux = new Prim();
  for (let i = 0; i < 2; i++) aux.join(SHELL.wrap(plate(roundPoly([[0.79 + i * 0.1, 0.135 + i * 0.022], [0.86 + i * 0.1, 0.15 + i * 0.022], [0.85 + i * 0.1, 0.205 + i * 0.022], [0.78 + i * 0.1, 0.19 + i * 0.022]], 0.012), [{ d: 0, z: -0.004 }, { d: 0, z: 0.012 }, { d: 0.01, z: 0.018, k: EDGE }]), FRONT));
  g.add(aux.symmetric(), { ...PAINT.glowTeal, emit: 0.3 });
  // 額の精密照準器
  g.add(SHELL.wrap(plate(roundPoly([[-0.06, 0.295], [0.06, 0.295], [0.085, 0.385], [-0.085, 0.385]], 0.02), [{ d: 0, z: 0.05 }, { d: 0, z: 0.078 }, { d: 0.012, z: 0.084, k: EDGE }, { d: 0.022, z: 0.084 }, { d: 0.028, z: 0.07, k: CAVITY }]), FRONT), PAINT.gun);
  g.add(SHELL.wrap(plate(roundPoly([[-0.028, 0.325], [0.028, 0.325], [0.04, 0.358], [-0.04, 0.358]], 0.01), [{ d: 0, z: 0.06 }, { d: 0.006, z: 0.079 }]), FRONT), { ...PAINT.glowAmber, emit: 0.5 });

  // ── 側面・背面 ──
  const temple: P2[] = [[0.3, -0.12], [0.3, -0.5], [0.05, -0.72], [-0.42, -0.62], [-0.55, -0.2], [-0.42, 0.02], [0.1, 0.06]];
  g.add(SHELL.wrap(panel(temple, { t: 0.034, b: 0.024, groove: 0.07, r: 0.05, seg: 2 }), RIGHT).symmetric(), PAINT.mid);
  const occ: P2[] = [[-0.3, -0.42], [0.3, -0.42], [0.4, 0.1], [0.34, 0.75], [0.2, 1.4], [-0.2, 1.4], [-0.34, 0.75], [-0.4, 0.1]];
  g.add(SHELL.wrap(panel(occ, { t: 0.05, b: 0.028, groove: 0.075, r: 0.05 }), BACK), PAINT.light);
  g.add(wrapSym(BACK, [[0.47, -0.42], [1.0, -0.5], [1.06, -0.15], [0.86, 0.1], [0.8, 0.45], [0.5, 1.02], [0.42, 0.74], [0.48, 0.1]], { t: 0.04, b: 0.026, groove: 0.06, r: 0.03 }), PAINT.mid);
  g.add(wrapSym(BACK, [[0.04, -0.5], [0.95, -0.58], [0.82, -0.86], [0.04, -0.82]], { t: 0.055, b: 0.026, groove: 0.055, r: 0.03 }), PAINT.dark);
  // 後頭部の放熱口
  const lv = louver(0.24, 0.2, 5, 0.03);
  const seatAt = (q: Prim): Prim => q.orient([0, 0.045, 0.575], [0, 0.05, 1]);
  g.add(seatAt(lv.frame), PAINT.gun).add(seatAt(lv.slats), PAINT.frame);
  g.add(SHELL.wrap(plate(roundPoly([[-0.1, 0.62], [0.1, 0.62], [0.08, 1.15], [-0.08, 1.15]], 0.03), [{ d: 0, z: 0.04 }, { d: 0, z: 0.056 }, { d: 0.018, z: 0.064, k: EDGE }]), BACK), PAINT.teal);
  // 顎関節の円盤・ボルト・頬から首への配管
  const side = new Prim(), steel = new Prim();
  side.join(lathe([[0.1, -0.03], [0.1, 0.02], [0.085, 0.034, EDGE], [0.05, 0.034], [0.044, 0.02, CAVITY], [0, 0.02]], 26).orient([0.515, -0.19, 0.03], [1, -0.12, 0.05]));
  steel.join(bolt(0.03, 0.02).orient([0.535, -0.19, 0.03], [1, -0.12, 0.05]));
  for (const [x, y] of [[0.42, 0.42], [0.92, 0.46], [0.6, 1.02], [0.68, -0.72], [1.32, -0.1]] as const) steel.join(SHELL.wrap(bolt(0.028, 0.012).move(x, y, 0.052), FRONT, [0, 1, 0], 1));
  for (const [x, y] of [[0.3, -0.33], [0.32, 0.6], [0.88, -0.35], [0.72, 0.36]] as const) steel.join(SHELL.wrap(bolt(0.026, 0.012).move(x, y, 0.045), BACK, [0, 1, 0], 1));
  g.add(side.symmetric(), PAINT.gun).add(steel.symmetric(), PAINT.steel);
  const hose = tube([[0.34, -0.33, 0.12], [0.36, -0.44, 0.2], [0.26, -0.52, 0.22]], 0.026, 7, 5, 0.006)
    .join(tube([[0.42, -0.28, 0.16], [0.44, -0.42, 0.26], [0.3, -0.53, 0.28]], 0.02, 6, 6, 0.005));
  g.add(hose.symmetric(), PAINT.rubber);
  // 左側だけの通信アンテナ
  g.add(cyl(0.026, 0, 0.09, 12).join(cyl(0.007, 0.08, 0.5, 8, 0.003)).orient([-0.4, 0.24, 0.3], [-0.12, 1, 0.45]), PAINT.gun);
  g.add(cyl(0.012, 0.47, 0.52, 8, 0.004).orient([-0.4, 0.24, 0.3], [-0.12, 1, 0.45]), PAINT.orange);
  // 首側の受け座
  g.add(lathe([[0, -0.52], [0.2, -0.52], [0.24, -0.47, EDGE], [0.26, -0.36], [0.2, -0.3]], 28).rot(-90).move(0, 0, 0.04), PAINT.gun);

  g.decal(DECAL.two, [-0.47, -0.13, -0.18], [-0.85, -0.05, -0.55], [0, 1, 0], 0.13, 0.11, 0.2);
  g.decal(DECAL.warn, [0.47, -0.13, -0.18], [0.85, -0.05, -0.55], [0, 1, 0], 0.09, 0.09, 0.2);
  return g;
}

const EAR_R = 0.41;
/** 付け根から耳の中心までの距離 */
const EAR_C = 0.3;
/** 右耳の取り付け（頭部座標） */
export const EAR_MOUNT = { at: [0.38, 0.12, 0.05] as P3, facing: [0.3, 0.06, -1] as P3, up: [0.79, 0.61, 0.04] as P3 };

/** 右耳。原点=付け根、+Z=開口側、+Y=耳先方向 */
export function buildEar(): Geo {
  const g = new Geo();
  const bowl = new StarSurface(ellipsoid(0, 0, 0, EAR_R - 0.03, EAR_R - 0.03, 0.2), [0, 0, 0], 1);
  const place = (q: Prim): Prim => q.move(0, EAR_C, 0);
  const onBack = (q: Prim): Prim => place(bowl.wrap(q, FRONT, [0, 1, 0], 0.3));
  // 椀状の下地（背面〜縁〜内側の凹み）
  g.add(place(lathe([[0, -0.19], [0.15, -0.178], [0.27, -0.135], [0.35, -0.065], [0.378, 0.0], [0.365, 0.045], [0.335, 0.085], [0.315, 0.075, EDGE], [0.27, 0.02], [0.18, -0.045], [0, -0.075]], 40)), PAINT.frame, 70);
  // 縁を抱え込む毛束状の装甲。段違いに並べ、輪郭に小さな起伏を作る
  const sector = (a0: number, a1: number, r0: number, r1: number, tip: number): P2[] => {
    const out: P2[] = [], c = (a0 + a1) / 2;
    for (let i = 0; i <= 4; i++) { const a = a0 + ((a1 - a0) * i) / 4; out.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
    for (const [k, r] of [[1, r1], [0.5, r1 + tip * 0.8], [0, r1 + tip], [-0.5, r1 + tip * 0.8], [-1, r1]]) {
      const a = c + ((a1 - a0) / 2) * k;
      out.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return out;
  };
  const outer = 9, h = Math.PI / outer;
  for (let i = 0; i < outer; i++) {
    const a = -Math.PI / 2 + h * (2 * i + 1);
    g.add(onBack(panel(sector(a - h + 0.02, a + h - 0.02, 1.0, 1.84, 0.12), { t: i % 2 ? 0.03 : 0.044, b: 0.024 })), i % 2 ? PAINT.mid : PAINT.light);
  }
  const inner = 6, k = Math.PI / inner;
  for (let i = 0; i < inner; i++) {
    const a = -Math.PI / 2 + k * 2 * i;
    g.add(onBack(panel(sector(a - k + 0.03, a + k - 0.03, 0.43, 0.9, 0.1), { t: 0.05, b: 0.024, groove: 0.07 })), PAINT.light);
  }
  // 背面中央の回転軸と識別灯の輪
  g.add(place(lathe([[0.17, 0.16], [0.17, 0.232], [0.158, 0.246, EDGE], [0.128, 0.246], [0.12, 0.2, CAVITY]], 32).rot(180)), PAINT.teal);
  g.add(place(lathe([[0.122, 0.18], [0.11, 0.215], [0.055, 0.215], [0.045, 0.24, EDGE], [0, 0.24]], 28).rot(180)), PAINT.gun);
  const bolts = new Prim();
  for (let i = 0; i < 6; i++) bolts.join(bolt(0.012, 0.01).move(Math.cos(i * 1.047) * 0.08, Math.sin(i * 1.047) * 0.08, 0.213));
  g.add(place(bolts.rot(180)), PAINT.steel);

  // 耳の内側: 付け根から扇状に広がる淡色の毛束装甲を三段重ねる
  const dish = (r: number): number => -0.075 + 0.15 * (r / 0.315) ** 2;
  const root = 0.23;
  const tuft = (ang: number, scale: number, w: number, z: number): Prim => {
    const len = scale * (root * Math.cos(ang) + Math.sqrt(0.3 ** 2 - (root * Math.sin(ang)) ** 2));
    const o: P2[] = [[-w * 0.3, 0], [w * 0.3, 0], [w * 0.5, len * 0.5], [w * 0.36, len * 0.8], [0, len], [-w * 0.36, len * 0.8], [-w * 0.5, len * 0.5]];
    return plate(o, [{ d: 0, z: 0 }, { d: 0, z: 0.012 }, { d: 0.012, z: 0.024, k: EDGE }]).tess(0.11)
      .map((q) => { q.z += Math.max(0, 1 - Math.abs(q.x) / (w * 0.5)) * 0.018; })
      .rot(0, 0, (-ang * 180) / Math.PI).move(0, -root, 0)
      .map((q) => { q.z += dish(Math.hypot(q.x, q.y)) + z; });
  };
  const fan = (n: number, spread: number, scale: number, w: number, z: number): Prim => {
    const out = new Prim();
    for (let i = 0; i < n; i++) out.join(tuft((i / (n - 1) - 0.5) * 2 * spread, scale, w, z + (i % 2) * 0.008));
    return place(out);
  };
  g.add(fan(9, 1.2, 1, 0.115, 0.004), PAINT.cream);
  g.add(fan(8, 1.08, 0.74, 0.1, 0.03), PAINT.light);
  g.add(fan(5, 0.8, 0.5, 0.1, 0.056), PAINT.cream);
  g.add(place(lathe([[0.075, -0.05], [0.075, 0.02], [0.06, 0.035, EDGE], [0.04, 0.035], [0.034, 0.02, CAVITY], [0, 0.02]], 22).move(0, -root + 0.02, 0.02)), PAINT.gun);
  // 首振り軸
  g.add(cyl(0.085, -0.13, 0.1, 22), PAINT.gun).add(box(0.1, 0.16, 0.12, 0.02).move(0, 0.06, -0.06), PAINT.dark);
  return g;
}
