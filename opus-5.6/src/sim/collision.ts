import type { SolidDef, SolidLook, V3 } from '../core/types';

/**
 * ステージの衝突世界。描画と同じ SolidDef（直方体・縦円柱・斜路）だけから構築し、
 * 移動・視線・弾体・カメラ・監査ツールの全てがこの形状を共有する。
 */
export interface Solid {
  index: number;
  shape: 0 | 1 | 2; // box | cyl | ramp
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  /** cyl */
  cx: number; cz: number; r: number;
  /** ramp: 上昇方向の軸と符号 */
  axis: 0 | 1; sign: 1 | -1;
  look: SolidLook | 'barrier' | 'turret';
  sector: string;
  /** 移動だけを妨げ、視線と弾は別途判定する動的物体（固定砲台の台座） */
  moveOnly: boolean;
  enabled: boolean;
}

export interface RayHit { t: number; nx: number; ny: number; nz: number; solid: Solid }

export interface MoveResult {
  x: number; y: number; z: number;
  grounded: boolean;
  hitCeiling: boolean;
  /** 水平接触の法線（最大4本） */
  walls: { x: number; z: number }[];
}

const CELL = 12;
const EPS = 1e-4;

export class CollisionWorld {
  readonly solids: Solid[] = [];
  private grid = new Map<number, Solid[]>();
  private stamp: Uint32Array = new Uint32Array(0);
  private stampId = 0;
  minX = Infinity; minY = Infinity; minZ = Infinity;
  maxX = -Infinity; maxY = -Infinity; maxZ = -Infinity;

  constructor(defs: readonly SolidDef[] = []) {
    for (const d of defs) this.add(d);
  }

