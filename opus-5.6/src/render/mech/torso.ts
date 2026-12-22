/** 胴体・背部推進器・肩装甲・腰。座標は足元中心を原点とする基本姿勢の絶対座標。 */
import { CAVITY, EDGE, Geo, Prim, StarSurface, bolt, box, cyl, ellipsoid, lathe, louver, ngon, panel, plate, prism, roundPoly, smin, superbox, tube, type P2, type P3, type PanelOpt } from './kit';
import { DECAL, PAINT } from './materials';

const FRONT: P3 = [0, 0, -1], BACK: P3 = [0, 0, 1], RIGHT: P3 = [1, 0, 0], UP: P3 = [0, 1, 0];

/** 胸郭: 前へ張り出す胸と細い下腹 */
const chestSdf = (() => {
  const main = superbox(0, 2.88, 0.02, 0.7, 0.42, 0.42, 4), pec = ellipsoid(0.33, 2.98, -0.24, 0.38, 0.29, 0.3), belly = superbox(0, 2.5, -0.02, 0.44, 0.24, 0.34, 3);
  return (x: number, y: number, z: number): number => smin(smin(main(x, y, z), pec(Math.abs(x), y, z), 0.1), belly(x, y, z), 0.14);
})();
const CHEST = new StarSurface(chestSdf, [0, 2.84, 0], 1.6);
const packSdf = superbox(0, 2.94, 0.66, 0.46, 0.42, 0.28, 6);
const PACK = new StarSurface(packSdf, [0, 2.94, 0.66], 1.2);

/** 胴体の主ノズル・側面推進器・背部ラックの取り付け位置（基本姿勢） */
export const MAIN_NOZZLE: P3 = [0.27, 2.55, 0.84];
export const SIDE_POD: P3 = [0.74, 3.2, 0.68];
export const RACK: P3 = [0.62, 2.62, 0.86];

const lens = (at: P3, dir: P3, r: number): { bezel: Prim; glass: Prim } => ({
  bezel: lathe([[r * 1.5, -0.05], [r * 1.5, 0.006], [r * 1.35, 0.018, EDGE], [r * 1.05, 0.018], [r, 0, CAVITY]], 18).orient(at, dir),
  glass: lathe([[r, 0], [r * 0.6, r * 0.3], [0, r * 0.4]], 14).orient(at, dir),
});

