/** 腕・手・脚。各部品は関節を原点とし、骨は -Y へ伸び、正面は -Z。右側用に作り、左は反転して使う。 */
import { CAVITY, EDGE, Geo, Prim, StarSurface, bolt, box, cyl, lathe, louver, panel, prism, rect, roundPoly, superbox, tube, type P2, type P3, type Sdf } from './kit';
import { DECAL, PAINT } from './materials';

const FRONT: P3 = [0, 0, -1], BACK: P3 = [0, 0, 1], RIGHT: P3 = [1, 0, 0], LEFT: P3 = [-1, 0, 0], UP: P3 = [0, 1, 0], DOWN: P3 = [0, -1, 0];

export const ARM = { upper: 0.62, fore: 0.6 } as const;
export const BIPED = { thigh: 0.84, shin: 0.86, meta: 0.56, ankle: 0.2 } as const;
export const QUAD = { thigh: 0.74, shin: 1.52, ankle: 0.14 } as const;

/** X軸の円盤関節 */
const hinge = (y: number, r: number, w: number, z = 0): Prim =>
  lathe([[0, -w], [r * 0.45, -w], [r * 0.5, -w + 0.02, CAVITY], [r * 0.72, -w + 0.02], [r * 0.78, -w, EDGE], [r - 0.015, -w], [r, -w + 0.015, EDGE], [r, w - 0.015], [r - 0.015, w, EDGE], [r * 0.78, w], [r * 0.72, w - 0.02, CAVITY], [r * 0.5, w - 0.02], [r * 0.45, w, EDGE], [0, w]], 24).rot(0, 90).move(0, y, z);
/** 骨に沿う角柱 */
const strut = (w: number, d: number, y0: number, y1: number, b = 0.02): Prim => prism(roundPoly(rect(w, d), b), y1, y0, b).rot(-90);
/** 上下で太さの変わる外形 */
const tapered = (base: Sdf, y0: number, k0: number, y1: number, k1: number, bow = 0): Sdf => (x, y, z) => {
  const u = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))), k = k0 + (k1 - k0) * u;
  return base(x / k, y, (z - bow * Math.sin(u * Math.PI)) / k);
};
/** 油圧筒と軸（固定姿勢の飾り） */
const ram = (from: P3, to: P3, r: number): { body: Prim; rod: Prim } => {
  const d: P3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d);
  return { body: cyl(r, 0, l * 0.58, 14, 0.008).orient(from, d), rod: cyl(r * 0.55, l * 0.5, l, 12, 0.004).orient(from, d) };
};

// ───────── 腕 ─────────

export function buildUpperArm(): Geo {
  const g = new Geo(), L = ARM.upper;
  g.add(strut(0.15, 0.17, -0.02, -L + 0.06), PAINT.gun);
  g.add(hinge(-L, 0.115, 0.1), PAINT.gun);
  const f = new StarSurface(tapered(superbox(0, -0.3, 0, 0.135, 0.2, 0.15, 4), -0.5, 0.86, -0.1, 1.08), [0, -0.3, 0], 0.5);
  g.add(f.mesh(8, 18), PAINT.frame, 50);
  for (const d of [RIGHT, LEFT]) g.add(f.drape(panel([[-0.11, -0.17], [0.11, -0.17], [0.13, 0.05], [0.08, 0.16], [-0.08, 0.16], [-0.13, 0.05]], { t: 0.032, b: 0.012, groove: 0.03, r: 0.015 }), [0, -0.3, 0], d), PAINT.mid);
  for (const d of [FRONT, BACK]) g.add(f.drape(panel([[-0.09, -0.17], [0.09, -0.17], [0.1, 0.1], [0.06, 0.16], [-0.06, 0.16], [-0.1, 0.1]], { t: 0.032, b: 0.012 }), [0, -0.3, 0], d), PAINT.dark);
  g.add(tube([[-0.02, -0.12, 0.17], [-0.03, -0.32, 0.22], [-0.02, -0.52, 0.13]], 0.02, 6, 6, 0.004), PAINT.rubber);
  g.decal(DECAL.service, [0.17, -0.31, 0], RIGHT, UP, 0.15, 0.13, 0.1);
  return g;
}