  add(d: Pick<SolidDef, 'shape' | 'min' | 'max' | 'rampDir' | 'sector'> & { look: Solid['look'] }, opts: { moveOnly?: boolean; reserveMaxY?: number } = {}): Solid {
    const s: Solid = {
      index: this.solids.length,
      shape: d.shape === 'box' ? 0 : d.shape === 'cyl' ? 1 : 2,
      minX: d.min[0], minY: d.min[1], minZ: d.min[2], maxX: d.max[0], maxY: d.max[1], maxZ: d.max[2],
      cx: (d.min[0] + d.max[0]) / 2, cz: (d.min[2] + d.max[2]) / 2, r: (d.max[0] - d.min[0]) / 2,
      axis: d.rampDir === '+z' || d.rampDir === '-z' ? 1 : 0,
      sign: d.rampDir === '-x' || d.rampDir === '-z' ? -1 : 1,
      look: d.look, sector: d.sector, moveOnly: !!opts.moveOnly, enabled: true,
    };
    this.solids.push(s);
    const x0 = Math.floor(s.minX / CELL), x1 = Math.floor(s.maxX / CELL);
    const z0 = Math.floor(s.minZ / CELL), z1 = Math.floor(s.maxZ / CELL);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const key = this.key(i, k);
      let c = this.grid.get(key);
      if (!c) this.grid.set(key, (c = []));
      c.push(s);
    }
    this.minX = Math.min(this.minX, s.minX); this.maxX = Math.max(this.maxX, s.maxX);
    this.minY = Math.min(this.minY, s.minY); this.maxY = Math.max(this.maxY, s.maxY);
    this.minZ = Math.min(this.minZ, s.minZ); this.maxZ = Math.max(this.maxZ, s.maxZ);
    if (this.stamp.length < this.solids.length) {
      const n = new Uint32Array(Math.max(64, this.solids.length * 2));
      n.set(this.stamp); this.stamp = n;
    }
    return s;
  }

  private key(i: number, k: number): number { return (i + 4096) * 8192 + (k + 4096); }

  private nextStamp(): number {
    this.stampId++;
    if (this.stampId >= 0xffffffff) { this.stamp.fill(0); this.stampId = 1; }
    return this.stampId;
  }

  /** 斜路の点 (x,z)（範囲外は端へ丸める）での上面高さ */
  static rampHeight(s: Solid, x: number, z: number): number {
    const lo = s.axis === 0 ? s.minX : s.minZ, hi = s.axis === 0 ? s.maxX : s.maxZ;
    let u = ((s.axis === 0 ? x : z) - lo) / (hi - lo);
    if (s.sign < 0) u = 1 - u;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    return s.minY + u * (s.maxY - s.minY);
  }

  /** 範囲内の固体を列挙 */
  query(minX: number, minZ: number, maxX: number, maxZ: number, fn: (s: Solid) => void): void {
    const id = this.nextStamp();
    const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const c = this.grid.get(this.key(i, k));
      if (!c) continue;
      for (const s of c) {
        if (this.stamp[s.index] === id) continue;
        this.stamp[s.index] = id;
        if (s.enabled) fn(s);
      }
    }
  }

  /**
   * レイ判定。dir は単位ベクトル。inflate を与えると形状を膨らませる（カメラ用）。
   * 始点が固体内部なら t=0 で命中とする（壁に埋まった銃口からは撃ち抜けない）。
   */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, inflate = 0): RayHit | null {
    const id = this.nextStamp();
    const best: RayHit = { t: maxT, nx: 0, ny: 0, nz: 0, solid: null as unknown as Solid };
    let ix = Math.floor(ox / CELL), iz = Math.floor(oz / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const invX = Math.abs(dx) > 1e-12 ? 1 / dx : Infinity, invZ = Math.abs(dz) > 1e-12 ? 1 / dz : Infinity;
    let tx = invX === Infinity ? Infinity : ((ix + (dx > 0 ? 1 : 0)) * CELL - ox) * invX;
    let tz = invZ === Infinity ? Infinity : ((iz + (dz > 0 ? 1 : 0)) * CELL - oz) * invZ;
    const ddx = invX === Infinity ? Infinity : Math.abs(CELL * invX), ddz = invZ === Infinity ? Infinity : Math.abs(CELL * invZ);
    let tCell = 0;
    for (;;) {
      if (inflate > 0) {
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.rayCell(ix + a, iz + b, id, ox, oy, oz, dx, dy, dz, inflate, best);
      } else this.rayCell(ix, iz, id, ox, oy, oz, dx, dy, dz, 0, best);
      if (tx < tz) { tCell = tx; tx += ddx; ix += sx; } else { tCell = tz; tz += ddz; iz += sz; }
      if (tCell > best.t || tCell === Infinity) break;
    }
    return best.solid ? best : null;
  }

  private rayCell(i: number, k: number, id: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, inf: number, best: RayHit): void {
    const c = this.grid.get(this.key(i, k));
    if (!c) return;
    for (const s of c) {
      if (this.stamp[s.index] === id) continue;
      this.stamp[s.index] = id;
      if (!s.enabled || s.moveOnly) continue;
      raySolid(s, ox, oy, oz, dx, dy, dz, inf, best);
    }
  }

  /** 線分 a→b の最初の衝突（t は 0..1） */
  segment(a: V3, b: V3): RayHit | null {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) return null;
    const h = this.raycast(a.x, a.y, a.z, dx / l, dy / l, dz / l, l);
    if (h) h.t /= l;
    return h;
  }

  /** a から b への直線がステージ遮蔽物に遮られていないか */
  clear(a: V3, b: V3): boolean { return this.segment(a, b) === null; }

  /**
   * 縦円柱（底面が平らな移動体）を delta だけ動かし、床・壁・天井で止める。
   * 0.25m 以下に刻んで押し戻すため、高速移動でも壁を抜けない。
   * vel を渡すと接触面へ向かう成分だけを除去する（反発・再付与なし）。
   */
  moveBody(
    pos: V3, radius: number, halfHeight: number, delta: V3, vel: V3 | null, stepHeight: number,
    ignoreMoveOnly = false,
  ): MoveResult {
    const res: MoveResult = { x: pos.x, y: pos.y, z: pos.z, grounded: false, hitCeiling: false, walls: [] };
    let dx = delta.x, dy = delta.y, dz = delta.z;
    const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const n = Math.max(1, Math.ceil(L / 0.25));
    dx /= n; dy /= n; dz /= n;
    const support = radius * 0.8;
    const cand: Solid[] = [];
    const pad = radius + Math.abs(delta.x) + Math.abs(delta.z) + 0.5;
    this.query(pos.x - pad, pos.z - pad, pos.x + pad, pos.z + pad, (s) => { if (!(ignoreMoveOnly && s.moveOnly)) cand.push(s); });

    for (let i = 0; i < n; i++) {
      res.x += dx; res.y += dy; res.z += dz;
      for (let iter = 0; iter < 8; iter++) {
        const feet = res.y - halfHeight, head = res.y + halfHeight;
        // 斜路上では、斜路の頂上につながる床の縁を障害物として扱わない
        let rampTop = -Infinity;
        for (const s of cand) {
          if (s.shape !== 2 || res.x < s.minX || res.x > s.maxX || res.z < s.minZ || res.z > s.maxZ) continue;
          const h = CollisionWorld.rampHeight(s, res.x, res.z);
          if (Math.abs(h - feet) < 0.6) rampTop = Math.max(rampTop, s.maxY + 0.05);
        }
        let bestPen = EPS, bn = 0, bx = 0, bz = 0; // bn: 1=上 -1=下 2=水平
        for (const s of cand) {
          // 水平距離
          let hx: number, hz: number, d: number, inside = false;
          if (s.shape === 1) {
            hx = res.x - s.cx; hz = res.z - s.cz;
            const l = Math.hypot(hx, hz);
            d = l - s.r;
            if (d >= radius) continue;
            if (l > 1e-9) { hx /= l; hz /= l; } else { hx = 1; hz = 0; }
            inside = d <= 0;
          } else {
            const qx = res.x < s.minX ? s.minX : res.x > s.maxX ? s.maxX : res.x;
            const qz = res.z < s.minZ ? s.minZ : res.z > s.maxZ ? s.maxZ : res.z;
            hx = res.x - qx; hz = res.z - qz;
            d = Math.hypot(hx, hz);
            if (d >= radius) continue;
            if (d > 1e-9) { hx /= d; hz /= d; } else inside = true;
          }
          const top = s.shape === 2 ? CollisionWorld.rampHeight(s, res.x, res.z) : s.maxY;
          const up = top - feet, down = head - s.minY;
          if (up <= EPS || down <= EPS) continue;
          if (rampTop > -Infinity && !inside && s.shape !== 2 && top <= rampTop && up < 1.6) continue;
          // 上面へ乗る / 天井に当たる / 水平に押し出す。
          // 越えられる段差と頭上の縁は、外周（支持半径の外）だけが重なっても壁として扱わない。
          // ここで水平に押し出すと、低い段差に永久に乗れず、床や天井の継ぎ目で速度を失う
          if (up <= stepHeight && (up < 0.05 || this.headroom(cand, res.x, res.z, support, head, up))) {
            if ((inside || d < support) && up > bestPen) { bestPen = up; bn = 1; }
            continue;
          }
          if (down <= 0.5 && dy > 0) {
            if ((inside || d < support) && down > bestPen) { bestPen = down; bn = -1; }
            continue;
          }
          let pen: number, px = hx, pz = hz;
          if (inside && s.shape !== 1) {
            const l = res.x - s.minX, r = s.maxX - res.x, b = res.z - s.minZ, f = s.maxZ - res.z;
            const m = Math.min(l, r, b, f);
            // 深く埋まった場合は最も近い面（上下を含む）へ戻す
            if (up < m + radius && up < down) { if (up > bestPen) { bestPen = up; bn = 1; } continue; }
            if (down < m + radius) { if (down > bestPen) { bestPen = down; bn = -1; } continue; }
            pen = m + radius; px = m === l ? -1 : m === r ? 1 : 0; pz = px !== 0 ? 0 : m === b ? -1 : 1;
          } else pen = radius - d;
          if (pen > bestPen) { bestPen = pen; bn = 2; bx = px; bz = pz; }
        }
        if (bn === 0) break;
        if (bn === 1) {
          res.y += bestPen; res.grounded = true;
          if (dy < 0) dy = 0;
          if (vel && vel.y < 0) vel.y = 0;
        } else if (bn === -1) {
          res.y -= bestPen; res.hitCeiling = true;
          if (dy > 0) dy = 0;
          if (vel && vel.y > 0) vel.y = 0;
        } else {
          res.x += bx * bestPen; res.z += bz * bestPen;
          const dn = dx * bx + dz * bz;
          if (dn < 0) { dx -= dn * bx; dz -= dn * bz; }
          if (vel) {
            const vn = vel.x * bx + vel.z * bz;
            if (vn < 0) { vel.x -= vn * bx; vel.z -= vn * bz; }
          }
          if (res.walls.length < 4) res.walls.push({ x: bx, z: bz });
        }
      }
    }
    return res;
  }

  /** 段差へ up だけ上がっても、頭が天井や梁に入らないか */
  private headroom(cand: readonly Solid[], x: number, z: number, r: number, head: number, up: number): boolean {
    for (const s of cand) {
      if (s.minY >= head + up || s.minY < head - 0.05) continue;
      const qx = x < s.minX ? s.minX : x > s.maxX ? s.maxX : x, qz = z < s.minZ ? s.minZ : z > s.maxZ ? s.maxZ : z;
      if (s.shape === 1 ? Math.hypot(x - s.cx, z - s.cz) - s.r < r : Math.hypot(x - qx, z - qz) < r) return false;
    }
    return true;
  }

  /**
   * 足元直下 maxDrop 以内の支持面の高さ（なければ null）。
   * 斜路の上にいるときは中心直下の斜路を優先する。
   */
  groundBelow(x: number, feet: number, z: number, radius: number, maxDrop: number, ignoreMoveOnly = false): number | null {
    const support = radius * 0.8;
    let best = -Infinity, ramp = -Infinity, rampTop = -Infinity;
    const list: number[] = [];
    this.query(x - radius, z - radius, x + radius, z + radius, (s) => {
      if (ignoreMoveOnly && s.moveOnly) return;
      let d: number;
      if (s.shape === 1) d = Math.hypot(x - s.cx, z - s.cz) - s.r;
      else {
        const qx = x < s.minX ? s.minX : x > s.maxX ? s.maxX : x, qz = z < s.minZ ? s.minZ : z > s.maxZ ? s.maxZ : z;
        d = Math.hypot(x - qx, z - qz);
      }
      if (d >= support) return;
      const top = s.shape === 2 ? CollisionWorld.rampHeight(s, x, z) : s.maxY;
      if (top > feet + 0.05 || top < feet - maxDrop) return;
      if (s.shape === 2 && d <= 0) { if (top > ramp) { ramp = top; rampTop = s.maxY + 0.05; } } else if (d <= 0) best = Math.max(best, top);
      else list.push(top);
    });
    if (ramp > -Infinity) {
      // 斜路脇の床の縁（頂上の床）には引っ掛けない
      for (const t of list) if (t > rampTop && t > best) best = t;
      return Math.max(best, ramp);
    }
    for (const t of list) if (t > best) best = t;
    return best > -Infinity ? best : null;
  }

  /** 縦円柱がこの位置で固体と重ならないか（足元 feet） */
  bodyFree(x: number, feet: number, z: number, radius: number, height: number): boolean {
    let free = true;
    this.query(x - radius, z - radius, x + radius, z + radius, (s) => {
      if (!free) return;
      let d: number;
      if (s.shape === 1) d = Math.hypot(x - s.cx, z - s.cz) - s.r;
      else {
        const qx = x < s.minX ? s.minX : x > s.maxX ? s.maxX : x, qz = z < s.minZ ? s.minZ : z > s.maxZ ? s.maxZ : z;
        d = Math.hypot(x - qx, z - qz);
      }
      if (d >= radius) return;
      const top = s.shape === 2 ? CollisionWorld.rampHeight(s, x, z) : s.maxY;
      if (top > feet + EPS && s.minY < feet + height - EPS) free = false;
    });
    return free;
  }
}