export function buildTorso(): Geo {
  const g = new Geo();
  g.add(CHEST.mesh(18, 32), PAINT.frame, 60);
  const front = (o: P2[], opt: PanelOpt, at: P3 = [0, 2.85, 0]): Prim => CHEST.drape(panel(o, opt), at, FRONT);

  // ── 胸部装甲 ──
  const pec: P2[] = [[0.105, 0.0], [0.09, 0.3], [0.24, 0.355], [0.5, 0.34], [0.63, 0.22], [0.645, 0.0], [0.56, -0.13], [0.34, -0.17], [0.16, -0.13]];
  g.add(front(pec, { t: 0.075, b: 0.022, groove: 0.055, r: 0.03, seg: 2 }).symmetric(), PAINT.light);
  g.add(front([[0.3, 0.19], [0.56, 0.17], [0.575, 0.235], [0.5, 0.285], [0.3, 0.295]], { t: 0.098, b: 0.012, r: 0.015 }).symmetric(), PAINT.teal);
  // 中央の淡色装甲（コアラの胸毛に対応）と乗降ハッチ
  g.add(front([[-0.075, 0.31], [0.075, 0.31], [0.085, 0.0], [0.17, -0.19], [0.13, -0.38], [-0.13, -0.38], [-0.17, -0.19], [-0.085, 0.0]], { t: 0.1, b: 0.018, groove: 0.03, r: 0.015 }), PAINT.cream);
  g.add(front([[0.21, -0.215], [0.37, -0.235], [0.33, -0.44], [0.17, -0.44]], { t: 0.06, b: 0.016, r: 0.015 }).symmetric(), PAINT.cream);
  // 腹の装甲板を段重ね
  for (let i = 0; i < 2; i++) {
    const y = -0.42 - i * 0.085, w = 0.13 - i * 0.015;
    g.add(front([[-w, y], [w, y], [w * 0.9, y - 0.075], [-w * 0.9, y - 0.075]], { t: 0.07 - i * 0.012, b: 0.012 }), i ? PAINT.mid : PAINT.light);
  }
  // 胸下の吸気口
  const lv = louver(0.25, 0.13, 4, 0.05);
  for (const q of [lv.frame, lv.slats]) q.rot(0, 0, -6).orient([0.42, 2.6, -0.4], [0.35, -0.25, -1]).symmetric();
  g.add(lv.frame, PAINT.gun).add(lv.slats, PAINT.frame);
  // 胸の作業灯
  const lamp = lens([0.575, 3.17, -0.41], [0.35, 0.1, -1], 0.035);
  g.add(lamp.bezel.symmetric(), PAINT.gun).add(lamp.glass.symmetric(), { ...PAINT.glowAmber, emit: 0.35 });
  // 脇の肋状装甲
  for (let i = 0; i < 3; i++) {
    const y = 0.02 - i * 0.13;
    g.add(CHEST.drape(panel([[-0.28, y - 0.06], [0.26, y - 0.1], [0.28, y], [-0.26, y + 0.045]], { t: 0.05 - i * 0.004, b: 0.016 }), [0, 2.75, 0], RIGHT).symmetric(), i === 1 ? PAINT.dark : PAINT.mid);
  }
  // 鎖骨の上面装甲
  g.add(CHEST.drape(panel([[0.36, -0.26], [0.6, -0.26], [0.64, 0.1], [0.56, 0.27], [0.38, 0.3], [0.42, 0.05]], { t: 0.045, b: 0.016, groove: 0.032, r: 0.02 }), [0, 2.9, 0], UP, FRONT).symmetric(), PAINT.mid);
  // 肩口の軸受
  g.add(lathe([[0.25, 0.58], [0.25, 0.73], [0.225, 0.76, EDGE], [0.18, 0.76], [0.17, 0.72, CAVITY], [0.12, 0.72], [0.12, 0.86], [0, 0.86]], 26).orient([0, 3.02, 0.06], RIGHT).symmetric(), PAINT.gun);

  // ── 襟 ──
  g.add(lathe([[0.44, 3.16], [0.42, 3.3], [0.39, 3.33, EDGE], [0.34, 3.33], [0.31, 3.24, CAVITY], [0.2, 3.2], [0, 3.2]], 32).rot(-90).move(0, 0, 0.02), PAINT.dark);
  const guard = panel([[-0.3, -0.06], [0.24, -0.06], [0.28, 0.06], [0.12, 0.17], [-0.22, 0.2], [-0.32, 0.1]], { t: 0.05, b: 0.014, groove: 0.035, bottom: true, r: 0.02 });
  g.add(guard.orient([0.47, 3.31, 0.05], [1, 0.5, -0.12]).symmetric(), PAINT.light);
  // 首の蛇腹・油圧
  const neck = new Prim();
  for (let i = 0; i < 4; i++) neck.join(lathe([[0.17, 3.18 + i * 0.055], [0.2, 3.2 + i * 0.055], [0.2, 3.225 + i * 0.055], [0.17, 3.24 + i * 0.055]], 24));
  g.add(neck.rot(-90).move(0, 0, 0.03), PAINT.rubber);

  // ── 腹部関節: 旋回しても破綻しない回転体と動力管 ──
  g.add(lathe([[0.2, 1.98], [0.27, 2.04, EDGE], [0.27, 2.1], [0.23, 2.115, CAVITY], [0.23, 2.13], [0.29, 2.15, EDGE], [0.29, 2.21], [0.25, 2.225, CAVITY], [0.25, 2.24], [0.31, 2.26, EDGE], [0.31, 2.4], [0, 2.4]], 30).rot(-90), PAINT.gun, 30);
  const abdomen = new StarSurface((x, y, z) => Math.hypot(x * 0.94, z) - (0.33 + (y - 2.1) * 0.16), [0, 2.28, 0], 1);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2 + Math.PI / 2, d: P3 = [Math.cos(a), 0, -Math.sin(a)], fore = Math.abs(d[0]) < 0.6;
    g.add(abdomen.drape(panel(fore ? [[-0.13, -0.15], [0.13, -0.15], [0.165, 0.05], [0.12, 0.16], [-0.12, 0.16], [-0.165, 0.05]] : [[-0.12, -0.11], [0.12, -0.11], [0.16, 0.06], [0.13, 0.16], [-0.13, 0.16], [-0.16, 0.06]], { t: 0.05, b: 0.016, groove: 0.032, r: 0.015 }), [0, 2.28, 0], d), fore ? PAINT.light : PAINT.mid);
  }
  const hose = tube([[0.3, 2.5, -0.3], [0.4, 2.3, -0.26], [0.27, 2.06, -0.2]], 0.032, 7, 6, 0.007).join(tube([[0.3, 2.5, 0.28], [0.41, 2.3, 0.22], [0.27, 2.06, 0.2]], 0.028, 7, 7, 0.006));
  g.add(hose.symmetric(), PAINT.rubber);

  buildBackpack(g);

  const bolts = new Prim();
  for (const [x, y] of [[0.16, 0.27], [0.58, 0.05], [0.4, -0.1], [0.19, -0.08]] as const) bolts.join(CHEST.drape(bolt(0.016, 0.01).move(x, y, 0.075), [0, 2.85, 0], FRONT, UP, 1));
  g.add(bolts.symmetric(), PAINT.steel);
  g.decal(DECAL.leaf, [0, 2.69, -0.5], FRONT, UP, 0.17, 0.17, 0.3);
  g.decal(DECAL.step, [0.36, 2.86, -0.5], FRONT, UP, 0.1, 0.07, 0.3);
  g.decal(DECAL.id, [-0.36, 2.93, -0.5], [0, 0.12, -1], UP, 0.3, 0.112, 0.3);
  return g;
}

