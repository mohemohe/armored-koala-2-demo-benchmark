/** 工場材質のコード生成（albedo+roughness / normal+metal+塗装マスク）。ワーカーからも呼ばれる純関数。 */
import { NoiseBank, hash2, mix, smooth } from './noise';

/** 材質レイヤー。並び順がテクスチャ配列の添字になる。 */
export const LAYERS = [
  'concreteFloor', 'concreteWall', 'concreteRough', 'brick', 'paint', 'panel', 'rust', 'steel', 'checker', 'grate',
  'corrugated', 'hazard', 'asphalt', 'belt', 'duct', 'firebrick', 'wood', 'carton', 'controlFace', 'windowGrid',
  'ceilingDeck', 'lining', 'louver', 'machine', 'rubble', 'water', 'plain', 'macro', 'tile', 'rubber',
] as const;
export type LayerName = (typeof LAYERS)[number];
export const LAYER: Record<LayerName, number> = Object.fromEntries(LAYERS.map((n, i) => [n, i])) as Record<LayerName, number>;

/** 各レイヤー1枚が覆うワールド寸法(m) */
export const TILE_METERS: Record<LayerName, number> = {
  concreteFloor: 6, concreteWall: 6, concreteRough: 4, brick: 2.4, paint: 4, panel: 4, rust: 4, steel: 2, checker: 1.2, grate: 1,
  corrugated: 2, hazard: 2, asphalt: 5, belt: 1, duct: 2, firebrick: 2, wood: 2, carton: 1, controlFace: 2, windowGrid: 2,
  ceilingDeck: 4, lining: 6, louver: 2, machine: 3, rubble: 2, water: 5, plain: 2, macro: 40, tile: 2.4, rubber: 1,
};

/** 1画素の出力。色は sRGB 0..1、h は高さ(m)、mask は頂点色で着色する塗装部の割合 */
interface Px { r: number; g: number; b: number; rough: number; metal: number; mask: number; h: number }
type Painter = (u: number, v: number, i: number, o: Px) => void;

const set = (o: Px, r: number, g: number, b: number, rough: number, metal: number, mask: number, h: number): void => {
  o.r = r; o.g = g; o.b = b; o.rough = rough; o.metal = metal; o.mask = mask; o.h = h;
};
const shade = (o: Px, k: number): void => { o.r *= k; o.g *= k; o.b *= k; };
const blend = (o: Px, r: number, g: number, b: number, t: number): void => { o.r = mix(o.r, r, t); o.g = mix(o.g, g, t); o.b = mix(o.b, b, t); };
const tri = (x: number): number => Math.abs((x - Math.floor(x)) * 2 - 1);
/** 周期 n の格子線からの距離（0=線上、単位は u のまま） */
const gridDist = (u: number, n: number): number => { const f = u * n - Math.floor(u * n); return Math.min(f, 1 - f) / n; };

/** 錆を重ねる。t=被覆率 */
const rustOver = (o: Px, t: number, a: number, b: number): void => {
  const k = 0.55 + 0.75 * a;
  blend(o, mix(0.21, 0.42, b) * k, mix(0.12, 0.235, b) * k, mix(0.082, 0.135, b) * k, t);
  o.rough = mix(o.rough, 0.88, t); o.metal = mix(o.metal, 0.15, t); o.mask *= 1 - t;
};

