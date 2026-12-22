/** 標識・汚れ・矢印などの貼り込み絵を1枚の CanvasTexture へまとめる。 */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { BarrierDef, DecorDef } from '../../core/types';

export interface AtlasRect { u0: number; v0: number; u1: number; v1: number }
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
interface Cell { key: string; w: number; h: number; draw: Draw }

const SIZE = 2048, PAD = 6;
const JP = '"M PLUS 1p", "Noto Sans JP", "Hiragino Sans", sans-serif', EN = '"Saira Condensed", "Chakra Petch", "M PLUS 1p", sans-serif';
export const STAINS = 6, CRACKS = 6, POSTERS = 6;

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
export const signKey = (d: DecorDef): string => `sign:${d.variant ?? 0}:${d.color ?? 0}:${d.text ?? ''}:${aspect(d).toFixed(1)}`;
function aspect(d: DecorDef): number {
  const w = Math.max(d.max[0] - d.min[0], d.max[2] - d.min[2]), h = Math.max(0.1, d.max[1] - d.min[1]);
  return Math.min(6, Math.max(0.5, w / h));
}

/** 文字幅に合わせて縮小しながら1行描く */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, max: number, font: string, weight: number): void {
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
  g.fillText(text, x, y);
}

/** 掠れ: 絵の上から細かく削り取る */
function wear(g: CanvasRenderingContext2D, w: number, h: number, seed: number, amount: number): void {
  const r = new Rng(seed);
  g.save(); g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < (w * h * amount) / 900; i++) {
    g.globalAlpha = 0.25 + r.next() * 0.6;
    g.beginPath(); g.ellipse(r.next() * w, r.next() * h, 1 + r.next() * 5, 0.6 + r.next() * 2.2, r.next() * 3.14, 0, 6.283); g.fill();
  }
  g.restore();
}

function drawSign(d: DecorDef): Draw {
  const lines = (d.text ?? '').split('\n'), color = hex(d.color ?? 0xd9d2bd);
  if (d.variant === 1) { // 壁へ直接刷った区画番号
    return (g, w, h) => {
      g.fillStyle = color; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      fitText(g, lines[0] ?? '', w * 0.02, h * 0.68, h * 0.82, w * 0.96, EN, 600);
      if (lines[1]) { g.fillRect(w * 0.03, h * 0.75, w * 0.94, h * 0.018); fitText(g, lines[1], w * 0.03, h * 0.95, h * 0.17, w * 0.94, EN, 500); }
      wear(g, w, h, lines[0].length * 77 + 5, 1.1);
    };
  }
  return (g, w, h) => { // 内照式の案内板
    g.fillStyle = '#0c1618'; g.fillRect(0, 0, w, h);
    const m = h * 0.055; g.strokeStyle = color; g.lineWidth = Math.max(2, h * 0.022); g.strokeRect(m, m, w - m * 2, h - m * 2);
    g.textBaseline = 'middle'; g.fillStyle = color;
    const id = /^[A-Z]+\d*$/.test(lines[0]) && lines.length > 1;
    if (id) {
      const bw = Math.min(h * 0.95, w * 0.34); g.fillRect(m * 2, m * 2, bw, h - m * 4);
      g.fillStyle = '#0c1618'; g.textAlign = 'center'; fitText(g, lines[0], m * 2 + bw / 2, h * 0.53, h * 0.52, bw * 0.84, EN, 600);
      g.fillStyle = '#eef3ea'; g.textAlign = 'left';
      const rest = lines.slice(1), lh = (h - m * 4) / rest.length;
      rest.forEach((t, i) => fitText(g, t, m * 3.6 + bw, m * 2 + lh * (i + 0.53), Math.min(h * 0.44, lh * 0.72), w - bw - m * 6.4, JP, 700));
    } else {
      g.textAlign = 'center';
      const lh = (h - m * 3) / Math.max(1, lines.length);
      lines.forEach((t, i) => { g.fillStyle = i ? '#dfe6dd' : color; fitText(g, t, w / 2, m * 1.5 + lh * (i + 0.53), Math.min(h * 0.5, lh * (i ? 0.6 : 0.74)), w - m * 6, JP, 700); });
    }
  };
}

