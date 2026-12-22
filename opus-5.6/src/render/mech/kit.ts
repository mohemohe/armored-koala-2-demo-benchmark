/**
 * 機体造形用のハードサーフェス・モデリングキット。
 * 面の種類（平面・面取り・溝）を三角形ごとに持ち、塗装の剥げや汚れをシェーダーで正しい場所に出す。
 * 座標は メートル、前方 -Z、右 +X、上 +Y。
 */
import * as THREE from 'three';

export const FACE = 0;
export const EDGE = 1;
export const CAVITY = 2;
export type Kind = 0 | 1 | 2;

export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];
/** 輪郭。e[i] は点 i→i+1 の辺が面取りであることを示す */
export interface Outline { p: P2[]; e: boolean[] }

const v = new THREE.Vector3();
const RAD = Math.PI / 180;

/** full=通常, lite=低画質用（溝・ボルト・小さな面取りを省き、丸みの分割を減らす。外形は保つ） */
export type Detail = 'full' | 'lite';
let lite = false;
/** fn の間だけ、この詳細度で形を作る */
export function withDetail<T>(detail: Detail, fn: () => T): T {
  const saved = lite;
  lite = detail === 'lite';
  try { return fn(); } finally { lite = saved; }
}
/** lite での円周の分割数 */
const round = (seg: number): number => (lite ? Math.max(6, Math.round(seg * 0.5)) : seg);

/** 三角形スープ。p は 9 要素/三角形、k は三角形ごとの種類 */
export class Prim {
  p: number[] = [];
  k: Kind[] = [];

  tri(a: P3, b: P3, c: P3, kind: Kind = FACE): void {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.k.push(kind);
  }
  quad(a: P3, b: P3, c: P3, d: P3, kind: Kind = FACE): void {
    this.tri(a, b, c, kind);
    this.tri(a, c, d, kind);
  }
  join(...others: Prim[]): this {
    for (const o of others) {
      for (const x of o.p) this.p.push(x);
      for (const x of o.k) this.k.push(x);
    }
    return this;
  }
  clone(): Prim {
    const r = new Prim();
    r.p = this.p.slice();
    r.k = this.k.slice();
    return r;
  }
  /** 頂点ごとの任意変形 */
  map(fn: (q: THREE.Vector3) => void): this {
    for (let i = 0; i < this.p.length; i += 3) {
      v.set(this.p[i], this.p[i + 1], this.p[i + 2]);
      fn(v);
      this.p[i] = v.x; this.p[i + 1] = v.y; this.p[i + 2] = v.z;
    }
    return this;
  }
  /** 同じ位置の頂点を一度だけ計算する map（重い曲面計算用） */
  mapOnce(fn: (q: THREE.Vector3) => void): this {
    const memo = new Map<number, [number, number, number]>();
    return this.map((q) => {
      const key = Math.round(q.x * 20000) + 1e5 + (Math.round(q.y * 20000) + 1e5) * 262144 + (Math.round(q.z * 5000) + 4096) * 68719476736;
      const hit = memo.get(key);
      if (hit) { q.set(hit[0], hit[1], hit[2]); return; }
      fn(q);
      memo.set(key, [q.x, q.y, q.z]);
    });
  }
  tf(m: THREE.Matrix4): this {
    this.map((q) => q.applyMatrix4(m));
    return m.determinant() < 0 ? this.flip() : this;
  }
  move(x: number, y: number, z: number): this {
    return this.map((q) => { q.x += x; q.y += y; q.z += z; });
  }
  scale(x: number, y = x, z = x): this {
    this.map((q) => { q.x *= x; q.y *= y; q.z *= z; });
    return x * y * z < 0 ? this.flip() : this;
  }
  /** 度単位のオイラー回転（XYZ順） */
  rot(x: number, y = 0, z = 0): this {
    return this.tf(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x * RAD, y * RAD, z * RAD)));
  }
  /** 左右反転した複製 */
  mirrored(): Prim { return this.clone().scale(-1, 1, 1); }
  /** 左右対称に複製して自身へ加える */
  symmetric(): this { return this.join(this.mirrored()); }
  /** 面の向きを反転 */
  flip(): this {
    const p = this.p;
    for (let i = 0; i < p.length; i += 9) {
      for (let j = 0; j < 3; j++) { const t = p[i + 3 + j]; p[i + 3 + j] = p[i + 6 + j]; p[i + 6 + j] = t; }
    }
    return this;
  }
  /** Z軸方向に作った形を、指定点へ、+Z が dir を向くように置く */
  orient(at: P3, dir: P3, up: P3 = [0, 1, 0]): this {
    const z = new THREE.Vector3(...dir).normalize();
    const x = new THREE.Vector3(...up).cross(z);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(z, -z.x);
    x.normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return this.tf(new THREE.Matrix4().makeBasis(x, y, z).setPosition(at[0], at[1], at[2]));
  }
  /** 全辺が maxLen 以下になるよう、隙間を作らずに細分する */
  tess(maxLen: number): this {
    const lim = maxLen * maxLen * 1.0001;
    for (let pass = 0; pass < 8; pass++) {
      const src = this.p, sk = this.k;
      const out = new Prim();
      let split = false;
      for (let t = 0; t < sk.length; t++) {
        const o = t * 9, kd = sk[t];
        const a: P3 = [src[o], src[o + 1], src[o + 2]];
        const b: P3 = [src[o + 3], src[o + 4], src[o + 5]];
        const c: P3 = [src[o + 6], src[o + 7], src[o + 8]];
        const ab = d2(a, b) > lim, bc = d2(b, c) > lim, ca = d2(c, a) > lim;
        const n = (ab ? 1 : 0) + (bc ? 1 : 0) + (ca ? 1 : 0);
        if (!n) { out.tri(a, b, c, kd); continue; }
        split = true;
        if (n === 3) {
          const x = mid(a, b), y = mid(b, c), z = mid(c, a);
          out.tri(a, x, z, kd); out.tri(x, b, y, kd); out.tri(z, y, c, kd); out.tri(x, y, z, kd);
        } else if (n === 1) {
          const [q, r, s] = ab ? [a, b, c] : bc ? [b, c, a] : [c, a, b];
          const m = mid(q, r);
          out.tri(q, m, s, kd); out.tri(m, r, s, kd);
        } else {
          // 分割しない辺 q-r、頂点 s
          const [q, r, s] = !ab ? [a, b, c] : !bc ? [b, c, a] : [c, a, b];
          const m1 = mid(r, s), m2 = mid(s, q);
          out.tri(m2, m1, s, kd);
          if (d2(q, m1) < d2(r, m2)) { out.tri(q, r, m1, kd); out.tri(q, m1, m2, kd); }
          else { out.tri(q, r, m2, kd); out.tri(r, m1, m2, kd); }
        }
      }
      this.p = out.p; this.k = out.k;
      if (!split) break;
    }
    return this;
  }
}