export function buildForearm(shield: boolean): Geo {
  const g = new Geo(), L = ARM.fore;
  g.add(strut(0.14, 0.15, -0.02, -L + 0.02), PAINT.gun);
  g.add(hinge(0, 0.095, 0.12), PAINT.steel);
  const f = new StarSurface(tapered(superbox(0, -0.3, 0.0, 0.15, 0.23, 0.16, 4), -0.55, 1.12, -0.08, 0.92), [0, -0.3, 0], 0.6);
  g.add(f.mesh(8, 18), PAINT.frame, 50);
  g.add(f.drape(panel([[-0.12, -0.2], [0.12, -0.2], [0.15, -0.04], [0.12, 0.14], [0.05, 0.24], [-0.05, 0.24], [-0.12, 0.14], [-0.15, -0.04]], { t: 0.045, b: 0.015, groove: 0.032, r: 0.015 }), [0, -0.3, 0], RIGHT), PAINT.light);
  for (const d of [FRONT, BACK]) g.add(f.drape(panel([[-0.1, -0.2], [0.1, -0.2], [0.12, 0.02], [0.08, 0.17], [-0.08, 0.17], [-0.12, 0.02]], { t: 0.036, b: 0.014 }), [0, -0.3, 0], d), PAINT.mid);
  g.add(f.drape(panel([[-0.11, -0.19], [0.11, -0.19], [0.1, 0.17], [-0.1, 0.17]], { t: 0.03, b: 0.012 }), [0, -0.3, 0], LEFT), PAINT.dark);
  // 手首の環
  g.add(lathe([[0.09, L - 0.09], [0.125, L - 0.075], [0.125, L - 0.035, EDGE], [0.1, L - 0.02, EDGE], [0.05, L - 0.02], [0.05, L + 0.02], [0, L + 0.02]], 22).rot(90), PAINT.gun);
  g.add(f.drape(panel([[-0.115, -0.155], [0.115, -0.155], [0.12, -0.115], [-0.12, -0.115]], { t: 0.053, b: 0.007 }), [0, -0.3, 0], RIGHT), PAINT.orange);
  if (shield) {
    // 左前腕の小型防盾
    const o: P2[] = [[-0.2, -0.3], [-0.06, -0.42], [0.06, -0.42], [0.2, -0.3], [0.25, 0.02], [0.17, 0.3], [0, 0.36], [-0.17, 0.3], [-0.25, 0.02]];
    g.add(box(0.1, 0.16, 0.1, 0.015).move(0.2, -0.3, 0), PAINT.gun);
    g.add(panel(o, { t: 0.05, b: 0.02, groove: 0.05, r: 0.03, bottom: true }).tess(0.16).map((q) => { q.z -= q.x * q.x * 1.1 + q.y * q.y * 0.18; }).orient([0.27, -0.3, 0], RIGHT), PAINT.light);
    g.add(panel([[-0.11, -0.22], [0.11, -0.22], [0.14, 0.02], [0, 0.22], [-0.14, 0.02]], { t: 0.018, b: 0.008 }).tess(0.16).map((q) => { q.z += 0.05 - q.x * q.x * 1.1 - q.y * q.y * 0.18; }).orient([0.27, -0.3, 0], RIGHT), PAINT.dark);
    g.decal(DECAL.leaf, [0.33, -0.31, 0], RIGHT, UP, 0.2, 0.2, 0.1);
  } else {
    const lv = louver(0.13, 0.13, 4, 0.03);
    for (const q of [lv.frame, lv.slats]) q.orient([0.2, -0.27, 0], RIGHT);
    g.add(lv.frame, PAINT.gun).add(lv.slats, PAINT.frame);
  }
  return g;
}

