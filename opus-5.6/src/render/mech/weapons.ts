/** 携行武器3種。原点=銃の回転軸、-Z=射出方向、銃口は z=-GUN_LENGTH、銃把は GRIP。 */
import { GUN_LENGTH } from '../../config/params';
import { CAVITY, EDGE, Geo, Prim, StarSurface, bolt, box, cyl, lathe, louver, ngon, panel, plate, prism, rect, roundPoly, superbox, tube, type P2, type P3 } from './kit';
import { DECAL, PAINT } from './materials';

const RIGHT: P3 = [1, 0, 0], LEFT: P3 = [-1, 0, 0], UP: P3 = [0, 1, 0], MUZZLE: P3 = [0, 0, -1];
/** 銃把の中心（右手がここを握る） */
export const GRIP: P3 = [0, -0.27, -0.42];
const Z = GUN_LENGTH;

/** 側面形状（z,y の輪郭。z は前方を正で指定）を左右へ押し出す */
const profile = (o: readonly P2[], w: number, b = 0.014, x = 0): Prim =>
  prism(roundPoly(o, 0.012), -w / 2, w / 2, b).orient([x, 0, 0], RIGHT);
/** 射出方向へ伸びる旋盤形状（profile の z は前方距離） */
const barrel = (p: Parameters<typeof lathe>[0], seg = 20): Prim => lathe(p, seg).orient([0, 0, 0], MUZZLE);

function addGrip(g: Geo): void {
  g.add(prism(roundPoly(rect(0.075, 0.11), 0.02), -0.11, 0.13, 0.012).rot(-90).map((q) => { q.z -= q.y * 0.18; }).move(...GRIP), PAINT.rubber);
  g.add(tube([[0, -0.15, -0.52], [0, -0.24, -0.58], [0, -0.31, -0.5]], 0.012, 6, 8), PAINT.gun);
}