const d2 = (a: P3, b: P3): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
// 端点の順序に依存しない中点（隣接三角形で完全一致させる）
const mid = (a: P3, b: P3): P3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// ───────── 輪郭 ─────────

const toOutline = (o: Outline | readonly P2[]): Outline =>
  'e' in o ? o : { p: ccw(o as P2[]), e: (o as P2[]).map(() => false) };

function ccw(p: readonly P2[]): P2[] {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a < 0 ? p.slice().reverse() : p.slice();
}

/** 角を落とす。seg=1 で面取り、2以上で丸め */
export function roundPoly(pts: readonly P2[], r: number | readonly number[], seg = 1): Outline {
  const p = ccw(pts);
  if (lite) { if (typeof r === 'number' && r < 0.035) return { p, e: p.map(() => false) }; seg = 1; }
  const flipped = p[0] !== pts[0] || p[1] !== pts[1];
  const out: Outline = { p: [], e: [] };
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const src = flipped ? n - 1 - i : i;
    const rr = typeof r === 'number' ? r : r[src % r.length];
    const c = p[i], a = p[(i + n - 1) % n], b = p[(i + 1) % n];
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), lb = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const d = Math.min(rr, la * 0.48, lb * 0.48);
    if (d < 1e-5) { out.p.push(c); out.e.push(false); continue; }
    const s: P2 = [c[0] + ((a[0] - c[0]) / la) * d, c[1] + ((a[1] - c[1]) / la) * d];
    const t: P2 = [c[0] + ((b[0] - c[0]) / lb) * d, c[1] + ((b[1] - c[1]) / lb) * d];
    for (let j = 0; j <= seg; j++) {
      const u = j / seg, w = 1 - u;
      out.p.push([w * w * s[0] + 2 * w * u * c[0] + u * u * t[0], w * w * s[1] + 2 * w * u * c[1] + u * u * t[1]]);
      out.e.push(j < seg && seg === 1);
    }
  }
  return out;
}
export const rect = (w: number, h: number): P2[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
export const ngon = (r: number, n: number, a0 = 0): P2[] =>
  Array.from({ length: n }, (_, i) => [Math.cos(a0 + (i / n) * Math.PI * 2) * r, Math.sin(a0 + (i / n) * Math.PI * 2) * r] as P2);

/** 輪郭を内側へ d だけ寄せる（負で外側） */
function insetPts(p: readonly P2[], d: number): P2[] {
  if (d === 0) return p.slice();
  const n = p.length;
  return p.map((c, i) => {
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
    let ax = c[0] - a[0], ay = c[1] - a[1], bx = b[0] - c[0], by = b[1] - c[1];
    const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
    ax /= la; ay /= la; bx /= lb; by /= lb;
    let mx = -ay - by, my = ax + bx;
    const lm = Math.hypot(mx, my) || 1;
    mx /= lm; my /= lm;
    const s = Math.min(d / Math.max(0.35, mx * -by + my * bx), d > 0 ? d * 2.6 : Infinity);
    return [c[0] + mx * s, c[1] + my * s] as P2;
  });
}

// ───────── 基本形 ─────────

/** 輪郭の内側への寄せ量 d と高さ z の列。k はひとつ前の輪からこの輪までの帯の種類 */
export interface Loop { d: number; z: number; k?: Kind }

/** 輪郭を +Z へ立ち上げる。各輪の間を帯で結び、上下を蓋する */
export function plate(shape: Outline | readonly P2[], loops: readonly Loop[], opt: { top?: Kind | null; bottom?: Kind | null } = {}): Prim {
  const o = toOutline(shape);
  const prim = new Prim();
  const n = o.p.length;
  const rings = loops.map((l) => insetPts(o.p, l.d).map(([x, y]): P3 => [x, y, l.z]));
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1], b = rings[i], kind = loops[i].k ?? FACE;
    for (let j = 0; j < n; j++) {
      const m = (j + 1) % n;
      prim.quad(a[j], a[m], b[m], b[j], kind === FACE && o.e[j] ? EDGE : kind);
    }
  }
  const cap = (ring: P3[], kind: Kind, flip: boolean): void => {
    const pts = ring.map((q) => new THREE.Vector2(q[0], q[1]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) {
      if (flip) prim.tri(ring[a], ring[c], ring[b], kind); else prim.tri(ring[a], ring[b], ring[c], kind);
    }
  };
  const top = opt.top === undefined ? FACE : opt.top;
  if (top !== null) cap(rings[rings.length - 1], top, false);
  if (opt.bottom !== undefined && opt.bottom !== null) cap(rings[0], opt.bottom, true);
  return prim;
}

