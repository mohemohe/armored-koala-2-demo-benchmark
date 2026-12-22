/**
 * 機体・格納庫設備で共用する塗装材質。
 * 1つのシェーダーで塗装・素地金属・発光・デカール・剥げ・汚れを頂点属性から切り替え、部品ごとのドローコールを1に抑える。
 */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { RenderContext } from '../context';
import type { Paint } from './kit';

// ───────── 塗装色 ─────────

const p = (hex: number, metal: number, rough: number, wear = 1, emit = 0): Paint => ({ hex, metal, rough, wear, emit });
export const PAINT = {
  /** 主装甲: 灰白 */
  light: p(0xa7b3bb, 0, 0.4),
  /** 主装甲: 青みがかった灰 */
  mid: p(0x536674, 0, 0.44),
  /** 二次装甲: 濃い青灰 */
  dark: p(0x37434d, 0, 0.48),
  /** 耳の内側・胸・顎の淡色 */
  cream: p(0xe0d8c6, 0, 0.5, 0.7),
  teal: p(0x2fb8a0, 0, 0.4),
  tealDark: p(0x17695f, 0, 0.45),
  orange: p(0xff8a2b, 0, 0.42),
  /** 骨格 */
  frame: p(0x444c53, 0.65, 0.55, 0.6),
  gun: p(0x3a4046, 0.85, 0.4, 0.6),
  steel: p(0x9aa1a6, 1, 0.3, 0.4),
  chrome: p(0xc9d0d4, 1, 0.14, 0.1),
  brass: p(0xb58a45, 1, 0.34, 0.4),
  /** 焼けたノズル */
  burnt: p(0x5d5148, 1, 0.42, 0.5),
  rubber: p(0x15181b, 0, 0.78, 0),
  /** 鼻の黒い光沢材 */
  gloss: p(0x07090b, 0, 0.1, 0),
  glowTeal: p(0x14e0ba, 0, 0.3, 0, 1),
  glowAmber: p(0xff8a1c, 0, 0.3, 0, 0.8),
  glowRed: p(0xff3b20, 0, 0.3, 0, 0.6),
  glowHeat: p(0xff6a1e, 0, 0.6, 0, 0.25),
} as const;

/** デカールアトラス（4x4）のセル番号 */
export const DECAL = {
  id: 0, two: 1, leaf: 2, hazard: 3, caution: 4, step: 5, hatch: 6, stripe: 7,
  marks: 8, serial: 9, slots: 10, ring: 11, service: 12, warn: 13, chevron: 14, name: 15,
} as const;

// ───────── 手続きテクスチャ ─────────

const N = 1024;

/** 周期 px×py の値ノイズを dst へ加算（継ぎ目なし） */
function addNoise(dst: Float32Array, n: number, px: number, py: number, amp: number, rng: Rng): void {
  const lat = new Float32Array(px * py);
  for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
  const xi = new Int32Array(n), xj = new Int32Array(n), xf = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    const u = (x / n) * px, i = Math.floor(u), f = u - i;
    xi[x] = i % px; xj[x] = (i + 1) % px; xf[x] = f * f * (3 - 2 * f);
  }
  // 格子の行ごとに横方向を先に補間し、各画素では上下2行を混ぜるだけにする
  const across = (row: number, out: Float32Array): void => {
    const r = (row % py) * px;
    for (let x = 0; x < n; x++) { const a = lat[r + xi[x]]; out[x] = amp * (a + (lat[r + xj[x]] - a) * xf[x]); }
  };
  let top = new Float32Array(n), low = new Float32Array(n), at = -1;
  for (let y = 0, o = 0; y < n; y++) {
    const w = (y / n) * py, j = Math.floor(w), f0 = w - j, f = f0 * f0 * (3 - 2 * f0);
    if (j !== at) {
      if (j === at + 1 && at >= 0) { const t = top; top = low; low = t; } else across(j, top);
      across(j + 1, low);
      at = j;
    }
    for (let x = 0; x < n; x++, o++) dst[o] += top[x] + (low[x] - top[x]) * f;
  }
}
/** ヒストグラムを平坦化して 0..1 の一様分布にする（閾値＝面積率になる） */
function equalize(a: Float32Array): Float32Array {
  const n = a.length, B = 4096, hist = new Int32Array(B + 1);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const x = a[i]; if (x < lo) lo = x; if (x > hi) hi = x; }
  const s = (B - 1) / (hi - lo);
  // 分布は7点おきの標本で足りる
  let count = 0;
  for (let i = 0; i < n; i += 7) { hist[(((a[i] - lo) * s) | 0) + 1]++; count++; }
  const cdf = new Float32Array(B + 1);
  for (let i = 1; i <= B; i++) { hist[i] += hist[i - 1]; cdf[i] = hist[i] / count; }
  for (let i = 0; i < n; i++) a[i] = cdf[((a[i] - lo) * s) | 0];
  return a;
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
};

