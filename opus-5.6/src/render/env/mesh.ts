import * as THREE from 'three';
import { LAYER, TILE_METERS, type LayerName } from './bake/textures';

export type P3 = readonly [number, number, number];

/** 頂点に焼き込む表面属性。静的形状はこの属性だけで材質を切り替え、1材質で描く。 */
export interface Surface {
  layer: LayerName;
  /** 塗装部へ乗算する色 0xRRGGBB */
  tint?: number;
  /** 発光の強さ (0..16)。albedo×tint に掛かる */
  emissive?: number;
  /** 床の濡れやすさ 0..1 */
  wet?: number;
  /** 動く発光。1=回転灯, 2=ちらつき, 3=溶湯, 4=緩やかな脈動 */
  mode?: number;
  /** 粗さの倍率 (既定1) */
  gloss?: number;
  /** UV の拡大率 */
  uvScale?: number;
  /** 面全体の明度補正（隙間や奥まった面を沈める） */
  shade?: number;
}

const color = new THREE.Color();
const tintCache = new Map<number, [number, number, number]>();
/** sRGB 16進 → 線形 0..255 */
function linearTint(hex: number): [number, number, number] {
  let t = tintCache.get(hex);
  if (!t) {
    color.setHex(hex);
    // 8bit 線形では暗部が粗いので平方根で格納し、シェーダー側で二乗する
    t = [Math.sqrt(color.r) * 255, Math.sqrt(color.g) * 255, Math.sqrt(color.b) * 255];
    tintCache.set(hex, t);
  }
  return t;
}

const STRIDE_F = 5;

/**
 * 部品の細かさ。0=常に描く / 1=太さ十数cm以下の部材 / 2=数cm以下の小物。
 * 画面上で1画素に満たなくなる距離から先では描かれない（奥を塞いでいる面には使わないこと）。
 */
export type Detail = 0 | 1 | 2;
/** 細かさごとの代表寸法(m)。描画を打ち切る距離の計算に使う */
export const DETAIL_SIZE = [Infinity, 0.12, 0.05] as const;

/** 結合済みの頂点・添字と、その中の塊の範囲。ワーカーから転送できる素のデータ */
export interface PackedMesh {
  floats: Float32Array; normals: Int8Array; colors: Uint8Array; index: Uint32Array;
  /** 塊ごとの外接直方体 [minX,minY,minZ,maxX,maxY,maxZ] */
  boxes: Float32Array;
  /** 塊ごとの添字範囲 [開始, 細かさ0までの数, 1までの数, 2までの数] */
  ranges: Uint32Array;
  /** 塊ごとの、見え得る区画の添字 */
  sectors: number[][];
}

/** 属性付き三角形メッシュの組み立て。法線・UV はワールド寸法基準で自動算出する。 */
export class MeshBuilder {
  private f = new Float32Array(1024 * STRIDE_F);
  private n = new Int8Array(1024 * 4);
  private c = new Uint8Array(1024 * 8);
  /** 細かさごとの添字列 */
  private readonly idx = [new Uint32Array(1024), new Uint32Array(256), new Uint32Array(256)];
  private readonly count = [0, 0, 0];
  vertexCount = 0;
  /** 以後に追加する三角形の細かさ */
  detail: Detail = 0;
  /** 以後に追加する形状へ掛ける変換（null で恒等） */
  matrix: THREE.Matrix4 | null = null;
  private readonly v = new THREE.Vector3();
  private readonly nm = new THREE.Matrix3();

  get indexCount(): number { return this.count[0] + this.count[1] + this.count[2]; }
  get triangles(): number { return this.indexCount / 3; }

  /** fn の中で追加する形状を、指定の細かさとして扱う（既により細かければそのまま） */
  fine(detail: Detail, fn: () => void): void {
    const prev = this.detail;
    if (detail > prev) this.detail = detail;
    fn(); this.detail = prev;
  }