export interface PanelOpt {
  /** 厚み */
  t?: number;
  /** 面取り幅 */
  b?: number;
  /** 縁からの距離。指定するとパネルラインの溝を彫る */
  groove?: number;
  /** 溝の内側を一段持ち上げる量 */
  raise?: number;
  /** 角の丸め半径 */
  r?: number | readonly number[];
  seg?: number;
  bottom?: boolean;
}
/** 面取り・溝付きの装甲板（z=0 から +Z へ厚み t） */
export function panel(shape: Outline | readonly P2[], o: PanelOpt = {}): Prim {
  const { t = 0.05, b = 0.014, groove, raise = 0, r = 0, seg = 1 } = o;
  const base = 'e' in shape ? shape : r ? roundPoly(shape, r, seg) : shape;
  const loops: Loop[] = [{ d: 0, z: 0 }, { d: 0, z: t - b }, { d: b, z: t, k: EDGE }];
  if (groove !== undefined && !lite) {
    const w = 0.007;
    loops.push({ d: groove, z: t }, { d: groove + w * 0.4, z: t - 0.012, k: CAVITY }, { d: groove + w * 1.6, z: t - 0.012, k: CAVITY }, { d: groove + w * 2, z: t + raise, k: raise ? EDGE : CAVITY });
  }
  return plate(base, loops, { bottom: o.bottom ? FACE : null });
}

/** 全稜線を面取りした直方体（中心原点） */
export function box(w: number, h: number, d: number, b = 0.02): Prim {
  const c = Math.min(b, w * 0.45, h * 0.45, d * 0.45);
  if (lite) return plate(rect(w, h), [{ d: 0, z: -d / 2 }, { d: 0, z: d / 2 }], { bottom: FACE });
  return plate(roundPoly(rect(w, h), c), [
    { d: c, z: -d / 2 }, { d: 0, z: -d / 2 + c, k: EDGE }, { d: 0, z: d / 2 - c }, { d: c, z: d / 2, k: EDGE },
  ], { bottom: FACE });
}

/** 任意断面の柱（z0→z1、両端面取り） */
export function prism(shape: Outline | readonly P2[], z0: number, z1: number, b = 0.015): Prim {
  if (lite) return plate(shape, [{ d: 0, z: z0 }, { d: 0, z: z1 - b }, { d: b, z: z1, k: EDGE }], { bottom: FACE });
  return plate(shape, [{ d: b, z: z0 }, { d: 0, z: z0 + b, k: EDGE }, { d: 0, z: z1 - b }, { d: b, z: z1, k: EDGE }], { bottom: FACE });
}

/** Z軸まわりの旋盤形状。profile は [半径, z, 帯の種類]。z が増える向きで外面、減る向きで内面になる */
export function lathe(profile: readonly (readonly [number, number, Kind?])[], seg = 24, a0 = 0, a1 = Math.PI * 2): Prim {
  const prim = new Prim();
  seg = round(seg);
  const full = a1 - a0 > Math.PI * 1.999;
  const ring = (r: number, z: number): P3[] => {
    const out: P3[] = [];
    for (let j = 0; j <= seg; j++) {
      const a = full && j === seg ? a0 : a0 + ((a1 - a0) * j) / seg;
      out.push([Math.cos(a) * r, Math.sin(a) * r, z]);
    }
    return out;
  };
  for (let i = 1; i < profile.length; i++) {
    const [ra, za] = profile[i - 1], [rb, zb, kind = FACE] = profile[i];
    const a = ring(ra, za), b = ring(rb, zb);
    for (let j = 0; j < seg; j++) {
      if (ra > 1e-6) prim.tri(a[j], a[j + 1], rb > 1e-6 ? b[j + 1] : b[j], kind);
      if (rb > 1e-6) prim.tri(a[j], b[j + 1], b[j], kind);
    }
  }
  return prim;
}
/** 面取り円柱（z0→z1） */
export const cyl = (r: number, z0: number, z1: number, seg = 20, b = 0.012): Prim =>
  lathe(lite ? [[0, z0], [r, z0], [r, z1], [0, z1]] : [[0, z0], [r - b, z0], [r, z0 + b, EDGE], [r, z1 - b], [r - b, z1, EDGE], [0, z1]], seg);

/** 断面リング列を結ぶ（各リングは同じ点数、進行方向から見て時計回りにならない順） */
export function loft(rings: readonly (readonly P3[])[], kinds: readonly Kind[] = [], caps: [boolean, boolean] = [true, true]): Prim {
  const prim = new Prim();
  const n = rings[0].length;
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < n; j++) {
      const m = (j + 1) % n;
      prim.quad(rings[i - 1][j], rings[i - 1][m], rings[i][m], rings[i][j], kinds[i - 1] ?? FACE);
    }
  }
  const fan = (r: readonly P3[], flip: boolean): void => {
    for (let j = 1; j < n - 1; j++) { if (flip) prim.tri(r[0], r[j + 1], r[j]); else prim.tri(r[0], r[j], r[j + 1]); }
  };
  if (caps[0]) fan(rings[0], true);
  if (caps[1]) fan(rings[rings.length - 1], false);
  return prim;
}