const drawArrow: Draw = (g, w, h) => { // 右向き
  g.fillStyle = '#ffffff'; g.beginPath();
  g.moveTo(w * 0.04, h * 0.36); g.lineTo(w * 0.56, h * 0.36); g.lineTo(w * 0.56, h * 0.08); g.lineTo(w * 0.97, h * 0.5); g.lineTo(w * 0.56, h * 0.92); g.lineTo(w * 0.56, h * 0.64); g.lineTo(w * 0.04, h * 0.64); g.closePath(); g.fill();
  wear(g, w, h, 31, 1.6);
};

/** 油染み・錆だれ・煤。輪郭の崩れた重ね塗り */
function drawStain(i: number): Draw {
  const tone = ['14,13,11', '62,34,16', '18,20,20', '52,40,24', '12,14,15', '74,42,20'][i];
  return (g, w, h) => {
    const r = new Rng(900 + i * 31), drip = i === 1 || i === 5;
    for (let k = 0; k < 90; k++) {
      const a = r.next() * 6.283, q = Math.sqrt(r.next()) * 0.3, x = w * (0.5 + Math.cos(a) * q), y = h * (0.5 + Math.sin(a) * q), s = w * (0.04 + r.next() * 0.13);
      const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, `rgba(${tone},${0.1 + r.next() * 0.16})`); gr.addColorStop(0.7, `rgba(${tone},0.06)`); gr.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
    }
    if (drip) for (let k = 0; k < 26; k++) {
      const x = w * (0.2 + r.next() * 0.6), y = h * (0.3 + r.next() * 0.2), l = h * (0.2 + r.next() * 0.3), gr = g.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, `rgba(${tone},${0.3 + r.next() * 0.3})`); gr.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = gr; g.fillRect(x, y, 1 + r.next() * 5, l);
    }
    for (let k = 0; k < 40; k++) { const a = r.next() * 6.283, q = 0.26 + r.next() * 0.2; g.fillStyle = `rgba(${tone},${0.2 + r.next() * 0.4})`; g.beginPath(); g.arc(w * (0.5 + Math.cos(a) * q), h * (0.5 + Math.sin(a) * q), 0.6 + r.next() * 2.4, 0, 6.283); g.fill(); }
  };
}

/** 枝分かれする亀裂と、剥落した縁 */
function drawCrack(i: number): Draw {
  return (g, w, h) => {
    const r = new Rng(1700 + i * 53); g.lineCap = 'round'; g.lineJoin = 'round';
    const branch = (x: number, y: number, a: number, len: number, wd: number): void => {
      let px = x, py = y;
      for (let k = 0; k < 14 && len > 0; k++) {
        a += r.range(-0.55, 0.55); const s = len / 14 * (0.7 + r.next()), nx = px + Math.cos(a) * s, ny = py + Math.sin(a) * s;
        if (nx < w * 0.04 || ny < h * 0.04 || nx > w * 0.96 || ny > h * 0.96) return;
        const lw = wd * (1 - k / 16);
        g.strokeStyle = 'rgba(190,186,176,0.05)'; g.lineWidth = lw + 1.4; g.beginPath(); g.moveTo(px + 1, py + 1.4); g.lineTo(nx + 1, ny + 1.4); g.stroke();
        g.strokeStyle = 'rgba(9,9,9,0.82)'; g.lineWidth = lw; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        if (wd > 0.8 && r.next() < 0.3) branch(nx, ny, a + r.sign() * r.range(0.5, 1.2), len * 0.5, wd * 0.6);
        px = nx; py = ny;
      }
    };
    const n = 3 + (i % 3), c0 = r.next() * 6.28;
    for (let k = 0; k < n; k++) branch(w * 0.5, h * 0.5, c0 + (k / n) * 6.283, w * 0.62, 2.1);
    g.fillStyle = 'rgba(14,12,10,0.75)'; g.beginPath(); for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283, q = w * (0.02 + r.next() * 0.035); g.lineTo(w / 2 + Math.cos(a) * q, h / 2 + Math.sin(a) * q); } g.fill();
  };
}