function buildBackpack(g: Geo): void {
  g.add(PACK.mesh(12, 24), PAINT.frame, 50);
  g.add(box(0.7, 0.62, 0.3, 0.03).move(0, 2.92, 0.42), PAINT.gun);
  const back = (o: P2[], opt: PanelOpt): Prim => PACK.drape(panel(o, opt), [0, 2.94, 0.66], BACK);
  // 背面: 中央の背骨と左右の装甲
  g.add(back([[0.12, -0.12], [0.41, -0.16], [0.42, 0.2], [0.3, 0.35], [0.12, 0.35]], { t: 0.06, b: 0.018, groove: 0.045, r: 0.025 }).symmetric(), PAINT.light);
  g.add(back([[-0.075, -0.34], [0.075, -0.34], [0.09, 0.05], [0.075, 0.37], [-0.075, 0.37], [-0.09, 0.05]], { t: 0.085, b: 0.018, r: 0.02 }), PAINT.dark);
  g.add(back([[0.2, 0.17], [0.4, 0.17], [0.3, 0.3], [0.2, 0.3]], { t: 0.075, b: 0.01 }).symmetric(), PAINT.teal);
  // 背骨の放熱板
  const fins = new Prim();
  for (let i = 0; i < 6; i++) fins.join(box(0.12, 0.022, 0.07, 0.006).move(0, 2.7 + i * 0.075, 1.04));
  g.add(fins, PAINT.steel);
  // 上部の吸気ファン
  const fan = lathe([[0.17, -0.1], [0.17, 0.05], [0.155, 0.068, EDGE], [0.13, 0.068], [0.12, 0.0, CAVITY], [0.045, -0.01, CAVITY], [0.045, 0.03], [0, 0.045]], 26);
  const blades = new Prim();
  for (let i = 0; i < 9; i++) blades.join(box(0.08, 0.036, 0.006, 0.002).rot(35).move(0.082, 0, 0.02).rot(0, 0, i * 40));
  const fanAt: P3 = [0.24, 3.37, 0.68], fanDir: P3 = [0.12, 1, 0.55];
  g.add(fan.orient(fanAt, fanDir).symmetric(), PAINT.gun).add(blades.orient(fanAt, fanDir).symmetric(), PAINT.steel);
  // 主ブースターの架台と油圧
  g.add(prism(roundPoly([[-0.17, -0.13], [0.17, -0.13], [0.19, 0.12], [-0.19, 0.12]], 0.03), -0.16, 0.05, 0.02).orient([0.27, 2.62, 0.76], [0, -0.5, 1]).symmetric(), PAINT.dark);
  g.add(cyl(0.028, 0, 0.2, 12).orient([0.42, 2.78, 0.88], [0.1, -1, 0.25]).join(cyl(0.028, 0, 0.2, 12).orient([0.13, 2.78, 0.9], [0.1, -1, 0.25])).symmetric(), PAINT.steel);
  // 側面推進器の翼柱
  g.add(prism(roundPoly([[-0.12, -0.07], [0.14, -0.05], [0.1, 0.06], [-0.1, 0.08]], 0.02), 0.38, 0.72, 0.012).orient([0, 3.18, 0.68], RIGHT).symmetric(), PAINT.dark);
  g.add(tube([[0.42, 3.05, 0.86], [0.56, 3.0, 0.9], [0.68, 3.1, 0.8]], 0.024, 7, 6, 0.005).symmetric(), PAINT.rubber);
  // 武器ラック: 腕と把持爪
  g.add(prism(roundPoly([[-0.05, -0.06], [0.05, -0.06], [0.05, 0.06], [-0.05, 0.06]], 0.012), 0.4, 0.64, 0.01).orient([0, 2.8, 0.72], RIGHT).symmetric(), PAINT.gun);
  g.add(box(0.08, 0.34, 0.09, 0.016).move(0.6, 2.72, 0.76).symmetric(), PAINT.dark);
  g.add(box(0.13, 0.05, 0.05, 0.01).move(0.62, 2.86, 0.8).join(box(0.13, 0.05, 0.05, 0.01).move(0.62, 2.58, 0.8)).symmetric(), PAINT.orange);
  // 動力ケーブル
  g.add(tube([[0.12, 3.3, 0.5], [0.2, 3.42, 0.38], [0.3, 3.3, 0.24]], 0.028, 7, 7, 0.006).symmetric(), PAINT.rubber);
  g.decal(DECAL.slots, [-0.27, 2.9, 1.0], BACK, UP, 0.13, 0.14, 0.2);
  g.decal(DECAL.caution, [0.27, 2.9, 1.0], BACK, UP, 0.19, 0.14, 0.2);
  g.decal(DECAL.chevron, [0, 2.65, 1.02], BACK, UP, 0.09, 0.12, 0.2);
}