/** 曲線に沿う管（ケーブル・配管）。rib>0 で蛇腹の節を付ける */
export function tube(path: readonly P3[], r: number, seg = 8, samples = 14, rib = 0): Prim {
  if (lite) { seg = 4; samples = Math.max(3, Math.round(samples * 0.5)); rib = 0; }
  const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
  const total = rib > 0 ? samples * 4 : samples;
  const frames = curve.computeFrenetFrames(total, false);
  const rings: P3[][] = [];
  const kinds: Kind[] = [];
  for (let i = 0; i <= total; i++) {
    const c = curve.getPointAt(i / total);
    const rr = rib > 0 ? (i % 4 < 2 ? r : r - rib) : r;
    const ring: P3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const n = frames.normals[i], b = frames.binormals[i];
      ring.push([c.x + n.x * x + b.x * y, c.y + n.y * x + b.y * y, c.z + n.z * x + b.z * y]);
    }
    rings.push(ring);
    if (i) kinds.push(rib > 0 && i % 4 === 3 ? CAVITY : FACE);
  }
  return loft(rings, kinds);
}

/** 六角ボルト（+Z が頭） */
export const bolt = (r = 0.018, h = 0.012): Prim => lite ? new Prim() :
  plate(ngon(r, 6), [{ d: 0, z: 0 }, { d: 0, z: h * 0.6 }, { d: r * 0.25, z: h, k: EDGE }]);

/** 放熱口: 枠と傾いた羽板（XY面、+Z 向き） */
export function louver(w: number, h: number, count: number, depth = 0.05): { frame: Prim; slats: Prim } {
  const b = 0.018;
  if (lite) count = Math.max(2, Math.round(count * 0.6));
  const frame = plate(roundPoly(rect(w, h), 0.02), [
    { d: 0, z: 0 }, { d: 0, z: 0.014 }, { d: 0.006, z: 0.02, k: EDGE }, { d: b, z: 0.02 }, { d: b + 0.004, z: -depth, k: CAVITY },
  ], { top: CAVITY });
  const slats = new Prim();
  const ih = h - b * 2;
  for (let i = 0; i < count; i++) {
    slats.join(box(w - b * 2, (ih / count) * 1.05, 0.012, 0.004).rot(-42).move(0, -ih / 2 + ((i + 0.5) * ih) / count, -depth * 0.35));
  }
  return { frame, slats };
}

// ───────── 陰関数曲面（コアラの頭・鼻など）─────────

export type Sdf = (x: number, y: number, z: number) => number;
export const ellipsoid = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Sdf => (x, y, z) => {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** 角の丸い箱（超楕円体）。n が大きいほど角張る */
export const superbox = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, n = 4): Sdf => {
  const m = Math.min(rx, ry, rz);
  return (x, y, z) => ((Math.abs((x - cx) / rx) ** n + Math.abs((y - cy) / ry) ** n + Math.abs((z - cz) / rz) ** n) ** (1 / n) - 1) * m;
};
/** 中心から見て星形の曲面。方向→表面点 */
export class StarSurface {
  constructor(private readonly f: Sdf, private readonly c: P3, private readonly rMax: number) {}
  /** 方向 d（単位）の表面点を out へ */
  hit(d: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    let lo = 0, hi = this.rMax;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (this.f(this.c[0] + d.x * m, this.c[1] + d.y * m, this.c[2] + d.z * m) < 0) lo = m; else hi = m;
    }
    return out.set(this.c[0] + d.x * lo, this.c[1] + d.y * lo, this.c[2] + d.z * lo);
  }
  normal(q: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.004, f = this.f;
    return out.set(
      f(q.x + e, q.y, q.z) - f(q.x - e, q.y, q.z),
      f(q.x, q.y + e, q.z) - f(q.x, q.y - e, q.z),
      f(q.x, q.y, q.z + e) - f(q.x, q.y, q.z - e)).normalize();
  }
  /** 緯度経度メッシュ */
  mesh(lat: number, lon: number, offset = 0): Prim {
    if (lite) { lat = Math.max(5, Math.round(lat * 0.55)); lon = Math.max(8, Math.round(lon * 0.55)); }
    const prim = new Prim();
    const d = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
    const rings: P3[][] = [];
    for (let i = 0; i <= lat; i++) {
      const th = (i / lat) * Math.PI, ring: P3[] = [];
      for (let j = 0; j < lon; j++) {
        const ph = (j / lon) * Math.PI * 2;
        this.hit(d.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)), q);
        if (offset) q.addScaledVector(this.normal(q, n), offset);
        ring.push([q.x, q.y, q.z]);
      }
      rings.push(ring);
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const m = (j + 1) % lon;
        if (i > 0) prim.tri(rings[i][j], rings[i][m], rings[i + 1][m]);
        if (i < lat - 1) prim.tri(rings[i][j], rings[i + 1][m], rings[i + 1][j]);
        if (i === lat - 1) prim.tri(rings[i][j], rings[i][m], rings[i + 1][j]);
      }
    }
    return prim;
  }
  /**
   * XY平面で作った板を曲面へ巻き付ける。平面座標は中心方向 dir まわりの角度(rad)、z は法線方向の厚み。
   */
  wrap(prim: Prim, dir: P3, up: P3 = [0, 1, 0], tess = 0.24): Prim {
    const c = new THREE.Vector3(...dir).normalize();
    const t = new THREE.Vector3(...up).cross(c).normalize();
    const b = new THREE.Vector3().crossVectors(c, t);
    const d = new THREE.Vector3(), n = new THREE.Vector3();
    return prim.tess(lite ? tess * 1.9 : tess).mapOnce((q) => {
      const rho = Math.hypot(q.x, q.y), w = q.z, s = rho > 1e-6 ? Math.sin(rho) / rho : 1;
      d.copy(c).multiplyScalar(Math.cos(rho)).addScaledVector(t, q.x * s).addScaledVector(b, q.y * s).normalize();
      this.hit(d, q);
      q.addScaledVector(this.normal(q, n), w);
    });
  }
  /** XY平面の板を、at を通る平面から dir 方向へ投影して曲面に被せる（平面座標はメートル） */
  drape(prim: Prim, at: P3, dir: P3, up: P3 = [0, 1, 0], tess = 0.19): Prim {
    const c = new THREE.Vector3(...dir).normalize();
    const t = new THREE.Vector3(...up).cross(c).normalize();
    const b = new THREE.Vector3().crossVectors(c, t);
    const o = new THREE.Vector3(), n = new THREE.Vector3();
    return prim.tess(lite ? tess * 1.9 : tess).mapOnce((q) => {
      const w = q.z;
      o.set(...at).addScaledVector(t, q.x).addScaledVector(b, q.y);
      let lo = 0, hi = this.rMax;
      for (let i = 0; i < 16; i++) {
        const m = (lo + hi) / 2;
        if (this.f(o.x + c.x * m, o.y + c.y * m, o.z + c.z * m) < 0) lo = m; else hi = m;
      }
      q.copy(o).addScaledVector(c, lo);
      q.addScaledVector(this.normal(q, n), w);
    });
  }
}