/** 安全標語・図記号の貼り紙 */
function drawPoster(i: number): Draw {
  const T: [string, string, string, string][] = [
    ['#d8a62c', '#14181a', '頭上注意', 'OVERHEAD LOAD'], ['#e8e4d6', '#1d6b57', '安全第一', 'SAFETY FIRST'], ['#c8452c', '#f2ead8', '高温危険', 'HOT SURFACE'],
    ['#e6e2d2', '#24506e', '保護具着用', 'WEAR PROTECTION'], ['#2f6f64', '#eef0e2', '指差呼称', 'POINT & CALL'], ['#d9d4c2', '#a5371f', '立入禁止', 'NO ENTRY'],
  ];
  const [bg, fg, jp, en] = T[i];
  return (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(w * 0.06, h * 0.05, w * 0.88, h * 0.012); g.fillRect(w * 0.06, h * 0.938, w * 0.88, h * 0.012);
    const cx = w / 2, cy = h * 0.36, s = w * 0.3; g.lineWidth = w * 0.05; g.strokeStyle = fg; g.lineJoin = 'round';
    if (i === 0 || i === 2) { g.beginPath(); g.moveTo(cx, cy - s); g.lineTo(cx + s, cy + s * 0.75); g.lineTo(cx - s, cy + s * 0.75); g.closePath(); g.stroke(); g.fillRect(cx - w * 0.028, cy - s * 0.35, w * 0.056, s * 0.62); g.beginPath(); g.arc(cx, cy + s * 0.5, w * 0.035, 0, 6.283); g.fill(); }
    else if (i === 1) { const k = s * 0.42; g.fillRect(cx - k / 1.4, cy - s, (k / 1.4) * 2, s * 2); g.fillRect(cx - s, cy - k / 1.4, s * 2, (k / 1.4) * 2); }
    else if (i === 3) { g.beginPath(); g.arc(cx, cy + s * 0.1, s * 0.62, 0, 6.283); g.stroke(); g.beginPath(); g.arc(cx, cy - s * 0.1, s * 0.86, Math.PI, 0); g.fill(); g.fillRect(cx - s * 1.05, cy - s * 0.14, s * 2.1, s * 0.16); }
    else if (i === 4) { g.beginPath(); g.moveTo(cx - s, cy + s * 0.2); g.lineTo(cx + s * 0.2, cy + s * 0.2); g.lineTo(cx + s * 0.2, cy - s * 0.4); g.lineTo(cx + s, cy + s * 0.35); g.lineTo(cx + s * 0.2, cy + s); g.lineTo(cx + s * 0.2, cy + s * 0.55); g.lineTo(cx - s, cy + s * 0.55); g.closePath(); g.fill(); }
    else { g.beginPath(); g.arc(cx, cy, s, 0, 6.283); g.stroke(); g.save(); g.translate(cx, cy); g.rotate(-0.785); g.fillRect(-s, -w * 0.035, s * 2, w * 0.07); g.restore(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; fitText(g, jp, cx, h * 0.72, h * 0.13, w * 0.84, JP, 700); fitText(g, en, cx, h * 0.85, h * 0.06, w * 0.8, EN, 600);
    const r = new Rng(77 + i); g.fillStyle = 'rgba(40,30,18,0.13)'; for (let k = 0; k < 40; k++) { g.beginPath(); g.arc(r.next() * w, r.next() * h, r.next() * w * 0.11, 0, 6.283); g.fill(); }
    g.save(); g.globalCompositeOperation = 'destination-out'; for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) if (r.next() < 0.5) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + (x ? -1 : 1) * w * r.range(0.08, 0.3), y); g.lineTo(x, y + (y ? -1 : 1) * h * r.range(0.05, 0.2)); g.fill(); } g.restore();
  };
}