/** 関節角の列から指を1本作る（先端は爪） */
function finger(at: P3, dir: P3, bendAxis: P3, bends: readonly number[], len: number, r: number): { bone: Prim; claw: Prim } {
  const bone = new Prim(), claw = new Prim();
  let p = at, d = dir;
  const rotate = (q: P3, deg: number): P3 => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), [x, y, z] = bendAxis, k = (q[0] * x + q[1] * y + q[2] * z) * (1 - c);
    return [q[0] * c + (y * q[2] - z * q[1]) * s + x * k, q[1] * c + (z * q[0] - x * q[2]) * s + y * k, q[2] * c + (x * q[1] - y * q[0]) * s + z * k];
  };
  bends.forEach((deg, i) => {
    d = rotate(d, deg);
    const l = len * (1 - i * 0.16), rr = r * (1 - i * 0.1);
    bone.join(cyl(rr * 0.82, -rr * 0.9, rr * 0.9, 10, 0.004).orient(p, bendAxis));
    bone.join(prism(roundPoly(rect(rr * 1.9, rr * 1.7), rr * 0.35), rr * 0.35, l - rr * 0.25, 0.006).orient(p, d, bendAxis));
    p = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
  });
  // 爪: 先細りで内側へ反る
  const n = 5;
  let a = p, e = d;
  for (let i = 0; i < n; i++) {
    const r0 = r * 0.72 * (1 - i / n), r1 = r * 0.72 * (1 - (i + 1) / n), l = len * 0.26;
    claw.join(lathe([[r0, 0], [r1, l]], 8).orient(a, e, bendAxis));
    a = [a[0] + e[0] * l, a[1] + e[1] * l, a[2] + e[2] * l];
    e = rotate(e, 9);
  }
  return { bone, claw };
}

/** 左手（弛緩した半開き）。原点=手首、-Y=指先方向。左側に直接使う */
export function buildOpenHand(): Geo {
  const g = new Geo();
  g.add(prism(roundPoly(rect(0.12, 0.2), 0.03), 0.02, 0.19, 0.02).rot(90), PAINT.dark);
  g.add(panel([[-0.075, -0.07], [0.075, -0.07], [0.08, 0.06], [-0.08, 0.06]], { t: 0.028, b: 0.012, r: 0.015 }).orient([-0.055, -0.1, 0], LEFT), PAINT.light);
  const parts = [
    ...[-0.066, 0, 0.066].map((z) => finger([0, -0.18, z], DOWN, [0, 0, 1], [14, 26, 24], 0.085, 0.03)),
    finger([0.045, -0.06, -0.09], [0.45, -0.6, -0.65], [0, 0, 1], [10, 30], 0.08, 0.03),
    finger([0.05, -0.05, 0.0], [0.85, -0.6, 0], [0, 0, 1], [-14, -24], 0.07, 0.028),
  ];
  for (const { bone, claw } of parts) g.add(bone, PAINT.gun).add(claw, PAINT.gloss, 60);
  return g;
}

/** 右手（銃把を握る）。座標は銃把の中心が原点の銃座標系 */
export const GRIP_WRIST: P3 = [0.055, -0.02, 0.17];
export function buildGripHand(): Geo {
  const g = new Geo();
  g.add(prism(roundPoly(rect(0.11, 0.19), 0.025), -0.19, -0.02, 0.018).move(0.062, 0, 0.0), PAINT.dark);
  g.add(panel([[-0.075, -0.08], [0.06, -0.08], [0.075, 0.02], [0.05, 0.085], [-0.07, 0.085]], { t: 0.026, b: 0.01, r: 0.012 }).move(0, 0, 0).orient([0.112, 0, 0.09], RIGHT), PAINT.light);
  g.add(cyl(0.065, -0.05, 0.06, 18).orient(GRIP_WRIST, [0.1, 0, 1]), PAINT.steel);
  for (const y of [-0.066, 0, 0.066]) {
    const f = finger([0.075, y, -0.02], [-0.1, 0, -1], UP, [4, 82, 78], 0.092, 0.03);
    g.add(f.bone, PAINT.gun).add(f.claw, PAINT.gloss, 60);
  }
  const th = finger([-0.01, 0.075, 0.09], [-0.8, 0.1, -0.5], UP, [0, -42], 0.09, 0.03);
  g.add(th.bone, PAINT.gun).add(th.claw, PAINT.gloss, 60);
  return g;
}

// ───────── 2脚 ─────────