// ───────── 部品の集約 ─────────

/** 塗装・材質。色は sRGB 16進 */
export interface Paint {
  hex: number;
  metal: number;
  rough: number;
  /** 自己発光の強さ 0..1（シェーダー側で係数を掛ける） */
  emit?: number;
  /** 塗装の剥げやすさ 0..1 */
  wear?: number;
}

const tmpColor = new THREE.Color();

/** 伸長する Float32Array */
class Floats {
  a = new Float32Array(4096);
  n = 0;
  /** k 要素分を確保し、書き込み先の先頭を返す */
  grow(k: number): number {
    const at = this.n;
    this.n += k;
    if (this.n > this.a.length) { const b = new Float32Array(Math.max(this.n, this.a.length * 2)); b.set(this.a); this.a = b; }
    return at;
  }
  append(o: Floats): void { const at = this.grow(o.n); this.a.set(o.a.subarray(0, o.n), at); }
}

/** 1つの剛体部品。複数の形を塗装付きで溜め、1つの BufferGeometry にまとめる */
export class Geo {
  /** 頂点ごとの位置・法線・デカール(u,v,セル,剥げやすさ) */
  private readonly pos = new Floats();
  private readonly nor = new Floats();
  private readonly dec = new Floats();
  /** 頂点ごとの色(3)・金属・粗さ・面の種類・発光（0..255 の整数値） */
  private readonly mat = new Floats();

  get triangles(): number { return this.pos.n / 9; }

  add(prim: Prim, paint: Paint, creaseDeg = 42): this {
    const p = prim.p, nt = prim.k.length;
    if (!nt) return this;
    tmpColor.setHex(paint.hex);
    // 暗部の量子化を避けるため平方根で符号化（シェーダーで二乗して戻す）
    const q = (x: number): number => Math.round(Math.min(1, x) * 255);
    const r = q(Math.sqrt(tmpColor.r)), g = q(Math.sqrt(tmpColor.g)), b = q(Math.sqrt(tmpColor.b));
    const metal = q(paint.metal), rough = q(paint.rough), emit = q(paint.emit ?? 0), wear = paint.wear ?? 1;
    const op = this.pos.grow(nt * 9), pos = this.pos.a;
    for (let i = 0; i < nt * 9; i++) pos[op + i] = p[i];
    const on = this.nor.grow(nt * 9);
    creasedNormals(pos.subarray(op, op + nt * 9), Math.cos(creaseDeg * RAD), this.nor.a.subarray(on, on + nt * 9));
    let om = this.mat.grow(nt * 21), od = this.dec.grow(nt * 12);
    const mat = this.mat.a, dec = this.dec.a;
    for (let t = 0; t < nt; t++) {
      const kind = prim.k[t] === EDGE ? 255 : prim.k[t] === CAVITY ? 0 : 128;
      for (let j = 0; j < 3; j++, om += 7, od += 4) {
        mat[om] = r; mat[om + 1] = g; mat[om + 2] = b; mat[om + 3] = metal; mat[om + 4] = rough; mat[om + 5] = kind; mat[om + 6] = emit;
        dec[od] = -1; dec[od + 1] = -1; dec[od + 2] = 0; dec[od + 3] = wear;
      }
    }
    return this;
  }

