import type { BarrierDef, EnemySpawnDef, V3 } from '../../core/types';
import type { CollisionWorld } from '../../sim/collision';

const CELL = 1.5;
const MAX_CELLS = 24000;
/** 足場の側面を伝って下ろせる高さ・上れる高さ */
const MAX_DROP = 26;
const MAX_RISE = 14;
/** 壁を伝わずに乗り越えられる段差。まずこの範囲で足元を探す */
const LOW_RISE = 2.6;
/** これ以下の段差は床沿いに這わせる */
const SMOOTH_STEP = 0.35;
/** 壁や柱に沿わない宙吊り1mあたりの費用。見通しのよい場所を縦断させない */
const HANGING_COST = 14;

const node = (x: number, y: number, z: number): V3 => ({ x, y, z });

/** 隔壁の脇（戸口の端、砲台に近い側）。ケーブルの終点 */
export function barrierTerminal(b: BarrierDef, from: V3): V3 {
  const alongX = b.max[0] - b.min[0] > b.max[2] - b.min[2];
  const side = (lo: number, hi: number, p: number): number => (Math.abs(p - lo) < Math.abs(p - hi) ? lo + 0.45 : hi - 0.45);
  const face = (lo: number, hi: number, p: number): number => (p < (lo + hi) / 2 ? lo - 0.7 : hi + 0.7);
  return alongX
    ? node(side(b.min[0], b.max[0], from.x), b.min[1], face(b.min[2], b.max[2], from.z))
    : node(face(b.min[0], b.max[0], from.x), b.min[1], side(b.min[2], b.max[2], from.z));
}

/** 制御盤（台座の背面）の足元。ケーブルの始点 */
export const cabinetFoot = (c: EnemySpawnDef): V3 => node(c.pos[0] + Math.sin(c.yaw) * 1.6, c.pos[1], c.pos[2] + Math.cos(c.yaw) * 1.6);

/**
 * 床の上と足場の側面を伝う配線経路を格子 A* で求める。
 * つながらない場合は、届いた中で最も終点に近い所で終わる。
 */
export function routeCable(world: CollisionWorld, from: V3, to: V3): V3[] {
  const pad = 24, x0 = Math.min(from.x, to.x) - pad, z0 = Math.min(from.z, to.z) - pad;
  const nx = Math.ceil((Math.abs(from.x - to.x) + pad * 2) / CELL), nz = Math.ceil((Math.abs(from.z - to.z) + pad * 2) / CELL), n = nx * nz;
  if (n > MAX_CELLS) return [];
  const cost = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), height = new Float32Array(n), done = new Uint8Array(n);
  const px = (i: number): number => x0 + (i % nx + 0.5) * CELL, pz = (i: number): number => z0 + (Math.floor(i / nx) + 0.5) * CELL;
  const remain = (i: number): number => Math.hypot(px(i) - to.x, height[i] - to.y, pz(i) - to.z);
  const heap = new MinHeap();
  const start = Math.floor((from.z - z0) / CELL) * nx + Math.floor((from.x - x0) / CELL);
  cost[start] = 0; height[start] = from.y; heap.push(remain(start), start);
  let best = start;
  for (let i = heap.pop(); i >= 0; i = heap.pop()) {
    if (done[i]) continue;
    done[i] = 1;
    if (remain(i) < remain(best)) best = i;
    if (remain(i) < CELL * 1.5) break;
    const ix = i % nx, iz = Math.floor(i / nx);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const jx = ix + dx, jz = iz + dz, j = jz * nx + jx;
      if ((!dx && !dz) || jx < 0 || jz < 0 || jx >= nx || jz >= nz || done[j]) continue;
      for (const rise of [LOW_RISE, MAX_RISE]) {
        const y = world.groundBelow(px(j), height[i] + rise, pz(j), 0.2, rise + MAX_DROP);
        if (y === null) continue;
        const step = Math.abs(y - height[i]);
        // 段差は格子の軸方向だけで越える（側面にまっすぐ沿わせるため）
        if (step > SMOOTH_STEP && dx && dz) continue;
        let c = cost[i] + Math.hypot(dx, dz) * CELL + step * 1.2 + (step > SMOOTH_STEP ? 3 : 0);
        if (c >= cost[j]) continue;
        if (step > SMOOTH_STEP) c += hanging(world, (px(i) + px(j)) / 2, (pz(i) + pz(j)) / 2, Math.min(y, height[i]), Math.max(y, height[i])) * HANGING_COST;
        if (c >= cost[j] || !world.bodyFree(px(j), y + 0.02, pz(j), 0.3, 0.4)) continue;
        // 上りは、手前の柱状の空間が上端まで空いている所だけ
        if (y - height[i] > SMOOTH_STEP && !world.bodyFree(px(i), height[i] + 0.02, pz(i), 0.2, y - height[i] + 0.4)) continue;
        cost[j] = c; height[j] = y; prev[j] = i;
        heap.push(c + remain(j), j);
      }
    }
  }
  const cells: V3[] = [];
  for (let i = best; i !== -1; i = prev[i]) cells.push(node(px(i), height[i], pz(i)));
  cells.reverse();
  cells[0] = from;
  if (Math.hypot(cells[cells.length - 1].x - to.x, cells[cells.length - 1].y - to.y, cells[cells.length - 1].z - to.z) < CELL * 2) cells.push(to);

  // 見通せる区間をまっすぐ引き直し、段差には側面を伝う縦の区間を挟む
  const out: V3[] = [cells[0]];
  for (let i = 0; i < cells.length - 1;) {
    let j = Math.min(cells.length - 1, i + 40);
    while (j > i + 1 && !walkable(world, cells[i], cells[j])) j--;
    const a = cells[i], b = cells[j];
    if (Math.abs(a.y - b.y) > SMOOTH_STEP && !walkable(world, a, b)) out.push(...ledge(world, a, b));
    out.push(b);
    i = j;
  }
  return out;
}