export function buildThighBiped(): Geo {
  const g = new Geo(), L = BIPED.thigh;
  g.add(strut(0.2, 0.22, 0, -L + 0.08), PAINT.gun).add(hinge(0, 0.17, 0.15), PAINT.gun).add(hinge(-L, 0.135, 0.15), PAINT.steel);
  const c: P3 = [0, -0.36, -0.02];
  const f = new StarSurface(tapered(superbox(0, -0.36, 0, 0.2, 0.33, 0.24, 3.4), -0.7, 0.78, -0.1, 1.1, -0.03), c, 0.8);
  g.add(f.mesh(12, 22), PAINT.frame, 50);
  g.add(f.drape(panel([[-0.12, -0.28], [0.12, -0.28], [0.18, 0.0], [0.17, 0.2], [0.08, 0.31], [-0.08, 0.31], [-0.17, 0.2], [-0.18, 0.0]], { t: 0.055, b: 0.02, groove: 0.042, r: 0.02 }), c, FRONT), PAINT.light);
  g.add(f.drape(panel([[-0.17, -0.22], [0.13, -0.27], [0.2, 0.02], [0.16, 0.24], [0, 0.31], [-0.18, 0.22], [-0.21, 0.02]], { t: 0.055, b: 0.02, groove: 0.042, r: 0.02 }), c, RIGHT), PAINT.light);
  g.add(f.drape(panel([[-0.15, -0.25], [0.15, -0.25], [0.18, 0.05], [0.1, 0.25], [-0.1, 0.25], [-0.18, 0.05]], { t: 0.035, b: 0.015 }), c, LEFT), PAINT.mid);
  g.add(f.drape(panel([[-0.13, -0.08], [0.13, -0.08], [0.15, 0.12], [0.08, 0.27], [-0.08, 0.27], [-0.15, 0.12]], { t: 0.04, b: 0.016 }), c, BACK), PAINT.dark);
  g.add(f.drape(panel([[-0.13, -0.235], [0.11, -0.275], [0.125, -0.215], [-0.145, -0.175]], { t: 0.066, b: 0.01 }), c, RIGHT), PAINT.teal);
  for (const x of [-0.09, 0.09]) { const r = ram([x, -0.42, 0.22], [x, -L + 0.02, 0.13], 0.034); g.add(r.body, PAINT.gun).add(r.rod, PAINT.chrome); }
  g.decal(DECAL.two, [0.25, -0.34, 0], RIGHT, UP, 0.16, 0.16, 0.12);
  return g.scale(1.2, 1, 1.18);
}

export function buildShinBiped(): Geo {
  const g = new Geo(), L = BIPED.shin;
  g.add(strut(0.15, 0.18, 0, -L + 0.06), PAINT.gun).add(hinge(0, 0.12, 0.17), PAINT.gun).add(hinge(-L, 0.115, 0.13), PAINT.steel);
  const c: P3 = [0, -0.42, 0.01];
  const f = new StarSurface(tapered(superbox(0, -0.42, 0, 0.155, 0.34, 0.2, 3.4), -0.78, 0.76, -0.1, 1.14, 0.045), c, 0.8);
  g.add(f.mesh(12, 20), PAINT.frame, 50);
  // 膝当て: 前へ突き出す楔
  const knee = new StarSurface(superbox(0, 0.0, -0.1, 0.155, 0.17, 0.12, 2.6), [0, 0, -0.1], 0.5);
  g.add(knee.drape(panel([[-0.1, -0.19], [0.1, -0.19], [0.15, 0.0], [0.09, 0.16], [0, 0.2], [-0.09, 0.16], [-0.15, 0.0]], { t: 0.05, b: 0.02, groove: 0.036, r: 0.02 }), [0, 0, -0.1], FRONT).rot(34), PAINT.light);
  g.add(knee.drape(panel([[0, -0.12], [0.045, 0.03], [0, 0.11], [-0.045, 0.03]], { t: 0.064, b: 0.01 }), [0, 0, -0.1], FRONT).rot(34), PAINT.orange);
  g.add(f.drape(panel([[-0.075, -0.33], [0.075, -0.33], [0.125, 0.0], [0.12, 0.17], [-0.12, 0.17], [-0.125, 0.0]], { t: 0.055, b: 0.018, groove: 0.036, r: 0.015 }), c, FRONT), PAINT.light);
  g.add(f.drape(panel([[-0.12, -0.3], [0.1, -0.33], [0.17, 0.0], [0.13, 0.25], [-0.1, 0.27], [-0.19, 0.06]], { t: 0.045, b: 0.018, groove: 0.036, r: 0.02 }), c, RIGHT), PAINT.mid);
  g.add(f.drape(panel([[-0.1, -0.3], [0.1, -0.3], [0.17, 0.05], [0.1, 0.25], [-0.1, 0.25], [-0.17, 0.05]], { t: 0.035, b: 0.016 }), c, LEFT), PAINT.dark);
  // 脹脛の放熱口と補助噴射口
  g.add(f.drape(panel([[-0.09, -0.27], [0.09, -0.27], [0.125, 0.02], [0.1, 0.22], [-0.1, 0.22], [-0.125, 0.02]], { t: 0.04, b: 0.016 }), c, BACK), PAINT.light);
  const lv = louver(0.15, 0.2, 5, 0.03);
  for (const q of [lv.frame, lv.slats]) q.orient([0, -0.37, 0.325], [0, 0.08, 1]);
  g.add(lv.frame, PAINT.gun).add(lv.slats, PAINT.frame);
  g.add(tube([[0.12, -0.1, 0.12], [0.2, -0.3, 0.16], [0.1, -0.72, 0.08]], 0.02, 6, 7, 0.004), PAINT.rubber);
  g.decal(DECAL.serial, [0.2, -0.44, 0.02], RIGHT, UP, 0.19, 0.17, 0.12);
  return g.scale(1.32, 1, 1.28);
}