function raySolid(s: Solid, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, inf: number, best: RayHit): void {
  const minX = s.minX - inf, maxX = s.maxX + inf, minY = s.minY - inf, maxY = s.maxY + inf, minZ = s.minZ - inf, maxZ = s.maxZ + inf;
  let t0 = 0, t1 = best.t, nx = 0, ny = 0, nz = 0, entered = false;
  // Y スラブ
  if (Math.abs(dy) < 1e-12) { if (oy <= minY || oy >= maxY) return; } else {
    const inv = 1 / dy; let a = (minY - oy) * inv, b = (maxY - oy) * inv, n = -1;
    if (a > b) { const c = a; a = b; b = c; n = 1; }
    if (a > t0) { t0 = a; nx = 0; ny = n; nz = 0; entered = true; }
    if (b < t1) t1 = b;
    if (t0 >= t1) return;
  }
  if (s.shape === 1) {
    const R = s.r + inf, fx = ox - s.cx, fz = oz - s.cz;
    const A = dx * dx + dz * dz, B = fx * dx + fz * dz, C = fx * fx + fz * fz - R * R;
    if (A < 1e-14) { if (C >= 0) return; } else {
      const D = B * B - A * C;
      if (D <= 0) return;
      const q = Math.sqrt(D), a = (-B - q) / A, b = (-B + q) / A;
      if (a > t0) { t0 = a; nx = (fx + dx * a) / R; ny = 0; nz = (fz + dz * a) / R; entered = true; }
      if (b < t1) t1 = b;
      if (t0 >= t1) return;
    }
  } else {
    if (Math.abs(dx) < 1e-12) { if (ox <= minX || ox >= maxX) return; } else {
      const inv = 1 / dx; let a = (minX - ox) * inv, b = (maxX - ox) * inv, n = -1;
      if (a > b) { const c = a; a = b; b = c; n = 1; }
      if (a > t0) { t0 = a; nx = n; ny = 0; nz = 0; entered = true; }
      if (b < t1) t1 = b;
      if (t0 >= t1) return;
    }
    if (Math.abs(dz) < 1e-12) { if (oz <= minZ || oz >= maxZ) return; } else {
      const inv = 1 / dz; let a = (minZ - oz) * inv, b = (maxZ - oz) * inv, n = -1;
      if (a > b) { const c = a; a = b; b = c; n = 1; }
      if (a > t0) { t0 = a; nx = 0; ny = 0; nz = n; entered = true; }
      if (b < t1) t1 = b;
      if (t0 >= t1) return;
    }
    if (s.shape === 2) {
      // 斜面: y - (minY + slope*(u - u0)) <= 0 が内部
      const run = s.axis === 0 ? s.maxX - s.minX : s.maxZ - s.minZ, rise = s.maxY - s.minY;
      const k = (rise / run) * s.sign;
      const u = s.axis === 0 ? ox : oz, du = s.axis === 0 ? dx : dz;
      const base = s.sign > 0 ? (s.axis === 0 ? s.minX : s.minZ) : (s.axis === 0 ? s.maxX : s.maxZ);
      const il = 1 / Math.hypot(k, 1);
      const f0 = (oy - s.minY - k * (u - base)) * il - inf, df = (dy - k * du) * il;
      if (Math.abs(df) < 1e-12) { if (f0 >= 0) return; } else {
        const t = -f0 / df;
        if (df < 0) { if (t > t0) { t0 = t; ny = il; nx = s.axis === 0 ? -k * il : 0; nz = s.axis === 1 ? -k * il : 0; entered = true; } }
        else if (t < t1) t1 = t;
        if (t0 >= t1) return;
      }
    }
  }
  if (t0 >= best.t) return;
  best.t = t0; best.solid = s;
  if (entered) { best.nx = nx; best.ny = ny; best.nz = nz; } else { best.nx = -dx; best.ny = -dy; best.nz = -dz; }
}

