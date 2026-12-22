import type { SolidDef, Vec3Tuple } from '../../src/core/types';
import { CollisionWorld, type Solid } from '../../src/sim/collision';

/** 縦円柱の移動体（足元基準） */
export interface Body { radius: number; height: number }

const SQRT = [0, 1, Math.SQRT2, Math.sqrt(3)];

/**
 * 足元位置を 1m 間隔の格子点で標本化した自由空間。
 * 各格子点に「その足元位置で移動体が形状と重ならないか」を、CollisionWorld と同じ形状式で厳密に記録する。
 */
export class VoxelGrid {
  readonly nx: number; readonly ny: number; readonly nz: number;
  readonly x0: number; readonly y0: number; readonly z0: number;
  /** 1=通行不可 */
  readonly blocked: Uint8Array;
  /** 26近傍の差分（添字差・各軸差・長さ） */
  readonly steps: { d: number; dx: number; dy: number; dz: number; len: number }[] = [];

  constructor(readonly world: CollisionWorld, readonly body: Body, readonly h = 1) {
    this.x0 = Math.floor(world.minX) - 4; this.z0 = Math.floor(world.minZ) - 4;
    // 床面 (整数高さ) のすぐ上に格子点が来るよう 5cm ずらす
    this.y0 = Math.floor(world.minY) - 2 + 0.05;
    this.nx = Math.ceil((world.maxX + 4 - this.x0) / h) + 1;
    this.ny = Math.ceil((world.maxY + 4 - this.y0) / h) + 1;
    this.nz = Math.ceil((world.maxZ + 4 - this.z0) / h) + 1;
    this.blocked = new Uint8Array(this.nx * this.ny * this.nz);
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
      if (n) this.steps.push({ d: dx + this.nx * (dz + this.nz * dy), dx, dy, dz, len: SQRT[n] * h });
    }
    for (const s of world.solids) if (s.enabled) this.rasterize(s, (i) => { this.blocked[i] = 1; });
  }

  get size(): number { return this.blocked.length; }
  index(i: number, j: number, k: number): number { return i + this.nx * (k + this.nz * j); }
  xOf(n: number): number { return this.x0 + (n % this.nx) * this.h; }
  zOf(n: number): number { return this.z0 + (Math.floor(n / this.nx) % this.nz) * this.h; }
  yOf(n: number): number { return this.y0 + Math.floor(n / (this.nx * this.nz)) * this.h; }
  pos(n: number): Vec3Tuple { return [this.xOf(n), this.yOf(n), this.zOf(n)]; }
  /** 外周の格子点は探索対象外（近傍参照が配列外へ出ないため） */
  isEdge(n: number): boolean {
    const i = n % this.nx, k = Math.floor(n / this.nx) % this.nz, j = Math.floor(n / (this.nx * this.nz));
    return i === 0 || k === 0 || j === 0 || i === this.nx - 1 || k === this.nz - 1 || j === this.ny - 1;
  }

  /** 移動体が形状 s と重なる格子点を列挙する（bodyFree と同じ判定式） */
  rasterize(s: Solid, fn: (index: number) => void): void {
    const { h } = this, r = this.body.radius, H = this.body.height, EPS = 1e-4;
    const i0 = Math.max(0, Math.ceil((s.minX - r - this.x0) / h)), i1 = Math.min(this.nx - 1, Math.floor((s.maxX + r - this.x0) / h));
    const k0 = Math.max(0, Math.ceil((s.minZ - r - this.z0) / h)), k1 = Math.min(this.nz - 1, Math.floor((s.maxZ + r - this.z0) / h));
    const j0 = Math.max(0, Math.ceil((s.minY - H + EPS - this.y0) / h));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const x = this.x0 + i * h, z = this.z0 + k * h;
      let d: number;
      if (s.shape === 1) d = Math.hypot(x - s.cx, z - s.cz) - s.r;
      else d = Math.hypot(x - Math.min(Math.max(x, s.minX), s.maxX), z - Math.min(Math.max(z, s.minZ), s.maxZ));
      if (d >= r) continue;
      const top = s.shape === 2 ? CollisionWorld.rampHeight(s, x, z) : s.maxY;
      const j1 = Math.min(this.ny - 1, Math.ceil((top - EPS - this.y0) / h) - 1);
      for (let j = j0; j <= j1; j++) fn(this.index(i, j, k));
    }
  }

  /** 点 p に最も近い通行可能な格子点（半径 2 格子以内）。無ければ -1 */
  nearest(p: Vec3Tuple, blocked: Uint8Array = this.blocked): number {
    const ci = Math.round((p[0] - this.x0) / this.h), cj = Math.round((p[1] - this.y0) / this.h), ck = Math.round((p[2] - this.z0) / this.h);
    let best = -1, bd = Infinity;
    for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 2; k <= ck + 2; k++) for (let i = ci - 2; i <= ci + 2; i++) {
      if (i < 1 || j < 1 || k < 1 || i >= this.nx - 1 || j >= this.ny - 1 || k >= this.nz - 1) continue;
      const n = this.index(i, j, k);
      if (blocked[n]) continue;
      const d = Math.hypot(this.xOf(n) - p[0], this.yOf(n) - p[1], this.zOf(n) - p[2]);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** 飛行自由（高さ制限なし）で到達できる格子点を塗る */
  flood(start: number, blocked: Uint8Array = this.blocked): Uint8Array {
    const seen = new Uint8Array(this.size), queue = new Int32Array(this.size);
    let head = 0, tail = 0;
    if (start < 0) return seen;
    seen[start] = 1; queue[tail++] = start;
    while (head < tail) {
      const n = queue[head++];
      if (this.isEdge(n)) continue;
      for (const s of this.steps) {
        const m = n + s.d;
        if (!seen[m] && !blocked[m]) { seen[m] = 1; queue[tail++] = m; }
      }
    }
    return seen;
  }

  /**
   * A*。goal を満たす格子点までの最短路（格子点の列）。
   * hint は下界に使う目標点、allow は通行許可の追加条件。
   */
  shortest(start: number, goal: (n: number) => boolean, opt: { blocked?: Uint8Array; allow?: (n: number) => boolean; hint?: Vec3Tuple } = {}): { length: number; nodes: number[] } | null {
    if (start < 0) return null;
    const blocked = opt.blocked ?? this.blocked, allow = opt.allow;
    const dist = new Float32Array(this.size).fill(Infinity), from = new Int32Array(this.size).fill(-1);
    const heap = new MinHeap();
    const hint = opt.hint;
    const est = (n: number): number => (hint ? Math.hypot(this.xOf(n) - hint[0], this.yOf(n) - hint[1], this.zOf(n) - hint[2]) * 0.999 : 0);
    dist[start] = 0; heap.push(est(start), start);
    while (heap.size) {
      const f = heap.topKey(), n = heap.pop();
      const g = dist[n];
      if (f > g + est(n) + 1e-3) continue;
      if (goal(n)) {
        const nodes: number[] = [];
        for (let k = n; k >= 0; k = from[k]) nodes.push(k);
        return { length: g, nodes: nodes.reverse() };
      }
      if (this.isEdge(n)) continue;
      for (const s of this.steps) {
        const m = n + s.d;
        if (blocked[m] || (allow && !allow(m))) continue;
        const nd = g + s.len;
        if (nd < dist[m] - 1e-4) { dist[m] = nd; from[m] = n; heap.push(nd + est(m), m); }
      }
    }
    return null;
  }

  /** 足元から maxDrop 以内にある支持面の高さ（各格子点、無ければ NaN）。必要になった点だけ計算する */
  supportAt(n: number, maxDrop = this.h): number {
    const g = this.world.groundBelow(this.xOf(n), this.yOf(n), this.zOf(n), this.body.radius, maxDrop);
    return g === null ? NaN : g;
  }
}

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size(): number { return this.keys.length; }
  topKey(): number { return this.keys[0]; }
  push(key: number, val: number): void {
    const { keys, vals } = this;
    let i = keys.length;
    keys.push(key); vals.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p]; vals[i] = vals[p]; i = p;
    }
    keys[i] = key; vals[i] = val;
  }
  pop(): number {
    const { keys, vals } = this;
    const out = vals[0], key = keys.pop()!, val = vals.pop()!;
    const n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c]; vals[i] = vals[c]; i = c;
      }
      keys[i] = key; vals[i] = val;
    }
    return out;
  }
}