export function buildMetaBiped(): Geo {
  const g = new Geo(), L = BIPED.meta;
  g.add(hinge(0, 0.1, 0.16), PAINT.gun);
  g.add(strut(0.13, 0.15, -0.02, -L + 0.02), PAINT.gun);
  g.add(lathe([[0, -0.12], [0.07, -0.1], [0.105, -0.03], [0.105, 0.03], [0.07, 0.1], [0, 0.12]], 20).rot(0, 90).move(0, -L, 0), PAINT.steel, 60);
  // 緩衝筒
  for (const x of [-0.095, 0.095]) { const r = ram([x, -0.06, 0.07], [x * 0.9, -L + 0.06, 0.05], 0.036); g.add(r.body, PAINT.dark).add(r.rod, PAINT.chrome); }
  const f = new StarSurface(tapered(superbox(0, -0.25, -0.02, 0.11, 0.22, 0.11, 4), -0.45, 0.85, -0.05, 1.15), [0, -0.25, -0.02], 0.5);
  g.add(f.drape(panel([[-0.085, -0.2], [0.085, -0.2], [0.125, 0.08], [0.09, 0.2], [-0.09, 0.2], [-0.125, 0.08]], { t: 0.045, b: 0.016, groove: 0.03, r: 0.015 }), [0, -0.25, -0.02], FRONT), PAINT.mid);
  // 踵の突起
  g.add(prism(roundPoly([[-0.05, -0.1], [0.05, -0.1], [0.07, 0.08], [-0.07, 0.08]], 0.02), 0.02, 0.2, 0.03).map((q) => { const k = 1 - q.z * 2.2; q.x *= k; q.y = q.y * k + q.z * 0.35; }).orient([0, -0.02, 0.06], BACK), PAINT.light);
  return g.scale(1.35, 1, 1.3);
}

/** 爪付きの趾。原点=付け根、-Z へ伸びて接地面は y=-sole */
function toe(len: number, w: number, h: number, sole: number, yaw: number, at: P3): { armor: Prim; claw: Prim; pad: Prim } {
  const armor = prism(roundPoly([[-w / 2, 0], [w / 2, 0], [w * 0.36, h], [-w * 0.36, h]], 0.02), 0, len, 0.016)
    .map((q) => { const u = q.z / len; q.y *= 1 - u * 0.5; q.x *= 1 - u * 0.18; q.y += -sole + 0.035; q.z = -q.z; }).flip();
  const claw = lathe([[w * 0.36, 0], [w * 0.31, 0.06], [w * 0.17, 0.15], [0.004, 0.23]], 10).rot(180)
    .map((q) => { const u = -q.z / 0.23; q.y = q.y * 0.8 - sole + 0.06 - u * u * 0.055; q.z -= len - 0.02; });
  const pad = box(w * 0.86, 0.04, len * 0.94, 0.012).move(0, -sole + 0.02, -len * 0.5);
  for (const q of [armor, claw, pad]) q.rot(0, yaw).move(...at);
  return { armor, claw, pad };
}

