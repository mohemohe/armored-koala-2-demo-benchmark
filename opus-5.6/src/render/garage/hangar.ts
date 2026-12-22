/** 整備格納庫の建屋と設備。形状は材質ごとに結合して返す。 */
import { Color } from 'three';
import { CAVITY, EDGE, Geo, Prim, bolt, box, cyl, lathe, louver, ngon, panel, plate, prism, rect, roundPoly, tube, type P2, type P3, type Paint } from '../mech/kit';
import { DECAL, PAINT } from '../mech/materials';
import { buildFootQuad, buildShinQuad, QUAD } from '../mech/limbs';
import { FLOOR_Y } from './floor';

export const HALL = { x: 11, z0: -13, z1: 21, h: 11 } as const;
const UP: P3 = [0, 1, 0], RIGHT: P3 = [1, 0, 0];

const c = (hex: number, metal: number, rough: number, wear = 0.8, emit = 0): Paint => ({ hex, metal, rough, wear, emit });
const WALL = c(0x3f4b4f, 0, 0.72), WALL_LOW = c(0x2b464a, 0, 0.66), STEEL = c(0x4b5357, 0.5, 0.5), DARK = c(0x22282b, 0.3, 0.6), YELLOW = c(0xc98a1f, 0, 0.5), RED = c(0x9c2f22, 0, 0.45);
const LAMP = c(0xffd9a0, 0, 0.4, 0, 1), COOL = c(0x9fe4ff, 0, 0.4, 0, 0.8), SCREEN = c(0x25d8bd, 0, 0.3, 0, 0.32), WARN = c(0xff3a1c, 0, 0.3, 0, 0.6);

/** H形鋼（a→b） */
function beam(a: P3, b: P3, w: number, h: number, t = 0.05): Prim {
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
  const o: P2[] = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2 + t], [t / 2, -h / 2 + t], [t / 2, h / 2 - t], [w / 2, h / 2 - t], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, h / 2 - t], [-t / 2, h / 2 - t], [-t / 2, -h / 2 + t], [-w / 2, -h / 2 + t]];
  return plate(o, [{ d: 0, z: 0 }, { d: 0, z: l }], { bottom: 0 }).orient(a, d);
}
/** 三角トラス梁（X方向） */
function truss(x0: number, x1: number, y: number, z: number, h: number, bays: number): Prim {
  const p = beam([x0, y, z], [x1, y, z], 0.22, 0.2, 0.04).join(beam([x0, y + h, z], [x1, y + h, z], 0.22, 0.2, 0.04));
  const step = (x1 - x0) / bays;
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * step, up = i % 2 === 0;
    p.join(beam([a, y + (up ? 0.08 : h - 0.08), z], [a + step, y + (up ? h - 0.08 : 0.08), z], 0.1, 0.12, 0.025));
  }
  return p;
}
const crate = (w: number, h: number, d: number): Prim => {
  const p = box(w, h, d, 0.03);
  for (const s of [1, -1]) p.join(panel(roundPoly(rect(w - 0.12, h - 0.12), 0.03), { t: 0.03, b: 0.012, groove: 0.05 }).orient([0, 0, (s * d) / 2], [0, 0, s]), panel(roundPoly(rect(d - 0.12, h - 0.12), 0.03), { t: 0.03, b: 0.012, groove: 0.05 }).orient([(s * w) / 2, 0, 0], [s, 0, 0]));
  return p;
};