/** 主ブースターの噴射筒。原点=可動軸、+Z=噴射方向 */
export function buildMainNozzle(): Geo {
  const g = new Geo();
  g.add(lathe([[0, -0.1], [0.08, -0.08], [0.11, -0.02], [0.1, 0.04], [0.115, 0.06], [0.125, 0.09, EDGE], [0.125, 0.14], [0.11, 0.16, EDGE], [0.15, 0.26], [0.19, 0.38], [0.196, 0.42], [0.186, 0.43, EDGE], [0.176, 0.42]], 30), PAINT.burnt, 50);
  g.add(lathe([[0.176, 0.42], [0.165, 0.34], [0.12, 0.2, CAVITY], [0.075, 0.13, CAVITY]], 30), PAINT.burnt, 60);
  g.add(lathe([[0.076, 0.131], [0.035, 0.15], [0, 0.155]], 20), { ...PAINT.glowHeat, emit: 0.22 });
  // 可変ペタル
  const bell = new StarSurface((x, y, z) => Math.hypot(x, y) - (0.128 + Math.max(0, z - 0.1) * 0.24), [0, 0, 0.27], 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, d: P3 = [Math.cos(a), Math.sin(a), 0];
    g.add(bell.drape(panel([[-0.045, -0.12], [0.045, -0.12], [0.066, 0.13], [0.03, 0.16], [-0.03, 0.16], [-0.066, 0.13]], { t: 0.022, b: 0.009 }), [0, 0, 0.27], d, [0, 0, 1], 0.2), i % 2 ? PAINT.gun : PAINT.dark);
  }
  g.add(lathe([[0.135, 0.075], [0.15, 0.085], [0.15, 0.115], [0.135, 0.125]], 28), PAINT.orange);
  return g;
}