/** 隔壁の扉に描く番号板 */
function drawBarrier(d: BarrierDef): Draw {
  const big = d.controlId ? d.id : 'EXIT', sub = d.controlId ? `隔壁  制御砲台 ${d.controlId}` : '最終搬出ゲート';
  return (g, w, h) => {
    g.fillStyle = '#141c1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9a62c'; g.fillRect(0, 0, w, h * 0.06); g.fillRect(0, h * 0.94, w, h * 0.06);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e9e6d8'; fitText(g, big, w / 2, h * 0.42, h * 0.62, w * 0.86, EN, 600);
    g.fillStyle = '#d9a62c'; fitText(g, sub, w / 2, h * 0.81, h * 0.15, w * 0.9, JP, 700); wear(g, w, h, big.length * 13 + 3, 0.5);
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#1b2325'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  };
}

export const barrierKey = (d: BarrierDef): string => `barrier:${d.id}`;

/** 絵の割り付け。描画環境に依存しないので、形状を組み立てるワーカーからも使える */
export class AtlasLayout {
  readonly cells: readonly Cell[];
  readonly boxes: readonly (readonly [x: number, y: number, w: number, h: number])[];
  private readonly rects = new Map<string, AtlasRect>();

  constructor(decor: readonly DecorDef[], barriers: readonly BarrierDef[]) {
    const signs = new Map<string, DecorDef>(), cells: Cell[] = [];
    for (const d of decor) if (d.type === 'sign') signs.set(signKey(d), d);
    for (const [key, d] of signs) { const a = aspect(d), h = d.variant === 1 ? 230 : 150; cells.push({ key, w: Math.min(620, h * a), h, draw: drawSign(d) }); }
    for (const d of barriers) cells.push({ key: barrierKey(d), w: 330, h: 256, draw: drawBarrier(d) });
    for (let i = 0; i < STAINS; i++) cells.push({ key: `stain:${i}`, w: 256, h: 256, draw: drawStain(i) });
    for (let i = 0; i < CRACKS; i++) cells.push({ key: `crack:${i}`, w: 256, h: 256, draw: drawCrack(i) });
    for (let i = 0; i < POSTERS; i++) cells.push({ key: `poster:${i}`, w: 190, h: 256, draw: drawPoster(i) });
    cells.push({ key: 'arrow', w: 256, h: 150, draw: drawArrow });
    cells.sort((a, b) => b.h - a.h);
    // 全体が収まるまで一律に縮小して棚詰めする
    let scale = 1, placed = shelf(cells, scale);
    while (!placed) { scale *= 0.92; placed = shelf(cells, scale); }
    this.cells = cells;
    this.boxes = placed.map(([x, y], i) => [x, y, Math.floor(cells[i].w * scale), Math.floor(cells[i].h * scale)] as const);
    this.boxes.forEach(([x, y, w, h], i) => this.rects.set(cells[i].key, { u0: (x + 1) / SIZE, v0: 1 - (y + h - 1) / SIZE, u1: (x + w - 1) / SIZE, v1: 1 - (y + 1) / SIZE }));
  }

  rect(key: string): AtlasRect { return this.rects.get(key) ?? { u0: 0, v0: 0, u1: 0, v1: 0 }; }
}

/** 割り付けに従って全ての絵を描く。書体の読み込みを待つので、形状の組み立てとは並行して進める */
export async function drawAtlas(layout: AtlasLayout, decor: readonly DecorDef[], anisotropy: number): Promise<THREE.CanvasTexture> {
  const text = decor.map((d) => (d.type === 'sign' ? d.text ?? '' : '')).join('') + '頭上注意安全第一高温危険保護具着用指差呼称立入禁止隔壁制御砲台最終搬出ゲート';
  try { await Promise.race([Promise.all([document.fonts.load('700 48px "M PLUS 1p"', text), document.fonts.load('500 48px "M PLUS 1p"', text), document.fonts.load('600 48px "Saira Condensed"', 'S0'), document.fonts.load('500 48px "Saira Condensed"', 'S0')]), new Promise((r) => setTimeout(r, 2500))]); } catch { /* 代替書体で描く */ }
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  // CPU 側で描かせる。GPU 描画だと転送前の読み戻しで長く待たされる
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  layout.cells.forEach((c, i) => {
    const [x, y, w, h] = layout.boxes[i];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); c.draw(g, w, h); g.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = anisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  return texture;
}

/** 高さ順の棚詰め。入り切らなければ null */
function shelf(cells: readonly Cell[], k: number): [number, number][] | null {
  const out: [number, number][] = []; let x = PAD, y = PAD, row = 0;
  for (const c of cells) {
    const w = Math.floor(c.w * k), h = Math.floor(c.h * k);
    if (x + w + PAD > SIZE) { x = PAD; y += row + PAD; row = 0; }
    if (y + h + PAD > SIZE) return null;
    out.push([x, y]); x += w + PAD; row = Math.max(row, h);
  }
  return out;
}