/** (x,z) の縦の区間 y0..y1 のうち、reach 以内に壁や柱がない長さ */
export function hanging(world: CollisionWorld, x: number, z: number, y0: number, y1: number, reach = CELL * 0.8): number {
  const n = Math.ceil(y1 - y0), l = (y1 - y0) / n;
  let free = 0;
  for (let i = 0; i < n; i++) if (world.bodyFree(x, y0 + i * l + 0.05, z, reach, l * 0.8)) free += l;
  return free;
}

/** a→b を床沿いに直線で這わせられるか */
function walkable(world: CollisionWorld, a: V3, b: V3): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
  let y = a.y;
  for (let i = 1; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n, g = world.groundBelow(x, y + SMOOTH_STEP, z, 0.12, SMOOTH_STEP * 2);
    if (g === null || !world.bodyFree(x, g + 0.02, z, 0.2, 0.4)) return false;
    y = g;
  }
  return Math.abs(y - b.y) < 0.1;
}

/** 段差の縁を探し、縁の外側を上下する2点を返す */
function ledge(world: CollisionWorld, a: V3, b: V3): V3[] {
  const top = Math.max(a.y, b.y), down = a.y > b.y;
  let lo = 0, hi = 1; // lo: a 側の高さ, hi: b 側の高さ
  for (let k = 0; k < 9; k++) {
    const m = (lo + hi) / 2, g = world.groundBelow(a.x + (b.x - a.x) * m, top + 0.1, a.z + (b.z - a.z) * m, 0.01, MAX_DROP + MAX_RISE);
    if (g !== null && Math.abs(g - a.y) < Math.abs(g - b.y)) lo = m; else hi = m;
  }
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = (lo + hi) / 2 + (down ? 0.02 : -0.02) / l;
  const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
  return [node(x, a.y, z), node(x, b.y, z)];
}

class MinHeap {
  private readonly key: number[] = [];
  private readonly val: number[] = [];

  push(k: number, v: number): void {
    let c = this.key.length;
    this.key.push(k); this.val.push(v);
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (this.key[p] <= this.key[c]) break;
      this.swap(p, c); c = p;
    }
  }

  /** 空なら -1 */
  pop(): number {
    if (this.key.length === 0) return -1;
    const top = this.val[0], last = this.key.length - 1;
    this.swap(0, last); this.key.pop(); this.val.pop();
    for (let p = 0; ;) {
      let c = p * 2 + 1;
      if (c >= last) break;
      if (c + 1 < last && this.key[c + 1] < this.key[c]) c++;
      if (this.key[p] <= this.key[c]) break;
      this.swap(p, c); p = c;
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const k = this.key[a], v = this.val[a];
    this.key[a] = this.key[b]; this.val[a] = this.val[b]; this.key[b] = k; this.val[b] = v;
  }
}
