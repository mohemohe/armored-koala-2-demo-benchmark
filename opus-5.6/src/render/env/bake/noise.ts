/** タイル可能なノイズ場。1枚のテクスチャ内で使い回すため、鍵ごとにキャッシュする。 */

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export const hash2 = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

const GRAD_X = new Float32Array(16), GRAD_Y = new Float32Array(16);
for (let i = 0; i < 16; i++) { GRAD_X[i] = Math.cos((i / 16) * Math.PI * 2); GRAD_Y[i] = Math.sin((i / 16) * Math.PI * 2); }

export interface CellField { f1: Float32Array; edge: Float32Array; id: Float32Array }

export class NoiseBank {
  private readonly fields = new Map<string, Float32Array>();
  private readonly cells = new Map<string, CellField>();
  constructor(readonly size: number) {}

  /** 周期 fx×fy の勾配ノイズを octaves 段重ね、0..1（平均0.5）へ収めた場 */
  fbm(fx: number, fy: number, octaves: number, seed: number, gain = 0.5): Float32Array {
    const key = `${fx},${fy},${octaves},${seed},${gain}`;
    const cached = this.fields.get(key);
    if (cached) return cached;
    const S = this.size, out = new Float32Array(S * S);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++) {
      this.addOctave(out, fx << o, fy << o, seed + o * 17, amp);
      total += amp; amp *= gain;
    }
    const k = 0.95 / total;
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, 0.5 + out[i] * k));
    this.fields.set(key, out);
    return out;
  }

  private addOctave(out: Float32Array, px: number, py: number, seed: number, amp: number): void {
    const S = this.size;
    const ix = new Int32Array(S), fx = new Float32Array(S), wx = new Float32Array(S);
    for (let x = 0; x < S; x++) {
      const u = (x / S) * px, i = Math.floor(u), f = u - i;
      ix[x] = i; fx[x] = f; wx[x] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    const row0 = new Uint8Array(px + 1), row1 = new Uint8Array(px + 1);
    let last = -1;
    for (let y = 0; y < S; y++) {
      const v = (y / S) * py, j = Math.floor(v), fy = v - j, wy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      if (j !== last) {
        for (let i = 0; i <= px; i++) {
          row0[i] = hash2(i % px, j % py, seed) * 16;
          row1[i] = hash2(i % px, (j + 1) % py, seed) * 16;
        }
        last = j;
      }
      for (let x = 0; x < S; x++) {
        const i = ix[x], f = fx[x], w = wx[x];
        const a = row0[i], b = row0[i + 1], c = row1[i], d = row1[i + 1];
        const n0 = GRAD_X[a] * f + GRAD_Y[a] * fy, n1 = GRAD_X[b] * (f - 1) + GRAD_Y[b] * fy;
        const n2 = GRAD_X[c] * f + GRAD_Y[c] * (fy - 1), n3 = GRAD_X[d] * (f - 1) + GRAD_Y[d] * (fy - 1);
        const top = n0 + (n1 - n0) * w, bot = n2 + (n3 - n2) * w;
        out[y * S + x] += (top + (bot - top) * wy) * amp;
      }
    }
  }

  /** ボロノイ。f1=最近点距離, edge=境界までの近さ, id=セル乱数（剥離片・ひび・結晶に使用） */
  cell(freq: number, seed: number): CellField {
    const key = `${freq},${seed}`;
    const cached = this.cells.get(key);
    if (cached) return cached;
    const S = this.size, f1 = new Float32Array(S * S), edge = new Float32Array(S * S), id = new Float32Array(S * S);
    const jx = new Float32Array(freq * freq), jy = new Float32Array(freq * freq);
    for (let j = 0; j < freq; j++) for (let i = 0; i < freq; i++) {
      jx[j * freq + i] = hash2(i, j, seed); jy[j * freq + i] = hash2(i, j, seed + 91);
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / S) * freq, v = (y / S) * freq, ci = Math.floor(u), cj = Math.floor(v);
      let d1 = 9, d2 = 9, who = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const k = ((cj + b + freq) % freq) * freq + ((ci + a + freq) % freq);
        const dx = ci + a + jx[k] - u, dy = cj + b + jy[k] - v, d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) { d2 = d1; d1 = d; who = k; } else if (d < d2) d2 = d;
      }
      const p = y * S + x;
      f1[p] = d1; edge[p] = d2 - d1; id[p] = hash2(who, 7, seed + 5);
    }
    const out = { f1, edge, id };
    this.cells.set(key, out);
    return out;
  }
}
