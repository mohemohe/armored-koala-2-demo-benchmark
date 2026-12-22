/**
 * 焼き込み照明。ステージを細かいボクセルへ落とし、灯火ごとの遮蔽付き直接光・開放度・拡散間接光を
 * 3D格子へ計算する。結果は [放射照度 RGB9E5] と [主光方向(長さ=指向性) + 開放度] の2枚。
 */
import type { LightKind, RampDir, SolidShape } from '../../../core/types';

export interface VolumeSolid { shape: SolidShape; min: [number, number, number]; max: [number, number, number]; rampDir?: RampDir }
export interface VolumeLight { kind: LightKind; pos: [number, number, number]; r: number; g: number; b: number; range: number }
export interface VolumeScene {
  min: [number, number, number];
  /** 照明セルの辺長(m)。遮蔽ボクセルはこの半分 */
  cell: number;
  dims: [number, number, number];
  solids: VolumeSolid[];
  lights: VolumeLight[];
  ambient: [number, number, number];
  /** 人の目に触れ得る範囲。ここから外れたセルは計算しない */
  rooms: { min: [number, number, number]; max: [number, number, number] }[];
}
export interface SlabResult { z0: number; z1: number; rgb: Float32Array; dir: Float32Array; open: Uint8Array }
export interface VolumeResult {
  irradiance: Uint32Array;
  direction: Uint8Array;
  /** 露出順応用の粗い輝度格子（2セル単位） */
  coarse: Float32Array;
  coarseDims: [number, number, number];
}

export class VolumeBaker {
  private readonly fx: number; private readonly fy: number; private readonly fz: number;
  private readonly h: number;
  private readonly occ: Uint8Array;
  /** セルごとの、計算が要るか */
  private readonly used: Uint8Array;

  constructor(private readonly s: VolumeScene) {
    this.h = s.cell / 2;
    [this.fx, this.fy, this.fz] = [s.dims[0] * 2, s.dims[1] * 2, s.dims[2] * 2];
    this.occ = new Uint8Array(this.fx * this.fy * this.fz);
    for (const d of s.solids) this.fill(d);
    const [nx, ny, nz] = s.dims, used = (this.used = new Uint8Array(nx * ny * nz));
    for (const b of s.rooms) {
      const a = [0, 1, 2].map((k) => Math.max(0, Math.floor((b.min[k] - s.min[k] - ROOM_MARGIN) / s.cell))), e = [0, 1, 2].map((k) => Math.min(s.dims[k] - 1, Math.floor((b.max[k] - s.min[k] + ROOM_MARGIN) / s.cell)));
      for (let z = a[2]; z <= e[2]; z++) for (let y = a[1]; y <= e[1]; y++) used.fill(1, (z * ny + y) * nx + a[0], (z * ny + y) * nx + e[0] + 1);
    }
  }

