import * as THREE from 'three';

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

export interface Paint {
  color: number;
  rough: number;
  metal: number;
  /** 0..1 灯火として光る割合（色は個体ごとに変える） */
  lamp?: number;
}

export interface Place { at?: P3; rot?: P3; scale?: P3 }

/** 詳細テクスチャ1枚が覆う長さ(m) */
const TILE = 1.6;

/**
 * 機械部品の造形器。面取りした箱・板・軸・回転体を1つの形状へまとめ、
 * 頂点色と質感 (surf = 粗さ, 金属度, 発光) を焼き込む。
 * 面取り部は隣の面の法線を共有させ、少ない三角形で角の丸みと縁の照り返しを出す。
 */
export class PartBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly surf: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly nm = new THREE.Matrix3();
  private readonly c = new THREE.Color();
  private paint: Paint = { color: 0x808080, rough: 0.6, metal: 0.5 };
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  /** coarse=true は遠景用: 面取り・小物・円周分割を省く */
  constructor(private readonly coarse = false) {}

  use(paint: Paint): this { this.paint = paint; return this; }

  /** 左右対称の部品を s=+1, -1 で2回置く。 */
  both(fn: (b: this, s: 1 | -1) => void): this { fn(this, 1); fn(this, -1); return this; }

  private place(p: Place): void {
    const r = p.rot ?? [0, 0, 0], a = p.at ?? [0, 0, 0], s = p.scale ?? [1, 1, 1];
    this.m.compose(
      new THREE.Vector3(a[0], a[1], a[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')),
      new THREE.Vector3(s[0], s[1], s[2]),
    );
    this.nm.getNormalMatrix(this.m);
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const v = this.v.set(x, y, z).applyMatrix4(this.m), n = this.n.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    this.pos.push(v.x, v.y, v.z);
    this.nor.push(n.x, n.y, n.z);
    const c = this.c.setHex(this.paint.color);
    this.col.push(c.r, c.g, c.b);
    this.surf.push(this.paint.rough, this.paint.metal, this.paint.lamp ?? 0);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ax >= ay && ax >= az) this.uv.push(v.z / TILE, v.y / TILE);
    else if (ay >= az) this.uv.push(v.x / TILE, v.z / TILE);
    else this.uv.push(v.x / TILE, v.y / TILE);
    return this.pos.length / 3 - 1;
  }

  /** 三角形を、頂点法線の側が表になる向きで追加する。 */
  private tri(a: number, b: number, c: number): void {
    const p = this.pos, n = this.nor;
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-14) return;
    const d = fx * (n[a * 3] + n[b * 3] + n[c * 3]) + fy * (n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1]) + fz * (n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  private quad(a: number, b: number, c: number, d: number): void { this.tri(a, b, c); this.tri(a, c, d); }

  /**
   * 面取り箱。shape を渡すと中心原点の頂点を変形できる（先細り・傾斜装甲）。
   */
  box(w: number, h: number, d: number, bevel: number, place: Place = {}, shape?: (p: THREE.Vector3) => void): this {
    this.place(place);
    const H = [w / 2, h / 2, d / 2], b = this.coarse ? 0 : Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
    const pts: THREE.Vector3[] = [];
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) for (const [su, sv] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const c = [0, 0, 0], u = (a + 1) % 3, v = (a + 2) % 3;
      c[a] = s * H[a]; c[u] = su * (H[u] - b); c[v] = sv * (H[v] - b);
      const p = new THREE.Vector3(c[0], c[1], c[2]);
      shape?.(p);
      pts.push(p);
    }
    const ids: number[] = [];
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), mid = new THREE.Vector3();
    for (let f = 0; f < 6; f++) {
      const q = pts.slice(f * 4, f * 4 + 4);
      fn.crossVectors(e1.subVectors(q[2], q[0]), e2.subVectors(q[3], q[1])).normalize();
      const axis = Math.floor(f / 2), sign = f % 2 === 0 ? 1 : -1;
      if (fn.getComponent(axis) * sign < 0) fn.negate();
      mid.copy(fn);
      for (const p of q) ids.push(this.vert(p.x, p.y, p.z, mid.x, mid.y, mid.z));
      this.quad(ids[f * 4], ids[f * 4 + 1], ids[f * 4 + 2], ids[f * 4 + 3]);
    }
    if (this.coarse) return this;
    const corner = (axis: number, signs: number[]): number => {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const k = signs[u] > 0 ? (signs[v] > 0 ? 0 : 3) : (signs[v] > 0 ? 1 : 2);
      return ids[(axis * 2 + (signs[axis] > 0 ? 0 : 1)) * 4 + k];
    };
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const su of [1, -1]) for (const sv of [1, -1]) {
        const p = [0, 0, 0], q = [0, 0, 0];
        p[a] = 1; q[a] = -1; p[u] = q[u] = su; p[v] = q[v] = sv;
        this.quad(corner(u, p), corner(u, q), corner(v, q), corner(v, p));
      }
    }
    for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) this.tri(corner(0, [x, y, z]), corner(1, [x, y, z]), corner(2, [x, y, z]));
    return this;
  }

  /** XY 平面の輪郭（反時計回り）を厚み t で押し出した面取り板。 */
  plate(outline: readonly P2[], t: number, bevel: number, place: Place = {}): this {
    this.place(place);
    const n = outline.length, b = this.coarse ? 0 : bevel, z = t / 2;
    const contour = outline.map((p) => new THREE.Vector2(p[0], p[1]));
    if (THREE.ShapeUtils.area(contour) < 0) contour.reverse();
    const normal = (i: number): THREE.Vector2 => {
      const p = contour[(i + n) % n], q = contour[(i + 1 + n) % n];
      return new THREE.Vector2(q.y - p.y, p.x - q.x).normalize();
    };
    // 隣り合う辺を b だけ内側へ寄せた交点
    const inset = contour.map((p, i) => {
      const a = normal(i - 1), c = normal(i), k = b / Math.max(0.35, 1 + a.dot(c));
      return new THREE.Vector2(p.x - (a.x + c.x) * k, p.y - (a.y + c.y) * k);
    });
    const tris = THREE.ShapeUtils.triangulateShape(inset, []);
    const face = [1, -1].map((s) => inset.map((p) => this.vert(p.x, p.y, s * z, 0, 0, s)));
    for (const f of face) for (const [i, j, k] of tris) this.tri(f[i], f[j], f[k]);
    let first: number[] = [], prev: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = contour[i], q = contour[(i + 1) % n], m = normal(i), j = (i + 1) % n;
      const e = [
        this.vert(p.x, p.y, z - b, m.x, m.y, 0), this.vert(q.x, q.y, z - b, m.x, m.y, 0),
        this.vert(q.x, q.y, -z + b, m.x, m.y, 0), this.vert(p.x, p.y, -z + b, m.x, m.y, 0),
      ];
      this.quad(e[0], e[1], e[2], e[3]);
      if (this.coarse) continue;
      this.quad(face[0][i], face[0][j], e[1], e[0]);
      this.quad(face[1][i], face[1][j], e[2], e[3]);
      if (i === 0) first = e; else { this.tri(face[0][i], prev[1], e[0]); this.tri(face[1][i], prev[2], e[3]); }
      prev = e;
    }
    if (!this.coarse) {
      this.tri(face[0][0], prev[1], first[0]);
      this.tri(face[1][0], prev[2], first[3]);
    }
    return this;
  }

  /** Y 軸まわりの回転体。profile は [半径, 高さ] を下から上へ。角は面ごとに分け、周方向だけ滑らかにする。 */
  lathe(profile: readonly P2[], segments: number, place: Place = {}): this {
    this.place(place);
    const seg = this.coarse ? Math.max(5, Math.round(segments * 0.45)) : segments;
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const lo: number[] = [], hi: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        lo.push(this.vert(c * r0, y0, s * r0, c * nr, ny, s * nr));
        hi.push(this.vert(c * r1, y1, s * r1, c * nr, ny, s * nr));
      }
      for (let i = 0; i < seg; i++) this.quad(lo[i], lo[i + 1], hi[i + 1], hi[i]);
    }
    return this;
  }

  /** 面取りつきの円柱（Y 軸、中心原点）。 */
  cyl(r0: number, r1: number, h: number, seg: number, place: Place = {}, bevel = 0.02): this {
    const b = Math.min(bevel, h * 0.3, Math.min(r0, r1) * 0.5), y = h / 2;
    if (this.coarse) return this.lathe([[0, -y], [r0, -y], [r1, y], [0, y]], seg, place);
    return this.lathe([[0, -y], [r0 - b, -y], [r0, -y + b], [r1, y - b], [r1 - b, y], [0, y]], seg, place);
  }

  /** 2点を結ぶ軸（油圧・配管）。 */
  rod(a: P3, b: P3, r: number, seg = 8): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return this.lathe([[0, -len / 2], [r, -len / 2], [r, len / 2], [0, len / 2]], seg, {
      at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [e.x, e.y, e.z],
    });
  }

  /** 2点を結ぶ角材（腕・脚の外装）。幅 w は横、厚み d は前後。 */
  limb(a: P3, b: P3, w: number, d: number, bevel: number, shape?: (p: THREE.Vector3) => void): this {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = v.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return this.box(w, len, d, bevel, { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [e.x, e.y, e.z] }, shape);
  }

  /** 点列に沿った可撓ホース。 */
  hose(points: readonly P3[], r: number, steps = 10, seg = 6): this {
    if (this.coarse) return this;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    this.place({});
    const frames = curve.computeFrenetFrames(steps, false);
    let prev: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const p = curve.getPointAt(i / steps), ring: number[] = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), N = frames.normals[i], B = frames.binormals[i];
        const nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s;
        ring.push(this.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz));
      }
      if (i > 0) for (let j = 0; j < seg; j++) this.quad(prev[j], prev[j + 1], ring[j + 1], ring[j]);
      prev = ring;
    }
    return this;
  }

  /** 円周上に並んだボルト頭（Y 軸まわり）。 */
  bolts(radius: number, y: number, count: number, r: number, h: number, phase = 0): this {
    if (this.coarse) return this;
    for (let i = 0; i < count; i++) {
      const a = phase + (i / count) * Math.PI * 2;
      this.lathe([[r, 0], [r, h * 0.7], [r * 0.7, h], [0, h]], 6, { at: [Math.cos(a) * radius, y, Math.sin(a) * radius] });
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(this.surf, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