  private reserve(v: number): void {
    if ((this.vertexCount + v) * STRIDE_F > this.f.length) {
      const cap = Math.max(this.f.length / STRIDE_F * 2, this.vertexCount + v);
      const f = new Float32Array(cap * STRIDE_F); f.set(this.f); this.f = f;
      const n = new Int8Array(cap * 4); n.set(this.n); this.n = n;
      const c = new Uint8Array(cap * 8); c.set(this.c); this.c = c;
    }
  }

  setMatrix(m: THREE.Matrix4 | null): void { this.matrix = m; if (m) this.nm.getNormalMatrix(m); }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, s: Surface, ao = 1): number {
    this.reserve(1);
    if (this.matrix) {
      this.v.set(x, y, z).applyMatrix4(this.matrix); x = this.v.x; y = this.v.y; z = this.v.z;
      this.v.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); nx = this.v.x; ny = this.v.y; nz = this.v.z;
    }
    const i = this.vertexCount++, f = i * STRIDE_F, k = i * 4, m = i * 8, t = linearTint(s.tint ?? 0xffffff);
    this.f[f] = x; this.f[f + 1] = y; this.f[f + 2] = z; this.f[f + 3] = u; this.f[f + 4] = v;
    this.n[k] = Math.round(nx * 127); this.n[k + 1] = Math.round(ny * 127); this.n[k + 2] = Math.round(nz * 127);
    this.c[m] = t[0]; this.c[m + 1] = t[1]; this.c[m + 2] = t[2]; this.c[m + 3] = Math.max(0, Math.min(255, ao * (s.shade ?? 1) * 255));
    this.c[m + 4] = LAYER[s.layer]; this.c[m + 5] = Math.min(255, (s.emissive ?? 0) * 16);
    this.c[m + 6] = s.mode ? 128 + s.mode : Math.round((s.wet ?? 0) * 100); this.c[m + 7] = Math.min(255, (s.gloss ?? 1) * 100);
    return i;
  }

  tri(a: number, b: number, c: number): void {
    const { detail, count } = this, n = count[detail];
    let x = this.idx[detail];
    if (n + 3 > x.length) { const y = new Uint32Array(x.length * 2); y.set(x); this.idx[detail] = x = y; }
    x[n] = a; x[n + 1] = b; x[n + 2] = c; count[detail] = n + 3;
  }

  /** 平面 UV（面の主軸に沿ったワールド座標）。隣り合う同材質の面は模様が連続する */
  private planar(p: P3, n: P3, s: Surface): [number, number] {
    const k = 1 / (TILE_METERS[s.layer] * (s.uvScale ?? 1)), ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] * k, p[2] * k * (n[1] < 0 ? 1 : -1)];
    if (ax >= az) return [p[2] * k * (n[0] > 0 ? -1 : 1), p[1] * k];
    return [p[0] * k * (n[2] > 0 ? 1 : -1), p[1] * k];
  }

  /** 反時計回り（表から見て）の四角形。uv 省略時は平面投影 */
  quad(a: P3, b: P3, c: P3, d: P3, s: Surface, ao: readonly number[] = ONE4, uv?: readonly [number, number][]): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const n: P3 = [nx, ny, nz], ps = [a, b, c, d], base = this.vertexCount;
    for (let i = 0; i < 4; i++) {
      const p = ps[i], t = uv ? uv[i] : this.planar(p, n, s);
      this.vertex(p[0], p[1], p[2], nx, ny, nz, t[0], t[1], s, ao[i]);
    }
    this.tri(base, base + 1, base + 2); this.tri(base, base + 2, base + 3);
  }

  /** 軸並行の箱。faces は [-x,+x,-y,+y,-z,+z] の描画可否、aoBase は下端の沈み */
  box(min: P3, max: P3, s: Surface, opt: { faces?: readonly boolean[]; aoBase?: number; top?: Surface } = {}): void {
    const [x0, y0, z0] = min, [x1, y1, z1] = max, f = opt.faces ?? ALL, a = opt.aoBase ?? 1, side = [a, a, 1, 1];
    if (f[0]) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], s, side);
    if (f[1]) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], s, side);
    if (f[2]) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], s, [a, a, a, a]);
    if (f[3]) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], opt.top ?? s);
    if (f[4]) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], s, side);
    if (f[5]) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], s, side);
  }

  /** 稜線を面取りした箱。縁のハイライトで鋼材らしく見せる。底面は張らない */
  bevelBox(min: P3, max: P3, s: Surface, r = 0.06, opt: { faces?: readonly boolean[]; aoBase?: number; edge?: Surface; top?: Surface } = {}): void {
    const lim = Math.min(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.45;
    r = Math.min(r, lim);
    const [x0, y0, z0] = min, [x1, y1, z1] = max, f = opt.faces ?? ALL, a = opt.aoBase ?? 1, e = opt.edge ?? s, side = [a, a, 1, 1];
    const xi = x0 + r, xa = x1 - r, zi = z0 + r, za = z1 - r, yt = y1 - r;
    if (f[0]) this.quad([x0, y0, zi], [x0, y0, za], [x0, yt, za], [x0, yt, zi], s, side);
    if (f[1]) this.quad([x1, y0, za], [x1, y0, zi], [x1, yt, zi], [x1, yt, za], s, side);
    if (f[4]) this.quad([xa, y0, z0], [xi, y0, z0], [xi, yt, z0], [xa, yt, z0], s, side);
    if (f[5]) this.quad([xi, y0, z1], [xa, y0, z1], [xa, yt, z1], [xi, yt, z1], s, side);
    if (f[3]) this.quad([xi, y1, za], [xa, y1, za], [xa, y1, zi], [xi, y1, zi], opt.top ?? s);
    // 縦稜線
    if (f[0] || f[4]) this.quad([xi, y0, z0], [x0, y0, zi], [x0, yt, zi], [xi, yt, z0], e, side);
    if (f[1] || f[4]) this.quad([x1, y0, zi], [xa, y0, z0], [xa, yt, z0], [x1, yt, zi], e, side);
    if (f[0] || f[5]) this.quad([x0, y0, za], [xi, y0, z1], [xi, yt, z1], [x0, yt, za], e, side);
    if (f[1] || f[5]) this.quad([xa, y0, z1], [x1, y0, za], [x1, yt, za], [xa, yt, z1], e, side);
    // 上端の稜線と角
    if (f[3] || f[0]) this.quad([x0, yt, zi], [x0, yt, za], [xi, y1, za], [xi, y1, zi], e);
    if (f[3] || f[1]) this.quad([x1, yt, za], [x1, yt, zi], [xa, y1, zi], [xa, y1, za], e);
    if (f[3] || f[4]) this.quad([xa, yt, z0], [xi, yt, z0], [xi, y1, zi], [xa, y1, zi], e);
    if (f[3] || f[5]) this.quad([xi, yt, z1], [xa, yt, z1], [xa, y1, za], [xi, y1, za], e);
    this.corner([x0, yt, zi], [xi, y1, zi], [xi, yt, z0], e); this.corner([xa, yt, z0], [xa, y1, zi], [x1, yt, zi], e);
    this.corner([xi, yt, z1], [xi, y1, za], [x0, yt, za], e); this.corner([x1, yt, za], [xa, y1, za], [xa, yt, z1], e);
  }

  /** 面取り箱の角の三角形（表から見て時計回りに渡す） */
  private corner(a: P3, b: P3, c: P3, s: Surface): void {
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
    const base = this.vertexCount, nn: P3 = [n[0] / l, n[1] / l, n[2] / l];
    for (const p of [a, c, b]) { const t = this.planar(p, nn, s); this.vertex(p[0], p[1], p[2], nn[0], nn[1], nn[2], t[0], t[1], s); }
    this.tri(base, base + 1, base + 2);
  }

  /** axis 方向の円筒。r0→r1 で円錐台。caps は [始端, 終端] */
  tube(axis: 0 | 1 | 2, from: P3, length: number, r0: number, r1: number, seg: number, s: Surface,
    opt: { caps?: readonly [boolean, boolean]; capSurface?: Surface; arc?: readonly [number, number]; inward?: boolean; ao?: readonly [number, number] } = {}): void {
    const { u, v, w } = AXES[axis], [a0, a1] = opt.arc ?? [0, Math.PI * 2], inv = opt.inward ? -1 : 1, ao = opt.ao ?? ONE2;
    const k = 1 / (TILE_METERS[s.layer] * (s.uvScale ?? 1)), slope = (r0 - r1) / length, nl = 1 / Math.hypot(1, slope), base = this.vertexCount;
    const turns = Math.max(1, Math.round(((a1 - a0) * Math.max(r0, r1)) * k)) / (a1 - a0); // 継ぎ目で模様が切れないよう整数回にする
    for (let i = 0; i <= seg; i++) {
      const t = a0 + ((a1 - a0) * i) / seg, c = Math.cos(t), sn = Math.sin(t);
      const nx = (u[0] * c + v[0] * sn + w[0] * slope) * nl * inv, ny = (u[1] * c + v[1] * sn + w[1] * slope) * nl * inv, nz = (u[2] * c + v[2] * sn + w[2] * slope) * nl * inv;
      for (let e = 0; e < 2; e++) {
        const r = e ? r1 : r0, h = e ? length : 0;
        this.vertex(from[0] + (u[0] * c + v[0] * sn) * r + w[0] * h, from[1] + (u[1] * c + v[1] * sn) * r + w[1] * h, from[2] + (u[2] * c + v[2] * sn) * r + w[2] * h, nx, ny, nz, (t - a0) * turns, h * k, s, ao[e]);
      }
    }
    for (let i = 0; i < seg; i++) {
      const p = base + i * 2;
      if (inv > 0) { this.tri(p, p + 2, p + 3); this.tri(p, p + 3, p + 1); } else { this.tri(p, p + 3, p + 2); this.tri(p, p + 1, p + 3); }
    }
    const caps = opt.caps ?? NO_CAPS;
    if (caps[0] && r0 > 0) this.disc(axis, from, r0, -1, seg, opt.capSurface ?? s);
    if (caps[1] && r1 > 0) this.disc(axis, [from[0] + w[0] * length, from[1] + w[1] * length, from[2] + w[2] * length], r1, 1, seg, opt.capSurface ?? s);
  }

  /** axis に垂直な円板（inner を与えると環） */
  disc(axis: 0 | 1 | 2, c: P3, r: number, dir: 1 | -1, seg: number, s: Surface, inner = 0): void {
    const { u, v, w } = AXES[axis], base = this.vertexCount, n: P3 = [w[0] * dir, w[1] * dir, w[2] * dir];
    const put = (rr: number, t: number): void => {
      const cs = Math.cos(t), sn = Math.sin(t), p: P3 = [c[0] + (u[0] * cs + v[0] * sn) * rr, c[1] + (u[1] * cs + v[1] * sn) * rr, c[2] + (u[2] * cs + v[2] * sn) * rr];
      const uv = this.planar(p, n, s); this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], s);
    };
    if (inner <= 0) put(0, 0);
    for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2; if (inner > 0) put(inner, t); put(r, t); }
    for (let i = 0; i < seg; i++) {
      if (inner > 0) {
        const p = base + i * 2;
        if (dir > 0) { this.tri(p, p + 1, p + 3); this.tri(p, p + 3, p + 2); } else { this.tri(p, p + 3, p + 1); this.tri(p, p + 2, p + 3); }
      } else if (dir > 0) this.tri(base, base + 1 + i, base + 2 + i); else this.tri(base, base + 2 + i, base + 1 + i);
    }
  }

  /** 球の一部（緯度 lat0..lat1、上が正） */
  dome(c: P3, r: number, ry: number, seg: number, rings: number, s: Surface, lat0 = 0, lat1 = Math.PI / 2): void {
    const base = this.vertexCount, k = 1 / (TILE_METERS[s.layer] * (s.uvScale ?? 1));
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const la = lat0 + ((lat1 - lat0) * j) / rings, lo = (i / seg) * Math.PI * 2, cl = Math.cos(la), sl = Math.sin(la), nx = cl * Math.cos(lo), nz = -cl * Math.sin(lo);
      const l = Math.hypot(nx, (sl * r) / ry, nz);
      this.vertex(c[0] + nx * r, c[1] + sl * ry, c[2] + nz * r, nx / l, (sl * r) / ry / l, nz / l, lo * r * k, la * r * k, s);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const p = base + j * (seg + 1) + i, q = p + seg + 1;
      this.tri(p, p + 1, q + 1); this.tri(p, q + 1, q);
    }
  }

  /** 端点を結ぶ任意方向の丸棒 */
  rod(a: P3, b: P3, r: number, seg: number, s: Surface): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    if (l < 1e-4) return;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(l)), new THREE.Vector3(1, 1, 1));
    const prev = this.matrix;
    this.setMatrix(prev ? prev.clone().multiply(m) : m);
    this.tube(1, [0, 0, 0], l, r, r, seg, s);
    this.setMatrix(prev);
  }

  /** 複数の塊を1組の配列へ結合する */
  static pack(parts: readonly { mesh: MeshBuilder; sectors: number[] }[]): PackedMesh {
    const use = parts.filter((p) => p.mesh.indexCount > 0), nv = use.reduce((a, p) => a + p.mesh.vertexCount, 0), ni = use.reduce((a, p) => a + p.mesh.indexCount, 0);
    const out: PackedMesh = { floats: new Float32Array(nv * STRIDE_F), normals: new Int8Array(nv * 4), colors: new Uint8Array(nv * 8), index: new Uint32Array(ni), boxes: new Float32Array(use.length * 6), ranges: new Uint32Array(use.length * 4), sectors: use.map((p) => p.sectors) };
    let v = 0, i = 0;
    use.forEach(({ mesh: m }, k) => {
      const n = m.vertexCount, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      out.floats.set(m.f.subarray(0, n * STRIDE_F), v * STRIDE_F); out.normals.set(m.n.subarray(0, n * 4), v * 4); out.colors.set(m.c.subarray(0, n * 8), v * 8);
      for (let j = 0; j < n; j++) for (let a = 0; a < 3; a++) { const q = m.f[j * STRIDE_F + a]; if (q < box[a]) box[a] = q; if (q > box[a + 3]) box[a + 3] = q; }
      out.boxes.set(box, k * 6);
      out.ranges[k * 4] = i;
      let sum = 0;
      for (let d = 0; d < 3; d++) { const src = m.idx[d], c = m.count[d]; for (let j = 0; j < c; j++) out.index[i++] = src[j] + v; sum += c; out.ranges[k * 4 + 1 + d] = sum; }
      v += n;
    });
    return out;
  }

  toGeometry(): THREE.BufferGeometry | null { return this.indexCount ? packedGeometry(MeshBuilder.pack([{ mesh: this, sectors: [] }])) : null; }
}