  /** 固体をボクセル化。薄い板も最低1層は残す */
  private fill(d: VolumeSolid): void {
    const { h, fx, fy, fz, occ } = this, m = this.s.min;
    const lo = (k: 0 | 1 | 2): number => (d.min[k] - m[k]) / h, hi = (k: 0 | 1 | 2): number => (d.max[k] - m[k]) / h;
    const span = (k: 0 | 1 | 2, n: number): [number, number] => {
      let a = Math.floor(lo(k) + 0.6), b = Math.ceil(hi(k) - 0.6) - 1;
      if (b < a) a = b = Math.floor((lo(k) + hi(k)) / 2);
      return [Math.max(0, a), Math.min(n - 1, b)];
    };
    const [x0, x1] = span(0, fx), [y0, y1] = span(1, fy), [z0, z1] = span(2, fz);
    const cx = (lo(0) + hi(0)) / 2, cz = (lo(2) + hi(2)) / 2, r = (hi(0) - lo(0)) / 2;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      let top = y1;
      if (d.shape === 'cyl' && Math.hypot(x + 0.5 - cx, z + 0.5 - cz) > r) continue;
      if (d.shape === 'ramp') {
        const alongX = d.rampDir === '+x' || d.rampDir === '-x';
        let u = alongX ? (x + 0.5 - lo(0)) / (hi(0) - lo(0)) : (z + 0.5 - lo(2)) / (hi(2) - lo(2));
        if (d.rampDir === '-x' || d.rampDir === '-z') u = 1 - u;
        top = Math.min(y1, Math.floor(lo(1) + u * (hi(1) - lo(1)) - 0.5));
      }
      for (let y = y0; y <= top; y++) occ[(z * fy + y) * fx + x] = 1;
    }
  }

  /** ボクセル座標の線分が遮られないか */
  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const { fx, fy, fz, occ } = this;
    const x = Math.floor(ax), y = Math.floor(ay), z = Math.floor(az);
    const dx = bx - ax, dy = by - ay, dz = bz - az, ix = dx > 0 ? 1 : -1, iy = dy > 0 ? fx : -fx, iz = dz > 0 ? fx * fy : -fx * fy;
    // 通過する格子面の数だけ進めばよい。終点が格子の外なら手前で止める
    const ex = Math.max(0, Math.min(fx - 1, Math.floor(bx))), ey = Math.max(0, Math.min(fy - 1, Math.floor(by))), ez = Math.max(0, Math.min(fz - 1, Math.floor(bz)));
    const tx = dx !== 0 ? Math.abs(1 / dx) : 1e9, ty = dy !== 0 ? Math.abs(1 / dy) : 1e9, tz = dz !== 0 ? Math.abs(1 / dz) : 1e9;
    let nx = Math.abs(ex - x), ny = Math.abs(ey - y), nz = Math.abs(ez - z);
    let mx = nx ? (dx > 0 ? x + 1 - ax : ax - x) * tx : 1e9, my = ny ? (dy > 0 ? y + 1 - ay : ay - y) * ty : 1e9, mz = nz ? (dz > 0 ? z + 1 - az : az - z) * tz : 1e9;
    let i = (z * fy + y) * fx + x;
    for (let n = nx + ny + nz; n > 0; n--) {
      if (mx < my && mx < mz) { i += ix; mx = --nx ? mx + tx : 1e9; }
      else if (my < mz) { i += iy; my = --ny ? my + ty : 1e9; }
      else { i += iz; mz = --nz ? mz + tz : 1e9; }
      if (occ[i]) return false;
    }
    return true;
  }

  /** z0..z1 のセル層について直接光・主光方向・開放度を求める */
  slab(z0: number, z1: number): SlabResult {
    const { s, fx, fy, occ, used } = this, [nx, ny] = s.dims, n = nx * ny * (z1 - z0), base = nx * ny * z0;
    const rgb = new Float32Array(n * 3), dir = new Float32Array(n * 3), open = new Uint8Array(n);
    // 各セルの代表点（空いているボクセルの重心）。完全に埋まったセルは open=0
    const rep = new Float32Array(n * 3);
    for (let z = z0, i = 0; z < z1; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (!used[base + i]) continue;
      let sx = 0, sy = 0, sz = 0, free = 0;
      for (let k = 0; k < 8; k++) {
        const vx = x * 2 + (k & 1), vy = y * 2 + ((k >> 1) & 1), vz = z * 2 + (k >> 2);
        if (!occ[(vz * fy + vy) * fx + vx]) { sx += vx + 0.5; sy += vy + 0.5; sz += vz + 0.5; free++; }
      }
      if (free === 0) continue;
      let px = sx / free, py = sy / free, pz = sz / free;
      if (occ[(Math.floor(pz) * fy + Math.floor(py)) * fx + Math.floor(px)]) {
        for (let k = 0; k < 8; k++) {
          const vx = x * 2 + (k & 1), vy = y * 2 + ((k >> 1) & 1), vz = z * 2 + (k >> 2);
          if (!occ[(vz * fy + vy) * fx + vx]) { px = vx + 0.5; py = vy + 0.5; pz = vz + 0.5; break; }
        }
      }
      rep[i * 3] = px; rep[i * 3 + 1] = py; rep[i * 3 + 2] = pz;
      open[i] = this.openness(px, py, pz);
    }
    for (const l of s.lights) this.addLight(l, z0, z1, rep, open, rgb, dir);
    // 主光方向は輝度で割って長さを指向性にする
    for (let i = 0; i < n; i++) {
      const k = 1 / Math.max(1e-5, lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]));
      dir[i * 3] *= k; dir[i * 3 + 1] *= k; dir[i * 3 + 2] *= k;
    }
    return { z0, z1, rgb, dir, open };
  }

  /** 14方向・4m以内の見通しから 1..255 の開放度 */
  private openness(px: number, py: number, pz: number): number {
    const reach = 4 / this.h;
    let sum = 0;
    for (const d of OPEN_DIRS) sum += this.march(px, py, pz, d[0], d[1], d[2], reach) / reach;
    return 1 + Math.round((sum / OPEN_DIRS.length) * 254);
  }

  private march(px: number, py: number, pz: number, dx: number, dy: number, dz: number, max: number): number {
    const { fx, fy, fz, occ } = this;
    for (let t = 0.8; t < max; t += 0.8) {
      const x = Math.floor(px + dx * t), y = Math.floor(py + dy * t), z = Math.floor(pz + dz * t);
      if (x < 0 || y < 0 || z < 0 || x >= fx || y >= fy || z >= fz) return max;
      if (occ[(z * fy + y) * fx + x]) return t;
    }
    return max;
  }

  private addLight(l: VolumeLight, z0: number, z1: number, rep: Float32Array, open: Uint8Array, rgb: Float32Array, dir: Float32Array): void {
    const { s, h } = this, [nx, ny] = s.dims, c = s.cell, R = l.range;
    const lx = l.pos[0] - s.min[0], ly = l.pos[1] - s.min[1], lz = l.pos[2] - s.min[2];
    const a = (p: number, n: number): [number, number] => [Math.max(0, Math.floor((p - R) / c)), Math.min(n - 1, Math.floor((p + R) / c))];
    const [x0, x1] = a(lx, nx), [y0, y1] = a(ly, ny);
    const cz0 = Math.max(z0, Math.floor((lz - R) / c)), cz1 = Math.min(z1 - 1, Math.floor((lz + R) / c));
    const taps = l.kind === 'sky' ? SKY_TAPS : l.kind === 'ceiling' || l.kind === 'work' ? LAMP_TAPS : POINT_TAPS;
    const brightness = lum(l.r, l.g, l.b);
    for (let z = cz0; z <= cz1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = ((z - z0) * ny + y) * nx + x;
      if (!open[i]) continue;
      const px = rep[i * 3], py = rep[i * 3 + 1], pz = rep[i * 3 + 2];
      const dx = lx - px * h, dy = ly - py * h, dz = lz - pz * h, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
      if (d >= R) continue;
      const q = d / R, w = (1 - q * q) * (1 - q * q), down = dy / d;
      let e = (w / (0.16 + 2.4 * q * q)) * emission(l.kind, down);
      if (e < 0.004) continue;
      // 灯具周辺の天井や壁に埋もれないよう、灯の手前で判定を打ち切る
      const stop = Math.max(0, 1 - 1.3 / d);
      if (stop > 0) {
        let vis = 0;
        for (const t of taps) {
          const tx = px + (dx + t[0]) / h * stop, ty = py + (dy + t[1]) / h * stop, tz = pz + (dz + t[2]) / h * stop;
          if (this.clear(px, py, pz, tx, ty, tz)) vis++;
        }
        e *= vis / taps.length;
      }
      if (e <= 0) continue;
      rgb[i * 3] += l.r * e; rgb[i * 3 + 1] += l.g * e; rgb[i * 3 + 2] += l.b * e;
      const k = (e * brightness) / d;
      dir[i * 3] += dx * k; dir[i * 3 + 1] += dy * k; dir[i * 3 + 2] += dz * k;
    }
  }

  /** 全層を統合し、間接光の拡散・埋没セルの補完・符号化を行う */
  finish(slabs: SlabResult[]): VolumeResult {
    const { s } = this, [nx, ny, nz] = s.dims, n = nx * ny * nz;
    const rgb = new Float32Array(n * 3), dir = new Float32Array(n * 3), open = new Uint8Array(n);
    for (const b of slabs) { const o = b.z0 * nx * ny; rgb.set(b.rgb, o * 3); dir.set(b.dir, o * 3); open.set(b.open, o); }
    const { field, dims } = this.diffuse(rgb, open);
    const [cx, cy, cz] = dims, coarse = new Float32Array(cx * cy * cz);
    for (let i = 0; i < coarse.length; i++) coarse[i] = lum(field[i * 3], field[i * 3 + 1], field[i * 3 + 2]);
    // 間接光（三線形補間）と一様光を足す
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      if (!open[i]) continue;
      const gx = Math.max(0, Math.min(cx - 1.001, x / 2 - 0.25)), gy = Math.max(0, Math.min(cy - 1.001, y / 2 - 0.25)), gz = Math.max(0, Math.min(cz - 1.001, z / 2 - 0.25));
      const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz), ux = gx - ix, uy = gy - iy, uz = gz - iz;
      let r = 0, g = 0, b = 0, wsum = 1e-6;
      for (let k = 0; k < 8; k++) {
        const j = ((Math.min(cz - 1, iz + (k >> 2)) * cy) + Math.min(cy - 1, iy + ((k >> 1) & 1))) * cx + Math.min(cx - 1, ix + (k & 1));
        if (field[j * 3] < 0) continue;
        const w = (k & 1 ? ux : 1 - ux) * (k & 2 ? uy : 1 - uy) * (k & 4 ? uz : 1 - uz) + 1e-4;
        r += field[j * 3] * w; g += field[j * 3 + 1] * w; b += field[j * 3 + 2] * w; wsum += w;
      }
      const ir = r / wsum + s.ambient[0], ig = g / wsum + s.ambient[1], ib = b / wsum + s.ambient[2];
      const ld = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]), li = lum(ir, ig, ib), t = 1 / (ld + li);
      rgb[i * 3] += ir; rgb[i * 3 + 1] += ig; rgb[i * 3 + 2] += ib;
      dir[i * 3] *= ld * t; dir[i * 3 + 1] = (dir[i * 3 + 1] * ld + 0.3 * li) * t; dir[i * 3 + 2] *= ld * t;
    }
    this.dilate(rgb, dir, open);
    const irradiance = new Uint32Array(n), direction = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      if (!open[i]) { direction[i * 4] = direction[i * 4 + 1] = direction[i * 4 + 2] = 128; continue; }
      irradiance[i] = rgb9e5(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
      for (let k = 0; k < 3; k++) direction[i * 4 + k] = Math.max(0, Math.min(255, Math.round((dir[i * 3 + k] * 0.5 + 0.5) * 255)));
      direction[i * 4 + 3] = open[i];
    }
    return { irradiance, direction, coarse, coarseDims: dims };
  }

  /** 粗い格子で、通り抜けられる面だけを介して光を拡散させる（色のにじみと回り込み） */
  private diffuse(rgb: Float32Array, open: Uint8Array): { field: Float32Array; dims: [number, number, number] } {
    const { s, fx, fy, fz, occ } = this, [nx, ny, nz] = s.dims;
    const cx = Math.ceil(nx / 2), cy = Math.ceil(ny / 2), cz = Math.ceil(nz / 2), n = cx * cy * cz;
    const inject = new Float32Array(n * 3), solid = new Uint8Array(n);
    for (let z = 0, i = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) {
      let w = 0;
      for (let k = 0; k < 8; k++) {
        const ax = x * 2 + (k & 1), ay = y * 2 + ((k >> 1) & 1), az = z * 2 + (k >> 2);
        if (ax >= nx || ay >= ny || az >= nz) continue;
        const j = (az * ny + ay) * nx + ax;
        if (!open[j]) continue;
        w++; for (let q = 0; q < 3; q++) inject[i * 3 + q] += Math.min(4, rgb[j * 3 + q]);
      }
      if (w === 0) solid[i] = 1; else for (let q = 0; q < 3; q++) inject[i * 3 + q] /= w;
    }
    // 隣接セル中心間の透過率（遮蔽ボクセル4本×4本の柱）
    const occAt = (x: number, y: number, z: number): number => (x >= fx || y >= fy || z >= fz ? 1 : occ[(z * fy + y) * fx + x]);
    const perm = new Float32Array(n * 3);
    for (let z = 0, i = 0; z < cz; z++) for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) {
      if (solid[i]) continue;
      for (let a = 0; a < 3; a++) {
        let pass = 0;
        for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) {
          let ok = 1;
          for (let t = 2; t < 6 && ok; t++) {
            const qx = x * 4 + (a === 0 ? t : u), qy = y * 4 + (a === 1 ? t : a === 0 ? u : v), qz = z * 4 + (a === 2 ? t : v);
            if (occAt(qx, qy, qz)) ok = 0;
          }
          pass += ok;
        }
        perm[i * 3 + a] = pass / 16;
      }
    }
    // 計算する格子だけを、隣接先の添字と透過率つきの一覧にしておく
    const list: number[] = [];
    for (let i = 0; i < n; i++) if (!solid[i]) list.push(i);
    const step = [1, cx, cx * cy], m = list.length, link = new Int32Array(m * 6), pass = new Float32Array(m * 6), rest = new Float32Array(m);
    list.forEach((i, k) => {
      const pos = [i % cx, Math.floor(i / cx) % cy, Math.floor(i / (cx * cy))], lim = [cx, cy, cz];
      let w = 0;
      for (let a = 0; a < 3; a++) {
        const up = pos[a] + 1 < lim[a] ? perm[i * 3 + a] : 0, dn = pos[a] > 0 ? perm[(i - step[a]) * 3 + a] : 0;
        link[k * 6 + a * 2] = (up > 0 ? i + step[a] : i) * 3; pass[k * 6 + a * 2] = up;
        link[k * 6 + a * 2 + 1] = (dn > 0 ? i - step[a] : i) * 3; pass[k * 6 + a * 2 + 1] = dn;
        w += up + dn;
      }
      rest[k] = (6 - w) * 0.72; // 塞がれた面は壁の反射として自セルの光を減衰して返す
    });
    let cur = new Float32Array(inject), next = new Float32Array(n * 3);
    for (let it = 0; it < 26; it++) {
      for (let k = 0; k < m; k++) {
        const o = list[k] * 3, e = k * 6, s0 = rest[k];
        let r = cur[o] * s0, g = cur[o + 1] * s0, b = cur[o + 2] * s0;
        for (let q = e; q < e + 6; q++) { const p = pass[q]; if (p > 0) { const j = link[q]; r += cur[j] * p; g += cur[j + 1] * p; b += cur[j + 2] * p; } }
        next[o] = 0.16 * inject[o] + 0.14 * r; next[o + 1] = 0.16 * inject[o + 1] + 0.14 * g; next[o + 2] = 0.16 * inject[o + 2] + 0.14 * b;
      }
      [cur, next] = [next, cur];
    }
    for (let i = 0; i < n; i++) if (solid[i]) cur[i * 3] = cur[i * 3 + 1] = cur[i * 3 + 2] = -1;
    return { field: cur, dims: [cx, cy, cz] };
  }

  /** 固体内部のセルを隣接セルの平均で埋め、壁際の補間で黒ずまないようにする */
  private dilate(rgb: Float32Array, dir: Float32Array, open: Uint8Array): void {
    const [nx, ny, nz] = this.s.dims, step = [1, -1, nx, -nx, nx * ny, -nx * ny];
    for (let pass = 0; pass < 2; pass++) {
      const filled: number[] = [];
      for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
        const i = (z * ny + y) * nx + x;
        if (open[i] || !(open[i + 1] | open[i - 1] | open[i + nx] | open[i - nx] | open[i + nx * ny] | open[i - nx * ny])) continue;
        let w = 0, o = 0; const a = [0, 0, 0, 0, 0, 0];
        for (const d of step) {
          const j = i + d;
          if (!open[j]) continue;
          w++; o += open[j];
          for (let q = 0; q < 3; q++) { a[q] += rgb[j * 3 + q]; a[q + 3] += dir[j * 3 + q]; }
        }
        if (!w) continue;
        for (let q = 0; q < 3; q++) { rgb[i * 3 + q] = a[q] / w; dir[i * 3 + q] = a[q + 3] / w; }
        filled.push(i, Math.max(1, Math.round((o / w) * 0.75)));
      }
      for (let k = 0; k < filled.length; k += 2) open[filled[k]] = filled[k + 1];
    }
  }
}

