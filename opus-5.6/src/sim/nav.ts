import type { SectorDef, V3 } from '../core/types';
import { CollisionWorld, type Solid } from './collision';
import { ENEMY } from '../config/params';

const CELL = 2;
/** 隣接セルへ歩ける段差（斜路勾配0.4の対角移動まで） */
const MAX_RISE = 1.2;
const DIRS: readonly [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];

/**
 * 警備ロボット用の歩行グラフ。衝突形状の上面を2m格子で標本化して生成する。
 * 隔壁の下のセルは、隔壁が開くまで通行不可として扱う。
 */
export class NavGraph {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly z: number[] = [];
  /** 節点ごとに8方向の隣接節点（なければ -1） */
  readonly links: Int32Array;
  /** 通行を塞ぐ隔壁の番号（なければ -1） */
  readonly gate: Int16Array;
  readonly gateOpen: boolean[];
  private cells = new Map<number, number[]>();
  private g: Float64Array;
  private came: Int32Array;
  private mark: Uint32Array;
  private closed: Uint32Array;
  private markId = 0;
  /** 周囲8方向すべてへ歩ける節点（升目のどこにいても設備に触れない） */
  private readonly roomy: Uint8Array;
  private heap: number[] = [];
  private heapF: number[] = [];

  constructor(private readonly world: CollisionWorld, sectors: readonly SectorDef[], gates: readonly { min: readonly number[]; max: readonly number[] }[]) {
    const R = ENEMY.guard.radius + 0.1, H = ENEMY.guard.height;
    const seen = new Set<number>();
    for (const s of sectors) for (const b of s.bounds) {
      for (let i = Math.floor(b.min[0] / CELL); i <= Math.floor(b.max[0] / CELL); i++) {
        for (let k = Math.floor(b.min[2] / CELL); k <= Math.floor(b.max[2] / CELL); k++) {
          const key = this.key(i, k);
          if (seen.has(key)) continue;
          seen.add(key);
          this.sample(world, sectors, i, k, R, H);
        }
      }
    }
    const n = this.x.length;
    this.links = new Int32Array(n * 8).fill(-1);
    this.gate = new Int16Array(n).fill(-1);
    this.gateOpen = gates.map(() => false);
    this.g = new Float64Array(n); this.came = new Int32Array(n); this.mark = new Uint32Array(n); this.closed = new Uint32Array(n);
    for (let a = 0; a < n; a++) {
      const i = Math.floor(this.x[a] / CELL), k = Math.floor(this.z[a] / CELL);
      for (let d = 0; d < 8; d++) {
        const c = this.cells.get(this.key(i + DIRS[d][0], k + DIRS[d][1]));
        if (!c) continue;
        // 同じ升目に複数の床があれば、高さが最も近い床へつなぐ
        let best = -1, bd = d < 4 ? 0.9 : MAX_RISE;
        for (const b of c) { const dy = Math.abs(this.y[b] - this.y[a]); if (dy <= bd) { bd = dy; best = b; } }
        // 高さが変わる区間（斜路・段差）は、実際の移動処理で渡れることを確かめてからつなぐ
        if (best >= 0 && (bd < 0.02 || this.walks(a, best))) this.links[a * 8 + d] = best;
      }
      for (let q = 0; q < gates.length; q++) {
        const b = gates[q];
        if (this.x[a] > b.min[0] - R && this.x[a] < b.max[0] + R && this.z[a] > b.min[2] - R && this.z[a] < b.max[2] + R
          && this.y[a] < b.max[1] && this.y[a] + H > b.min[1]) this.gate[a] = q;
      }
    }
    // 対角移動は両隣が歩ける場合だけ許す（角を擦らない）
    for (let a = 0; a < n; a++) for (let d = 4; d < 8; d++) {
      const p = d - 4, q = (d - 3) % 4;
      if (this.links[a * 8 + p] < 0 || this.links[a * 8 + q] < 0) this.links[a * 8 + d] = -1;
    }
    this.roomy = new Uint8Array(n);
    for (let a = 0; a < n; a++) {
      let k = 0;
      for (let d = 0; d < 8; d++) if (this.links[a * 8 + d] >= 0 && Math.abs(this.y[this.links[a * 8 + d]] - this.y[a]) < 0.02) k++;
      this.roomy[a] = k === 8 ? 1 : 0;
    }
  }