  /**
   * これまでに加えた面へ、デカール（アトラスの cell 番）を dir の逆向きに投影する。
   * at=中心、dir=面の外向き、up=図柄の上方向。
   */
  decal(cell: number, at: P3, dir: P3, up: P3, w: number, h: number, depth = 0.12, flipU = false): this {
    const n = new THREE.Vector3(...dir).normalize();
    const u = new THREE.Vector3(...up).cross(n).normalize();
    const y = new THREE.Vector3().crossVectors(n, u);
    const pos = this.pos.a, nor = this.nor.a, dec = this.dec.a, uv = new Float64Array(6), [cx, cy, cz] = at;
    for (let t = 0; t < this.pos.n; t += 9) {
      const nx = nor[t] + nor[t + 3] + nor[t + 6], ny = nor[t + 1] + nor[t + 4] + nor[t + 7], nz = nor[t + 2] + nor[t + 5] + nor[t + 8];
      if (nx * n.x + ny * n.y + nz * n.z < 1.2) continue;
      let near = false;
      for (let j = 0; j < 3; j++) {
        const a = pos[t + j * 3] - cx, b = pos[t + j * 3 + 1] - cy, c = pos[t + j * 3 + 2] - cz;
        if (Math.abs(a * n.x + b * n.y + c * n.z) < depth) near = true;
        uv[j * 2] = (a * u.x + b * u.y + c * u.z) / w + 0.5;
        uv[j * 2 + 1] = (a * y.x + b * y.y + c * y.z) / h + 0.5;
        if (flipU) uv[j * 2] = 1 - uv[j * 2];
      }
      if (!near) continue;
      if (Math.max(uv[0], uv[2], uv[4]) < 0 || Math.min(uv[0], uv[2], uv[4]) > 1 || Math.max(uv[1], uv[3], uv[5]) < 0 || Math.min(uv[1], uv[3], uv[5]) > 1) continue;
      for (let j = 0; j < 3; j++) {
        const o = (t / 9) * 12 + j * 4;
        dec[o] = uv[j * 2]; dec[o + 1] = uv[j * 2 + 1]; dec[o + 2] = cell;
      }
    }
    return this;
  }

  append(o: Geo): this {
    this.pos.append(o.pos); this.nor.append(o.nor); this.mat.append(o.mat); this.dec.append(o.dec);
    return this;
  }
  translate(x: number, y: number, z: number): this {
    const { a, n } = this.pos;
    for (let i = 0; i < n; i += 3) { a[i] += x; a[i + 1] += y; a[i + 2] += z; }
    return this;
  }
  rotateY(r: number): this {
    const c = Math.cos(r), s = Math.sin(r);
    for (const { a, n } of [this.pos, this.nor]) for (let i = 0; i < n; i += 3) { const x = a[i], z = a[i + 2]; a[i] = x * c + z * s; a[i + 2] = z * c - x * s; }
    return this;
  }
  /** 骨の太さなどを変えるための軸別拡大（法線も補正） */
  scale(x: number, y: number, z: number): this {
    const pos = this.pos.a, nor = this.nor.a;
    for (let i = 0; i < this.pos.n; i += 3) {
      pos[i] *= x; pos[i + 1] *= y; pos[i + 2] *= z;
      const a = nor[i] / x, b = nor[i + 1] / y, c = nor[i + 2] / z, l = Math.sqrt(a * a + b * b + c * c) || 1;
      nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = c / l;
    }
    return this;
  }

  /** 頂点を共有化して BufferGeometry にする。pivot を原点とする */
  build(pivot: P3 = [0, 0, 0]): THREE.BufferGeometry {
    const sp = this.pos.a, sn = this.nor.a, sm = this.mat.a, sd = this.dec.a;
    const nv = this.pos.n / 3;
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv = new Float32Array(nv * 2);
    const col = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4), dec = new Float32Array(nv * 4);
    const index = new Uint32Array(nv), table = new HashChain(nv);
    let count = 0;
    for (let t = 0; t < nv; t += 3) {
      // 面の主軸による箱投影UV（1UV=1m）
      const q = t * 3, ax = Math.abs(sn[q] + sn[q + 3] + sn[q + 6]), ay = Math.abs(sn[q + 1] + sn[q + 4] + sn[q + 7]), az = Math.abs(sn[q + 2] + sn[q + 5] + sn[q + 8]);
      const axis = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
      for (let i = t; i < t + 3; i++) {
        const x = sp[i * 3], y = sp[i * 3 + 1], z = sp[i * 3 + 2];
        const a = Math.round(sn[i * 3] * 127), b = Math.round(sn[i * 3 + 1] * 127), c = Math.round(sn[i * 3 + 2] * 127);
        const m = i * 7, d = i * 4, u = (axis === 0 ? z : x) + axis * 0.37, v = axis === 1 ? z : y;
        const hash = Math.imul(Math.round(x * 5000), 73856093) ^ Math.imul(Math.round(y * 5000), 19349663) ^ Math.imul(Math.round(z * 5000), 83492791) ^ Math.imul(a * 65537 + b * 257 + c, 2654435);
        let o = table.first(hash);
        for (; o >= 0; o = table.next[o]) {
          const f = o * 4;
          if (nor[f] === a && nor[f + 1] === b && nor[f + 2] === c && mat[f] === sm[m + 3] && mat[f + 1] === sm[m + 4] && mat[f + 2] === sm[m + 5] && mat[f + 3] === sm[m + 6]
            && col[f] === sm[m] && col[f + 1] === sm[m + 1] && col[f + 2] === sm[m + 2]
            && dec[f] === sd[d] && dec[f + 1] === sd[d + 1] && dec[f + 2] === sd[d + 2] && dec[f + 3] === sd[d + 3]
            && Math.abs(uv[o * 2] - u) < 1e-5 && Math.abs(uv[o * 2 + 1] - v) < 1e-5
            && Math.abs(pos[o * 3] - (x - pivot[0])) < 1e-5 && Math.abs(pos[o * 3 + 1] - (y - pivot[1])) < 1e-5 && Math.abs(pos[o * 3 + 2] - (z - pivot[2])) < 1e-5) break;
        }
        if (o < 0) {
          o = count++;
          table.push(hash, o);
          const f = o * 4;
          pos[o * 3] = x - pivot[0]; pos[o * 3 + 1] = y - pivot[1]; pos[o * 3 + 2] = z - pivot[2];
          nor[f] = a; nor[f + 1] = b; nor[f + 2] = c;
          uv[o * 2] = u; uv[o * 2 + 1] = v;
          col[f] = sm[m]; col[f + 1] = sm[m + 1]; col[f + 2] = sm[m + 2]; col[f + 3] = 255;
          mat[f] = sm[m + 3]; mat[f + 1] = sm[m + 4]; mat[f + 2] = sm[m + 5]; mat[f + 3] = sm[m + 6];
          dec[f] = sd[d]; dec[f + 1] = sd[d + 1]; dec[f + 2] = sd[d + 2]; dec[f + 3] = sd[d + 3];
        }
        index[i] = o;
      }
    }
    return assemble(pos.slice(0, count * 3), nor.slice(0, count * 4), uv.slice(0, count * 2), col.slice(0, count * 4), mat.slice(0, count * 4), dec.slice(0, count * 4), index);
  }
}