/** 壁の厚みと補間の分だけ、部屋の外側も計算する(m) */
const ROOM_MARGIN = 2.5;
const OPEN_DIRS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) OPEN_DIRS.push([x * 0.577, y * 0.577, z * 0.577]);
const POINT_TAPS = [[0, 0, 0]];
const LAMP_TAPS = [[0.7, 0, 0.7], [-0.7, 0, -0.7]];
const SKY_TAPS = [[2, 0, 1], [-2, 0, 1], [0, 0, -2], [0.4, 0, 0]];

/** 灯火の配光。down=1 で真下 */
function emission(kind: LightKind, down: number): number {
  switch (kind) {
    case 'ceiling': return down < -0.1 ? 0.06 : 0.1 + 0.9 * Math.pow(Math.max(0, down + 0.1) / 1.1, 0.8);
    case 'sky': return down <= 0 ? 0.03 : 0.05 + 1.1 * Math.pow(down, 1.6);
    default: return 1;
  }
}

const lum = (r: number, g: number, b: number): number => r * 0.3 + g * 0.59 + b * 0.11;

function rgb9e5(r: number, g: number, b: number): number {
  r = Math.min(65408, Math.max(0, r)); g = Math.min(65408, Math.max(0, g)); b = Math.min(65408, Math.max(0, b));
  const m = Math.max(r, g, b);
  if (m < 1e-6) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(m))) + 16, k = Math.pow(2, 24 - e);
  if (Math.round(m * k) >= 512) { e++; k /= 2; }
  return ((e << 27) | (Math.round(b * k) << 18) | (Math.round(g * k) << 9) | Math.round(r * k)) >>> 0;
}