/** 引っかき傷（継ぎ目なし）を描いて輝度を返す */
function scratches(rng: Rng): Uint8ClampedArray {
  const [, g] = canvas(N, N);
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let i = 0; i < 150; i++) {
    const x = rng.next() * N, y = rng.next() * N, a = rng.next() < 0.6 ? rng.range(-0.5, 0.5) : rng.range(0, Math.PI);
    const l = rng.range(12, 150) * rng.next(), dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    g.strokeStyle = `rgba(255,255,255,${rng.range(0.15, 0.8)})`;
    g.lineWidth = rng.range(0.6, 2);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath(); g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + dx / 2 + dy * 0.06, y + oy + dy / 2 - dx * 0.06, x + ox + dx, y + oy + dy);
      g.stroke();
    }
  }
  return g.getImageData(0, 0, N, N).data;
}

export interface MechTextures { wear: THREE.Texture; normal: THREE.Texture; decal: THREE.Texture }

function buildTextures(aniso: number): MechTextures {
  const rng = new Rng(0xa2b0a1a);
  const chip = new Float32Array(N * N), grime = new Float32Array(N * N), grain = new Float32Array(N * N);
  for (const [f, a] of [[13, 0.55], [37, 0.8], [83, 0.8], [181, 0.6], [331, 0.35]]) addNoise(chip, N, f, f, a, rng);
  // 縦に流れた汚れ × 雲状の汚れ
  addNoise(grime, N, 60, 3, 0.8, rng); addNoise(grime, N, 150, 5, 0.45, rng); addNoise(grime, N, 5, 5, 1.1, rng); addNoise(grime, N, 23, 19, 0.6, rng);
  addNoise(grain, N, 256, 256, 0.5, rng); addNoise(grain, N, 512, 512, 0.5, rng); addNoise(grain, N, 19, 19, 0.4, rng);
  equalize(chip); equalize(grime); equalize(grain);
  const scr = scratches(rng);
  const data = new Uint8Array(N * N * 4), nrm = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = chip[i] * 255; data[i * 4 + 1] = grime[i] * 255; data[i * 4 + 2] = scr[i * 4]; data[i * 4 + 3] = grain[i] * 255;
  }
  // 塗膜のうねり＋傷の凹み＋鋳肌を高さとして法線化
  const h = grain;
  for (let i = 0; i < N * N; i++) h[i] = h[i] * 0.22 - (scr[i * 4] / 255) * 0.7 - (chip[i] > 0.93 ? 0.7 : 0);
  for (let y = 0; y < N; y++) {
    const r0 = ((y - 1) & (N - 1)) * N, r1 = y * N, r2 = ((y + 1) & (N - 1)) * N;
    for (let x = 0; x < N; x++) {
      const dx = h[r1 + ((x - 1) & (N - 1))] - h[r1 + ((x + 1) & (N - 1))], dy = h[r0 + x] - h[r2 + x], l = 127 / Math.sqrt(dx * dx + dy * dy + 1), o = (r1 + x) * 4;
      nrm[o] = dx * l + 128; nrm[o + 1] = dy * l + 128; nrm[o + 2] = l + 128; nrm[o + 3] = 255;
    }
  }
  const finish = <T extends THREE.Texture>(t: T): T => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  const decal = finish(new THREE.CanvasTexture(drawDecals()));
  decal.colorSpace = THREE.SRGBColorSpace;
  decal.premultiplyAlpha = true;
  return { wear: finish(new THREE.DataTexture(data, N, N)), normal: finish(new THREE.DataTexture(nrm, N, N)), decal };
}