function assemble(pos: Float32Array, nor: Int8Array, uv: Float32Array, col: Uint8Array, mat: Uint8Array, dec: Float32Array, index: Uint32Array | Uint16Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4, true));
  g.setAttribute('aDecal', new THREE.BufferAttribute(dec, 4));
  g.setIndex(new THREE.BufferAttribute(pos.length / 3 < 65536 ? new Uint16Array(index) : index, 1));
  g.computeBoundingSphere();
  return g;
}

/** 左右反転した形状（デカールの文字は裏返さない）。頂点の共有化をやり直さずに済む */
export function mirrorGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = <T extends THREE.TypedArray>(name: string): T => g.getAttribute(name).array.slice() as unknown as T;
  const pos = copy<Float32Array>('position'), nor = copy<Int8Array>('normal'), dec = copy<Float32Array>('aDecal'), index = g.getIndex()!.array.slice() as Uint32Array;
  for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i];
  for (let i = 0; i < nor.length; i += 4) nor[i] = -nor[i];
  for (let i = 0; i < dec.length; i += 4) if (dec[i] !== -1 || dec[i + 1] !== -1) dec[i] = 1 - dec[i];
  for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
  return assemble(pos, nor, copy('uv'), copy('aCol'), copy('aMat'), dec, index);
}

/** 整数ハッシュ → 要素番号の連鎖表 */
class HashChain {
  readonly next: Int32Array;
  private readonly head: Int32Array;
  private readonly mask: number;
  constructor(capacity: number) {
    let size = 64;
    while (size < capacity) size *= 2;
    this.mask = size - 1;
    this.head = new Int32Array(size).fill(-1);
    this.next = new Int32Array(capacity);
  }
  private slot(h: number): number { return (h ^ (h >>> 15)) & this.mask; }
  first(h: number): number { return this.head[this.slot(h)]; }
  push(h: number, i: number): void { const s = this.slot(h); this.next[i] = this.head[s]; this.head[s] = i; }
}

/** 折り目角を超えない隣接面だけで平均した、面積加重の法線 */
function creasedNormals(p: Float32Array, cosCrease: number, out: Float32Array): void {
  const nt = p.length / 9;
  // fn は長さ＝面積の2倍の面法線、un は単位法線
  const fn = new Float32Array(nt * 3), un = new Float32Array(nt * 3);
  const key = new Int32Array(nt * 9), table = new HashChain(nt * 3), hash = new Int32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
    const wx = p[o + 6] - p[o], wy = p[o + 7] - p[o + 1], wz = p[o + 8] - p[o + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    fn[t * 3] = nx; fn[t * 3 + 1] = ny; fn[t * 3 + 2] = nz;
    if (l > 0) { un[t * 3] = nx / l; un[t * 3 + 1] = ny / l; un[t * 3 + 2] = nz / l; }
    for (let j = 0; j < 3; j++) {
      const q = o + j * 3, a = Math.round(p[q] * 5000), b = Math.round(p[q + 1] * 5000), c = Math.round(p[q + 2] * 5000), i = t * 3 + j;
      key[q] = a; key[q + 1] = b; key[q + 2] = c;
      hash[i] = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
      table.push(hash[i], i);
    }
  }
  for (let i = 0; i < nt * 3; i++) {
    const t = (i / 3) | 0, ax = un[t * 3], ay = un[t * 3 + 1], az = un[t * 3 + 2], q = i * 3, a = key[q], b = key[q + 1], c = key[q + 2];
    let x = 0, y = 0, z = 0;
    for (let n = table.first(hash[i]); n >= 0; n = table.next[n]) {
      if (key[n * 3] !== a || key[n * 3 + 1] !== b || key[n * 3 + 2] !== c) continue;
      const s = ((n / 3) | 0) * 3;
      if (ax * un[s] + ay * un[s + 1] + az * un[s + 2] >= cosCrease) { x += fn[s]; y += fn[s + 1]; z += fn[s + 2]; }
    }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l > 1e-12) { out[q] = x / l; out[q + 1] = y / l; out[q + 2] = z / l; } else { out[q] = ax; out[q + 1] = ay; out[q + 2] = az; }
  }
}

// ───────── 環境遮蔽の焼き込み ─────────

export interface OccluderPart { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; bake?: boolean }