  /** 節点 a から b まで、警備ロボットの実際の移動処理で歩き切れるか */
  private walks(a: number, b: number): boolean {
    const G = ENEMY.guard, half = G.height / 2, step = 0.2, pos = { x: this.x[a], y: this.y[a] + half, z: this.z[a] };
    const l = Math.hypot(this.x[b] - pos.x, this.z[b] - pos.z), dx = ((this.x[b] - pos.x) / l) * step, dz = ((this.z[b] - pos.z) / l) * step;
    for (let i = Math.round(l / step); i > 0; i--) {
      const r = this.world.moveBody(pos, G.radius, half, { x: dx, y: 0, z: dz }, null, G.stepHeight, true);
      const g = this.world.groundBelow(r.x, r.y - half, r.z, G.radius, G.dropHeight, true);
      if (g === null) return false;
      pos.x = r.x; pos.y = g + half; pos.z = r.z;
    }
    return Math.hypot(pos.x - this.x[b], pos.z - this.z[b]) < 0.3 && Math.abs(pos.y - half - this.y[b]) < 0.3;
  }

  get size(): number { return this.x.length; }
  private key(i: number, k: number): number { return (i + 8192) * 16384 + (k + 8192); }

  private sample(world: CollisionWorld, sectors: readonly SectorDef[], i: number, k: number, R: number, H: number): void {
    const cx = (i + 0.5) * CELL, cz = (k + 0.5) * CELL;
    const tops: number[] = [];
    world.query(cx, cz, cx, cz, (s: Solid) => {
      if (s.moveOnly || cx < s.minX || cx > s.maxX || cz < s.minZ || cz > s.maxZ) return;
      if (s.shape === 1 && Math.hypot(cx - s.cx, cz - s.cz) > s.r) return;
      const top = s.shape === 2 ? CollisionWorld.rampHeight(s, cx, cz) : s.maxY;
      if (!tops.some((t) => Math.abs(t - top) < 0.05)) tops.push(top);
    });
    tops.sort((a, b) => a - b);
    for (const top of tops) {
      // 薄い床板や敷物に覆われた下の面には立てない
      if (tops.some((o) => o > top + 0.05 && o <= top + 0.6)) continue;
      if (!sectors.some((s) => s.bounds.some((b) => cx >= b.min[0] && cx <= b.max[0] && cz >= b.min[2] && cz <= b.max[2] && top >= b.min[1] - 0.1 && top <= b.max[1] - 2))) continue;
      if (!world.bodyFree(cx, top + 0.6, cz, R, H - 0.6)) continue;
      // 縁から落ちないよう四隅の支持を確認する
      let ok = true;
      for (let c = 0; c < 4 && ok; c++) {
        const g = world.groundBelow(cx + (c & 1 ? 0.95 : -0.95), top + 0.75, cz + (c & 2 ? 0.95 : -0.95), 0.1, 1.5, true);
        ok = g !== null;
      }
      if (!ok) continue;
      const id = this.x.length;
      this.x.push(cx); this.y.push(top); this.z.push(cz);
      const key = this.key(i, k);
      const list = this.cells.get(key);
      if (list) list.push(id); else this.cells.set(key, [id]);
    }
  }

  private open(n: number): boolean { return this.gate[n] < 0 || this.gateOpen[this.gate[n]]; }

  /** 足元位置を含むセルの節点（高さ差 maxDy 以内）。通行できなければ -1 */
  at(x: number, feet: number, z: number, maxDy = 1.3): number {
    const c = this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return -1;
    let best = -1, bd = maxDy;
    for (const n of c) { const d = Math.abs(this.y[n] - feet); if (d <= bd && this.open(n)) { bd = d; best = n; } }
    return best;
  }