/** QB用の側面推進器。原点=旋回軸、+Z=噴射方向 */
export function buildSidePod(): Geo {
  const g = new Geo();
  const hull = new StarSurface(superbox(0, 0, 0, 0.13, 0.2, 0.2, 5), [0, 0, 0], 0.6);
  g.add(hull.mesh(10, 18), PAINT.frame, 50);
  for (const s of [1, -1]) {
    g.add(hull.drape(panel([[-0.15, -0.15], [0.12, -0.15], [0.16, 0.0], [0.12, 0.15], [-0.15, 0.15]], { t: 0.026, b: 0.012, groove: 0.03, r: 0.02 }), [0, 0, 0], [s, 0, 0]), PAINT.light);
    g.add(hull.drape(panel([[-0.09, -0.15], [0.09, -0.15], [0.07, 0.13], [-0.07, 0.13]], { t: 0.026, b: 0.012 }), [0, 0, 0], [0, s, 0], [0, 0, 1]), s > 0 ? PAINT.teal : PAINT.dark);
    g.add(lathe([[0.062, 0.1], [0.078, 0.18], [0.086, 0.25], [0.08, 0.258, EDGE], [0.074, 0.25], [0.05, 0.16, CAVITY], [0, 0.16, CAVITY]], 20).move(0, s * 0.088, 0), PAINT.burnt);
    g.add(lathe([[0.036, 0.164], [0, 0.172]], 14).move(0, s * 0.088, 0), { ...PAINT.glowHeat, emit: 0.2 });
  }
  return g;
}

/** 右肩装甲。原点=足元中心の絶対座標（肩軸を pivot に build する） */
export const SHOULDER: P3 = [0.97, 3.02, 0.06];
export function buildPauldron(side: 1 | -1): Geo {
  const g = new Geo();
  const at: P3 = [1.14, 3.1, 0.06];
  const shape = new StarSurface(superbox(at[0], at[1], at[2], 0.36, 0.37, 0.4, 2.8), at, 1);
  // 下側を水平に切り落とした殻
  g.add(shape.mesh(16, 26).map((q) => { q.y = Math.max(q.y, 2.98 - (q.x - 1.14) * 0.22); }), PAINT.frame, 50);
  const outer = (o: P2[], opt: PanelOpt): Prim => shape.drape(panel(o, opt), at, RIGHT);
  g.add(outer([[-0.33, -0.1], [0.33, -0.1], [0.375, 0.02], [0.29, 0.25], [-0.29, 0.25], [-0.375, 0.02]], { t: 0.055, b: 0.018, groove: 0.04, r: 0.03, seg: 2 }), PAINT.light);
  g.add(outer([[-0.32, -0.205], [0.32, -0.205], [0.345, -0.125], [-0.345, -0.125]], { t: 0.04, b: 0.014, r: 0.02 }), PAINT.teal);
  g.add(shape.drape(panel([[-0.24, -0.27], [0.19, -0.29], [0.22, 0.0], [0.19, 0.29], [-0.24, 0.27], [-0.27, 0.0]], { t: 0.05, b: 0.02, groove: 0.045, r: 0.03 }), at, UP, FRONT), PAINT.light);
  for (const s of [1, -1]) {
    g.add(shape.drape(panel([[-0.27, -0.11], [0.26, -0.11], [0.31, 0.03], [0.21, 0.25], [-0.21, 0.25], [-0.31, 0.03]], { t: 0.045, b: 0.016, groove: 0.04, r: 0.02 }), at, [0, 0, s]), PAINT.mid);
  }
  g.decal(DECAL.id, [1.5, 3.13, 0.06], RIGHT, UP, 0.36, 0.135, 0.2);
  // 吊り上げ環・角灯・縁の補強
  g.add(lathe([[0.05, -0.012], [0.05, 0.012], [0.03, 0.012], [0.03, -0.012], [0.05, -0.012]], 18).orient([1.06, 3.55, 0.06], RIGHT), PAINT.steel);
  g.add(box(0.05, 0.06, 0.05, 0.01).move(1.06, 3.5, 0.06), PAINT.gun);
  const lamp = lens([1.36, 3.24, -0.31], [0.6, 0.2, -1], 0.022);
  g.add(lamp.bezel, PAINT.gun).add(lamp.glass, side > 0 ? { ...PAINT.glowTeal, emit: 0.4 } : { ...PAINT.glowRed, emit: 0.4 });
  const bolts = new Prim();
  for (const z of [-0.24, 0.24]) for (const y of [-0.06, 0.17]) bolts.join(shape.drape(bolt(0.017, 0.011).move(z * (y > 0 ? 0.9 : 1.05), y, 0.055), at, RIGHT, UP, 1));
  g.add(bolts, PAINT.steel);
  // 肩軸
  g.add(cyl(0.16, 0.74, 1.16, 22, 0.02).orient([0, 3.02, 0.06], RIGHT), PAINT.gun);
  return g;
}