/** 建屋: 壁・柱・屋根梁・奥の大扉。反射にも写す */
export function buildShell(): Geo {
  const g = new Geo(), { x: X, z0, z1, h: H } = HALL;
  // 壁（腰壁＋上部の折板）
  for (const s of [1, -1]) {
    const inward: P3 = [-s, 0, 0];
    for (let z = z0; z < z1; z += 4.25) {
      const cz = z + 2.125;
      g.add(panel(roundPoly(rect(4.1, 2.5), 0.05), { t: 0.1, b: 0.03, groove: 0.16 }).orient([s * X, FLOOR_Y + 1.3, cz], inward), WALL_LOW);
      g.add(panel(roundPoly(rect(4.1, 4.4), 0.05), { t: 0.08, b: 0.03, groove: 0.2 }).orient([s * X, 4.75, cz], inward), WALL);
      g.add(panel(roundPoly(rect(4.1, 3.4), 0.05), { t: 0.06, b: 0.03 }).orient([s * X, 8.85, cz], inward), WALL);
      // 柱
      g.add(beam([s * (X - 0.3), FLOOR_Y, z], [s * (X - 0.3), H, z], 0.5, 0.55, 0.07), STEEL);
      g.add(box(0.75, 0.5, 0.75, 0.04).move(s * (X - 0.3), FLOOR_Y + 0.25, z), YELLOW);
      // 高窓: 夜明け前の青い空
      if (Math.abs(cz - 4) < 14) g.add(plate(rect(3.0, 1.0), [{ d: 0, z: 0 }, { d: 0.03, z: 0.015 }]).orient([s * (X - 0.07), 8.7, cz], inward), { ...COOL, emit: 0.1 });
      if (Math.abs(cz - 4) < 14) for (let i = -1; i <= 1; i++) g.add(box(0.05, 1.04, 0.05, 0.01).move(s * (X - 0.1), 8.7, cz + i * 0.75), DARK);
    }
    // 壁沿いの配管とケーブル棚
    const pipes = new Prim();
    [[3.0, 0.11], [3.28, 0.07], [6.9, 0.16]].forEach(([y, r]) => pipes.join(cyl(r, z0, z1, 12, 0.01).move(s * (X - 0.42), y, 0)));
    g.add(pipes, STEEL);
    g.add(cyl(0.085, z0, z1, 10, 0.01).move(s * (X - 0.45), 6.55, 0), PAINT.orange);
    // 整備用の高所通路
    g.add(box(1.5, 0.12, 24, 0.02).move(s * (X - 1.35), 4.15, 5), DARK);
    g.add(box(0.06, 0.26, 24, 0.015).move(s * (X - 2.1), 4.15, 5), YELLOW);
    const rail = new Prim();
    for (const y of [4.75, 5.25]) rail.join(cyl(0.03, -7, 17, 8, 0.004).move(s * (X - 2.08), y, 0));
    for (let z = -7; z <= 17; z += 2) rail.join(cyl(0.028, 4.2, 5.25, 8, 0.004).rot(-90).move(s * (X - 2.08), 0, z), beam([s * (X - 0.3), 3.3, z], [s * (X - 2.0), 4.05, z], 0.1, 0.12, 0.02));
    g.add(rail, STEEL);
  }
  // 屋根の梁と母屋
  const roof = new Prim();
  for (let z = z0 + 2; z < z1; z += 4.25) roof.join(truss(-X, X, H - 1.5, z, 1.1, 14));
  for (const x of [-8, -4, 0, 4, 8]) roof.join(beam([x, H - 0.2, z0], [x, H - 0.2, z1], 0.2, 0.26, 0.03));
  g.add(roof, STEEL);
  g.add(box(2 * X, 0.2, z1 - z0, 0.02).move(0, H + 0.1, (z0 + z1) / 2), DARK);

  // 奥の大扉: 左右に少し開き、外の冷たい光が漏れる
  g.add(box(2 * X, 2.4, 0.5, 0.05).move(0, H - 1.2, z1 - 0.1), WALL);
  for (const s of [1, -1]) {
    const x = s * 4.3, zf = z1 - 0.35;
    g.add(box(6.6, 8.8, 0.35, 0.05).move(x, FLOOR_Y + 4.4, z1 - 0.15), WALL_LOW);
    for (let i = 0; i < 4; i++) g.add(panel(roundPoly(rect(6.1, 1.8), 0.08), { t: 0.12, b: 0.04, groove: 0.16 }).orient([x, FLOOR_Y + 1.2 + i * 2.12, zf], [0, 0, -1]), i === 0 ? YELLOW : STEEL);
    g.add(box(3.4, 9, 0.4, 0.04).move(s * 9.3, FLOOR_Y + 4.5, z1 - 0.1), WALL);
    g.decal(DECAL.hazard, [x, FLOOR_Y + 1.2, zf - 0.1], [0, 0, -1], UP, 6.1, 1.9, 0.3);
    g.decal(DECAL.two, [x, FLOOR_Y + 5.4, zf - 0.1], [0, 0, -1], UP, 3.4, 3.6, 0.3);
    // 警告灯
    g.add(cyl(0.14, 0, 0.26, 16).orient([s * 1.6, 8.75, z1 - 0.45], [0, 0, -1]), DARK).add(lathe([[0.12, 0.26], [0.1, 0.36], [0, 0.4]], 16).orient([s * 1.6, 8.75, z1 - 0.45], [0, 0, -1]), WARN);
  }
  // 扉の隙間の向こう: 地平ほど明るい夜明け前の空と、煙突・鉄塔の影
  const stops = [0xe0a878, 0x9db5ae, 0x5f8f9c, 0x35606f, 0x1f4354].map((h) => new Color(h)), bands = 18;
  for (let i = 0; i < bands; i++) {
    const u = (i / (bands - 1)) * (stops.length - 1), j = Math.min(stops.length - 2, Math.floor(u));
    const hex = stops[j].clone().lerp(stops[j + 1], u - j).getHex();
    g.add(plate(rect(7, 9 / bands), [{ d: 0, z: 0 }]).orient([0, FLOOR_Y + (i + 0.5) * (9 / bands), z1 + 5], [0, 0, -1]), c(hex, 0, 1, 0, 0.17 - i * 0.003));
  }
  for (const [x, w, h] of [[-1.5, 0.5, 5.4], [-0.7, 0.34, 6.6], [0.9, 1.5, 2.6], [1.9, 0.4, 4.6], [-2.6, 1.4, 3.2], [0.1, 0.9, 1.7]]) g.add(box(w, h, 0.3, 0.02).move(x, FLOOR_Y + h / 2, z1 + 4), c(0x0a1114, 0, 1, 0));
  g.add(box(4, 0.1, 5, 0.01).move(0, FLOOR_Y - 0.06, z1 + 2.4), DARK);
  // 手前側の壁（反射と回り込みで見える）
  g.add(box(2 * X, H + 0.6, 0.4, 0.04).move(0, H / 2, z0 - 0.2), WALL);
  for (let i = -2; i <= 2; i++) g.add(panel(roundPoly(rect(4, 7.5), 0.08), { t: 0.1, b: 0.04, groove: 0.2 }).orient([i * 4.3, 4.2, z0], [0, 0, 1]), WALL_LOW);
  // 吊り下げ照明（帯状）
  for (const x of [-5.4, 5.4]) for (const z of [-7, 0, 7, 14]) {
    g.add(prism([[-0.35, 0], [0.35, 0], [0.2, 0.22], [-0.2, 0.22]], -1.5, 1.5, 0.02).move(x, 8.3, z), DARK);
    g.add(box(0.44, 0.03, 2.8, 0.008).move(x, 8.29, z), LAMP);
    for (const dz of [-1.2, 1.2]) g.add(cyl(0.015, 8.5, 9.6, 6, 0.002).rot(-90).move(x, 0, z + dz), DARK);
  }
  // 機体直上の作業灯の輪
  g.add(lathe([[1.75, 7.6], [2.15, 7.6], [2.2, 7.66, EDGE], [2.2, 7.86], [1.75, 7.86], [1.75, 7.6]], 40).rot(-90), DARK);
  for (let i = 0; i < 12; i++) g.add(box(0.5, 0.03, 0.2, 0.006).move(0, 7.59, 1.97).rot(0, i * 30), LAMP);
  for (let i = 0; i < 4; i++) g.add(cyl(0.02, 7.8, 9.6, 6, 0.002).rot(-90).move(Math.cos(i * 1.571 + 0.78) * 1.97, 0, Math.sin(i * 1.571 + 0.78) * 1.97), DARK);
  return g;
}