/** 2脚の足。原点=足首、接地面 y=-ankle */
export function buildFootBiped(): Geo {
  const g = new Geo(), s = BIPED.ankle;
  g.add(prism(roundPoly([[-0.13, -0.13], [0.13, -0.13], [0.15, 0.1], [-0.15, 0.1]], 0.035), -s + 0.02, -0.06, 0.02).rot(-90), PAINT.gun);
  g.add(hinge(0, 0.1, 0.13), PAINT.gun);
  for (const [yaw, len, at] of [[17, 0.27, [-0.095, 0, -0.08]], [0, 0.33, [0, 0, -0.1]], [-17, 0.27, [0.095, 0, -0.08]]] as const) {
    const t = toe(len, 0.13, 0.12, s, yaw, at as P3);
    g.add(t.armor, yaw ? PAINT.mid : PAINT.light).add(t.claw, PAINT.gloss, 60).add(t.pad, PAINT.rubber);
  }
  const heel = toe(0.16, 0.14, 0.11, s, 180, [0, 0, 0.08]);
  g.add(heel.armor, PAINT.mid).add(heel.claw, PAINT.gloss, 60).add(heel.pad, PAINT.rubber);
  // 甲の装甲
  g.add(panel([[-0.12, -0.14], [0.12, -0.14], [0.13, 0.03], [0.07, 0.12], [-0.07, 0.12], [-0.13, 0.03]], { t: 0.045, b: 0.018, groove: 0.032, r: 0.02, bottom: true }).orient([0, -0.055, -0.13], [0, 1, -0.55], [0, 0.5, 1]), PAINT.light);
  g.add(box(0.2, 0.03, 0.05, 0.01).move(0, -0.13, 0.13), PAINT.orange);
  return g.scale(1.28, 1, 1.22);
}

// ───────── 4脚 ─────────

/** 大腿。外上方へ張り出す短く太い腕 */
export function buildThighQuad(): Geo {
  const g = new Geo(), L = QUAD.thigh;
  g.add(strut(0.17, 0.19, 0, -L + 0.06), PAINT.gun).add(hinge(0, 0.14, 0.15), PAINT.steel).add(hinge(-L, 0.15, 0.13), PAINT.gun);
  const c: P3 = [0, -0.36, 0];
  const f = new StarSurface(tapered(superbox(0, -0.36, 0, 0.17, 0.25, 0.17, 4), -0.6, 0.92, -0.1, 1.06), c, 0.6);
  g.add(f.mesh(10, 18), PAINT.frame, 50);
  g.add(f.drape(panel([[-0.13, -0.24], [0.13, -0.24], [0.16, 0.02], [0.11, 0.22], [-0.11, 0.22], [-0.16, 0.02]], { t: 0.05, b: 0.018, groove: 0.036, r: 0.02 }), c, FRONT), PAINT.light);
  for (const d of [RIGHT, LEFT]) g.add(f.drape(panel([[-0.14, -0.2], [0.14, -0.2], [0.15, 0.1], [0.08, 0.22], [-0.08, 0.22], [-0.15, 0.1]], { t: 0.036, b: 0.015, groove: 0.034, r: 0.015 }), c, d), PAINT.mid);
  const r = ram([0, -0.12, 0.17], [0, -L + 0.06, 0.15], 0.045);
  g.add(r.body, PAINT.dark).add(r.rod, PAINT.chrome);
  g.decal(DECAL.hazard, [0, -0.54, -0.2], FRONT, UP, 0.26, 0.06, 0.14);
  return g.scale(1.2, 1, 1.15);
}