/** ステージ形状から衝突世界を作る。barriers は現在の位置（閉=そのまま、開=上へ退避）で追加する */
export function worldOf(solids: readonly SolidDef[], barriers: readonly { min: Vec3Tuple; max: Vec3Tuple; lift: number; sector: string; closed: boolean }[]): CollisionWorld {
  const w = new CollisionWorld(solids);
  for (const b of barriers) {
    const dy = b.closed ? 0 : b.lift;
    w.add({ shape: 'box', min: [b.min[0], b.min[1] + dy, b.min[2]], max: [b.max[0], b.max[1] + dy, b.max[2]], look: 'barrier', sector: b.sector });
  }
  return w;
}

/** 折れ線の全長 */
export function polylineLength(p: readonly Vec3Tuple[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
  return l;
}

/** 移動体が a→b を直線で通れるか（0.25m 刻みの厳密判定） */
export function segmentFree(world: CollisionWorld, body: Body, a: Vec3Tuple, b: Vec3Tuple): boolean {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.ceil(l / 0.25));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!world.bodyFree(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, body.radius - 0.02, body.height - 0.02)) return false;
  }
  return true;
}

/** 格子経路を連続空間で引き締め、直線で通れる区間をつないだ折れ線にする */
export function pullTight(world: CollisionWorld, body: Body, path: readonly Vec3Tuple[]): Vec3Tuple[] {
  let p: Vec3Tuple[] = [path[0]];
  // 見通せる最も遠い点まで一気につなぐ
  for (let i = 0; i < path.length - 1;) {
    let j = Math.min(path.length - 1, i + 200);
    while (j > i + 1 && !segmentFree(world, body, path[i], path[j])) j -= j - i > 24 ? 4 : 1;
    p.push(path[j]); i = j;
  }
  // 各頂点を両隣の中点へ寄せ、形状に触れる直前で止める操作を収束まで繰り返す
  for (let round = 0; round < 60; round++) {
    const before = polylineLength(p);
    p = p.filter((v, i) => i === 0 || i === p.length - 1 || !segmentFree(world, body, p[i - 1], p[i + 1]) || v === p[p.length - 1]);
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1];
      const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L2 = dx * dx + dy * dy + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((b[0] - a[0]) * dx + (b[1] - a[1]) * dy + (b[2] - a[2]) * dz) / L2));
      const m: Vec3Tuple = [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
      for (let s = 1; s > 0.01; s *= 0.5) {
        const q: Vec3Tuple = [b[0] + (m[0] - b[0]) * s, b[1] + (m[1] - b[1]) * s, b[2] + (m[2] - b[2]) * s];
        if (segmentFree(world, body, a, q) && segmentFree(world, body, q, c)) { p[i] = q; break; }
      }
    }
    // 頂点を分割して、角に沿って曲がれるようにする
    if (round % 6 === 5 && round < 40) {
      const q: Vec3Tuple[] = [p[0]];
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (l > 6) q.push([a[0] + (b[0] - a[0]) * 0.5, a[1] + (b[1] - a[1]) * 0.5, a[2] + (b[2] - a[2]) * 0.5]);
        q.push(b);
      }
      p = q;
    } else if (before - polylineLength(p) < 0.02 && round > 42) break;
  }
  return p;
}