/** 重機関銃: 穴あき放熱筒の長銃身と、右下に抱えた大型ドラム弾倉 */
export function buildMachinegun(): Geo {
  const g = new Geo();
  // 機関部
  g.add(profile([[-0.3, -0.06], [0.98, -0.12], [1.0, 0.06], [0.9, 0.11], [0.1, 0.12], [-0.24, 0.08]], 0.17), PAINT.gun);
  for (const [s, d] of [[1, RIGHT], [-1, LEFT]] as const) {
    const o: P2[] = [[-0.12, -0.08], [0.78, -0.08], [0.86, 0.0], [0.8, 0.075], [0.06, 0.09], [-0.14, 0.03]];
    g.add(panel(o.map(([z, y]) => [z * s, y] as P2), { t: 0.03, b: 0.01, groove: 0.022, r: 0.01 }).orient([s * 0.08, 0, 0], d), PAINT.mid);
  }
  g.add(profile([[-0.36, -0.1], [-0.24, -0.12], [-0.22, 0.08], [-0.36, 0.05]], 0.12), PAINT.rubber);
  addGrip(g);
  // 給弾蓋・照準具・提把
  g.add(profile([[0.2, 0.1], [0.8, 0.1], [0.76, 0.17], [0.28, 0.17]], 0.13), PAINT.dark);
  g.add(box(0.05, 0.07, 0.22, 0.01).move(0, 0.21, -0.42).join(cyl(0.032, 0.3, 0.55, 14).orient([0, 0.24, 0], MUZZLE)), PAINT.gun);
  g.add(cyl(0.024, 0.545, 0.556, 14, 0.002).orient([0, 0.24, 0], MUZZLE), { ...PAINT.glowTeal, emit: 0.25 });
  g.add(tube([[0.05, 0.12, -0.86], [0.05, 0.24, -0.9], [0.05, 0.25, -1.06], [0.05, 0.1, -1.12]], 0.016, 7, 10), PAINT.gun);
  // 銃身
  g.add(barrel([[0.075, 0.9], [0.075, 1.0], [0.068, 1.02, EDGE], [0.068, 1.72], [0.05, 1.74, EDGE], [0.032, 1.74], [0.032, 1.82], [0.052, 1.835, EDGE], [0.052, Z - 0.015], [0.044, Z, EDGE], [0.024, Z], [0.022, Z - 0.12, CAVITY], [0, Z - 0.12, CAVITY]], 22), PAINT.gun);
  const holes = new Prim();
  for (let r = 0; r < 6; r++) for (let i = 0; i < 8; i++) {
    const a = ((r % 2) * 0.5 + i) * (Math.PI / 4), d: P3 = [Math.cos(a), Math.sin(a), 0];
    holes.join(plate(roundPoly(rect(0.026, 0.07), 0.012, 2), [{ d: -0.004, z: 0.0 }, { d: 0, z: 0.004, k: EDGE }, { d: 0.002, z: -0.004, k: CAVITY }], { top: CAVITY }).orient([d[0] * 0.066, d[1] * 0.066, -1.1 - r * 0.108], d, MUZZLE));
  }
  g.add(holes, PAINT.steel);
  for (const a of [0, 1, 2, 3]) g.add(box(0.03, 0.012, 0.09, 0.004).rot(0, 0, 45 + a * 90).move(Math.cos(Math.PI / 4 + a * Math.PI / 2) * 0.053, Math.sin(Math.PI / 4 + a * Math.PI / 2) * 0.053, -1.92), PAINT.steel);
  g.add(profile([[0.96, -0.12], [1.5, -0.1], [1.46, -0.045], [0.96, -0.03]], 0.1), PAINT.dark);
  g.add(cyl(0.018, 0, 0.42, 10, 0.004).orient([0, -0.115, -1.08], MUZZLE), PAINT.steel);
  // ドラム弾倉と給弾帯
  const drumAt: P3 = [0.03, -0.31, -0.86];
  g.add(lathe([[0, -0.1], [0.05, -0.1], [0.06, -0.085, CAVITY], [0.09, -0.085], [0.1, -0.1, EDGE], [0.18, -0.1], [0.205, -0.075, EDGE], [0.205, 0.075], [0.18, 0.1, EDGE], [0.1, 0.1], [0.09, 0.085, CAVITY], [0.06, 0.085], [0.05, 0.1, EDGE], [0, 0.1]], 30).orient(drumAt, RIGHT), PAINT.dark);
  g.add(lathe([[0.206, -0.022], [0.213, -0.016], [0.213, 0.016], [0.206, 0.022]], 30).orient(drumAt, RIGHT), PAINT.orange);
  const ribs = new Prim();
  for (let i = 0; i < 8; i++) { const a = i * (Math.PI / 4); ribs.join(box(0.012, 0.075, 0.018, 0.004).move(0, 0.142, 0).rot((a * 180) / Math.PI).move(0.105, 0, 0), box(0.012, 0.075, 0.018, 0.004).move(0, 0.142, 0).rot((a * 180) / Math.PI).move(-0.105, 0, 0)); }
  g.add(ribs.move(...drumAt), PAINT.gun);
  g.add(profile([[0.76, -0.2], [0.98, -0.2], [0.98, -0.08], [0.72, -0.08]], 0.13), PAINT.gun);
  const belt = new Prim();
  for (let i = 0; i < 7; i++) { const a = -0.4 + i * 0.3; belt.join(cyl(0.013, -0.05, 0.05, 8, 0.003).orient([-0.11 - Math.sin(a) * 0.055, -0.19 + i * 0.042, -0.78], MUZZLE)); }
  g.add(belt, PAINT.brass);
  g.decal(DECAL.caution, [0.12, 0.0, -0.3], RIGHT, UP, 0.2, 0.12, 0.05).decal(DECAL.caution, [-0.12, 0.0, -0.3], LEFT, UP, 0.2, 0.12, 0.05);
  return g;
}