/** 角張ったステンシル書体（自作）。座標は 0..1 */
const GLYPH: Record<string, number[][]> = {
  A: [[0, 1, 0, 0.22, 0.22, 0, 0.78, 0, 1, 0.22, 1, 1], [0.12, 0.62, 0.88, 0.62]],
  K: [[0, 0, 0, 1], [1, 0, 0.22, 0.5, 1, 1]],
  '0': [[0, 0.2, 0.2, 0, 0.8, 0, 1, 0.2, 1, 0.8, 0.8, 1, 0.2, 1, 0, 0.8, 0, 0.2]],
  '2': [[0, 0.2, 0.2, 0, 0.8, 0, 1, 0.2, 1, 0.42, 0, 0.82, 0, 1, 1, 1]],
  '-': [[0.05, 0.5, 0.95, 0.5]],
};
function stencil(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, lw: number): void {
  const n = text.length, gap = lw * 0.72, cw = (w - gap * (n - 1)) / n;
  g.lineWidth = lw; g.lineJoin = 'miter'; g.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const ox = x + i * (cw + gap) + lw / 2, iw = cw - lw, ih = h - lw;
    for (const s of GLYPH[text[i]] ?? []) {
      g.beginPath();
      for (let j = 0; j < s.length; j += 2) g.lineTo(ox + s[j] * iw, y + lw / 2 + s[j + 1] * ih);
      g.stroke();
    }
  }
  // 型紙のつなぎ
  g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x, y + h * 0.47 - lw * 0.1, w, lw * 0.2); g.restore();
}
function leafPath(g: CanvasRenderingContext2D, s: number): void {
  g.beginPath(); g.moveTo(0, -s / 2);
  g.bezierCurveTo(s * 0.3, -s * 0.2, s * 0.26, s * 0.26, 0, s / 2);
  g.bezierCurveTo(-s * 0.2, s * 0.24, -s * 0.24, -s * 0.16, 0, -s / 2);
}
/** 葉脈を抜いたユーカリの葉（自機の部隊章）。中心原点、長さ s */
function drawLeaf(g: CanvasRenderingContext2D, s: number): void {
  leafPath(g, s); g.fill();
  g.save(); g.globalCompositeOperation = 'destination-out'; g.lineWidth = s * 0.03; g.strokeStyle = '#000';
  g.beginPath(); g.moveTo(0, -s * 0.36); g.quadraticCurveTo(s * 0.05, 0, 0, s * 0.42); g.stroke();
  for (const q of [-0.16, 0, 0.16]) {
    g.beginPath(); g.moveTo(s * 0.02, s * (q + 0.1)); g.lineTo(s * 0.14, s * (q - 0.03));
    g.moveTo(s * 0.02, s * (q + 0.1)); g.lineTo(-s * 0.12, s * (q - 0.02)); g.stroke();
  }
  g.restore();
}