// ───────── 腰 ─────────

/** 2脚の腰部 */
export const HIP_BIPED: P3 = [0.41, 1.9, 0.0];
export function buildPelvisBiped(): Geo {
  const g = new Geo();
  const sdf = superbox(0, 1.93, 0.0, 0.3, 0.17, 0.3, 4), hull = new StarSurface(sdf, [0, 1.93, 0], 1);
  g.add(hull.mesh(12, 24), PAINT.frame, 50);
  g.add(lathe([[0.31, 1.96], [0.34, 2.0], [0.34, 2.06], [0.32, 2.08, EDGE], [0.26, 2.08], [0.24, 2.0, CAVITY]], 32).rot(-90), PAINT.dark);
  // 前後の草摺
  g.add(panel([[-0.13, 0.1], [0.13, 0.1], [0.17, -0.02], [0.09, -0.3], [0, -0.36], [-0.09, -0.3], [-0.17, -0.02]], { t: 0.07, b: 0.02, groove: 0.035, r: 0.02, bottom: true }).orient([0, 1.94, -0.31], [0, -0.16, -1]), PAINT.light);
  g.add(panel([[0.0, 0.06], [0.045, 0.02], [0, -0.2], [-0.045, 0.02]], { t: 0.016, b: 0.008 }).orient([0, 1.93, -0.385], [0, -0.16, -1]), PAINT.orange);
  g.add(panel([[-0.2, 0.1], [0.2, 0.1], [0.22, -0.05], [0.12, -0.26], [-0.12, -0.26], [-0.22, -0.05]], { t: 0.06, b: 0.02, groove: 0.04, r: 0.02, bottom: true }).orient([0, 1.95, 0.32], [0, -0.22, 1]), PAINT.mid);
  // 股関節の軸受
  g.add(lathe([[0.19, 0.2], [0.19, 0.29], [0.165, 0.315, EDGE], [0.12, 0.315], [0.12, 0.44], [0, 0.44]], 26).orient([0, 1.9, 0], RIGHT).symmetric(), PAINT.gun);
  g.add(tube([[0.18, 2.0, 0.28], [0.32, 1.98, 0.26], [0.4, 1.86, 0.16]], 0.026, 7, 6, 0.006).symmetric(), PAINT.rubber);
  g.decal(DECAL.hazard, [0, 1.9, 0.4], [0, -0.22, 1], UP, 0.24, 0.05, 0.12);
  return g;
}