/** 旋回台と、機体を支える左右の架構 */
export function buildStand(): Geo {
  const g = new Geo();
  const lay = (p: Prim): Prim => p.rot(-90);
  g.add(lay(lathe([[2.95, FLOOR_Y], [2.95, FLOOR_Y + 0.1], [2.8, FLOOR_Y + 0.2, EDGE], [2.72, -0.05], [2.68, -0.006, EDGE], [2.45, -0.006], [2.44, -0.03, CAVITY], [2.4, -0.03, CAVITY], [2.39, -0.006], [1.0, -0.006], [0.99, -0.03, CAVITY], [0.95, -0.03, CAVITY], [0.94, -0.006], [0, -0.006]], 72)), c(0x3b4448, 0.35, 0.5));
  for (let i = 0; i < 24; i++) g.add(box(0.36, 0.035, 0.03, 0.006).move(0, FLOOR_Y + 0.225, 2.79).rot(0, i * 15), { ...PAINT.glowTeal, emit: 0.3 });
  const treads = new Prim(), bolts = new Prim();
  for (let i = 0; i < 16; i++) treads.join(box(0.05, 0.014, 1.2, 0.004).move(0, 0.0, 1.7).rot(0, i * 22.5));
  for (let i = 0; i < 32; i++) bolts.join(bolt(0.035, 0.015).orient([Math.cos(i * 0.19635) * 2.56, -0.008, Math.sin(i * 0.19635) * 2.56], UP));
  g.add(treads, STEEL).add(bolts, PAINT.steel);
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, d: P3 = [Math.sin(a), 0.55, Math.cos(a)]; g.decal(DECAL.hazard, [d[0] * 2.84, FLOOR_Y + 0.17, d[2] * 2.84], d, UP, 0.9, 0.12, 0.2); }

  for (const s of [1, -1]) {
    const x = s * 3.5, z = 2.6;
    // 主柱: 箱形断面＋斜材
    for (const [dx, dz] of [[-0.32, -0.32], [0.32, -0.32], [0.32, 0.32], [-0.32, 0.32]]) g.add(box(0.14, 7.2, 0.14, 0.02).move(x + dx, FLOOR_Y + 3.6, z + dz), YELLOW);
    const brace = new Prim();
    for (let i = 0; i < 7; i++) {
      const y0 = FLOOR_Y + 0.4 + i * 0.95, y1 = y0 + 0.95;
      for (const e of [1, -1]) brace.join(beam([x - 0.32, i % 2 ? y0 : y1, z + e * 0.32], [x + 0.32, i % 2 ? y1 : y0, z + e * 0.32], 0.05, 0.07, 0.015), beam([x + e * 0.32, i % 2 ? y0 : y1, z - 0.32], [x + e * 0.32, i % 2 ? y1 : y0, z + 0.32], 0.05, 0.07, 0.015));
      brace.join(box(0.78, 0.07, 0.78, 0.015).move(x, y1, z));
    }
    g.add(brace, STEEL);
    g.add(box(1.3, 0.4, 1.3, 0.05).move(x, FLOOR_Y + 0.2, z), DARK);
    g.add(box(0.95, 0.5, 0.95, 0.05).move(x, 6.9, z), DARK);
    // 昇降台と操作盤
    g.add(box(0.95, 0.7, 0.9, 0.04).move(x, 3.05, z), DARK);
    g.add(panel(roundPoly(rect(0.6, 0.45), 0.03), { t: 0.05, b: 0.015, groove: 0.05 }).orient([x, 3.05, z - 0.45], [0, 0, -1]), PAINT.light);
    g.decal(DECAL.service, [x, 3.05, z - 0.5], [0, 0, -1], UP, 0.42, 0.42, 0.1);
    // 動力ホース: 柱から床へ垂れる
    g.add(tube([[x, 6.6, z - 0.5], [x - s * 0.5, 5.2, z - 0.9], [x - s * 0.7, 4.3, z - 0.75], [x - s * 0.2, 3.4, z - 0.5]], 0.05, 8, 16, 0.01), PAINT.rubber);
    g.add(tube([[x + s * 0.4, 2.4, z], [x + s * 0.9, 0.8, z - 0.5], [x + s * 0.8, FLOOR_Y + 0.07, z - 1.3], [x + s * 1.6, FLOOR_Y + 0.07, z - 2.5]], 0.055, 8, 18, 0.012), PAINT.rubber);
  }
  g.add(beam([-3.5, 7.0, 2.6], [3.5, 7.0, 2.6], 0.4, 0.5, 0.06), YELLOW);
  for (let i = 0; i < 5; i++) g.decal(DECAL.hazard, [-2.4 + i * 1.2, 7.0, 2.35], [0, 0, -1], UP, 1.2, 0.5, 0.3);
  // 天井走行クレーン
  g.add(beam([-10, 9.2, 6.8], [10, 9.2, 6.8], 0.5, 0.7, 0.08).join(beam([-10, 9.2, 7.9], [10, 9.2, 7.9], 0.5, 0.7, 0.08)), YELLOW);
  g.add(box(1.5, 0.7, 1.7, 0.06).move(-2.4, 9.7, 7.35), DARK);
  const cables = new Prim();
  for (const [dx, dz] of [[-0.16, 0], [0.16, 0]]) cables.join(cyl(0.022, 5.7, 9.4, 8, 0.002).rot(-90).move(-2.4 + dx, 0, 7.35 + dz));
  g.add(cables, PAINT.rubber).add(box(0.5, 0.6, 0.34, 0.05).move(-2.4, 5.5, 7.35), YELLOW);
  g.add(tube([[-2.4, 5.2, 7.35], [-2.4, 4.95, 7.35], [-2.18, 4.78, 7.35], [-2.4, 4.6, 7.35], [-2.62, 4.75, 7.35]], 0.06, 10, 16), PAINT.steel);
  return g;
}