/** 結合済みデータを頂点バッファにする */
export function packedGeometry(p: PackedMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), fb = new THREE.InterleavedBuffer(p.floats, STRIDE_F), cb = new THREE.InterleavedBuffer(p.colors, 8), short = p.floats.length / STRIDE_F < 65536;
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(fb, 3, 0));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(fb, 2, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.normals, 4, true));
  g.setAttribute('aTint', new THREE.InterleavedBufferAttribute(cb, 4, 0, true));
  g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(cb, 4, 4, false));
  g.setIndex(new THREE.BufferAttribute(short ? new Uint16Array(p.index) : p.index, 1));
  const box = new THREE.Box3(), a = new THREE.Vector3();
  for (let i = 0; i < p.boxes.length; i += 3) box.expandByPoint(a.fromArray(p.boxes, i));
  g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

const ONE4 = [1, 1, 1, 1] as const, ONE2 = [1, 1] as const, NO_CAPS = [false, false] as const, ALL = [true, true, true, true, true, true] as const;
const UP = new THREE.Vector3(0, 1, 0);
/** 円筒の基底: u×v=w となる右手系 */
const AXES = [
  { u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] },
  { u: [0, 0, 1], v: [1, 0, 0], w: [0, 1, 0] },
  { u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] },
] as const;