const PAINTERS: Record<LayerName, (b: NoiseBank) => Painter> = {
  concreteFloor: (b) => {
    const big = b.fbm(3, 3, 4, 11), mid = b.fbm(9, 9, 4, 12), fine = b.fbm(64, 64, 3, 13), stain = b.fbm(5, 5, 5, 14, 0.6);
    const crack = b.cell(5, 15), warp = b.fbm(16, 16, 3, 16), scr = b.fbm(4, 90, 2, 17);
    return (u, v, i, o) => {
      const n = big[i] * 0.5 + mid[i] * 0.3 + fine[i] * 0.2;
      const c = 0.47 + (n - 0.5) * 0.42;
      set(o, c * 1.0, c * 0.985, c * 0.94, 0.72 + (fine[i] - 0.5) * 0.25, 0, 0, (fine[i] - 0.5) * 0.004 + (mid[i] - 0.5) * 0.004);
      const oil = smooth(0.56, 0.74, stain[i]);
      shade(o, 1 - oil * 0.36); o.rough -= oil * 0.3;
      const pol = smooth(0.52, 0.7, scr[i]); shade(o, 1 + pol * 0.08); o.rough -= pol * 0.1;
      const joint = 1 - smooth(0.0009, 0.0022, gridDist(u, 2)), jv = 1 - smooth(0.0009, 0.0022, gridDist(v, 2));
      const j = Math.max(joint, jv);
      const near = 1 - smooth(0.002, 0.018, Math.min(gridDist(u, 2), gridDist(v, 2)));
      shade(o, 1 - near * 0.22 * mid[i] * 1.6);
      const e = crack.edge[i] + (warp[i] - 0.5) * 0.12;
      const cr = (1 - smooth(0.006, 0.022, Math.abs(e))) * smooth(0.5, 0.62, big[i]);
      shade(o, 1 - Math.max(j * 0.72, cr * 0.6)); o.h -= j * 0.012 + cr * 0.006; o.rough = mix(o.rough, 0.95, Math.max(j, cr));
    };
  },
  concreteWall: (b) => {
    const big = b.fbm(3, 3, 4, 21), mid = b.fbm(10, 10, 4, 22), fine = b.fbm(70, 70, 3, 23), drip = b.fbm(26, 2, 4, 24, 0.6), form = b.fbm(3, 40, 2, 25);
    return (u, v, i, o) => {
      const cu = Math.floor(u * 2), cv = Math.floor(v * 4), id = hash2(cu, cv, 26);
      const c = 0.5 + (big[i] - 0.5) * 0.24 + (mid[i] - 0.5) * 0.16 + (fine[i] - 0.5) * 0.1 + (id - 0.5) * 0.075 + (form[i] - 0.5) * 0.06;
      set(o, c * 0.985, c, c * 0.965, 0.82 + (fine[i] - 0.5) * 0.15, 0, 0, (fine[i] - 0.5) * 0.004 + (id - 0.5) * 0.004);
      const d = smooth(0.54, 0.74, drip[i]) * smooth(0.35, 0.6, big[i]);
      blend(o, o.r * 0.55, o.g * 0.56, o.b * 0.52, d * 0.75);
      const moss = smooth(0.62, 0.8, drip[(i + 137 * 511) % drip.length]) * 0.35; blend(o, 0.25, 0.3, 0.2, moss);
      const gu = gridDist(u, 2), gv = gridDist(v, 4), g = Math.min(gu, gv), j = 1 - smooth(0.0007, 0.0022, g);
      shade(o, 1 - j * 0.5); o.h -= j * 0.012;
      // 型枠のセパ穴
      const pu = (u * 2) % 1, pv = (v * 4) % 1;
      for (const a of [0.12, 0.5, 0.88]) for (const c2 of [0.25, 0.75]) {
        const r = Math.hypot((pu - a) * 3, (pv - c2) * 1.5);
        if (r < 0.07) { const k = 1 - smooth(0.03, 0.045, r); shade(o, 1 - k * 0.55); o.h -= k * 0.02; if (r > 0.036) shade(o, 0.93); }
      }
    };
  },
  concreteRough: (b) => {
    const big = b.fbm(4, 4, 5, 31, 0.6), fine = b.fbm(50, 50, 3, 32), drip = b.fbm(20, 2, 4, 33, 0.6), pit = b.cell(38, 34);
    return (_u, _v, i, o) => {
      const c = 0.46 + (big[i] - 0.5) * 0.34 + (fine[i] - 0.5) * 0.14;
      set(o, c, c * 0.985, c * 0.95, 0.88, 0, 0, (big[i] - 0.5) * 0.01 + (fine[i] - 0.5) * 0.007);
      const p = (1 - smooth(0.12, 0.2, pit.f1[i])) * smooth(0.6, 0.75, pit.id[i]);
      shade(o, 1 - p * 0.45); o.h -= p * 0.012;
      shade(o, 1 - smooth(0.55, 0.78, drip[i]) * 0.42);
    };
  },
  brick: (b) => {
    const big = b.fbm(3, 3, 4, 41), fine = b.fbm(60, 60, 3, 42), mid = b.fbm(14, 14, 3, 43), drip = b.fbm(24, 2, 4, 44, 0.6);
    return (u, v, i, o) => {
      const rows = 24, cols = 10, ry = v * rows, row = Math.floor(ry), sx = u * cols + (row & 1) * 0.5, col = ((Math.floor(sx) % cols) + cols) % cols;
      const fx = (sx - Math.floor(sx)) * 0.24, fy = (ry - row) * 0.1, id = hash2(col, row, 45), id2 = hash2(col, row, 46);
      const wob = (mid[i] - 0.5) * 0.012;
      const e = Math.min(Math.min(fx, 0.24 - fx), Math.min(fy, 0.1 - fy)) + wob;
      const m = 1 - smooth(0.004, 0.011, e);
      const t = 0.75 + id * 0.4 + (fine[i] - 0.5) * 0.35 + (big[i] - 0.5) * 0.4;
      set(o, 0.42 * t, (0.22 + id2 * 0.05) * t, (0.16 + id2 * 0.04) * t, 0.88, 0, 0, (fine[i] - 0.5) * 0.005 + (id - 0.5) * 0.008);
      if (id2 > 0.95) { shade(o, 0.72); o.h -= 0.02; }
      const mc = 0.4 + (fine[i] - 0.5) * 0.2; blend(o, mc, mc * 0.96, mc * 0.88, m * 0.85); o.h -= m * 0.014;
      shade(o, 1 - smooth(0.56, 0.78, drip[i]) * 0.2);
      const salt = smooth(0.62, 0.78, big[i]) * 0.28; blend(o, 0.62, 0.6, 0.56, salt * fine[i]);
    };
  },
  paint: (b) => {
    const big = b.fbm(3, 3, 5, 51, 0.6), fine = b.fbm(56, 56, 3, 52), chip = b.fbm(12, 12, 5, 53, 0.65), drip = b.fbm(30, 2, 4, 54, 0.6), scr = b.fbm(80, 5, 2, 55);
    return (_u, _v, i, o) => {
      const c = 0.8 + (big[i] - 0.5) * 0.2 + (fine[i] - 0.5) * 0.06;
      set(o, c, c, c, 0.52 + (big[i] - 0.5) * 0.3, 0.05, 1, (fine[i] - 0.5) * 0.0012);
      shade(o, 1 - smooth(0.58, 0.82, drip[i]) * 0.36);
      const t = smooth(0.635, 0.675, chip[i] * 0.7 + big[i] * 0.3), halo = smooth(0.57, 0.65, chip[i] * 0.7 + big[i] * 0.3);
      blend(o, 0.5, 0.38, 0.28, halo * 0.35);
      rustOver(o, t, fine[i], chip[i]); o.h -= t * 0.0035;
      const s = smooth(0.7, 0.76, scr[i]) * smooth(0.5, 0.62, chip[(i + 4099) % chip.length]);
      blend(o, 0.55, 0.55, 0.55, s * 0.6); o.metal = Math.max(o.metal, s * 0.6);
    };
  },
  panel: (b) => {
    const big = b.fbm(3, 3, 5, 61, 0.6), fine = b.fbm(56, 56, 3, 62), chip = b.fbm(11, 11, 5, 63, 0.65), drip = b.fbm(34, 2, 4, 64, 0.6);
    return (u, v, i, o) => {
      const pu = Math.floor(u * 2), pv = Math.floor(v * 2), id = hash2(pu, pv, 65);
      const c = 0.78 + (big[i] - 0.5) * 0.2 + (fine[i] - 0.5) * 0.05 + (id - 0.5) * 0.09;
      set(o, c, c, c, 0.5 + (big[i] - 0.5) * 0.3, 0.05, 1, (fine[i] - 0.5) * 0.001);
      const du = gridDist(u, 2) * 4, dv = gridDist(v, 2) * 4, d = Math.min(du, dv);
      const seam = 1 - smooth(0.006, 0.014, d), edge = 1 - smooth(0.014, 0.12, d);
      shade(o, 1 - smooth(0.55, 0.8, drip[i]) * 0.42);
      const t = smooth(0.62, 0.68, chip[i] * 0.72 + big[i] * 0.18 + edge * 0.13);
      rustOver(o, t, fine[i], chip[i]); o.h -= t * 0.0025;
      // リベット
      const ax = (u * 16) % 1, ay = (v * 16) % 1;
      const rv = du < dv ? Math.hypot(du - 0.07, (Math.abs(ay - 0.5)) * 0.25) : Math.hypot(dv - 0.07, Math.abs(ax - 0.5) * 0.25);
      const dome = 1 - smooth(0.012, 0.024, rv);
      o.h += dome * 0.007; shade(o, 1 + dome * 0.1 - (1 - smooth(0.024, 0.036, rv)) * (1 - dome) * 0.35);
      shade(o, 1 - seam * 0.7); o.h -= seam * 0.012; o.mask *= 1 - seam * 0.5;
    };
  },
  rust: (b) => {
    const big = b.fbm(3, 3, 5, 71, 0.6), fine = b.fbm(48, 48, 4, 72), mid = b.fbm(10, 10, 5, 73, 0.65), drip = b.fbm(28, 2, 4, 74, 0.6);
    return (_u, _v, i, o) => {
      const a = fine[i], m = mid[i], k = 0.6 + a * 0.7;
      set(o, mix(0.2, 0.5, m) * k, mix(0.115, 0.27, m) * k, mix(0.085, 0.14, m) * k, 0.86, 0.2, 0, (a - 0.5) * 0.004 + (m - 0.5) * 0.004);
      const s = smooth(0.56, 0.7, big[i]); blend(o, 0.17 * k, 0.16 * k, 0.16 * k, s * 0.7); o.metal += s * 0.35; o.rough -= s * 0.24;
      blend(o, 0.62 * k, 0.32 * k, 0.12 * k, smooth(0.62, 0.8, drip[i]) * 0.45);
    };
  },
  steel: (b) => {
    const big = b.fbm(3, 3, 5, 81, 0.6), brush = b.fbm(2, 110, 3, 82), scr = b.fbm(3, 90, 3, 83), fine = b.fbm(50, 50, 3, 84);
    return (_u, _v, i, o) => {
      const c = 0.52 + (brush[i] - 0.5) * 0.2 + (big[i] - 0.5) * 0.24;
      set(o, c * 0.97, c, c * 1.02, 0.36 + (big[i] - 0.5) * 0.42 + (brush[i] - 0.5) * 0.15, 0.9, 0, (brush[i] - 0.5) * 0.0008);
      const g = smooth(0.56, 0.76, big[i]); blend(o, 0.16, 0.145, 0.13, g * 0.7); o.rough += g * 0.3; o.metal -= g * 0.45;
      const s = smooth(0.66, 0.76, scr[i]); shade(o, 1 + s * 0.12); o.h -= s * 0.0005;
      const r = smooth(0.66, 0.76, fine[i] * 0.4 + big[i] * 0.6); rustOver(o, r * 0.8, fine[i], 0.5);
    };
  },
  checker: (b) => {
    const big = b.fbm(3, 3, 4, 91), fine = b.fbm(40, 40, 3, 92);
    return (u, v, i, o) => {
      const n = 12, gx = u * n, gy = v * n, cx = Math.floor(gx), cy = Math.floor(gy), s = (cx + cy) & 1 ? 1 : -1;
      const x = gx - cx - 0.5, y = gy - cy - 0.5, a = (x + s * y) * 0.7071, c2 = (x - s * y) * 0.7071;
      const l = Math.hypot(a / 0.52, c2 / 0.15), bump = 1 - smooth(0.72, 1, l);
      const c = 0.36 + (big[i] - 0.5) * 0.08 + (fine[i] - 0.5) * 0.1;
      set(o, c * 0.98, c, c * 1.0, 0.52 + (big[i] - 0.5) * 0.35, 0.75, 0.55, bump * 0.0055);
      shade(o, 0.82 + bump * 0.42); o.rough -= bump * 0.15;
    };
  },
  grate: (b) => {
    const big = b.fbm(3, 3, 4, 101), fine = b.fbm(40, 40, 3, 102);
    return (u, v, i, o) => {
      const bar = gridDist(u, 20) * 20, rod = gridDist(v, 8) * 8;
      const a = 1 - smooth(0.13, 0.2, bar), c2 = 1 - smooth(0.045, 0.075, rod), top = Math.max(a, c2 * 0.92);
      const c = 0.42 + (big[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.12;
      set(o, c * 0.98, c, c, 0.48, 0.75, 0.5, a > c2 ? 0 : -0.003);
      // 錆は1m周期で繰り返すと目立つため、ここでは塗らず大域ノイズ（描画側）に任せる
      if (top < 1) { const k = 1 - top; blend(o, 0.018, 0.024, 0.026, k); o.h -= k * 0.02; o.rough = mix(o.rough, 0.95, k); o.metal *= top; o.mask *= top; }
    };
  },
  corrugated: (b) => {
    const big = b.fbm(3, 3, 5, 111, 0.6), fine = b.fbm(50, 50, 3, 112), chip = b.fbm(10, 10, 5, 113, 0.65), drip = b.fbm(16, 2, 4, 114, 0.6);
    return (u, _v, i, o) => {
      const t = tri(u * 8), h = smooth(0.22, 0.42, t), side = smooth(0.2, 0.3, t) * (1 - smooth(0.36, 0.46, t));
      const c = 0.78 + (big[i] - 0.5) * 0.2 + (fine[i] - 0.5) * 0.05;
      set(o, c, c, c, 0.55 + (big[i] - 0.5) * 0.25, 0.05, 1, h * 0.03);
      shade(o, 0.72 + 0.3 * h - side * 0.05);
      shade(o, 1 - smooth(0.55, 0.8, drip[i]) * 0.4);
      rustOver(o, smooth(0.6, 0.67, chip[i] * 0.75 + big[i] * 0.2 + (1 - h) * 0.045), fine[i], chip[i]);
    };
  },
  hazard: (b) => {
    const big = b.fbm(4, 4, 5, 121, 0.6), fine = b.fbm(50, 50, 3, 122), chip = b.fbm(14, 14, 5, 123, 0.65);
    return (u, v, i, o) => {
      const s = (u + v) * 4, f = s - Math.floor(s), y = smooth(0, 0.02, f) * (1 - smooth(0.5, 0.52, f));
      const c = 0.86 + (big[i] - 0.5) * 0.3 + (fine[i] - 0.5) * 0.1;
      set(o, mix(0.075, 0.86, y) * c, mix(0.075, 0.56, y) * c, mix(0.08, 0.06, y) * c, 0.6, 0.05, 0, 0);
      const t = smooth(0.58, 0.66, chip[i] * 0.7 + big[i] * 0.3);
      rustOver(o, t * 0.85, fine[i], chip[i]); o.h -= t * 0.002;
    };
  },
  asphalt: (b) => {
    const big = b.fbm(3, 3, 5, 131, 0.6), stone = b.cell(90, 132), crack = b.cell(4, 133), warp = b.fbm(14, 14, 4, 134), fine = b.fbm(60, 60, 2, 135);
    return (_u, _v, i, o) => {
      const c = 0.27 + (big[i] - 0.5) * 0.24 + (stone.id[i] - 0.5) * 0.14 * smooth(0.5, 0.1, stone.f1[i]) + (fine[i] - 0.5) * 0.07;
      set(o, c, c * 0.99, c * 0.96, 0.86, 0, 0, (0.5 - stone.f1[i]) * 0.006);
      const e = Math.abs(crack.edge[i] + (warp[i] - 0.5) * 0.16), k = (1 - smooth(0.008, 0.03, e)) * smooth(0.42, 0.56, big[i]);
      shade(o, 1 - k * 0.7); o.h -= k * 0.018;
      const mud = smooth(0.58, 0.72, big[i]); blend(o, 0.3, 0.26, 0.2, mud * 0.45); o.h += mud * 0.003;
    };
  },
  belt: (b) => {
    const big = b.fbm(3, 3, 4, 141), fine = b.fbm(60, 60, 3, 142);
    return (u, v, i, o) => {
      const s = (v * 6 + Math.abs(u - 0.5) * 6), f = s - Math.floor(s), r = smooth(0.0, 0.08, f) * (1 - smooth(0.24, 0.32, f));
      const c = 0.15 + (big[i] - 0.5) * 0.12 + (fine[i] - 0.5) * 0.06;
      set(o, c, c, c * 1.03, 0.78, 0, 0, r * 0.006); shade(o, 1 + r * 0.35);
      blend(o, 0.36, 0.32, 0.27, smooth(0.55, 0.75, big[i]) * 0.4);
    };
  },
  duct: (b) => {
    const sp = b.cell(26, 151), big = b.fbm(3, 3, 4, 152), fine = b.fbm(50, 50, 3, 153), drip = b.fbm(22, 2, 4, 154, 0.6);
    return (u, v, i, o) => {
      const c = 0.56 + (sp.id[i] - 0.5) * 0.12 + (big[i] - 0.5) * 0.18;
      const d1 = Math.abs(u - v), d2 = Math.abs(u + v - 1), crease = 1 - smooth(0.0, 0.012, Math.min(d1, d2));
      set(o, c * 0.96, c, c * 1.0, 0.45 + (sp.id[i] - 0.5) * 0.16, 0.8, 0.3, -Math.min(d1, d2) * 0.03);
      shade(o, 1 + crease * 0.1);
      const f = Math.min(gridDist(u, 1), gridDist(v, 1)) * 2, fl = 1 - smooth(0.045, 0.06, f); o.h += fl * 0.02; shade(o, 1 - (smooth(0.045, 0.055, f) - smooth(0.07, 0.11, f)) * 0.4);
      shade(o, 1 - smooth(0.54, 0.78, drip[i]) * 0.42);
      rustOver(o, smooth(0.6, 0.74, big[i] * 0.7 + fine[i] * 0.3 + fl * 0.05) * 0.8, fine[i], 0.4);
    };
  },
  firebrick: (b) => {
    const big = b.fbm(3, 3, 4, 161), fine = b.fbm(50, 50, 3, 162), mid = b.fbm(12, 12, 4, 163);
    return (u, v, i, o) => {
      const rows = 8, cols = 5, ry = v * rows, row = Math.floor(ry), sx = u * cols + (row & 1) * 0.5, col = ((Math.floor(sx) % cols) + cols) % cols;
      const fx = (sx - Math.floor(sx)) * 0.4, fy = (ry - row) * 0.25, id = hash2(col, row, 164);
      const m = 1 - smooth(0.008, 0.018, Math.min(Math.min(fx, 0.4 - fx), Math.min(fy, 0.25 - fy)) + (mid[i] - 0.5) * 0.014);
      const t = 0.62 + id * 0.42 + (fine[i] - 0.5) * 0.4 + (big[i] - 0.5) * 0.45;
      set(o, 0.36 * t, 0.27 * t, 0.21 * t, 0.9, 0, 0, (fine[i] - 0.5) * 0.008 + (id - 0.5) * 0.012);
      shade(o, 1 - m * 0.72); o.h -= m * 0.022;
      const soot = smooth(0.5, 0.75, big[i]); blend(o, 0.07, 0.065, 0.065, soot * 0.65);
    };
  },
  wood: (b) => {
    const grain = b.fbm(3, 70, 4, 171, 0.6), big = b.fbm(4, 4, 4, 172), fine = b.fbm(60, 60, 2, 173);
    return (u, v, i, o) => {
      const n = 8, row = Math.floor(v * n), id = hash2(row, 3, 174), g = grain[(i + Math.floor(id * 97) * 131) % grain.length];
      const t = 0.72 + id * 0.34 + (g - 0.5) * 0.8 + (big[i] - 0.5) * 0.3;
      set(o, 0.47 * t, 0.35 * t, 0.22 * t, 0.84, 0, 0, (g - 0.5) * 0.005);
      const e = gridDist(v, n) * 2, j = 1 - smooth(0.004, 0.011, e); shade(o, 1 - j * 0.8); o.h -= j * 0.02;
      const nx = Math.min(Math.abs(u - 0.06), Math.abs(u - 0.94)) * 2, ny = ((v * n) % 1 - 0.5) * 0.25, nail = 1 - smooth(0.008, 0.014, Math.hypot(nx, ny));
      blend(o, 0.13, 0.11, 0.1, nail); shade(o, 1 - smooth(0.6, 0.8, big[i]) * 0.4); o.rough += (fine[i] - 0.5) * 0.1;
    };
  },
  carton: (b) => {
    const big = b.fbm(4, 4, 4, 181), fibre = b.fbm(6, 60, 3, 182);
    return (u, v, i, o) => {
      const t = 0.92 + (big[i] - 0.5) * 0.35 + (fibre[i] - 0.5) * 0.14;
      set(o, 0.56 * t, 0.42 * t, 0.27 * t, 0.86, 0, 0.35, 0);
      const e = Math.min(gridDist(u, 1), gridDist(v, 1)); shade(o, 1 - (1 - smooth(0.004, 0.02, e)) * 0.45); o.h -= (1 - smooth(0.0, 0.012, e)) * 0.01;
      if (Math.abs(u - 0.5) < 0.045) { blend(o, 0.66, 0.56, 0.4, 0.75); o.rough = 0.4; }
      const lx = u - 0.18, ly = v - 0.2; if (lx > 0 && lx < 0.2 && ly > 0 && ly < 0.13) { blend(o, 0.78, 0.77, 0.72, 0.85); if (((ly * 60) | 0) % 2 === 0 && lx > 0.02 && lx < 0.16) shade(o, 0.55); }
    };
  },
  controlFace: (b) => {
    const big = b.fbm(3, 3, 4, 191), fine = b.fbm(56, 56, 3, 192), chip = b.fbm(12, 12, 5, 193, 0.65);
    return (u, v, i, o) => {
      const c = 0.74 + (big[i] - 0.5) * 0.14 + (fine[i] - 0.5) * 0.04;
      set(o, c, c, c, 0.46, 0.05, 1, 0);
      const cu = Math.floor(u * 4), cv = Math.floor(v * 4), id = hash2(cu, cv, 194), x = (u * 4) % 1 - 0.5, y = (v * 4) % 1 - 0.5;
      const frame = Math.max(Math.abs(x), Math.abs(y)); shade(o, 1 - smooth(0.47, 0.49, frame) * 0.6); o.h -= smooth(0.47, 0.49, frame) * 0.008;
      const r = Math.hypot(x, y);
      if (id < 0.3) { // 丸形計器
        const k = 1 - smooth(0.3, 0.32, r); blend(o, 0.86, 0.85, 0.78, k); o.mask *= 1 - k; o.h += (smooth(0.28, 0.31, r) - smooth(0.36, 0.38, r)) * 0.012;
        blend(o, 0.05, 0.05, 0.05, smooth(0.29, 0.31, r) * (1 - smooth(0.36, 0.38, r))); const a = Math.atan2(y, x);
        if (r > 0.21 && r < 0.27 && tri(a * 3.2) > 0.7) shade(o, 0.25);
        const na = id * 21, nx = x * Math.cos(na) + y * Math.sin(na), ny = -x * Math.sin(na) + y * Math.cos(na); if (nx > -0.05 && nx < 0.23 && Math.abs(ny) < 0.012) { o.r = 0.6; o.g = 0.08; o.b = 0.05; }
      } else if (id < 0.6) { // 押しボタン列
        const bx = (u * 16) % 1 - 0.5, by = (v * 16) % 1 - 0.5, q = Math.hypot(bx, by), k = 1 - smooth(0.24, 0.3, q), n = hash2(Math.floor(u * 16), Math.floor(v * 16), 195);
        if (frame < 0.4) { const p = n < 0.3 ? [0.55, 0.1, 0.07] : n < 0.6 ? [0.1, 0.36, 0.18] : n < 0.8 ? [0.7, 0.5, 0.1] : [0.12, 0.12, 0.13]; blend(o, p[0], p[1], p[2], k); o.mask *= 1 - k; o.h += k * 0.01; }
      } else if (id < 0.8) { // 通風スリット
        const s = tri(v * 32); if (Math.abs(x) < 0.38 && Math.abs(y) < 0.36) { const k = smooth(0.35, 0.6, s); shade(o, 1 - k * 0.82); o.h -= k * 0.012; }
      } else { // 銘板付き扉
        const k = smooth(0.4, 0.42, frame) * (1 - smooth(0.43, 0.45, frame)); shade(o, 1 - k * 0.5); o.h -= k * 0.006;
        if (Math.abs(x) < 0.22 && y > 0.12 && y < 0.24) { blend(o, 0.62, 0.6, 0.5, 0.9); if (tri(u * 90) > 0.6 && Math.abs(y - 0.18) < 0.03) shade(o, 0.35); }
      }
      rustOver(o, smooth(0.66, 0.72, chip[i]) * 0.8, fine[i], chip[i]);
    };
  },
  windowGrid: (b) => {
    const big = b.fbm(4, 4, 5, 201, 0.6), drip = b.fbm(26, 3, 4, 202, 0.6), fine = b.fbm(40, 40, 3, 203);
    return (u, v, i, o) => {
      const cu = Math.floor(u * 4), cv = Math.floor(v * 4), id = hash2(cu, cv, 204);
      const gu = gridDist(u, 4) * 2, gv = gridDist(v, 4) * 2, bar = 1 - smooth(0.02, 0.026, Math.min(gu, gv));
      const dirt = 0.55 + (big[i] - 0.5) * 0.7 - smooth(0.5, 0.75, drip[i]) * 0.3 + (id - 0.5) * 0.18;
      set(o, 0.75 * dirt, 0.86 * dirt, 0.88 * dirt, 0.18 + big[i] * 0.4, 0, 1, 0);
      if (id > 0.9) blend(o, 0.05, 0.06, 0.07, 0.88);
      blend(o, 0.1, 0.095, 0.09, bar); o.h += bar * 0.025; o.rough = mix(o.rough, 0.75, bar); o.mask *= 1 - bar; shade(o, 0.94 + fine[i] * 0.12);
    };
  },
  ceilingDeck: (b) => {
    const big = b.fbm(3, 3, 5, 211, 0.6), fine = b.fbm(50, 50, 3, 212), drip = b.fbm(3, 24, 4, 213, 0.6);
    return (u, v, i, o) => {
      const t = tri(u * 10), h = smooth(0.3, 0.48, t), c = 0.5 + (big[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.08;
      set(o, c * 0.96, c, c, 0.7, 0.25, 0.8, h * 0.05); shade(o, 0.62 + h * 0.4);
      const p = 1 - smooth(0.03, 0.036, gridDist(v, 2) * 2); blend(o, 0.2, 0.19, 0.18, p); o.h += p * 0.04;
      rustOver(o, smooth(0.52, 0.72, big[i] * 0.6 + drip[i] * 0.4) * 0.85, fine[i], 0.4);
    };
  },
  lining: (b) => {
    const big = b.fbm(3, 3, 5, 221, 0.6), fine = b.fbm(64, 64, 3, 222), drip = b.fbm(20, 2, 5, 223, 0.65), mid = b.fbm(11, 11, 4, 224);
    return (u, v, i, o) => {
      const cu = Math.floor(u * 3), cv = Math.floor(v * 2), id = hash2(cu, cv, 225);
      const c = 0.44 + (big[i] - 0.5) * 0.3 + (fine[i] - 0.5) * 0.12 + (id - 0.5) * 0.07;
      set(o, c * 0.97, c, c * 0.96, 0.78, 0, 0, (fine[i] - 0.5) * 0.004 + (mid[i] - 0.5) * 0.004);
      const w = smooth(0.52, 0.7, drip[i]); shade(o, 1 - w * 0.55); o.rough -= w * 0.35; blend(o, 0.17, 0.24, 0.17, smooth(0.6, 0.78, drip[i] * 0.6 + big[i] * 0.4) * 0.5);
      const lime = smooth(0.68, 0.78, drip[(i + 70001) % drip.length]); blend(o, 0.62, 0.62, 0.57, lime * 0.5);
      const g = Math.min(gridDist(u, 3), gridDist(v, 2)) * 6, j = 1 - smooth(0.012, 0.028, g); shade(o, 1 - j * 0.62); o.h -= j * 0.022;
      const bx = Math.abs(((u * 3) % 1) - 0.5) * 2, by = Math.abs(((v * 2) % 1) - 0.5) * 3, bolt = 1 - smooth(0.05, 0.07, Math.hypot(bx - 0.86, by - 1.28));
      shade(o, 1 - bolt * 0.6); o.h -= bolt * 0.03;
    };
  },
  louver: (b) => {
    const big = b.fbm(3, 3, 4, 231), fine = b.fbm(50, 50, 3, 232), drip = b.fbm(24, 2, 4, 233, 0.6);
    return (u, v, i, o) => {
      const f = (v * 12) % 1, s = smooth(0, 0.62, f) * (1 - smooth(0.66, 0.74, f)), gap = smooth(0.72, 0.8, f);
      const c = 0.72 + (big[i] - 0.5) * 0.24 + (fine[i] - 0.5) * 0.06; set(o, c, c, c, 0.6, 0.1, 1, s * 0.05);
      shade(o, (0.6 + s * 0.45) * (1 - gap * 0.66)); shade(o, 1 - smooth(0.55, 0.78, drip[i]) * 0.4);
      const m = 1 - smooth(0.02, 0.026, gridDist(u, 2) * 2); if (m > 0) { blend(o, c * 0.8, c * 0.8, c * 0.8, m); o.h = mix(o.h, 0.06, m); }
      rustOver(o, smooth(0.6, 0.72, big[i]) * 0.8, fine[i], 0.5);
    };
  },
  machine: (b) => {
    const big = b.fbm(3, 3, 5, 241, 0.6), fine = b.fbm(56, 56, 3, 242), chip = b.fbm(12, 12, 5, 243, 0.65), drip = b.fbm(30, 2, 4, 244, 0.6);
    // 3m四方の割付: [x0,y0,x1,y1,種別]
    const parts: [number, number, number, number, number][] = [
      [0.04, 0.05, 0.46, 0.42, 1], [0.52, 0.05, 0.96, 0.24, 2], [0.52, 0.3, 0.72, 0.62, 3], [0.77, 0.3, 0.96, 0.62, 1],
      [0.04, 0.5, 0.46, 0.68, 2], [0.04, 0.74, 0.3, 0.95, 4], [0.36, 0.74, 0.66, 0.95, 1], [0.72, 0.7, 0.96, 0.95, 3],
    ];
    return (u, v, i, o) => {
      const c = 0.76 + (big[i] - 0.5) * 0.2 + (fine[i] - 0.5) * 0.05; set(o, c, c, c, 0.5 + (big[i] - 0.5) * 0.25, 0.08, 1, 0);
      let edge = 0;
      for (const p of parts) {
        const d = Math.min(Math.min(u - p[0], p[2] - u), Math.min(v - p[1], p[3] - v)) * 3;
        if (d < -0.02) continue;
        const rim = 1 - smooth(0.004, 0.016, Math.abs(d)); shade(o, 1 - rim * 0.6); edge = Math.max(edge, 1 - smooth(0.0, 0.08, Math.abs(d)));
        if (d <= 0) break;
        if (p[4] === 1) { // 点検扉
          o.h += 0.012; const bx = Math.min(u - p[0], p[2] - u) * 3, by = Math.min(v - p[1], p[3] - v) * 3, q = 1 - smooth(0.014, 0.022, Math.hypot(bx - 0.06, by - 0.06)); o.h += q * 0.008; shade(o, 1 + q * 0.12);
          if (Math.abs(u - p[2] + 0.035) < 0.006 && Math.abs(v - (p[1] + p[3]) / 2) < 0.03) { shade(o, 0.3); o.h += 0.02; }
        } else if (p[4] === 2) { const s = tri(u * 60); if (d > 0.05) { const k = smooth(0.4, 0.6, s); shade(o, 1 - k * 0.85); o.h -= k * 0.02; } } // 通風孔
        else if (p[4] === 3) { const s = tri(v * 26), k = smooth(0.35, 0.5, s); o.h += k * 0.03; shade(o, 0.62 + k * 0.4); } // 放熱フィン
        else { const r = Math.hypot(u - (p[0] + p[2]) / 2, v - (p[1] + p[3]) / 2) * 3, k = 1 - smooth(0.24, 0.26, r); o.h += k * 0.03; const hole = 1 - smooth(0.13, 0.15, r); shade(o, 1 - hole * 0.75); o.h -= hole * 0.03;
          const a = Math.atan2(v - (p[1] + p[3]) / 2, u - (p[0] + p[2]) / 2), bolt = Math.hypot(r - 0.2, (((a / (Math.PI / 4)) % 1 + 1) % 1 - 0.5) * 0.157), q = 1 - smooth(0.012, 0.02, bolt); o.h += q * 0.01; shade(o, 1 - q * 0.3); } // フランジ
        break;
      }
      shade(o, 1 - smooth(0.55, 0.8, drip[i]) * 0.42);
      rustOver(o, smooth(0.62, 0.68, chip[i] * 0.74 + big[i] * 0.2 + edge * 0.07), fine[i], chip[i]);
    };
  },
  rubble: (b) => {
    const a = b.cell(9, 251), c2 = b.cell(24, 252), big = b.fbm(3, 3, 4, 253), fine = b.fbm(50, 50, 3, 254);
    return (_u, _v, i, o) => {
      const h = Math.max((0.7 - a.f1[i]) * 0.12, (0.55 - c2.f1[i]) * 0.05), t = 0.66 + a.id[i] * 0.45 + (fine[i] - 0.5) * 0.3 + (big[i] - 0.5) * 0.3;
      set(o, 0.38 * t, 0.36 * t, 0.33 * t, 0.92, 0, 0, h);
      if (a.id[i] > 0.72) blend(o, 0.36 * t, 0.2 * t, 0.12 * t, 0.7);
      shade(o, 0.35 + 0.65 * smooth(0.02, 0.16, a.edge[i]));
    };
  },
  water: (b) => {
    const w1 = b.fbm(5, 5, 4, 261), w2 = b.fbm(13, 13, 3, 262), scum = b.fbm(4, 4, 5, 263, 0.62);
    return (_u, _v, i, o) => {
      set(o, 0.045, 0.085, 0.088, 0.09, 0, 0, w1[i] * 0.05 + w2[i] * 0.016);
      const s = smooth(0.58, 0.7, scum[i]); blend(o, 0.15, 0.17, 0.11, s * 0.7); o.rough += s * 0.45;
    };
  },
  plain: (b) => {
    const big = b.fbm(4, 4, 4, 271), fine = b.fbm(50, 50, 2, 272);
    return (_u, _v, i, o) => { const c = 0.94 + (big[i] - 0.5) * 0.12 + (fine[i] - 0.5) * 0.04; set(o, c, c, c, 0.45 + (big[i] - 0.5) * 0.2, 0, 1, 0); };
  },
  macro: (b) => {
    // 広域のむら: r=濡れ, g=汚れ, b=濃淡, roughness=細かいむら
    const a = b.fbm(3, 3, 5, 281, 0.55), c = b.fbm(4, 4, 6, 282, 0.6), d = b.fbm(2, 2, 6, 283, 0.55), e = b.fbm(16, 16, 4, 284);
    return (_u, _v, i, o) => { set(o, a[i], c[i], d[i], e[i], 0, 0, 0); };
  },
  tile: (b) => {
    const big = b.fbm(3, 3, 5, 291, 0.6), fine = b.fbm(50, 50, 3, 292), drip = b.fbm(26, 2, 4, 293, 0.6);
    return (u, v, i, o) => {
      const n = 12, id = hash2(Math.floor(u * n), Math.floor(v * n), 294), g = Math.min(gridDist(u, n), gridDist(v, n)) * 2.4, j = 1 - smooth(0.003, 0.008, g);
      const c = 0.7 + (id - 0.5) * 0.09 + (big[i] - 0.5) * 0.16; set(o, c * 0.96, c, c * 0.97, 0.24 + big[i] * 0.2, 0, 0.6, (id - 0.5) * 0.002);
      if (id > 0.955) { blend(o, 0.36, 0.34, 0.31, 0.9); o.h -= 0.008; o.rough = 0.9; o.mask = 0; }
      shade(o, 1 - j * 0.6); o.h -= j * 0.003; o.rough = mix(o.rough, 0.9, j);
      const d = smooth(0.52, 0.76, drip[i]) * smooth(0.36, 0.6, big[i]); blend(o, 0.27, 0.23, 0.17, d * 0.6); o.rough += d * 0.3; shade(o, 0.95 + fine[i] * 0.1);
    };
  },
  rubber: (b) => {
    const big = b.fbm(4, 4, 4, 301), fine = b.fbm(60, 60, 3, 302);
    return (_u, _v, i, o) => { const c = 0.13 + (big[i] - 0.5) * 0.1 + (fine[i] - 0.5) * 0.05; set(o, c, c, c * 1.04, 0.66, 0, 0.3, (fine[i] - 0.5) * 0.001); };
  },
};

/** 縮小画像の列（先頭が原寸、末尾が1画素）を持つ1レイヤー */
export interface LayerPixels { layer: number; albedo: Uint8Array[]; normal: Uint8Array[] }

/** 1レイヤーを生成。albedo.a=roughness、normal=(nx, ny, metal, mask) */
export function generateLayer(bank: NoiseBank, name: LayerName): LayerPixels {
  const S = bank.size, n = S * S, albedo = new Uint8Array(n * 4), normal = new Uint8Array(n * 4), height = new Float32Array(n);
  const paint = PAINTERS[name](bank), o: Px = { r: 0, g: 0, b: 0, rough: 0, metal: 0, mask: 0, h: 0 };
  const q = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    paint((x + 0.5) / S, (y + 0.5) / S, i, o);
    const k = i * 4;
    albedo[k] = q(o.r); albedo[k + 1] = q(o.g); albedo[k + 2] = q(o.b); albedo[k + 3] = q(Math.max(0.05, o.rough));
    normal[k + 2] = q(o.metal); normal[k + 3] = q(o.mask); height[i] = o.h;
  }
  const px = TILE_METERS[name] / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const dx = (height[y * S + ((x + 1) % S)] - height[y * S + ((x + S - 1) % S)]) / (2 * px);
    const dy = (height[((y + 1) % S) * S + x] - height[((y + S - 1) % S) * S + x]) / (2 * px);
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    normal[i * 4] = q(-dx * l * 0.5 + 0.5); normal[i * 4 + 1] = q(-dy * l * 0.5 + 0.5);
  }
  return { layer: LAYER[name], ...shrink(S, albedo, normal) };
}

const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const TO_SRGB = Uint8Array.from({ length: 4097 }, (_, i) => { const c = i / 4096; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });

/**
 * 半分ずつの縮小画像を作る。色は線形空間で平均し、均されて消える凹凸の分だけ粗さを上げて、
 * 遠くの金属面の反射がちらつくのを抑える。
 */
function shrink(size: number, albedo: Uint8Array, normal: Uint8Array): { albedo: Uint8Array[]; normal: Uint8Array[] } {
  const A = [albedo], N = [normal];
  // 1画素あたり: 線形RGB, 粗さの2乗, 傾き x・y, 傾きの2乗和, 金属, 塗り分け
  const K = 9; let src = new Float32Array(size * size * K);
  for (let i = 0; i < size * size; i++) {
    const p = i * 4, q = i * K, x = normal[p] / 127.5 - 1, y = normal[p + 1] / 127.5 - 1, r = albedo[p + 3] / 255;
    src[q] = TO_LINEAR[albedo[p]]; src[q + 1] = TO_LINEAR[albedo[p + 1]]; src[q + 2] = TO_LINEAR[albedo[p + 2]]; src[q + 3] = r * r;
    src[q + 4] = x; src[q + 5] = y; src[q + 6] = x * x + y * y; src[q + 7] = normal[p + 2]; src[q + 8] = normal[p + 3];
  }
  for (let s = size >> 1; s >= 1; s >>= 1) {
    const dst = new Float32Array(s * s * K), a = new Uint8Array(s * s * 4), n = new Uint8Array(s * s * 4), row = s * 2 * K;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const q = (y * s + x) * K, p = (y * s + x) * 4, from = y * 2 * row + x * 2 * K;
      for (let k = 0; k < K; k++) dst[q + k] = (src[from + k] + src[from + K + k] + src[from + row + k] + src[from + row + K + k]) * 0.25;
      for (let k = 0; k < 3; k++) a[p + k] = TO_SRGB[(dst[q + k] * 4096 + 0.5) | 0];
      const lost = Math.max(0, dst[q + 6] - dst[q + 4] ** 2 - dst[q + 5] ** 2);
      a[p + 3] = Math.min(255, Math.sqrt(dst[q + 3] + Math.min(0.12, lost * 0.5)) * 255 + 0.5);
      n[p] = (dst[q + 4] + 1) * 127.5 + 0.5; n[p + 1] = (dst[q + 5] + 1) * 127.5 + 0.5; n[p + 2] = dst[q + 7] + 0.5; n[p + 3] = dst[q + 8] + 0.5;
    }
    A.push(a); N.push(n); src = dst;
  }
  return { albedo: A, normal: N };
}