/**
 * 線分（始点 a、差分 d、いずれも対象中心基準の相対座標）と縦カプセル（中心原点）の最初の交差。
 * 戻り値は 0..1、交差しなければ -1。始点が内部なら 0。
 */
export function segmentCapsule(ax: number, ay: number, az: number, dx: number, dy: number, dz: number, r: number, h: number): number {
  // 始点が内部か
  const cy0 = ay < -h ? -h : ay > h ? h : ay;
  if (ax * ax + (ay - cy0) * (ay - cy0) + az * az <= r * r) return 0;
  let best = 2;
  // 側面（無限円柱を |y|<=h に制限）
  const A = dx * dx + dz * dz;
  if (h > 0 && A > 1e-14) {
    const B = ax * dx + az * dz, C = ax * ax + az * az - r * r, D = B * B - A * C;
    if (D >= 0) {
      const t = (-B - Math.sqrt(D)) / A;
      if (t >= 0 && t <= 1) { const y = ay + dy * t; if (y >= -h && y <= h) best = t; }
    }
  }
  // 両端の球
  const AA = A + dy * dy;
  if (AA > 1e-14) {
    for (let k = 0; k < 2; k++) {
      const oy = ay - (k === 0 ? h : -h);
      const B = ax * dx + oy * dy + az * dz, C = ax * ax + oy * oy + az * az - r * r, D = B * B - AA * C;
      if (D < 0) continue;
      const t = (-B - Math.sqrt(D)) / AA;
      if (t >= 0 && t <= 1 && t < best) best = t;
      if (h === 0) break;
    }
  }
  return best <= 1 ? best : -1;
}