/** 4脚の車体。四隅に脚の旋回軸を持つ低い甲板 */
export const HIP_QUAD_R = 0.66;
export const HIP_QUAD_Y = 1.4;
export function buildPelvisQuad(): Geo {
  const g = new Geo();
  const oct = roundPoly([[-0.34, -0.62], [0.34, -0.62], [0.56, -0.4], [0.56, 0.4], [0.34, 0.62], [-0.34, 0.62], [-0.56, 0.4], [-0.56, -0.4]], 0.04);
  const lay = (q: Prim): Prim => q.rot(-90);
  g.add(lay(prism(oct, 1.3, 1.52, 0.03)), PAINT.frame);
  g.add(lay(plate(oct, [{ d: 0.03, z: 1.52 }, { d: 0.02, z: 1.58 }, { d: 0.06, z: 1.64, k: EDGE }, { d: 0.14, z: 1.67 }, { d: 0.146, z: 1.655, k: CAVITY }, { d: 0.156, z: 1.655, k: CAVITY }, { d: 0.162, z: 1.67, k: CAVITY }, { d: 0.26, z: 1.7 }])), PAINT.light);
  g.add(lay(lathe([[0.36, 1.66], [0.36, 1.8], [0.34, 1.82, EDGE], [0.3, 1.82], [0.3, 1.9], [0.32, 1.92, EDGE], [0.32, 2.04], [0.3, 2.06, EDGE], [0.24, 2.06], [0.24, 2.0, CAVITY]], 32)), PAINT.gun, 30);
  // 腹側の動力部
  g.add(lay(prism(roundPoly(ngon(0.4, 8, Math.PI / 8), 0.03), 1.1, 1.32, 0.05)), PAINT.gun);
  g.add(lay(lathe([[0, 1.02], [0.2, 1.02], [0.26, 1.08, EDGE], [0.26, 1.14]], 24)), PAINT.dark);
  const plateSide = (w: number, y0: number, y1: number): P2[] => [[-w, y1], [w, y1], [w * 1.08, (y0 + y1) / 2], [w * 0.8, y0], [-w * 0.8, y0], [-w * 1.08, (y0 + y1) / 2]];
  for (const [dir, w, d] of [[FRONT, 0.3, 0.6], [BACK, 0.3, 0.6], [RIGHT, 0.34, 0.54], [[-1, 0, 0] as P3, 0.34, 0.54]] as const) {
    g.add(panel(plateSide(w, -0.17, 0.12), { t: 0.07, b: 0.02, groove: 0.04, r: 0.02 }).orient([dir[0] * d, 1.43, dir[2] * d], [dir[0], -0.1, dir[2]]), PAINT.mid);
  }
  const lv = louver(0.34, 0.12, 3, 0.05);
  for (const s of [1, -1]) {
    g.add(lv.frame.clone().orient([s * 0.615, 1.42, 0], [s, -0.1, 0]), PAINT.gun).add(lv.slats.clone().orient([s * 0.615, 1.42, 0], [s, -0.1, 0]), PAINT.frame);
  }
  const lamp = lens([0.17, 1.44, -0.685], [0, -0.1, -1], 0.03);
  g.add(lamp.bezel.symmetric(), PAINT.gun).add(lamp.glass.symmetric(), { ...PAINT.glowAmber, emit: 0.35 });
  // 腰を囲む装甲襟
  const collar = new StarSurface((x, y, z) => Math.hypot(x, z) - (0.5 - (y - 1.7) * 0.42), [0, 1.8, 0], 1);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, d: P3 = [Math.sin(a), 0, -Math.cos(a)];
    g.add(collar.drape(panel([[-0.24, -0.13], [0.24, -0.13], [0.25, 0.04], [0.15, 0.16], [-0.15, 0.16], [-0.25, 0.04]], { t: 0.055, b: 0.018, groove: 0.036, r: 0.02 }), [0, 1.8, 0], d), i % 2 ? PAINT.mid : PAINT.light);
  }
  // 四隅の脚座
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a);
    g.add(cyl(0.17, 1.24, 1.58, 24, 0.02).rot(-90).move(x * HIP_QUAD_R, 0, z * HIP_QUAD_R), PAINT.gun);
    g.add(lathe([[0.19, 1.56], [0.19, 1.6], [0.17, 1.625, EDGE], [0.06, 1.63], [0.05, 1.615, CAVITY], [0, 1.615]], 24).rot(-90).move(x * HIP_QUAD_R, 0, z * HIP_QUAD_R), PAINT.teal);
  }
  g.decal(DECAL.id, [0, 1.42, 0.7], [0, -0.1, 1], UP, 0.36, 0.135, 0.12);
  g.decal(DECAL.hazard, [0, 1.5, -0.7], [0, -0.1, -1], UP, 0.44, 0.045, 0.12);
  g.decal(DECAL.step, [0.0, 1.68, 0.48], UP, FRONT, 0.2, 0.12, 0.1);
  return g;
}