function drawDecals(): HTMLCanvasElement {
  const S = 256;
  const [c, g] = canvas(S * 4, S * 4);
  const WHITE = '#e8ecea', TEAL = '#2fb8a0', ORANGE = '#ff8a2b', INK = '#14191d';
  const cell = (i: number, fn: () => void): void => {
    g.save(); g.translate((i % 4) * S, Math.floor(i / 4) * S);
    g.beginPath(); g.rect(0, 0, S, S); g.clip();
    fn(); g.restore();
  };
  const small = (t: string, x: number, y: number, px: number, color: string, align: CanvasTextAlign = 'left'): void => {
    g.fillStyle = color; g.font = `700 ${px}px "Saira Condensed","Arial Narrow",Arial,sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y, align === 'center' ? 232 : 238);
  };
  // 横長の銘板。投影時の縦横比 2.7:1 を見込んで横に圧縮して描く
  cell(DECAL.id, () => { g.strokeStyle = INK; g.scale(1 / 2.7, 1); stencil(g, 'AK-02', 24, 22, 643, 212, 34); });
  cell(DECAL.two, () => { g.strokeStyle = INK; stencil(g, '02', 26, 26, 204, 204, 34); });
  cell(DECAL.leaf, () => {
    g.translate(S / 2, S / 2 + 6);
    g.fillStyle = TEAL;
    for (const [a, s] of [[-0.62, 150], [0.62, 150], [0, 190]]) {
      g.save(); g.translate(0, 74); g.rotate(a); g.translate(0, -s / 2);
      g.save(); g.globalCompositeOperation = 'destination-out'; g.scale(1.14, 1.06); leafPath(g, s); g.fill(); g.restore();
      drawLeaf(g, s); g.restore();
    }
    g.strokeStyle = WHITE; g.lineWidth = 7; g.beginPath(); g.arc(0, -8, 113, Math.PI * 0.62, Math.PI * 2.38); g.stroke();
  });
  cell(DECAL.hazard, () => {
    g.fillStyle = ORANGE; g.fillRect(4, 4, S - 8, S - 8); g.fillStyle = INK;
    for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 64, S); g.lineTo(i * 64 + 32, S); g.lineTo(i * 64 + 160, 0); g.lineTo(i * 64 + 128, 0); g.fill(); }
  });
  cell(DECAL.caution, () => {
    g.fillStyle = ORANGE; g.fillRect(8, 40, 240, 54); small('CAUTION', 128, 70, 48, INK, 'center');
    small('HIGH PRESSURE LINE', 10, 120, 27, INK); small('KEEP CLEAR 3.0 m', 10, 152, 27, INK); small('DO NOT PAINT', 10, 184, 27, INK);
  });
  cell(DECAL.step, () => {
    small('NO STEP', 128, 90, 60, WHITE, 'center'); g.fillStyle = WHITE;
    g.beginPath(); g.moveTo(128, 200); g.lineTo(88, 140); g.lineTo(168, 140); g.fill(); g.fillRect(20, 134, 216, 5);
  });
  cell(DECAL.hatch, () => {
    g.strokeStyle = 'rgba(8,11,14,.92)'; g.lineWidth = 6; const o = 24;
    g.beginPath(); g.moveTo(o + 26, o); g.lineTo(S - o, o); g.lineTo(S - o, S - o - 26); g.lineTo(S - o - 26, S - o); g.lineTo(o, S - o); g.lineTo(o, o + 26); g.closePath(); g.stroke();
    g.fillStyle = 'rgba(8,11,14,.9)';
    for (const [x, y] of [[52, 52], [S - 48, 48], [S - 52, S - 52], [48, S - 48]]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
    g.fillRect(96, 116, 64, 24);
  });
  cell(DECAL.stripe, () => { g.fillStyle = TEAL; g.fillRect(0, 40, S, 120); g.fillRect(0, 184, S, 26); });
  cell(DECAL.marks, () => {
    g.fillStyle = WHITE;
    for (let i = 0; i < 8; i++) { const x = 34 + (i % 4) * 62, y = 74 + Math.floor(i / 4) * 100; g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x + 20, y + 26); g.lineTo(x, y + 12); g.lineTo(x - 20, y + 26); g.fill(); }
  });
  cell(DECAL.serial, () => {
    small('UNIT AK-02  S/N 0908', 10, 52, 27, WHITE); small('MASS 38.4 t   EUC-HVY', 10, 86, 27, WHITE);
    g.fillStyle = WHITE; const r = new Rng(7); let x = 10; while (x < 236) { const w = 3 + Math.floor(r.next() * 8); g.fillRect(x, 118, w, 74); x += w + 3 + Math.floor(r.next() * 7); }
  });
  cell(DECAL.slots, () => { g.fillStyle = 'rgba(6,8,10,.95)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.roundRect(26, 26 + i * 43, 204, 22, 11); g.fill(); } });
  cell(DECAL.ring, () => { g.strokeStyle = TEAL; g.lineWidth = 20; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.stroke(); g.strokeStyle = WHITE; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 84, 0, 7); g.stroke(); });
  cell(DECAL.service, () => {
    g.strokeStyle = ORANGE; g.lineWidth = 8; g.strokeRect(10, 66, 236, 124);
    small('SERVICE', 128, 114, 56, ORANGE, 'center'); small('ACCESS 04', 128, 162, 28, ORANGE, 'center');
  });
  cell(DECAL.warn, () => {
    g.fillStyle = ORANGE; g.beginPath(); g.moveTo(128, 24); g.lineTo(236, 214); g.lineTo(20, 214); g.fill();
    g.fillStyle = INK; g.fillRect(118, 88, 20, 68); g.beginPath(); g.arc(128, 182, 12, 0, 7); g.fill();
  });
  cell(DECAL.chevron, () => { g.fillStyle = ORANGE; for (let i = 0; i < 3; i++) { const y = 14 + i * 68; g.beginPath(); g.moveTo(20, y); g.lineTo(128, y + 60); g.lineTo(236, y); g.lineTo(236, y + 34); g.lineTo(128, y + 94); g.lineTo(20, y + 34); g.fill(); } });
  cell(DECAL.name, () => { g.fillStyle = TEAL; g.fillRect(0, 92, S, 72); small('ARMORED KOALA', 128, 130, 40, '#0c1518', 'center'); });
  return c;
}
// 描画器ごとに一度だけ生成する
const cache = new WeakMap<THREE.WebGLRenderer, MechTextures>();
export function mechTextures(ctx: RenderContext): MechTextures {
  let t = cache.get(ctx.renderer);
  if (!t) cache.set(ctx.renderer, (t = buildTextures(ctx.quality.anisotropy)));
  return t;
}

// ───────── 塗装材質 ─────────

export interface ArmorUniforms {
  /** 発光部の倍率 */
  uGlow: { value: number };
  /** 輪郭に沿って乗る閃光（武器切り替え・被弾） */
  uFlash: { value: THREE.Color };
  /** 1 のとき、カメラに近すぎる部分を網点で消す（壁を背にして寄ったカメラが機体に埋もれるのを防ぐ） */
  uDissolve: { value: number };
}
export type ArmorMaterial = THREE.MeshStandardMaterial & { ak: ArmorUniforms };

const VERT_PARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aDecal;
varying vec4 vAkCol; varying vec4 vAkMat; varying vec4 vAkDec; varying vec2 vAkUv;
`;
const FRAG_PARS = /* glsl */`
uniform sampler2D uAkWear; uniform sampler2D uAkDecal; uniform float uGlow, uDissolve; uniform vec3 uFlash;
varying vec4 vAkCol; varying vec4 vAkMat; varying vec4 vAkDec; varying vec2 vAkUv;
float akMetal; float akRough;
vec3 akSurface() {
  vec3 base = vAkCol.rgb * vAkCol.rgb;
  float ao = vAkCol.a, paint = 1.0 - step(0.5, vAkMat.x);
  float edge = clamp(vAkMat.z * 2.0 - 1.0, 0.0, 1.0), cavity = clamp(1.0 - vAkMat.z * 2.0, 0.0, 1.0);
  float wear = vAkDec.w;
  vec4 a = texture2D(uAkWear, vAkUv * 0.8);
  vec4 b = texture2D(uAkWear, vAkUv * 0.21 + 0.37);
  akMetal = vAkMat.x; akRough = vAkMat.y;
  // デカール（剥げの下に入るので一緒に欠ける）
  vec2 inside = step(vec2(0.0), vAkDec.xy) * step(vAkDec.xy, vec2(1.0));
  float cell = floor(vAkDec.z + 0.5);
  vec2 duv = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + clamp(vAkDec.xy, 0.004, 0.996)) * 0.25;
  vec4 dc = textureGrad(uAkDecal, duv, dFdx(vAkDec.xy) * 0.25, dFdy(vAkDec.xy) * 0.25) * inside.x * inside.y;
  base = base * (1.0 - dc.a) + dc.rgb;
  // 塗装の色むら
  base *= mix(1.0, 0.84 + 0.3 * b.r, paint);
  // 剥げ: 面取り部に集中し、下塗り→金属の順に露出する
  float t = a.r + edge * 0.34 * wear + (smoothstep(0.55, 1.0, b.g) * 0.13 - 0.04) * wear;
  float primer = smoothstep(0.93, 0.985, t) * paint * step(0.05, wear);
  float bare = smoothstep(1.0, 1.05, t) * paint * step(0.05, wear);
  base = mix(base, base * 0.42 + vec3(0.012, 0.008, 0.005), primer);
  base = mix(base, vec3(0.36, 0.37, 0.38), bare);
  akMetal = mix(akMetal, 0.9, bare);
  akRough = mix(akRough, 0.36, bare);
  float scr = a.b * paint * wear * 0.42;
  base = mix(base, vec3(0.36), scr);
  // 素地金属: 稜線の擦れと薄い酸化
  float metalPart = (1.0 - paint) * step(0.05, wear);
  base *= 1.0 + edge * 0.7 * metalPart;
  base = mix(base, base * vec3(0.78, 0.55, 0.38), smoothstep(0.62, 0.95, b.g) * 0.32 * metalPart);
  // 汚れ: 奥まった所と縦筋
  float grime = smoothstep(0.5, 1.25, a.g * 0.42 + b.g * 0.36 + (1.0 - ao) * 0.85) * step(vAkMat.w, 0.01) * (wear * 0.7 + 0.3);
  base = mix(base, base * vec3(0.36, 0.33, 0.29) + vec3(0.004, 0.0035, 0.003), grime * 0.8);
  akRough = clamp(akRough + grime * 0.28 * step(0.05, wear) + (a.a - 0.5) * 0.14 * step(0.05, wear), 0.05, 1.0);
  base *= mix(1.0, 0.22, cavity * step(vAkMat.w, 0.01));
  return base * mix(1.0, ao, 0.45);
}
`;

/**
 * 塗装材質。ctx.patchMaterial（光ボリューム・霧）を先に適用し、その onBeforeCompile を呼び継ぐ。
 * patched=false は格納庫の設備用（工場の焼き込み光を受けない）。
 */
export function createArmorMaterial(ctx: RenderContext, patched = true): ArmorMaterial {
  const tex = mechTextures(ctx);
  let mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, normalMap: tex.normal, normalScale: new THREE.Vector2(0.35, 0.35) }) as ArmorMaterial;
  if (patched) mat = ctx.patchMaterial(mat);
  const uniforms: ArmorUniforms = { uGlow: { value: 5 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uDissolve: { value: 0 } };
  mat.ak = uniforms;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, uniforms, { uAkWear: { value: tex.wear }, uAkDecal: { value: tex.decal } });
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VERT_PARS}\nvoid main() {\n vAkCol = aCol; vAkMat = aMat; vAkDec = aDecal; vAkUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAG_PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uDissolve > 0.5 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= smoothstep(2.6, 5.0, length(vViewPosition))) discard;
        diffuseColor.rgb = akSurface();`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = akRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = akMetal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vAkCol.rgb * vAkCol.rgb * vAkMat.w * uGlow;
        totalEmissiveRadiance += uFlash * (0.12 + pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0));`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vAkCol.a;
        reflectedLight.indirectSpecular *= mix(vAkCol.a, 1.0, 0.15);
        reflectedLight.directSpecular *= smoothstep(0.0, 0.5, vAkCol.a);`);
    prev.call(mat, shader, renderer);
  };
  mat.customProgramCacheKey = () => `ak-armor|${prevKey.call(mat)}`;
  return mat;
}