/** 脛。膝から接地点へ細くなる長い支柱 */
export function buildShinQuad(): Geo {
  const g = new Geo(), L = QUAD.shin;
  g.add(strut(0.14, 0.16, 0, -L + 0.05), PAINT.gun).add(hinge(0, 0.12, 0.16), PAINT.steel);
  const c: P3 = [0, -0.55, 0];
  const f = new StarSurface(tapered(superbox(0, -0.55, 0, 0.16, 0.56, 0.18, 3.6), -1.1, 0.62, -0.1, 1.12), c, 1);
  g.add(f.mesh(14, 18), PAINT.frame, 50);
  // 膝から脛を覆う盾状装甲
  g.add(f.drape(panel([[-0.075, -0.5], [0.075, -0.5], [0.13, -0.1], [0.165, 0.28], [0.1, 0.5], [-0.1, 0.5], [-0.165, 0.28], [-0.13, -0.1]], { t: 0.07, b: 0.022, groove: 0.04, r: 0.02 }), c, FRONT), PAINT.light);
  g.add(f.drape(panel([[-0.045, 0.02], [0.045, 0.02], [0.06, 0.3], [0, 0.4], [-0.06, 0.3]], { t: 0.085, b: 0.01 }), c, FRONT), PAINT.teal);
  for (const d of [RIGHT, LEFT]) g.add(f.drape(panel([[-0.08, -0.46], [0.08, -0.46], [0.15, 0.1], [0.12, 0.38], [-0.12, 0.38], [-0.15, 0.1]], { t: 0.04, b: 0.016, groove: 0.036, r: 0.02 }), c, d), PAINT.mid);
  g.add(f.drape(panel([[-0.07, -0.42], [0.07, -0.42], [0.12, 0.1], [-0.12, 0.1]], { t: 0.034, b: 0.014 }), c, BACK), PAINT.dark);
  const r = ram([0, -0.18, 0.2], [0, -1.02, 0.12], 0.042);
  g.add(r.body, PAINT.gun).add(r.rod, PAINT.chrome);
  g.add(lathe([[0.07, 1.12], [0.095, 1.14], [0.095, 1.24, EDGE], [0.075, 1.26], [0.075, 1.32], [0.095, 1.34], [0.095, 1.4, EDGE], [0.07, 1.42]], 20).rot(90), PAINT.dark, 30);
  g.add(lathe([[0, -0.08], [0.06, -0.07], [0.085, -0.02], [0.085, 0.02], [0.06, 0.07], [0, 0.08]], 18).move(0, 0, L).rot(90), PAINT.steel, 60);
  g.decal(DECAL.id, [0, -0.74, -0.3], FRONT, UP, 0.17, 0.063, 0.2);
  g.decal(DECAL.serial, [0.2, -0.45, 0], RIGHT, UP, 0.16, 0.14, 0.12);
  g.decal(DECAL.serial, [-0.2, -0.45, 0], LEFT, UP, 0.16, 0.14, 0.12);
  return g.scale(1.2, 1, 1.15);
}

/** 接地盤。中央の受け座と放射状の爪 */
export function buildFootQuad(): Geo {
  const g = new Geo(), s = QUAD.ankle;
  g.add(lathe([[0, -s], [0.2, -s], [0.215, -s + 0.02, EDGE], [0.2, -s + 0.07], [0.12, -0.02], [0.1, 0.0, EDGE], [0.08, -0.03, CAVITY], [0, -0.05]], 26).rot(-90), PAINT.gun);
  for (const a of [0, 62, -62, 180]) {
    const t = toe(a === 180 ? 0.14 : 0.2, 0.13, 0.11, s, a, [0, 0, 0]);
    for (const q of [t.armor, t.claw, t.pad]) { const r = (a * Math.PI) / 180; q.move(-Math.sin(r) * 0.12, 0, -Math.cos(r) * 0.12); }
    g.add(t.armor, a ? PAINT.mid : PAINT.light).add(t.claw, PAINT.gloss, 60).add(t.pad, PAINT.rubber);
  }
  const bolts = new Prim();
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.5; bolts.join(bolt(0.014, 0.01).orient([Math.cos(a) * 0.165, -0.045, Math.sin(a) * 0.165], UP)); }
  g.add(bolts, PAINT.steel);
  return g.scale(1.12, 1, 1.12);
}
