/**
 * 多数の塊を1組の頂点・添字バッファへ収め、見える塊の範囲だけを1回の描画命令（WEBGL_multi_draw）で描くメッシュ。
 * 塊ごとに視錐台・開口越しの画面範囲・距離で判定するので、細かく分けても描画命令は増えない。
 */
import * as THREE from 'three';
import { DETAIL_SIZE, packedGeometry, type PackedMesh } from './mesh';
import type { Visibility } from './visibility';

/** 視点ごとの判定条件（全メッシュで共有） */
export class CullView {
  readonly eye = new THREE.Vector3();
  /** 視錐台の平面 [nx,ny,nz,d] × 6 */
  readonly planes = new Float32Array(24);
  /** ビュー射影行列の要素（列優先） */
  m: readonly number[] = [];
  /** 細かさごとの描画打ち切り距離(m) */
  readonly reach = [Infinity, Infinity, Infinity];
  private readonly frustum = new THREE.Frustum();

  /** targetHeight は描画先の高さ(px)。1画素に満たない小物は描かない */
  set(camera: THREE.PerspectiveCamera, viewProjection: THREE.Matrix4, targetHeight: number): void {
    this.eye.setFromMatrixPosition(camera.matrixWorld); this.m = viewProjection.elements;
    this.frustum.setFromProjectionMatrix(viewProjection);
    this.frustum.planes.forEach((p, i) => { this.planes[i * 4] = p.normal.x; this.planes[i * 4 + 1] = p.normal.y; this.planes[i * 4 + 2] = p.normal.z; this.planes[i * 4 + 3] = p.constant; });
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / targetHeight;
    for (let d = 1; d < 3; d++) this.reach[d] = DETAIL_SIZE[d] / (perPixel * MIN_PIXELS);
  }
}
/** 小物を描く最小の画面上の太さ(px) */
const MIN_PIXELS = 0.5;

export class ChunkedMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  /** three の一括描画経路（範囲配列の multiDraw）を使う印 */
  readonly isBatchedMesh = true;
  _multiDrawStarts: Int32Array;
  _multiDrawCounts: Int32Array;
  _multiDrawCount = 0;
  private readonly order: number[] = [];
  private readonly near: Float32Array;
  private readonly compare: (a: number, b: number) => number;
  private readonly unit: number;

  /** farFirst は半透明用に奥から並べる指定 */
  constructor(private readonly data: PackedMesh, material: THREE.Material, order: number, farFirst = false) {
    super(packedGeometry(data), material);
    const n = data.sectors.length, near = (this.near = new Float32Array(n));
    this._multiDrawStarts = new Int32Array(n); this._multiDrawCounts = new Int32Array(n);
    this.unit = this.geometry.index!.array.BYTES_PER_ELEMENT;
    this.compare = farFirst ? (a, b) => near[b] - near[a] : (a, b) => near[a] - near[b];
    this.renderOrder = order; this.frustumCulled = false; this.receiveShadow = true; this.matrixAutoUpdate = false;
    // 転送用の事前描画に備え、最初の塊だけを描く状態にしておく
    if (n) { this._multiDrawCounts[0] = data.ranges[3]; this._multiDrawCount = 1; }
  }

  /** 見える塊を近い順に並べて描画範囲へ書き込む */
  cull(view: CullView, vis: Visibility): void {
    const { order, near, data } = this, { boxes, ranges, sectors } = data, { eye, reach } = view, starts = this._multiDrawStarts, counts = this._multiDrawCounts;
    order.length = 0;
    for (let i = 0; i < sectors.length; i++) {
      const o = i * 6;
      if (!seen(sectors[i], vis) || !inFrustum(boxes, o, view.planes) || !inWindow(boxes, o, sectors[i], view.m, vis)) continue;
      const dx = Math.max(0, boxes[o] - eye.x, eye.x - boxes[o + 3]), dy = Math.max(0, boxes[o + 1] - eye.y, eye.y - boxes[o + 4]), dz = Math.max(0, boxes[o + 2] - eye.z, eye.z - boxes[o + 5]);
      near[i] = Math.sqrt(dx * dx + dy * dy + dz * dz); order.push(i);
    }
    order.sort(this.compare);
    let n = 0;
    for (const i of order) {
      const r = i * 4, count = ranges[r + (near[i] < reach[2] ? 3 : near[i] < reach[1] ? 2 : 1)];
      if (count === 0) continue;
      starts[n] = ranges[r] * this.unit; counts[n++] = count;
    }
    this._multiDrawCount = n; this.visible = n > 0;
  }
}

function seen(list: readonly number[], vis: Visibility): boolean {
  for (const i of list) if (vis.visible[i]) return true;
  return false;
}

function inFrustum(b: Float32Array, o: number, p: Float32Array): boolean {
  for (let k = 0; k < 24; k += 4) {
    const x = p[k] > 0 ? b[o + 3] : b[o], y = p[k + 1] > 0 ? b[o + 4] : b[o + 1], z = p[k + 2] > 0 ? b[o + 5] : b[o + 2];
    if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < 0) return false;
  }
  return true;
}

/** 塊の画面上の外接矩形が、属する区画の見え得る範囲に掛かるか */
function inWindow(b: Float32Array, o: number, list: readonly number[], m: readonly number[], vis: Visibility): boolean {
  let full = false;
  const w = vis.windows;
  for (const i of list) if (vis.visible[i] && w[i * 4] <= -1 && w[i * 4 + 1] <= -1 && w[i * 4 + 2] >= 1 && w[i * 4 + 3] >= 1) full = true;
  if (full) return true;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let c = 0; c < 8; c++) {
    const x = b[o + (c & 1 ? 3 : 0)], y = b[o + (c & 2 ? 4 : 1)], z = b[o + (c & 4 ? 5 : 2)], q = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (q < 0.05) return true; // カメラの真横・背後に掛かる塊は判定できないので描く
    const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / q, v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / q;
    x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
  }
  for (const i of list) if (vis.visible[i] && x0 <= w[i * 4 + 2] && x1 >= w[i * 4] && y0 <= w[i * 4 + 3] && y1 >= w[i * 4 + 1]) return true;
  return false;
}