  /** 近傍（半径 r セル）で最も近い節点。床より上空の目標は下の床を優先する */
  nearest(x: number, feet: number, z: number, r = 4): number {
    const i = Math.floor(x / CELL), k = Math.floor(z / CELL);
    let best = -1, bd = Infinity;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const c = this.cells.get(this.key(i + a, k + b));
      if (!c) continue;
      for (const n of c) {
        if (!this.open(n)) continue;
        const dy = feet - this.y[n];
        const d = Math.hypot(this.x[n] - x, this.z[n] - z) + (dy >= -0.5 ? dy * 0.6 : -dy * 2.5);
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }

  /** 半径 maxCost 以内の経路距離で到達できる節点を列挙（通路でつながる味方の判定に使用） */
  flood(start: number, maxCost: number, visit: (node: number, cost: number) => void): void {
    if (start < 0) return;
    const id = this.begin();
    this.g[start] = 0; this.mark[start] = id;
    this.push(start, 0);
    while (this.heap.length) {
      const n = this.pop();
      if (this.closed[n] === id) continue;
      this.closed[n] = id;
      visit(n, this.g[n]);
      this.expand(n, id, maxCost, null);
    }
  }

  /**
   * A*。目標へ到達できなければ、探索した中で目標に最も近い節点までの経路を返す。
   * 戻り値は始点を除く節点列（空なら移動不要/不可）。
   */
  path(start: number, goal: number, maxNodes = 5000): number[] {
    if (start < 0 || goal < 0 || start === goal) return [];
    const id = this.begin();
    const h = (n: number): number => {
      const dx = Math.abs(this.x[n] - this.x[goal]), dz = Math.abs(this.z[n] - this.z[goal]);
      return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz) + Math.abs(this.y[n] - this.y[goal]) * 0.5;
    };
    this.g[start] = 0; this.came[start] = -1; this.mark[start] = id;
    this.push(start, h(start));
    let best = start, bh = h(start), count = 0;
    while (this.heap.length && count < maxNodes) {
      const n = this.pop();
      if (this.closed[n] === id) continue;
      this.closed[n] = id; count++;
      const hn = h(n);
      if (hn < bh) { bh = hn; best = n; }
      if (n === goal) { best = n; break; }
      this.expand(n, id, Infinity, h);
    }
    const out: number[] = [];
    for (let n = best; n !== start && n >= 0; n = this.came[n]) out.push(n);
    out.reverse();
    return this.smooth(start, out);
  }

  /** 直線で歩ける区間を束ねる */
  private smooth(start: number, p: number[]): number[] {
    if (p.length < 3) return p;
    const out: number[] = [];
    let from = start, i = 0;
    while (i < p.length) {
      let j = i, step = 1;
      while (j + step < p.length && this.walkLine(from, p[j + step])) { j += step; step = Math.min(8, step * 2); }
      out.push(p[j]); from = p[j]; i = j + 1;
    }
    return out;
  }

  private walkLine(a: number, b: number): boolean {
    return this.lineWalkable(this.x[a], this.y[a], this.z[a], this.x[b], this.z[b]) !== null;
  }

  /**
   * (x,z) から目標まで床づたいに直進できれば終点の床の高さ、できなければ null。
   * 升目をまたぐたびに隣接関係を確かめ、設備の近くでは胴体が触れないことも調べる。
   */
  lineWalkable(x: number, feet: number, z: number, tx: number, tz: number): number | null {
    const G = ENEMY.guard, l = Math.hypot(tx - x, tz - z), n = Math.max(1, Math.ceil(l / 0.4));
    let cur = this.at(x, feet, z), y = cur < 0 ? feet : this.y[cur];
    for (let i = 1; i <= n; i++) {
      const px = x + ((tx - x) * i) / n, pz = z + ((tz - z) * i) / n;
      const c = this.at(px, y, pz, 1.0);
      if (c < 0) return null;
      if (c !== cur) {
        if (cur >= 0 && !this.linked(cur, c)) return null;
        cur = c; y = this.y[c];
      }
      if (!this.roomy[c] && !this.world.bodyFree(px, y + G.stepHeight + 0.3, pz, G.radius, G.height - G.stepHeight - 0.3)) return null;
    }
    return y;
  }

  private linked(a: number, b: number): boolean {
    for (let d = 0; d < 8; d++) if (this.links[a * 8 + d] === b) return true;
    return false;
  }

  private begin(): number { this.heap.length = 0; this.heapF.length = 0; return ++this.markId; }

  private expand(n: number, id: number, maxCost: number, h: ((n: number) => number) | null): void {
    const gn = this.g[n];
    for (let d = 0; d < 8; d++) {
      const m = this.links[n * 8 + d];
      if (m < 0 || this.closed[m] === id || !this.open(m)) continue;
      const c = gn + (d < 4 ? CELL : CELL * Math.SQRT2);
      if (c > maxCost || (this.mark[m] === id && c >= this.g[m])) continue;
      this.mark[m] = id; this.g[m] = c; this.came[m] = n;
      this.push(m, h ? c + h(m) : c);
    }
  }

  private push(n: number, f: number): void {
    const H = this.heap, F = this.heapF;
    let i = H.length;
    H.push(n); F.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      H[i] = H[p]; F[i] = F[p]; i = p;
    }
    H[i] = n; F[i] = f;
  }

  private pop(): number {
    const H = this.heap, F = this.heapF, top = H[0], n = H.pop()!, f = F.pop()!;
    const len = H.length;
    if (len > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && F[c + 1] < F[c]) c++;
        if (F[c] >= f) break;
        H[i] = H[c]; F[i] = F[c]; i = c;
      }
      H[i] = n; F[i] = f;
    }
    return top;
  }

  node(n: number): V3 { return { x: this.x[n], y: this.y[n], z: this.z[n] }; }
}