/** 半球方向（黄金角で均等配置した全球を、法線側へ折り返して使う） */
const DIRS = 22;
const DIR = new Float32Array(DIRS * 3);
for (let i = 0; i < DIRS; i++) {
  const y = 1 - (2 * (i + 0.5)) / DIRS, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  DIR[i * 3] = Math.cos(a) * r; DIR[i * 3 + 1] = y; DIR[i * 3 + 2] = Math.sin(a) * r;
}

/**
 * 基本姿勢に並べた部品群を粗いボクセルに置き、各頂点の遮蔽率を aCol.a へ書き込む。
 * 装甲の重なりや関節の奥が自然に暗く・汚れて見えるようにするための前計算。
 * 部品ごとに bake できるので、長い処理を複数フレームへ分けられる。
 */
export class OcclusionField {
  private readonly nx: number;
  private readonly nxy: number;
  private readonly steps: number;
  private readonly vox: Uint8Array;
  private readonly min = new THREE.Vector3();

  constructor(parts: readonly OccluderPart[], reach = 0.55, private readonly cell = 0.05) {
    const bounds = new THREE.Box3(), bb = new THREE.Box3();
    for (const { geometry, matrix } of parts) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      bounds.union(bb.copy(geometry.boundingBox!).applyMatrix4(matrix));
    }
    this.steps = Math.ceil(reach / cell);
    // 探索が格子の外へ出ない余白を取り、範囲判定を省く
    bounds.expandByScalar(cell * (this.steps + 3));
    this.min.copy(bounds.min);
    const size = bounds.getSize(new THREE.Vector3()), ny = Math.ceil(size.y / cell) + 1, nz = Math.ceil(size.z / cell) + 1;
    this.nx = Math.ceil(size.x / cell) + 1; this.nxy = this.nx * ny;
    this.vox = new Uint8Array(this.nxy * nz);
    for (const q of parts) this.mark(q);
  }

  /** 頂点を格子座標へ写す */
  private toCells({ geometry, matrix }: OccluderPart): Float32Array {
    const p = geometry.getAttribute('position').array, w = new Float32Array(p.length), e = matrix.elements, k = 1 / this.cell, { x, y, z } = this.min;
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i], b = p[i + 1], c = p[i + 2];
      w[i] = (e[0] * a + e[4] * b + e[8] * c + e[12] - x) * k;
      w[i + 1] = (e[1] * a + e[5] * b + e[9] * c + e[13] - y) * k;
      w[i + 2] = (e[2] * a + e[6] * b + e[10] * c + e[14] - z) * k;
    }
    return w;
  }

  private mark(q: OccluderPart): void {
    const w = this.toCells(q), idx = q.geometry.getIndex()!.array, { vox, nx, nxy } = this;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ax = w[a], ay = w[a + 1], az = w[a + 2], ux = w[b] - ax, uy = w[b + 1] - ay, uz = w[b + 2] - az, vx = w[c] - ax, vy = w[c + 1] - ay, vz = w[c + 2] - az;
      const l2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2);
      const n = Math.max(1, Math.ceil(Math.sqrt(l2) * 1.25)), d = 1 / n;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i * d, v = j * d;
        vox[((ax + ux * u + vx * v) | 0) + nx * ((ay + uy * u + vy * v) | 0) + nxy * ((az + uz * u + vz * v) | 0)] = 1;
      }
    }
  }

  bake(q: OccluderPart): void {
    const w = this.toCells(q), nor = q.geometry.getAttribute('normal').array, stride = q.geometry.getAttribute('normal').itemSize;
    const col = (q.geometry.getAttribute('aCol') as THREE.BufferAttribute).array, { vox, nx, nxy, steps } = this;
    const m = new THREE.Matrix3().getNormalMatrix(q.matrix).elements, fall = new Float32Array(steps + 1);
    for (let s = 1; s <= steps; s++) fall[s] = 1 - (s - 1) / steps;
    for (let i = 0, v = 0; v < w.length; i++, v += 3) {
      const a = nor[i * stride], b = nor[i * stride + 1], c = nor[i * stride + 2];
      let x = m[0] * a + m[3] * b + m[6] * c, y = m[1] * a + m[4] * b + m[7] * c, z = m[2] * a + m[5] * b + m[8] * c;
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      x *= l; y *= l; z *= l;
      const ox = w[v] + x * 1.5, oy = w[v + 1] + y * 1.5, oz = w[v + 2] + z * 1.5;
      let sum = 0, occ = 0;
      for (let d = 0; d < DIRS * 3; d += 3) {
        let dx = DIR[d], dy = DIR[d + 1], dz = DIR[d + 2], k = dx * x + dy * y + dz * z;
        if (k < 0) { dx = -dx; dy = -dy; dz = -dz; k = -k; }
        sum += k;
        let px = ox, py = oy, pz = oz;
        for (let s = 1; s <= steps; s++) {
          px += dx; py += dy; pz += dz;
          if (vox[(px | 0) + nx * (py | 0) + nxy * (pz | 0)]) { occ += k * fall[s]; break; }
        }
      }
      // aCol は正規化 Uint8。a だけを書き換える
      col[i * 4 + 3] = Math.min(1, Math.max(0.08, 1 - (occ / sum) * 1.15)) * 255;
    }
  }
}

export function bakeOcclusion(parts: readonly OccluderPart[], reach = 0.55, cell = 0.05): void {
  const f = new OcclusionField(parts, reach, cell);
  for (const q of parts) if (q.bake !== false) f.bake(q);
}
