import * as THREE from 'three';
import { Rng } from '../../core/math';

/** 煙・火球用アトラスの分割数（列×行） */
export const PUFF_COLS = 4;
export const PUFF_ROWS = 2;
const CELL = 256;

/** 値ノイズの格子を1枚だけ作り、fBm の全オクターブで使い回す。 */
export class ValueNoise {
  private readonly grid = new Float32Array(256 * 256);
  constructor(rng: Rng) {
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = rng.next();
  }
  /** 格子周期 period（256 以下）で繰り返す値ノイズ 0..1 */
  at(x: number, y: number, period = 256): number {
    const xf = Math.floor(x), yf = Math.floor(y);
    const u = x - xf, v = y - yf;
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const g = this.grid;
    let x0 = xf & 255, y0 = yf & 255, x1 = (xf + 1) & 255, y1 = (yf + 1) & 255;
    if (period !== 256) {
      x0 = ((xf % period) + period) % period; y0 = ((yf % period) + period) % period;
      x1 = x0 + 1 === period ? 0 : x0 + 1; y1 = y0 + 1 === period ? 0 : y0 + 1;
    }
    const a = g[y0 * 256 + x0], b = g[y0 * 256 + x1], c = g[y1 * 256 + x0], d = g[y1 * 256 + x1];
    return a + (b - a) * su + (c - a + (a - b - c + d) * su) * sv;
  }
  fbm(x: number, y: number, octaves: number, period = 256): number {
    let s = 0, amp = 0.5, norm = 0, p = period;
    for (let i = 0; i < octaves; i++) {
      s += this.at(x, y, p) * amp;
      norm += amp;
      amp *= 0.5; x *= 2; y *= 2; p = Math.min(256, p * 2);
    }
    return s / norm;
  }
}

/**
 * 煙・火球の素材。多数の球を重ねた「もくもく」した立体を描き、
 * R=密度, G=盛り上がり（谷ほど小さい）, BA=面の向き(xy) を格納する。
 * 粒子側で侵食・発熱・陰影を計算するため、1枚で煙・炎・粉塵を兼ねる。
 */
export function createPuffAtlas(anisotropy: number): THREE.DataTexture {
  const rng = new Rng(0x5a17);
  const noise = new ValueNoise(rng);
  const W = CELL * PUFF_COLS, H = CELL * PUFF_ROWS;
  const data = new Uint8Array(W * H * 4);
  const height = new Float32Array(CELL * CELL);
  const dens = new Float32Array(CELL * CELL);
  // 輪郭の歪みは低周波なので 1/4 の格子で求めて補間する
  const WG = CELL / 4 + 1, warpX = new Float32Array(WG * WG), warpY = new Float32Array(WG * WG);

  for (let cell = 0; cell < PUFF_COLS * PUFF_ROWS; cell++) {
    const balls: { x: number; y: number; z: number; r: number }[] = [];
    for (let i = 0; i < 24; i++) {
      const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * 0.52;
      const r = rng.range(0.15, 0.36) * (1 - d * 0.55);
      balls.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, z: rng.range(-0.12, 0.14), r });
    }
    const ox = cell * 17.3, oy = cell * 9.1;
    for (let j = 0; j < WG; j++) for (let i = 0; i < WG; i++) {
      const x = (i * 4 + 0.5) / CELL * 2 - 1, y = (j * 4 + 0.5) / CELL * 2 - 1;
      warpX[j * WG + i] = (noise.fbm(ox + x * 3.2 + 40, oy + y * 3.2, 3) - 0.5) * 0.34;
      warpY[j * WG + i] = (noise.fbm(ox + x * 3.2, oy + y * 3.2 + 80, 3) - 0.5) * 0.34;
    }
    const warp = (a: Float32Array, i: number, j: number): number => {
      const o = (j >> 2) * WG + (i >> 2), u = (i & 3) / 4, v = (j & 3) / 4;
      return (a[o] * (1 - u) + a[o + 1] * u) * (1 - v) + (a[o + WG] * (1 - u) + a[o + WG + 1] * u) * v;
    };
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      // 輪郭をほつれさせる領域歪み
      const x = (i + 0.5) / CELL * 2 - 1 + warp(warpX, i, j), y = (j + 0.5) / CELL * 2 - 1 + warp(warpY, i, j);
      let top = -0.4, thick = 0;
      for (let n = 0; n < balls.length; n++) {
        const b = balls[n], dx = x - b.x, dy = y - b.y, q = b.r * b.r - dx * dx - dy * dy;
        if (q <= 0) continue;
        const h = Math.sqrt(q);
        thick += h;
        if (b.z + h > top) top = b.z + h;
      }
      const fine = noise.fbm(ox + x * 11, oy + y * 11, 4);
      const rim = 1 - THREE.MathUtils.smoothstep(Math.hypot((i + 0.5) / CELL * 2 - 1, (j + 0.5) / CELL * 2 - 1), 0.74, 0.98);
      height[j * CELL + i] = top + (fine - 0.5) * 0.16;
      dens[j * CELL + i] = (1 - Math.exp(-thick * 2.6)) * rim * (0.72 + fine * 0.5);
    }
    const cx = (cell % PUFF_COLS) * CELL, cy = Math.floor(cell / PUFF_COLS) * CELL;
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const l = Math.max(0, i - 2), r = Math.min(CELL - 1, i + 2), u = Math.max(0, j - 2), b = Math.min(CELL - 1, j + 2);
      const nx = (height[j * CELL + l] - height[j * CELL + r]) * CELL * 0.11, ny = (height[u * CELL + i] - height[b * CELL + i]) * CELL * 0.11;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const o = ((cy + j) * W + cx + i) * 4;
      data[o] = Math.min(255, dens[j * CELL + i] * 255);
      data[o + 1] = THREE.MathUtils.clamp((height[j * CELL + i] + 0.35) / 0.85, 0, 1) * 255;
      data[o + 2] = (nx * il * 0.5 + 0.5) * 255;
      data[o + 3] = (ny * il * 0.5 + 0.5) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