/** 光線銃: 白い流線型の筐体と、銃身を囲む発光コンデンサー、二叉の放射器 */
export function buildBeamRifle(): Geo {
  const g = new Geo();
  const c: P3 = [0, 0, -0.42];
  const hull = new StarSurface(superbox(0, 0.0, -0.42, 0.095, 0.14, 0.62, 3.2), c, 1.4);
  g.add(hull.mesh(12, 22), PAINT.frame, 50);
  for (const d of [RIGHT, LEFT]) {
    const s = d === RIGHT ? 1 : -1;
    // 側面装甲（+x は上方向 up と外向き d から決まるため左右で前後を揃える）
    const o: P2[] = [[-0.42, -0.02], [-0.3, -0.09], [0.3, -0.1], [0.5, -0.03], [0.46, 0.06], [0.1, 0.105], [-0.36, 0.09]];
    g.add(hull.drape(panel(o.map(([z, y]) => [z * s, y] as P2), { t: 0.032, b: 0.012, groove: 0.022, r: 0.015 }), c, d), PAINT.light);
    g.add(hull.drape(panel(([[-0.1, 0.015], [0.4, 0.0], [0.36, 0.035], [-0.1, 0.05]] as P2[]).map(([z, y]) => [z * s, y] as P2), { t: 0.042, b: 0.006 }), c, d), PAINT.teal);
  }
  g.add(profile([[-0.1, 0.1], [0.92, 0.09], [0.86, 0.155], [0.05, 0.185], [-0.08, 0.16]], 0.075), PAINT.dark);
  g.add(cyl(0.034, 0.18, 0.5, 16).orient([0, 0.225, 0], MUZZLE).join(box(0.03, 0.05, 0.16, 0.008).move(0, 0.19, -0.34)), PAINT.gun);
  g.add(cyl(0.025, 0.495, 0.506, 14, 0.002).orient([0, 0.225, 0], MUZZLE), { ...PAINT.glowTeal, emit: 0.3 });
  addGrip(g);
  // コンデンサー: 発光環と金属環の積層
  const glow = new Prim(), rings = new Prim();
  for (let i = 0; i < 4; i++) {
    const z = 0.98 + i * 0.115, r = 0.088 - i * 0.006;
    glow.join(barrel([[r * 0.78, z - 0.028], [r * 0.86, z], [r * 0.78, z + 0.028]], 22));
    rings.join(barrel([[r * 0.7, z + 0.026], [r, z + 0.03], [r + 0.012, z + 0.042, EDGE], [r + 0.012, z + 0.076], [r, z + 0.088, EDGE], [r * 0.7, z + 0.09]], 22));
  }
  g.add(barrel([[0.05, 0.86], [0.1, 0.88], [0.105, 0.94, EDGE], [0.09, 0.955], [0.05, 0.955]], 22).join(barrel([[0.055, 0.9], [0.05, 1.56], [0, 1.56]], 16)), PAINT.gun);
  g.add(glow, PAINT.glowTeal).add(rings, PAINT.steel);
  // 二叉の放射器: 上下の導波板の間に発光体
  for (const s of [1, -1]) {
    g.add(prism(roundPoly([[1.38, 0.035 * s], [1.5, 0.1 * s], [Z - 0.12, 0.072 * s], [Z, 0.036 * s], [Z, 0.022 * s], [1.46, 0.022 * s]], 0.006), -0.034, 0.034, 0.008).orient([0, 0, 0], RIGHT), s > 0 ? PAINT.light : PAINT.mid);
  }
  g.add(box(0.03, 0.022, 0.5, 0.006).move(0, 0, -1.7), { ...PAINT.glowTeal, emit: 0.7 });
  g.add(barrel([[0.06, 1.42], [0.074, 1.44], [0.074, 1.5, EDGE], [0.05, 1.52]], 20), PAINT.dark);
  // 下部のエネルギー槽と給電線
  g.add(cyl(0.062, 0.58, 1.02, 20, 0.014).orient([0, -0.17, 0], MUZZLE), PAINT.dark);
  g.add(lathe([[0.063, 0.68], [0.068, 0.69], [0.068, 0.74], [0.063, 0.75]], 20).join(lathe([[0.063, 0.86], [0.068, 0.87], [0.068, 0.92], [0.063, 0.93]], 20)).orient([0, -0.17, 0], MUZZLE), { ...PAINT.glowTeal, emit: 0.45 });
  g.add(profile([[0.6, -0.14], [1.0, -0.13], [0.96, -0.08], [0.6, -0.08]], 0.06), PAINT.gun);
  g.add(tube([[0.05, -0.17, -1.02], [0.09, -0.16, -1.14], [0.07, -0.06, -1.24]], 0.016, 6, 7, 0.004).join(tube([[-0.05, -0.17, -1.02], [-0.09, -0.16, -1.14], [-0.07, -0.06, -1.24]], 0.016, 6, 7, 0.004)), PAINT.rubber);
  g.decal(DECAL.name, [0.12, -0.04, -0.2], RIGHT, UP, 0.24, 0.1, 0.06).decal(DECAL.name, [-0.12, -0.04, -0.2], LEFT, UP, 0.24, 0.1, 0.06);
  return g;
}