/** 肩を保持するハンガーアーム。原点=昇降台の内側面、右側用に -X へ伸びる */
export function buildHangerArm(): Geo {
  const g = new Geo();
  g.add(prism(roundPoly(rect(0.3, 0.34), 0.03), 0, 1.0, 0.02).orient([0, 0, 0], [-1, 0, -0.75]), YELLOW);
  g.add(lathe([[0, -0.24], [0.2, -0.24], [0.22, -0.2, EDGE], [0.22, 0.2], [0.2, 0.24, EDGE], [0, 0.24]], 26).rot(-90).move(-0.8, 0, -0.6), PAINT.gun);
  g.add(prism(roundPoly(rect(0.24, 0.26), 0.03), 0, 1.25, 0.02).orient([-0.8, 0, -0.6], [-0.18, 0, -1]), PAINT.light);
  g.add(cyl(0.06, 0, 0.8, 14).orient([-0.62, 0.0, -0.75], [-0.12, 0, -1]), PAINT.gun).add(cyl(0.035, 0.6, 1.1, 12).orient([-0.62, 0.0, -0.75], [-0.18, 0, -1]), PAINT.chrome);
  // 把持部
  g.add(box(0.22, 0.62, 0.3, 0.03).move(-1.02, 0, -1.9), PAINT.dark);
  for (const y of [0.24, -0.24]) {
    g.add(box(0.36, 0.09, 0.24, 0.02).move(-1.24, y, -1.9), PAINT.gun);
    g.add(box(0.06, 0.14, 0.26, 0.015).move(-1.4, y * 0.9, -1.9), PAINT.rubber);
  }
  g.add(tube([[-0.2, 0.16, -0.2], [-0.75, 0.4, -0.5], [-0.98, 0.42, -1.3], [-1.02, 0.28, -1.8]], 0.03, 7, 16, 0.007), PAINT.rubber);
  g.decal(DECAL.hazard, [-0.93, 0.13, -1.2], UP, [-0.18, 0, -1], 0.24, 0.6, 0.1);
  return g;
}