/** 携行ミサイル: 2×3 の箱形発射筒。前面が銃口面 */
export function buildMissileLauncher(): Geo {
  const g = new Geo();
  const W = 0.4, H = 0.3, z0 = 0.98, y = 0.02;
  // 筐体（前面の枠は開口）
  g.add(prism(roundPoly(rect(W, H), 0.035), z0, Z - 0.03, 0.02).orient([0, y, 0], MUZZLE), PAINT.dark);
  g.add(plate(roundPoly(rect(W + 0.03, H + 0.03), 0.04), [{ d: 0, z: Z - 0.1 }, { d: 0, z: Z - 0.012 }, { d: 0.012, z: Z, k: EDGE }, { d: 0.03, z: Z }, { d: 0.034, z: Z - 0.03, k: CAVITY }], { top: CAVITY }).orient([0, y, 0], MUZZLE), PAINT.orange);
  const tubes = new Prim(), noses = new Prim(), tips = new Prim();
  for (let i = 0; i < 6; i++) {
    const x = ((i % 3) - 1) * 0.118, ty = y + (i < 3 ? 0.06 : -0.06);
    tubes.join(lathe([[0.052, Z - 0.032], [0.052, Z - 0.008], [0.047, Z - 0.003, EDGE], [0.042, Z - 0.006], [0.04, Z - 0.16, CAVITY]], 18).orient([x, ty, 0], MUZZLE));
    noses.join(lathe([[0.036, Z - 0.14], [0.036, Z - 0.07], [0.026, Z - 0.04]], 14).orient([x, ty, 0], MUZZLE));
    tips.join(lathe([[0.026, Z - 0.04], [0.012, Z - 0.02], [0, Z - 0.015]], 14).orient([x, ty, 0], MUZZLE));
  }
  g.add(tubes, PAINT.steel).add(noses, PAINT.cream, 60).add(tips, PAINT.orange, 60);
  // 側面・上面の装甲
  for (const [s, d] of [[1, RIGHT], [-1, LEFT]] as const) {
    const o: P2[] = [[1.02, -0.11], [1.82, -0.11], [1.86, 0.0], [1.82, 0.12], [1.12, 0.12], [1.02, 0.04]];
    g.add(panel(o.map(([z, yy]) => [z * s, yy] as P2), { t: 0.028, b: 0.012, groove: 0.03, r: 0.015 }).orient([s * (W / 2 - 0.004), y, 0], d), PAINT.light);
    g.decal(DECAL.warn, [s * 0.23, y, -1.68], d, UP, 0.12, 0.12, 0.06).decal(DECAL.id, [s * 0.23, y, -1.32], d, UP, 0.42, 0.156, 0.06);
  }
  g.add(panel([[-0.14, -1.8], [0.14, -1.8], [0.15, -1.1], [-0.15, -1.1]], { t: 0.026, b: 0.012, groove: 0.03, r: 0.02 }).map((q) => { const t = q.y; q.y = q.z + y + H / 2 - 0.004; q.z = t; }).flip(), PAINT.mid);
  // 機関部・後方噴射口・照準器
  g.add(profile([[-0.22, -0.05], [0.0, -0.1], [1.02, -0.11], [1.02, 0.12], [0.86, 0.15], [0.1, 0.1], [-0.2, 0.06]], 0.17), PAINT.gun);
  for (const [s, d] of [[1, RIGHT], [-1, LEFT]] as const) g.add(panel(([[0.02, -0.07], [0.9, -0.075], [0.94, 0.08], [0.82, 0.11], [0.12, 0.07]] as P2[]).map(([z, yy]) => [z * s, yy] as P2), { t: 0.025, b: 0.01, groove: 0.025, r: 0.012 }).orient([s * 0.084, 0, 0], d), PAINT.mid);
  for (const x of [-0.12, 0.12]) g.add(lathe([[0.03, -0.92], [0.05, -0.9], [0.066, -0.82], [0.06, -0.815, EDGE], [0.04, -0.9, CAVITY]], 16).orient([x, y, 0], [0, 0, 1]), PAINT.burnt);
  g.add(box(0.07, 0.1, 0.2, 0.014).move(-0.09, 0.2, -0.78), PAINT.dark);
  g.add(cyl(0.028, 0.875, 0.888, 14, 0.002).orient([-0.09, 0.21, 0], MUZZLE), { ...PAINT.glowAmber, emit: 0.45 });
  g.add(cyl(0.036, 0.85, 0.884, 14, 0.004).orient([-0.09, 0.21, 0], MUZZLE), PAINT.gun);
  addGrip(g);
  g.add(prism(roundPoly(ngon(0.036, 8), 0.008), -0.2, 0, 0.01).rot(-90).move(0, -0.1, -1.24), PAINT.rubber);
  g.add(tube([[0.09, -0.06, -0.5], [0.15, -0.1, -0.74], [0.16, -0.06, -1.0]], 0.018, 6, 7, 0.004), PAINT.rubber);
  const bolts = new Prim();
  for (const z of [1.08, 1.8]) for (const s of [1, -1]) bolts.join(bolt(0.012, 0.009).orient([s * 0.225, y - 0.09, -z], [s, 0, 0]));
  g.add(bolts, PAINT.steel);
  const lv = louver(0.12, 0.1, 3, 0.02);
  for (const q of [lv.frame, lv.slats]) q.orient([0.108, 0.0, -0.62], RIGHT).symmetric();
  g.add(lv.frame, PAINT.gun).add(lv.slats, PAINT.frame);
  return g;
}