/** 小物: 工具箱・作業台・端末・木箱・ドラム缶・投光器・予備脚。床反射には写さない */
export function buildProps(): Geo {
  const g = new Geo(), F = FLOOR_Y;
  const at = (p: Prim, x: number, y: number, z: number, yaw = 0): Prim => p.rot(0, yaw).move(x, F + y, z);
  // 工具箱（引き出し付き）
  const chest = (x: number, z: number, yaw: number, paint: Paint): void => {
    g.add(at(box(1.3, 1.15, 0.6, 0.03).move(0, 0.75, 0), x, 0, z, yaw), paint);
    const face = new Prim(), knobs = new Prim(), wheels = new Prim();
    for (let i = 0; i < 5; i++) {
      face.join(panel(rect(1.18, 0.18), { t: 0.022, b: 0.008 }).orient([0, 0.3 + i * 0.215, -0.3], [0, 0, -1]));
      knobs.join(box(0.8, 0.022, 0.03, 0.006).move(0, 0.36 + i * 0.215, -0.335));
    }
    for (const a of [-0.5, 0.5]) for (const b of [-0.2, 0.2]) wheels.join(cyl(0.08, -0.03, 0.03, 14).rot(0, 90).move(a, 0.08, b));
    g.add(at(face, x, 0, z, yaw), paint).add(at(knobs, x, 0, z, yaw), PAINT.steel).add(at(wheels, x, 0, z, yaw), PAINT.rubber);
    g.add(at(cyl(0.02, -0.5, 0.5, 8).rot(0, 90).move(0, 1.42, 0.2).join(box(0.4, 0.12, 0.22, 0.02).move(0.3, 1.4, 0)), x, 0, z, yaw), PAINT.gun);
  };
  chest(-5.6, 3.2, 62, RED); chest(5.7, 3.8, -58, c(0x1f6b62, 0, 0.45)); chest(-7.4, 9, 80, RED);
  // 端末卓: 傾いた画面に波形
  const console = (x: number, z: number, yaw: number): void => {
    g.add(at(prism([[-0.3, 0], [0.3, 0], [0.3, 0.86], [-0.3, 1.02]], -0.55, 0.55, 0.02).orient([0, 0, 0], RIGHT), x, 0, z, yaw), PAINT.dark);
    for (const [dx, w] of [[-0.28, 0.5], [0.3, 0.44]]) {
      g.add(at(box(w, 0.36, 0.05, 0.015).rot(14).move(dx, 1.32, -0.02), x, 0, z, yaw), PAINT.gun);
      g.add(at(box(w - 0.07, 0.29, 0.01, 0.003).rot(14).move(dx, 1.313, -0.048), x, 0, z, yaw), SCREEN);
    }
    g.add(at(box(0.9, 0.02, 0.26, 0.006).rot(-8).move(0, 0.985, -0.1), x, 0, z, yaw), PAINT.gun);
  };
  console(5.3, 0.3, -24); console(-5.4, -0.6, 22);
  // 三脚投光器
  const flood = (x: number, z: number, h: number, aim: P3): void => {
    const legs = new Prim();
    for (let i = 0; i < 3; i++) { const a = i * 2.094; legs.join(cyl(0.022, 0, 1.25, 8, 0.004).orient([x, F + 1.15, z], [Math.cos(a) * 0.55, -1.1, Math.sin(a) * 0.55])); }
    g.add(legs.join(cyl(0.03, F + 1.0, F + h, 10).rot(-90).move(x, 0, z)), PAINT.gun);
    const d: P3 = [aim[0] - x, aim[1] - F - h, aim[2] - z];
    for (const s of [-0.24, 0.24]) {
      const q = new Prim().join(box(0.4, 0.3, 0.16, 0.02).move(s, 0, -0.06)), l = plate(rect(0.34, 0.24), [{ d: 0, z: 0.022 }, { d: 0.01, z: 0.028 }]).move(s, 0, 0);
      g.add(q.orient([x, F + h, z], d), YELLOW).add(l.orient([x, F + h, z], d), LAMP);
    }
    g.add(tube([[x, F + 0.9, z], [x + 0.4, F + 0.05, z + 0.5], [x + 1.6 * Math.sign(x), F + 0.04, z + 0.9], [x + 3 * Math.sign(x), F + 0.04, z + 0.3]], 0.025, 6, 14), PAINT.rubber);
  };
  flood(-6.6, -3.6, 2.7, [0, 2.6, 0]); flood(7.4, 5.2, 2.6, [0, 2.6, 0]);
  // 木箱・ドラム缶・ガスボンベ
  for (const [w, h, d, x, y, z, a, p] of [[1.5, 1.1, 1.1, -8.6, 0.55, -2.0, 8, STEEL], [1.1, 0.8, 0.9, -8.5, 1.5, -2.0, -12, PAINT.tealDark], [1.6, 1.2, 1.2, 8.9, 0.6, 1.0, -6, PAINT.tealDark], [1.6, 1.2, 1.2, 8.8, 0.6, 9.4, 4, STEEL], [1.2, 0.9, 1.0, 8.8, 1.65, 9.4, 20, YELLOW], [2.0, 1.3, 1.3, -8.4, 0.65, 13, 5, STEEL], [2.0, 1.3, 1.3, 7.6, 0.65, 15.5, -14, PAINT.tealDark]] as const) g.add(at(crate(w, h, d), x, y, z, a), p);
  const drum = (x: number, z: number, p: Paint): void => { g.add(lathe([[0, 0], [0.29, 0], [0.31, 0.03, EDGE], [0.3, 0.3], [0.315, 0.32, EDGE], [0.3, 0.34], [0.3, 0.6], [0.315, 0.62, EDGE], [0.3, 0.64], [0.3, 0.9], [0.31, 0.93, EDGE], [0.29, 0.93], [0.28, 0.9, CAVITY], [0, 0.9]], 26).rot(-90).move(x, F, z), p); };
  drum(8.7, -1.6, RED); drum(9.3, -1.2, PAINT.tealDark); drum(8.9, -0.9, YELLOW); drum(-8.9, 5.2, RED); drum(-9.3, 5.8, YELLOW);
  for (let i = 0; i < 3; i++) g.add(lathe([[0, 0], [0.13, 0], [0.14, 0.02, EDGE], [0.14, 1.25], [0.05, 1.45], [0.05, 1.55], [0, 1.55]], 18).rot(-90).move(-9.6 + i * 0.36, F, 1.4), i === 1 ? PAINT.orange : PAINT.tealDark);
  // 可搬階段
  const steps = new Prim();
  for (let i = 0; i < 7; i++) steps.join(box(0.9, 0.04, 0.26, 0.01).move(0, 0.28 + i * 0.28, i * 0.24));
  for (const s of [1, -1]) steps.join(beam([s * 0.46, 0.1, -0.2], [s * 0.46, 2.0, 1.45], 0.06, 0.12, 0.02), cyl(0.024, 0, 2.55, 8).orient([s * 0.46, 1.05, -0.1], [0, 1.9, 1.65]), beam([s * 0.46, 0, 1.5], [s * 0.46, 2.0, 1.5], 0.06, 0.06, 0.015));
  g.add(at(steps, 5.8, 0, 7.2, -120), YELLOW);
  // 予備脚の懸架台（4脚用の脛と接地盤の実部品を流用）
  g.add(beam([-7.6, 3.1, 5.8], [-7.6, 3.1, 8.2], 0.16, 0.2, 0.03).join(beam([-7.6, F, 5.8], [-7.6, 3.1, 5.8], 0.14, 0.14, 0.03), beam([-7.6, F, 8.2], [-7.6, 3.1, 8.2], 0.14, 0.14, 0.03)), YELLOW);
  for (const z of [6.4, 7.5]) {
    g.append(buildShinQuad().rotateY(Math.PI / 2).translate(-7.6, 2.75, z)).append(buildFootQuad().rotateY(Math.PI / 2).translate(-7.6, 2.75 - QUAD.shin, z));
    g.add(cyl(0.02, 2.75, 3.05, 8).rot(-90).move(-7.6, 0, z), PAINT.steel);
  }
  // 壁の配電盤・放熱口・消火器箱
  for (const s of [1, -1]) for (const z of [2.0, 10.6]) {
    g.add(box(0.34, 1.7, 1.2, 0.03).move(s * 10.65, 1.5, z), STEEL);
    g.decal(DECAL.warn, [s * 10.47, 1.75, z], [-s, 0, 0], UP, 0.42, 0.42, 0.1);
    const lv = louver(0.8, 0.36, 5, 0.03);
    g.add(lv.frame.orient([s * 10.47, 1.1, z], [-s, 0, 0]), PAINT.gun).add(lv.slats.orient([s * 10.47, 1.1, z], [-s, 0, 0]), PAINT.frame);
    g.add(box(0.03, 0.05, 0.05, 0.005).move(s * 10.47, 2.2, z - 0.4), SCREEN).add(box(0.03, 0.05, 0.05, 0.005).move(s * 10.47, 2.2, z - 0.28), WARN);
  }
  // 床を這うケーブル
  for (const [path, r] of [
    [[[-3.4, F + 0.05, 1.4], [-4.4, F + 0.05, 0.2], [-4.9, F + 0.05, -0.5], [-5.3, F + 0.3, -0.5]], 0.045],
    [[[3.4, F + 0.05, 1.4], [4.1, F + 0.05, 1.5], [4.8, F + 0.05, 1.0], [5.2, F + 0.3, 0.6]], 0.045],
    [[[-3.0, F + 0.04, 3.6], [-1.2, F + 0.04, 4.6], [1.4, F + 0.04, 4.1], [3.1, F + 0.04, 3.7]], 0.035],
  ] as [P3[], number][]) g.add(tube(path, r, 7, 18), PAINT.rubber);
  // 台車に載った予備弾倉
  g.add(at(box(1.4, 0.1, 0.8, 0.03).move(0, 0.3, 0).join(cyl(0.02, 0, 0.75, 8).orient([0.68, 0.3, -0.3], [0.15, 1, 0]), cyl(0.02, 0, 0.75, 8).orient([0.68, 0.3, 0.3], [0.15, 1, 0]), cyl(0.02, -0.3, 0.3, 8).move(0.79, 1.04, 0)), 5.0, 0, -2.0, 38), YELLOW);
  for (let i = 0; i < 3; i++) {
    g.add(at(lathe([[0, -0.1], [0.05, -0.1], [0.06, -0.085, CAVITY], [0.1, -0.085], [0.11, -0.1, EDGE], [0.18, -0.1], [0.205, -0.075, EDGE], [0.205, 0.075], [0.18, 0.1, EDGE], [0, 0.1]], 24).rot(-90).move(-0.42 + i * 0.43, 0.45 + (i === 1 ? 0.02 : 0), 0), 5.0, 0, -2.0, 38), PAINT.dark);
  }
  g.add(at(prism(ngon(0.09, 8), -0.3, 0.3, 0.02).orient([0, 0.66, 0.05], RIGHT), 5.0, 0, -2.0, 38), PAINT.orange);
  return g;
}
