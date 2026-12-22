/** 設備・荷の造形。いずれも衝突形状の外形いっぱいに作り、凹みは内側へ、奥は必ず塞ぐ。 */
import * as THREE from 'three';
import type { Face, FaceId } from './face';
import type { P3, Surface } from './mesh';
import { CHECKER, DARK, HAZARD, Part, RUST, STEEL, VOID, WALLS, bolts, controlBox, glow, lamps, paint, panels } from './parts';

const CONTAINER_COLORS = [0x3f7f8c, 0xb4552f, 0x4f6f4a, 0xc49a3c, 0x7b8790, 0x8c3f36];

/** 海上コンテナ。段積みや長尺は実寸（約3m×12m）の単位へ割る */
export function container(p: Part): void {
  const color = CONTAINER_COLORS[p.v % CONTAINER_COLORS.length], frame = paint(color), skin: Surface = { layer: 'corrugated', tint: color };
  const rows = Math.max(1, Math.round(p.h / 3)), post = 0.16;
  const side = (f: Face, doors: boolean): void => {
    const rh = f.h / rows;
    for (let j = 0; j < rows; j++) {
      const y0 = rh * j, y1 = y0 + rh;
      f.ring(0, y0, f.w, y1, post, y0 + 0.17, f.w - post, y1 - 0.12, 0, frame);
      f.reveal(post, y0 + 0.17, f.w - post, y1 - 0.12, 0, 0.07, frame);
      p.b.fine(1, () => { for (const u of [0, f.w - 0.2]) for (const v of [y0, y1 - 0.13]) f.plate(u, v, u + 0.2, v + 0.13, -0.012, STEEL); });
      if (!doors) { f.plate(post, y0 + 0.17, f.w - post, y1 - 0.12, 0.07, skin); continue; }
      const mid = f.w / 2, a = y0 + 0.17, b = y1 - 0.12;
      f.plate(post, a, f.w - post, b, 0.07, { ...paint(color), shade: 0.92 });
      f.block(mid - 0.02, a, mid + 0.02, b, 0.05, 0.07, DARK);
      for (const u of [mid - 0.75, mid - 0.3, mid + 0.3, mid + 0.75]) {
        if (u < post || u > f.w - post) continue;
        p.b.fine(2, () => { f.pipe(false, a + 0.04, b - 0.04, u, 0.035, 0.025, 6, STEEL); f.block(u - 0.06, a + (b - a) * 0.4, u + 0.28, a + (b - a) * 0.4 + 0.05, 0.01, 0.06, STEEL); });
      }
      f.plate(mid + 0.42, b - 0.75, f.w - post - 0.12, b - 0.25, 0.055, { layer: 'plain', tint: 0xb9beb4, gloss: 1.4 });
    }
  };
  p.each(p.sides, (f) => side(f, false));
  p.each(p.ends, (f, id) => side(f, (id & 1) === (p.v & 1)));
  if (p.seen[3]) { const f = p.face(3); f.ring(0, 0, f.w, f.h, post, post, f.w - post, f.h - post, 0, frame); f.reveal(post, post, f.w - post, f.h - post, 0, 0.03, frame); f.plate(post, post, f.w - post, f.h - post, 0.03, skin, undefined, p.long === 0 ? undefined : [[0, 0], [0, f.w / 2], [f.h / 2, f.w / 2], [f.h / 2, 0]].map(([a, b]) => [a, b] as [number, number])); }
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, { ...frame, shade: 0.7 });
}

/** 荷。variant で木箱・鋼製通い箱・段ボール積みを切り替える。円柱は鋼帯コイル */
export function crate(p: Part): void {
  if (p.s.shape === 'cyl') { coil(p); return; }
  const kind = p.v % 3;
  if (kind === 0) { // 木箱: 枠木と筋交い
    const wood: Surface = { layer: 'wood' }, frame: Surface = { layer: 'wood', shade: 1.12 };
    const deco = (f: Face): void => {
      const k = Math.min(0.2, f.w * 0.12), nx = Math.max(1, Math.round(f.w / 2.2));
      f.plate(0, 0, f.w, f.h, 0.07, { ...wood, shade: 0.85 });
      f.block(0, 0, f.w, k, 0, 0.07, frame); f.block(0, f.h - k, f.w, f.h, 0, 0.07, frame);
      for (let i = 0; i <= nx; i++) { const u = Math.min(f.w - k / 2, Math.max(k / 2, (f.w * i) / nx)); f.block(u - k / 2, k, u + k / 2, f.h - k, 0.005, 0.07, frame); }
      p.b.fine(2, () => { for (const u of [k / 2, f.w - k / 2]) for (const v of [k / 2, f.h - k / 2]) f.boss(u, v, 0.035, -0.01, 0, 6, STEEL); });
    };
    p.each(WALLS, deco); if (p.seen[3]) deco(p.face(3));
    return;
  }
  if (kind === 1) { // 鋼製通い箱: リブと縁、側面の銘板
    const s = paint(p.color);
    p.each(WALLS, (f) => {
      const n = Math.max(2, Math.round(f.w / 0.7));
      f.plate(0, 0, f.w, f.h, 0.1, { layer: 'panel', tint: p.color, shade: 0.8 });
      f.block(0, 0, f.w, 0.16, 0, 0.1, s); f.block(0, f.h - 0.14, f.w, f.h, 0, 0.1, s);
      for (let i = 0; i <= n; i++) { const u = Math.min(f.w - 0.05, Math.max(0.05, (f.w * i) / n)); f.block(u - 0.05, 0.16, u + 0.05, f.h - 0.14, 0, 0.1, s); }
      f.plate(f.w * 0.36, f.h * 0.44, f.w * 0.64, f.h * 0.66, -0.012, { layer: 'plain', tint: 0xc9ccbf, gloss: 1.4 });
    });
    if (p.seen[3]) { const f = p.face(3); f.inset(0, 0, f.w, f.h, 0.14, 0.06, s, { layer: 'checker', tint: p.color }); }
    return;
  }
  // 段ボール: パレットの上に積み、荷紐で締める
  const base = p.min[1] + 0.18, [x0, y0, z0] = p.min, [x1, y1, z1] = p.max;
  p.b.box([x0, y0, z0], [x1, base, z1], { layer: 'wood', shade: 0.75 });
  const box: Surface = { layer: 'carton', tint: 0xf0e6d2 };
  p.each(WALLS, (f) => {
    const nx = Math.max(1, Math.round(f.w / 1.1)), ny = Math.max(1, Math.round((f.h - 0.18) / 0.95)), w = f.w / nx, h = (f.h - 0.18) / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = p.r.next() * 0.05, a = w * i, b = 0.18 + h * j;
      f.plate(a, b, a + w, b + h, o, { ...box, shade: 0.86 + p.r.next() * 0.2 }, undefined, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      p.b.fine(2, () => f.reveal(a, b, a + w, b + h, -0.001, o + 0.001, { ...box, shade: 0.5 }));
    }
    for (const u of [f.w * 0.25, f.w * 0.75]) f.plate(u - 0.03, 0, u + 0.03, f.h, -0.014, { layer: 'plain', tint: 0x2e6f86 });
  });
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0.02, box, undefined, [[0, 0], [Math.round(p.w), 0], [Math.round(p.w), Math.round(p.d)], [0, Math.round(p.d)]]);
  p.b.box([x0, y1 - 0.02, z0], [x1, y1, z1], box, { faces: [true, true, false, false, true, true] });
}

function coil(p: Part): void {
  const r = p.w / 2, c: P3 = [p.cx, p.min[1], p.cz], skin: Surface = { layer: 'steel', shade: 0.95 };
  p.b.tube(1, c, p.h, r, r, 32, skin, { ao: [0.7, 1] });
  p.b.disc(1, [p.cx, p.max[1], p.cz], r, 1, 32, skin, r * 0.34);
  p.b.tube(1, [p.cx, p.max[1] - 0.9, p.cz], 0.9, r * 0.34, r * 0.34, 20, { ...skin, shade: 0.6 }, { inward: true });
  p.b.disc(1, [p.cx, p.max[1] - 0.9, p.cz], r * 0.34, 1, 20, VOID);
  for (const q of [0.72, 0.52]) p.b.disc(1, [p.cx, p.max[1] + 0.006, p.cz], r * q, 1, 32, { ...skin, shade: 0.55 }, r * q - 0.02);
  for (const y of [0.3, 0.72]) p.b.tube(1, [p.cx, p.min[1] + p.h * y, p.cz], 0.07, r + 0.012, r + 0.012, 32, DARK);
}

/** 汎用機械: 台座＋扉や放熱部で割った筐体＋操作盤＋天面の機器 */
export function machine(p: Part): void {
  const body: Surface = { layer: 'machine', tint: p.color }, trim = paint(p.color), base = Math.min(0.4, p.h * 0.18);
  const head = p.h > 2.4 ? Math.min(1.1, p.h * 0.26) : 0, y1 = p.h - head;
  p.each(WALLS, (f, id) => {
    f.plate(0, 0, f.w, base, 0, { layer: 'concreteRough', shade: 0.8 }, [0.7, 0.7, 1, 1]);
    const nx = Math.max(1, Math.round(f.w / 2.8)), ny = Math.max(1, Math.round((y1 - base) / 2.8));
    panels(f, 0, base, f.w, y1, nx, ny, 0.13, 0.12, trim, (i, j) => (p.r.next() < 0.22 ? { layer: 'louver', tint: p.color } : { ...body, shade: 0.92 + ((i + j) & 1) * 0.08 }));
    f.plate(0, base, f.w, base + 0.16, -0.012, HAZARD);
    if (f.w > 1.8 && p.h > 2 && id === (p.v & 1 ? 5 : 1)) controlBox(f, f.w * 0.5 - 0.55, 1.25, 1.1, 0.8, 0, 0.14, 0x9aa3a2, p.r);
    else if (f.w > 1.2) lamps(f, f.w * 0.5 - 0.3, y1 - 0.09, 4, 0.2, p.r);
    if (p.h > 3 && f.w > 2) p.b.fine(1, () => { for (const u of [0.32, 0.56]) f.pipe(false, base, y1, u, 0.09, 0.07, 8, u < 0.4 ? RUST : STEEL); });
  });
  if (head > 0) topGear(p, y1, head, trim, body);
  else if (p.seen[3]) p.face(3).inset(0, 0, p.w, p.d, 0.18, 0.05, trim, CHECKER);
}

/** 天面の機器: 外形を保つ手すり状の枠と、その中の送風筒・配管 */
function topGear(p: Part, y: number, head: number, trim: Surface, body: Surface): void {
  const { b } = p, [x0, , z0] = p.min, [x1, , z1] = p.max, y0 = p.min[1] + y, top = p.max[1], m = 0.12;
  b.box([x0 + m, y0, z0 + m], [x1 - m, y0 + head * 0.55, z1 - m], body, { faces: [true, true, false, true, true, true], top: CHECKER });
  b.quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], trim);
  const long = p.long, n = Math.max(1, Math.round((long === 0 ? p.w : p.d) / 2.4)), rr = Math.min(0.85, Math.min(p.w, p.d) * 0.32);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, cx = long === 0 ? x0 + p.w * t : p.cx, cz = long === 0 ? p.cz : z0 + p.d * t;
    b.tube(1, [cx, y0 + head * 0.5, cz], head * 0.5, rr, rr * 0.92, 18, STEEL);
    b.disc(1, [cx, top, cz], rr * 0.92, 1, 18, STEEL, rr * 0.74); b.disc(1, [cx, top - 0.05, cz], rr * 0.76, 1, 18, { layer: 'grate', tint: 0x9aa5a3 });
  }
  // 四隅の柱と上縁で外形を示す
  for (const [x, z] of [[x0, z0], [x1 - 0.14, z0], [x0, z1 - 0.14], [x1 - 0.14, z1 - 0.14]]) b.box([x, y0, z], [x + 0.14, top, z + 0.14], trim);
  for (const yy of [y0 + head * 0.55, top - 0.1]) {
    b.box([x0 + 0.14, yy, z0], [x1 - 0.14, yy + 0.1, z0 + 0.1], trim); b.box([x0 + 0.14, yy, z1 - 0.1], [x1 - 0.14, yy + 0.1, z1], trim);
    b.box([x0, yy, z0 + 0.14], [x0 + 0.1, yy + 0.1, z1 - 0.14], trim); b.box([x1 - 0.1, yy, z0 + 0.14], [x1, yy + 0.1, z1 - 0.14], trim);
  }
}

/** 大型プレス: 四隅の柱・上部クラウン・ラム・金型・下部ベッド */
export function press(p: Part): void {
  const c = p.color, trim = paint(c), bed = p.h * 0.26, crown = p.h * 0.34, y1 = p.h - crown;
  p.each(WALLS, (f, id) => {
    const front = p.sides.includes(id as 0), post = f.w * (front ? 0.17 : 0.24);
    panels(f, 0, 0, f.w, bed, Math.max(1, Math.round(f.w / 3)), 1, 0.16, 0.12, trim, () => ({ layer: 'machine', tint: c }));
    panels(f, 0, y1, f.w, f.h, Math.max(1, Math.round(f.w / 3)), 1, 0.18, 0.14, trim, () => ({ layer: 'panel', tint: c }));
    f.plate(0, bed - 0.22, f.w, bed, -0.012, HAZARD); f.plate(0, y1, f.w, y1 + 0.22, -0.012, HAZARD);
    for (const u of [0, f.w - post]) f.inset(u, bed, u + post, y1, 0.12, 0.08, trim, { ...trim, shade: 0.85 });
    // 開口の奥: 暗い背板、ラムと金型、油圧シリンダー
    const a = post, e = f.w - post, dep = Math.min(front ? p.d : p.w, 3.2) * 0.34, mid = (bed + y1) / 2;
    f.reveal(a, bed, e, y1, 0, dep, { ...trim, shade: 0.55 }); f.plate(a, bed, e, y1, dep, VOID);
    f.block(a + 0.15, mid + (y1 - bed) * 0.06, e - 0.15, y1, 0.12, dep, { layer: 'steel', shade: 0.85 });
    f.block(a + (e - a) * 0.2, mid - (y1 - bed) * 0.08, e - (e - a) * 0.2, mid + (y1 - bed) * 0.06, 0.2, dep, { layer: 'steel' });
    f.block(a + 0.1, bed, e - 0.1, bed + (y1 - bed) * 0.2, 0.08, dep, { layer: 'steel', shade: 0.8 });
    if (front) { f.block(e - 0.12, bed + 0.3, e - 0.02, y1 - 0.3, 0.02, 0.1, glow(0xffb020, 1.8)); controlBox(f, 0.08, bed + 0.5, Math.min(0.9, post - 0.16), 0.9, -0.0, 0.08, 0xa9b1ae, p.r); }
    lamps(f, f.w / 2 - 0.4, f.h - 0.1, 5, 0.2, p.r);
  });
  if (p.seen[3]) {
    p.face(3).inset(0, 0, p.w, p.d, 0.25, 0.12, trim, CHECKER);
    const r = Math.min(p.w, p.d) * 0.22; p.b.tube(1, [p.cx, p.max[1] - 0.12, p.cz], 0.12, r, r, 24, STEEL, { caps: [false, true] });
  }
}

/** 圧延スタンド: 左右のハウジングに挟まれた上下ロール */
export function rollStand(p: Part): void {
  const c = p.color, trim = paint(c), house: Surface = { layer: 'machine', tint: c };
  const [a, e] = p.ends, base = p.h * 0.12, top = p.h * 0.9;
  // 妻側（ハウジング外面）
  p.each([a, e], (f) => {
    f.inset(0, 0, f.w, f.h, 0.35, 0.18, trim, house);
    const u = f.w / 2, r = Math.min(f.w * 0.2, 0.85);
    for (const v of [p.h * 0.36, p.h * 0.6]) { f.boss(u, v, r, 0.02, 0.18, 20, STEEL); f.boss(u, v, r * 0.5, -0.0, 0.05, 14, DARK); bolts(f, u - r * 1.25, v - r, u - r * 1.25, v + r, 3, 0.14, STEEL, 0.07); bolts(f, u + r * 1.25, v - r, u + r * 1.25, v + r, 3, 0.14, STEEL, 0.07); }
    f.plate(0, 0, f.w, 0.35, -0.012, HAZARD);
  });
  p.each(p.sides, (f) => {
    const wing = f.w * 0.17, dep = (p.long === 0 ? p.d : p.w) * 0.3, r = Math.min(dep * 0.95, (top - base) * 0.16);
    for (const u of [0, f.w - wing]) f.inset(u, 0, u + wing, f.h, 0.16, 0.12, trim, { ...house, shade: 0.9 });
    f.inset(wing, top, f.w - wing, f.h, 0.12, 0.1, trim, { layer: 'panel', tint: c }); f.plate(wing, top, f.w - wing, top + 0.14, -0.012, HAZARD);
    f.plate(wing, 0, f.w - wing, base, 0, { layer: 'steel', shade: 0.7 });
    f.reveal(wing, base, f.w - wing, top, 0, dep, { ...trim, shade: 0.55 }); f.plate(wing, base, f.w - wing, top, dep, VOID);
    const rolls: [number, number][] = [[base + r * 1.05, r], [p.h * 0.42, r * 0.72], [p.h * 0.42 + r * 1.62, r * 0.72], [top - r * 1.05, r]];
    for (const [v, rr] of rolls) f.pipe(true, wing, f.w - wing, v, dep * 0.98, rr, 20, { layer: 'steel', gloss: 0.7 });
    f.block(wing, p.h * 0.42 + r * 0.68, f.w - wing, p.h * 0.42 + r * 0.92, 0.1, dep, glow(0xff5a1c, 2.4, 4));
  });
  if (p.seen[3]) { p.face(3).inset(0, 0, p.w, p.d, 0.3, 0.1, trim, CHECKER); for (const s of [-1, 1]) { const o = (p.long === 0 ? p.w : p.d) * 0.36 * s; p.b.tube(1, [p.cx + (p.long === 0 ? o : 0), p.max[1] - 0.1, p.cz + (p.long === 0 ? 0 : o)], 0.1, 0.5, 0.5, 16, STEEL, { caps: [false, true] }); } }
}

/** 炉: 耐火煉瓦の躯体に鋼帯、奥で溶湯が光る開口 */
export function furnace(p: Part): void {
  const brick: Surface = { layer: 'firebrick' }, band = paint(0x59483f), molten = glow(0xffffff, 1.7, 3);
  if (p.s.shape === 'cyl') {
    const r = p.w / 2, seg = 28;
    p.b.tube(1, [p.cx, p.min[1], p.cz], p.h, r - 0.12, r - 0.12, seg, brick, { ao: [0.7, 1] });
    const n = Math.max(2, Math.round(p.h / 2));
    for (let i = 0; i <= n; i++) { const y = p.min[1] + Math.min(p.h - 0.3, (p.h * i) / n); p.b.tube(1, [p.cx, y, p.cz], 0.3, r, r, seg, band, { caps: [true, true] }); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; p.b.box([p.cx + Math.cos(a) * (r - 0.1) - 0.09, p.min[1], p.cz + Math.sin(a) * (r - 0.1) - 0.09], [p.cx + Math.cos(a) * (r - 0.1) + 0.09, p.max[1], p.cz + Math.sin(a) * (r - 0.1) + 0.09], band); }
    p.b.disc(1, [p.cx, p.max[1], p.cz], r, 1, seg, band, r * 0.72); p.b.tube(1, [p.cx, p.max[1] - 0.5, p.cz], 0.5, r * 0.72, r * 0.72, seg, brick, { inward: true }); p.b.disc(1, [p.cx, p.max[1] - 0.5, p.cz], r * 0.72, 1, seg, molten);
    return;
  }
  p.each(WALLS, (f) => {
    const n = Math.max(1, Math.round(f.w / 4.5)), bay = f.w / n, dep = Math.min(1.1, Math.min(p.w, p.d) * 0.2);
    for (let i = 0; i < n; i++) {
      const u0 = bay * i, u1 = u0 + bay, ow = Math.min(bay * 0.5, 2.4), oy0 = Math.min(1.1, p.h * 0.2), oy1 = Math.min(oy0 + 2.2, p.h * 0.62), a = (u0 + u1) / 2 - ow / 2, c = a + ow, open = p.h > 2.5 && bay > 2 && (i + f.id) % 2 === 0;
      if (!open) { f.plate(u0, 0, u1, f.h, 0.1, brick, [0.7, 0.7, 1, 1]); continue; }
      f.ring(u0, 0, u1, f.h, a, oy0, c, oy1, 0.1, brick);
      f.reveal(a, oy0, c, oy1, 0.1, dep, { ...brick, emissive: 0 }); f.plate(a, oy0, c, oy1, dep, molten);
      f.block(a - 0.22, oy1, c + 0.22, oy1 + 0.3, 0, 0.1, band); f.block(a - 0.22, oy0 - 0.25, c + 0.22, oy0, 0, 0.1, band);
      f.block(a - 0.22, oy0, a, oy1, 0, 0.1, band); f.block(c, oy0, c + 0.22, oy1, 0, 0.1, band);
      for (let k = 1; k < 5; k++) f.block(a + (ow * k) / 5 - 0.045, oy0, a + (ow * k) / 5 + 0.045, oy1, 0.16, 0.26, { layer: 'rust', shade: 0.6 });
    }
    for (let i = 0; i <= n; i++) { const u = Math.min(f.w - 0.16, Math.max(0.16, bay * i)); f.block(u - 0.16, 0, u + 0.16, f.h, 0, 0.1, band); }
    for (const v of [0, f.h * 0.72, f.h - 0.34]) f.block(0, v, f.w, v + 0.34, 0.02, 0.1, band);
    f.plate(0, 0.02, f.w, 0.32, -0.0, HAZARD);
  });
  if (p.seen[3]) {
    p.face(3).inset(0, 0, p.w, p.d, 0.35, 0.12, band, { layer: 'firebrick', shade: 0.9 });
    const r = Math.min(p.w, p.d) * 0.16; for (const s of [-0.26, 0.26]) p.b.disc(1, [p.cx + (p.long === 0 ? p.w * s : 0), p.max[1] - 0.105, p.cz + (p.long === 0 ? 0 : p.d * s)], r, 1, 20, molten);
  }
}

/** コンベヤ: 側枠・脚・ローラー列（ベルト区間と交互） */
export function conveyor(p: Part): void {
  const { b } = p, frame = paint(p.color), top = p.max[1], len = p.long === 0 ? p.w : p.d, wid = p.long === 0 ? p.d : p.w, rail = Math.min(0.24, wid * 0.14), r = Math.min(0.17, p.h * 0.3);
  p.each(p.sides, (f) => {
    const fh = Math.min(0.46, f.h * 0.5), n = Math.max(1, Math.round(f.w / 2.6));
    f.block(0, f.h - fh, f.w, f.h, 0, rail, frame); f.plate(0, f.h - fh * 0.62, f.w, f.h - fh * 0.38, -0.012, HAZARD);
    if (f.h - fh > 0.05) {
      f.plate(0, 0, f.w, f.h - fh, 0.35, { ...VOID, shade: 0.7 });
      for (let i = 0; i <= n; i++) { const u = Math.min(f.w - 0.12, Math.max(0.12, (f.w * i) / n)); f.block(u - 0.12, 0, u + 0.12, f.h - fh, 0.02, 0.35, frame); }
      f.block(0, 0.12, f.w, 0.22, 0.12, 0.35, frame);
    }
  });
  p.each(p.ends, (f) => { f.plate(0, 0, f.w, f.h - r, 0, { ...frame, shade: 0.8 }); f.pipe(true, rail, f.w - rail, f.h - r, r, r, 12, STEEL); });
  if (!p.seen[3]) return;
  const f3 = p.face(3);
  f3.plate(0, 0, p.w, p.d, r * 1.1, VOID);
  const step = 0.52, n = Math.floor(len / step), belt = p.v % 2 === 1;
  if (belt) { // ベルト面はほぼ天面に揃える
    const [x0, , z0] = p.min, [x1, , z1] = p.max, y = top - 0.03;
    if (p.long === 0) b.quad([x0, y, z1 - rail], [x1, y, z1 - rail], [x1, y, z0 + rail], [x0, y, z0 + rail], { layer: 'belt' }, undefined, [[0, 0], [0, len], [1, len], [1, 0]]);
    else b.quad([x0 + rail, y, z1], [x1 - rail, y, z1], [x1 - rail, y, z0], [x0 + rail, y, z0], { layer: 'belt' }, undefined, [[0, 0], [1, 0], [1, len], [0, len]]);
    return;
  }
  for (let i = 0; i < n; i++) {
    const t = (len - (n - 1) * step) / 2 + i * step;
    const from: P3 = p.long === 0 ? [p.min[0] + t, top - r, p.min[2] + rail] : [p.min[0] + rail, top - r, p.min[2] + t];
    b.tube(p.long === 0 ? 2 : 0, from, wid - rail * 2, r, r, 8, STEEL);
  }
}

/** 重量ラック: 支柱・段・荷。背板で向こう側を塞ぐ */
export function rack(p: Part): void {
  const post = paint(0x2f5f7d), beam = paint(0xd07a2c), len = p.long === 0 ? p.w : p.d, dep = p.long === 0 ? p.d : p.w;
  const n = Math.max(1, Math.round(len / 2.9)), rows = Math.max(1, Math.round(p.h / 2.3)), rh = p.h / rows, bay = len / n;
  p.each(p.sides, (f) => {
    const back = dep * 0.46; f.plate(0, 0, f.w, f.h, back, { ...VOID, shade: 0.6 });
    for (let j = 0; j < rows; j++) {
      const y0 = rh * j;
      f.block(0, y0, f.w, y0 + 0.16, 0.03, back, j ? beam : { ...beam, shade: 0.8 });
      for (let i = 0; i < n; i++) {
        if (p.r.next() < 0.14) continue;
        const a = bay * i + 0.18 + p.r.next() * 0.12, c = bay * (i + 1) - 0.18 - p.r.next() * 0.12, hh = (rh - 0.3) * (0.55 + p.r.next() * 0.42), d0 = 0.06 + p.r.next() * 0.16, k = p.r.next();
        const s: Surface = k < 0.45 ? { layer: 'carton', tint: 0xefe5d0, shade: 0.85 + p.r.next() * 0.2 } : k < 0.7 ? { layer: 'wood' } : { layer: 'panel', tint: [0x5f8794, 0xb4552f, 0x6f7f5a][Math.floor(p.r.next() * 3)] };
        if (k < 0.45) { const m = (a + c) / 2; f.block(a, y0 + 0.16, m - 0.02, y0 + 0.16 + hh, d0, back, s); f.block(m + 0.02, y0 + 0.16, c, y0 + 0.16 + hh * (0.6 + p.r.next() * 0.4), d0 + 0.05, back, s); } else f.block(a, y0 + 0.16, c, y0 + 0.16 + hh, d0, back, s);
      }
    }
    f.block(0, f.h - 0.12, f.w, f.h, 0.03, back, beam);
    for (let i = 0; i <= n; i++) { const u = Math.min(f.w - 0.07, Math.max(0.07, bay * i)); f.block(u - 0.07, 0, u + 0.07, f.h, 0, 0.14, post); f.plate(u - 0.07, 0, u + 0.07, 0.8, -0.012, HAZARD); }
  });
  p.each(p.ends, (f) => {
    f.plate(0, 0, f.w, f.h, 0.08, { layer: 'panel', tint: 0x5d6d74, shade: 0.75 });
    for (const u of [0.07, f.w - 0.07]) f.block(u - 0.07, 0, u + 0.07, f.h, 0, 0.08, post);
    for (let j = 0; j < rows; j++) f.block(0.14, rh * j, f.w - 0.14, rh * j + 0.1, 0.01, 0.08, post);
    f.plate(0.14, 0.1, f.w - 0.14, 1, 0.03, HAZARD);
  });
  if (p.seen[3]) p.face(3).inset(0, 0, p.w, p.d, 0.14, 0.05, post, { layer: 'panel', tint: 0x66757b });
}

/** 縦型タンク・サイロ */
export function tank(p: Part, silo: boolean): void {
  const { b } = p, c = silo ? 0xa9aea6 : p.color, y0 = p.min[1], trim = paint(c);
  if (p.s.shape !== 'cyl') { boxTank(p, trim); return; }
  const r = p.w / 2, seg = r > 3 ? 36 : 24, rib = 0.09, skirt = Math.min(1.1, p.h * 0.14), domeH = Math.min(r * 0.42, p.h * 0.16), wallTop = p.h - domeH;
  b.tube(1, [p.cx, y0, p.cz], skirt, r, r, seg, { layer: 'concreteRough' }, { caps: [false, true], ao: [0.7, 1] });
  b.tube(1, [p.cx, y0 + skirt, p.cz], wallTop - skirt, r - rib, r - rib, seg, silo ? { layer: 'corrugated', tint: c, uvScale: 1.2 } : { layer: 'panel', tint: c });
  const n = Math.max(2, Math.round((wallTop - skirt) / 2.4));
  for (let i = 0; i <= n; i++) b.tube(1, [p.cx, y0 + skirt + ((wallTop - skirt - 0.2) * i) / n, p.cz], 0.2, r, r, seg, i === n ? HAZARD : trim, { caps: [true, true] });
  b.dome([p.cx, y0 + wallTop, p.cz], r - rib, domeH - 0.16, seg, 5, { layer: 'panel', tint: c });
  b.tube(1, [p.cx, p.max[1] - 0.3, p.cz], 0.3, r * 0.2, r * 0.2, 14, STEEL, { caps: [false, true] });
  // はしご・点検口・計器・縦配管
  const a = p.r.next() * Math.PI * 2, place = (ang: number, rr: number): [number, number] => [p.cx + Math.cos(ang) * rr, p.cz + Math.sin(ang) * rr];
  b.fine(2, () => { for (const o of [-0.22, 0.22]) { const [x, z] = place(a + o / r, r - 0.02); b.tube(1, [x, y0 + 0.3, z], p.h - domeH - 0.3, 0.03, 0.03, 5, STEEL); } });
  b.fine(2, () => { for (let y = 0.6; y < p.h - domeH - 0.2; y += 0.4) { const [x, z] = place(a - 0.22 / r, r - 0.02), [x2, z2] = place(a + 0.22 / r, r - 0.02); b.rod([x, y0 + y, z], [x2, y0 + y, z2], 0.018, 4, STEEL); } });
  for (const [o, rr, s] of [[1.6, 0.11, RUST], [1.6 + 0.42 / r, 0.07, STEEL], [3.6, 0.09, paint(p.t.accent)]] as const) { const [x, z] = place(a + o, r - rr * 0.6); b.tube(1, [x, y0, z], p.h - domeH - 0.1, rr, rr, 8, s, { caps: [false, true] }); }
}

function boxTank(p: Part, trim: Surface): void {
  p.each(WALLS, (f) => {
    panels(f, 0, 0, f.w, f.h, Math.max(1, Math.round(f.w / 1.8)), Math.max(1, Math.round(f.h / 1.8)), 0.09, 0.1, trim, () => ({ layer: 'panel', tint: p.color, shade: 0.92 + p.r.next() * 0.1 }));
    p.b.fine(1, () => f.pipe(true, 0.1, f.w - 0.1, Math.min(0.5, f.h * 0.3), 0.09, 0.08, 8, RUST));
  });
  if (p.seen[3]) { p.face(3).inset(0, 0, p.w, p.d, 0.14, 0.05, trim, CHECKER); p.face(3).boss(p.w * 0.3, p.d * 0.5, Math.min(0.6, Math.min(p.w, p.d) * 0.2), 0, 0.05, 18, STEEL); }
}

/** タービン: 台座の上に面取りした車室、端面は軸受と動翼 */
export function turbine(p: Part): void {
  const { b } = p, c = p.color, trim = paint(c), skin: Surface = { layer: 'panel', tint: c };
  if (p.s.shape === 'cyl') {
    const r = p.w / 2; b.tube(1, [p.cx, p.min[1], p.cz], p.h, r - 0.12, r - 0.12, 32, skin, { ao: [0.7, 1] });
    for (let y = 0; y < p.h - 0.2; y += 1.5) b.tube(1, [p.cx, p.min[1] + y, p.cz], 0.28, r, r, 32, trim, { caps: [true, true] });
    b.disc(1, [p.cx, p.max[1], p.cz], r, 1, 32, trim, r * 0.8); b.tube(1, [p.cx, p.max[1] - 0.6, p.cz], 0.6, r * 0.8, r * 0.8, 32, trim, { inward: true, caps: [false, false] });
    rotor(p, 1, [p.cx, p.max[1] - 0.45, p.cz], r * 0.78, 1); return;
  }
  const base = Math.min(p.h * 0.24, 1.5), len = p.long === 0 ? p.w : p.d, wid = p.long === 0 ? p.d : p.w, ch = Math.min(p.h - base, wid) * 0.24;
  const at = (l: number, w: number, y: number): P3 => (p.long === 0 ? [p.min[0] + l, p.min[1] + y, p.min[2] + w] : [p.min[0] + w, p.min[1] + y, p.max[2] - l]);
  b.bevelBox(p.min, [p.max[0], p.min[1] + base, p.max[2]], { layer: 'concreteRough' }, 0.06, { aoBase: 0.72 });
  // 八角断面の車室を、帯フランジと胴板を交互に並べて作る
  const ring = (g: number): [number, number][] => [[g, base], [g, p.h - ch - g * 0.4], [ch + g * 0.4, p.h - g], [wid - ch - g * 0.4, p.h - g], [wid - g, p.h - ch - g * 0.4], [wid - g, base]];
  const n = Math.max(2, Math.round(len / 2)), seg = len / n, fl = 0.24;
  for (let i = 0; i < n; i++) {
    const parts: [number, number, number, Surface][] = [[seg * i, seg * i + fl, 0, trim], [seg * i + fl, seg * (i + 1), 0.16, i % 3 === 1 ? { layer: 'louver', tint: c } : skin]];
    if (i === n - 1) parts[1][1] -= fl, parts.push([len - fl, len, 0, trim]);
    for (const [l0, l1, g, s] of parts) {
      const q = ring(g);
      for (let k = 0; k < q.length - 1; k++) { const [w0, y0] = q[k], [w1, y1] = q[k + 1]; b.quad(at(l1, w0, y0), at(l0, w0, y0), at(l0, w1, y1), at(l1, w1, y1), s); }
      if (g === 0) for (const [l, dir] of [[l0, -1], [l1, 1]] as const) cap(p, at, ring(0), l, dir, trim);
    }
  }
  p.each(p.ends, (f, id) => {
    const r = Math.min(wid, p.h - base) * 0.34, v = base + (p.h - base) * 0.48;
    f.boss(f.w / 2, v, r, -0.0, 0.05, 28, STEEL); f.boss(f.w / 2, v, r * 0.86, -0.012, 0, 28, VOID);
    const c0 = f.at(f.w / 2, v, -0.02); rotor(p, (id >> 1) as 0 | 1 | 2, c0, r * 0.84, id & 1 ? 1 : -1);
  });
}

function cap(p: Part, at: (l: number, w: number, y: number) => P3, q: [number, number][], l: number, dir: number, s: Surface): void {
  const pts = q.map(([w, y]) => at(l, w, y)), quad = (a: P3, b: P3, c: P3, d: P3): void => { if (dir > 0) p.b.quad(a, b, c, d, s); else p.b.quad(d, c, b, a, s); };
  quad(pts[0], pts[5], pts[4], pts[1]); quad(pts[1], pts[4], pts[3], pts[2]);
}

/** 放射状の動翼（静止） */
function rotor(p: Part, axis: 0 | 1 | 2, c: P3, r: number, dir: 1 | -1): void {
  const blades = 16;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2, a2 = a + 0.22, u = axis === 0 ? 1 : 0, v = axis === 2 ? 1 : 2, pt = (ang: number, rr: number, o: number): P3 => { const q: [number, number, number] = [c[0], c[1], c[2]]; q[u] += Math.cos(ang) * rr; q[v] += Math.sin(ang) * rr; q[axis] += o * dir * 0.01; return q; };
    const s: Surface = { layer: 'steel', shade: 0.75 + (i % 2) * 0.2 }, A = pt(a, r * 0.24, 0), B = pt(a, r, 0), C = pt(a2, r, 1), D = pt(a2, r * 0.24, 1);
    p.b.quad(A, B, C, D, s); p.b.quad(D, C, B, A, s);
  }
  p.b.dome([c[0], c[1], c[2]], r * 0.05, r * 0.05, 8, 2, STEEL);
}

/** 冷却塔: ガラリ壁と、天面に落とし込んだ送風機口 */
export function coolingTower(p: Part): void {
  const { b } = p, c = p.color, trim = paint(c), y0 = p.min[1], top = p.max[1];
  if (p.s.shape === 'cyl') {
    const r = p.w / 2, seg = 36, waist = r * 0.86;
    b.tube(1, [p.cx, y0, p.cz], p.h * 0.2, r, r, seg, { layer: 'louver', tint: c }, { ao: [0.7, 1] });
    b.tube(1, [p.cx, y0 + p.h * 0.2, p.cz], p.h * 0.5, r, waist, seg, { layer: 'lining' }); b.tube(1, [p.cx, y0 + p.h * 0.7, p.cz], p.h * 0.3, waist, r * 0.95, seg, { layer: 'lining' });
    b.tube(1, [p.cx, y0 + p.h * 0.18, p.cz], 0.3, r + 0.01, r + 0.01, seg, HAZARD); b.disc(1, [p.cx, top, p.cz], r * 0.95, 1, seg, trim, r * 0.8);
    b.tube(1, [p.cx, top - 1, p.cz], 1, r * 0.8, r * 0.8, seg, VOID, { inward: true }); b.disc(1, [p.cx, top - 1, p.cz], r * 0.8, 1, seg, { layer: 'grate', tint: 0x8d9a99 }); return;
  }
  const basin = Math.min(1, p.h * 0.16), deck = p.h - Math.min(1.2, p.h * 0.18);
  p.each(WALLS, (f) => {
    f.plate(0, 0, f.w, basin, 0, { layer: 'concreteRough' }, [0.7, 0.7, 1, 1]);
    panels(f, 0, basin, f.w, deck, Math.max(1, Math.round(f.w / 2.6)), Math.max(1, Math.round((deck - basin) / 3)), 0.12, 0.15, trim, () => ({ layer: 'louver', tint: c }));
    f.inset(0, deck, f.w, f.h, 0.1, 0.05, trim, { layer: 'panel', tint: c }); f.plate(0, deck, f.w, deck + 0.14, -0.012, HAZARD);
    f.pipe(false, basin, deck, 0.3, 0.12, 0.1, 10, paint(p.t.accent));
  });
  if (!p.seen[3]) return;
  const n = Math.max(1, Math.round((p.long === 0 ? p.w : p.d) / Math.min(p.w, p.d))), len = p.long === 0 ? p.w : p.d, f = p.face(3);
  f.plate(0, 0, p.w, p.d, 0, CHECKER);
  for (let i = 0; i < n; i++) {
    const t = (len * (i + 0.5)) / n, r = Math.min(len / n, p.long === 0 ? p.d : p.w) * 0.38, u = p.long === 0 ? t : p.w / 2, v = p.long === 0 ? p.d / 2 : t;
    f.boss(u, v, r, -0.02, 0, 28, trim, VOID); f.boss(u, v, r * 0.2, -0.04, 0, 12, STEEL);
    const o = f.at(u, v, -0.03); rotor(p, 1, o, r * 0.92, 1);
  }
}

/** 配管束: 断面いっぱいに太さの違う管を並べ、締結枠で束ねる */
export function pipeBox(p: Part): void {
  const { b } = p, axis = p.h > Math.max(p.w, p.d) ? 1 : p.long, u = axis === 0 ? 1 : 0, v = axis === 2 ? 1 : 2;
  const size = [p.w, p.h, p.d], len = size[axis], [su, sv] = [size[u], size[v]], colors: Surface[] = [RUST, paint(0x4d7f78), paint(0xb58a35), { layer: 'duct' }, paint(0x8a4a38), STEEL];
  const inset = Math.min(0.3, Math.min(su, sv) * 0.16), lo = [...p.min] as [number, number, number], hi = [...p.max] as [number, number, number];
  lo[u] += inset; lo[v] += inset; hi[u] -= inset; hi[v] -= inset;
  const isEnd = [0, 1, 2, 3, 4, 5].map((f) => f >> 1 === axis);
  b.box(lo, hi, VOID, { faces: isEnd.map((e) => !e) });
  // 太い束の端は、管の切り口を隠す枠付きの蓋で塞ぐ
  const lid = Math.min(su, sv) > 1.6, cut = lid ? 0.14 : 0;
  if (lid) {
    for (const high of [false, true]) {
      const e0 = [...p.min] as [number, number, number], e1 = [...p.max] as [number, number, number];
      if (high) e0[axis] = e1[axis] - cut; else e1[axis] = e0[axis] + cut;
      b.box(e0, e1, p.t.steel, { faces: [0, 1, 2, 3, 4, 5].map((f) => f !== axis * 2 + (high ? 1 : 0)) });
    }
    p.each(([0, 1, 2, 3, 4, 5] as FaceId[]).filter((f) => isEnd[f]), (f) => panels(f, 0, 0, f.w, f.h, Math.max(1, Math.round(f.w / 2.2)), Math.max(1, Math.round(f.h / 2.2)), 0.1, 0.06, p.t.steel,
      () => (p.r.next() < 0.2 ? { layer: 'louver', tint: 0x8f9a92 } : { layer: 'panel', tint: 0x8f9a92, shade: 0.8 + p.r.next() * 0.22 })));
  } else b.box(lo, hi, { layer: 'machine', tint: 0x8f9a92 }, { faces: isEnd });
  // 外周に沿って管を敷き詰める
  const row = (fixed: 'u' | 'v', high: boolean): void => {
    const span = fixed === 'u' ? sv : su, r0 = Math.min(0.42, Math.min(su, sv) * 0.24), n = Math.max(1, Math.floor(span / (r0 * 2)));
    for (let i = 0; i < n; i++) {
      const r = (span / n / 2) * (0.78 + p.r.next() * 0.22), t = (span * (i + 0.5)) / n, q = high ? (fixed === 'u' ? su : sv) - r : r;
      const from = [...p.min] as [number, number, number]; from[u] += fixed === 'u' ? q : t; from[v] += fixed === 'u' ? t : q; from[axis] += cut;
      b.tube(axis, from, len - cut * 2, r, r, 14, colors[Math.floor(p.r.next() * colors.length)], { caps: [!lid, !lid] });
    }
  };
  row('u', false); row('u', true); row('v', false); row('v', true);
  const n = Math.max(1, Math.round(len / 4)), s = p.t.steel;
  for (let i = 0; i <= n; i++) {
    const a = Math.min(len - 0.18, Math.max(0, (len * i) / n - 0.09)), m0 = [...p.min] as [number, number, number], m1 = [...p.max] as [number, number, number]; m0[axis] += a; m1[axis] = m0[axis] + 0.18;
    const bar = (k: 0 | 1 | 2, side: 0 | 1): void => { const c0 = [...m0] as [number, number, number], c1 = [...m1] as [number, number, number]; if (side) c0[k] = c1[k] - 0.1; else c1[k] = c0[k] + 0.1; b.box(c0, c1, s); };
    bar(u as 0 | 1 | 2, 0); bar(u as 0 | 1 | 2, 1); bar(v as 0 | 1 | 2, 0); bar(v as 0 | 1 | 2, 1);
  }
}

/** 制御卓: 傾いた操作面・計器盤・発光画面 */
export function consoleDesk(p: Part): void {
  const c = 0x8e9b9c, trim = paint(c), tall = p.h > 2.1;
  p.each(WALLS, (f, id) => {
    const front = p.sides.includes(id as 0), base = 0.16;
    f.plate(0, 0, f.w, base, 0.08, DARK); f.reveal(0, 0, f.w, base, 0, 0.08, DARK);
    if (!front) { f.inset(0, base, f.w, f.h, 0.08, 0.04, trim, { layer: 'panel', tint: c }); return; }
    const n = Math.max(1, Math.round(f.w / 1.5)), w = f.w / n, desk = Math.min(1.05, f.h * 0.55);
    for (let i = 0; i < n; i++) {
      const a = w * i, e = a + w;
      f.inset(a, base, e, desk, 0.06, 0.04, trim, { layer: 'machine', tint: c, uvScale: 0.6 });
      f.inset(a, desk, e, f.h, 0.07, 0.06, trim, { layer: 'controlFace', tint: 0xb4beba });
      const sh = f.h - desk - 0.3; if (sh > 0.2) {
        const col = [0x4fe0c0, 0xffb24a, 0x7fd0ff][Math.floor(p.r.next() * 3)], x0 = a + w * 0.16, x1 = a + w * 0.62, y0 = desk + 0.16, y1 = desk + 0.16 + Math.min(sh, 0.8);
        f.block(x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, 0.0, 0.06, DARK); f.plate(x0, y0, x1, y1, -0.012, glow(col, 0.8, p.r.next() < 0.25 ? 2 : undefined));
        for (let k = 0; k < 4; k++) p.b.fine(1, () => f.plate(x0 + 0.05, y0 + 0.06 + k * (y1 - y0) * 0.22, x0 + 0.05 + (x1 - x0 - 0.1) * (0.3 + p.r.next() * 0.65), y0 + 0.1 + k * (y1 - y0) * 0.22, -0.02, glow(col, 3)));
      }
      lamps(f, a + w * 0.68, desk + 0.2, 2, 0.16, p.r, 0.03);
    }
    f.block(0, desk - 0.05, f.w, desk + 0.05, 0, 0.06, STEEL);
  });
  if (p.seen[3]) p.face(3).inset(0, 0, p.w, p.d, 0.08, 0.03, trim, { layer: tall ? 'louver' : 'controlFace', tint: 0xa9b4b0 });
}

/** 瓦礫: 外形の側面を保ちつつ、上面を不規則に崩した山 */
export function debris(p: Part): void {
  const { b } = p, nx = Math.max(3, Math.round(p.w / 0.9)), nz = Math.max(3, Math.round(p.d / 0.9)), s: Surface = { layer: 'rubble' }, hs: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const e = Math.min(i, nx - i, j, nz - j); hs.push(p.h * (e === 0 ? 0.62 + p.r.next() * 0.16 : 0.8 + p.r.next() * 0.2));
  }
  const at = (i: number, j: number): P3 => [p.min[0] + (p.w * i) / nx, p.min[1] + hs[j * (nx + 1) + i], p.min[2] + (p.d * j) / nz];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) b.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), { ...s, shade: 0.85 + p.r.next() * 0.3 });
  const side = (a: P3, c: P3): void => b.quad([a[0], p.min[1], a[2]], [c[0], p.min[1], c[2]], c, a, s, [0.55, 0.55, 1, 1]);
  for (let i = 0; i < nx; i++) { side(at(i, nz), at(i + 1, nz)); side(at(i + 1, 0), at(i, 0)); }
  for (let j = 0; j < nz; j++) { side(at(nx, j + 1), at(nx, j)); side(at(0, j), at(0, j + 1)); }
  // 埋もれた板片と鉄筋
  const n = Math.min(9, 3 + Math.floor(p.w * p.d / 6));
  for (let i = 0; i < n; i++) {
    const w = 0.5 + p.r.next() * 0.8, m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.min[0] + p.w * (0.2 + p.r.next() * 0.6), p.min[1] + p.h * (0.55 + p.r.next() * 0.2), p.min[2] + p.d * (0.2 + p.r.next() * 0.6)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.r.range(-0.7, 0.7), p.r.range(0, 6), p.r.range(-0.7, 0.7))), new THREE.Vector3(1, 1, 1));
    b.setMatrix(m); b.box([-w, -0.1, -w * 0.6], [w, 0.1, w * 0.6], p.r.next() < 0.5 ? { layer: 'concreteRough' } : RUST); b.setMatrix(null);
  }
  for (let i = 0; i < n; i++) {
    const x = p.min[0] + p.w * (0.25 + p.r.next() * 0.5), z = p.min[2] + p.d * (0.25 + p.r.next() * 0.5);
    b.fine(2, () => b.rod([x, p.min[1] + p.h * 0.5, z], [x + p.r.range(-0.4, 0.4), p.max[1], z + p.r.range(-0.4, 0.4)], 0.03, 5, RUST));
  }
}

/** 車両: 小型は搬送台車・フォークリフト、大型は荷台付きトラック */
export function vehicle(p: Part): void {
  const { b } = p, len = p.long === 0 ? p.w : p.d, wid = p.long === 0 ? p.d : p.w, c = [0xc9962e, 0x4d7f88, 0xa94f33, 0x8b9197, 0x5e7a55, 0xb5b9ae][p.v % 6], body = paint(c), flip = (p.v & 1) === 1;
  // 局所座標: l=車長方向, w=車幅, y=高さ
  const box = (l0: number, l1: number, w0: number, w1: number, y0: number, y1: number, s: Surface, r = 0.05, opt?: Parameters<typeof b.bevelBox>[4]): void => {
    const a = flip ? len - l1 : l0, e = flip ? len - l0 : l1;
    const lo: P3 = p.long === 0 ? [p.min[0] + a, p.min[1] + y0, p.min[2] + w0] : [p.min[0] + w0, p.min[1] + y0, p.min[2] + a];
    const hi: P3 = p.long === 0 ? [p.min[0] + e, p.min[1] + y1, p.min[2] + w1] : [p.min[0] + w1, p.min[1] + y1, p.min[2] + e];
    b.bevelBox(lo, hi, s, r, opt); b.box(lo, [hi[0], lo[1] + 0.01, hi[2]], { ...DARK, shade: 0.5 }, { faces: [false, false, true, false, false, false] });
  };
  const wheel = (l: number, r: number): void => {
    const a = flip ? len - l : l, w = Math.min(0.5, wid * 0.16);
    for (const q of [0, wid - w]) {
      const from: P3 = p.long === 0 ? [p.min[0] + a, p.min[1] + r, p.min[2] + q] : [p.min[0] + q, p.min[1] + r, p.min[2] + a];
      b.tube(p.long === 0 ? 2 : 0, from, w, r, r, 18, DARK, { caps: [true, true] });
      const hub: P3 = p.long === 0 ? [from[0], from[1], q ? p.max[2] + 0.004 : p.min[2] - 0.004] : [q ? p.max[0] + 0.004 : p.min[0] - 0.004, from[1], from[2]];
      b.disc(p.long === 0 ? 2 : 0, hub, r * 0.55, q ? 1 : -1, 14, STEEL);
    }
  };
  const big = len > 7, r = Math.min(0.62, p.h * 0.18), sill = r * 1.15;
  // 車台の下は暗い板で塞ぎ、くぐれるように見せない
  box(0.1, len - 0.1, 0.16, wid - 0.16, 0.05, sill + 0.05, { ...DARK, shade: 0.55 }, 0.02);
  if (big) {
    const cab = Math.min(2.5, len * 0.24);
    box(0, cab, 0, wid, sill * 0.7, p.h * 0.86, body, 0.16);
    box(0.02, cab * 0.7, 0.14, wid - 0.14, p.h * 0.84, p.h, { layer: 'louver', tint: c }, 0.05);
    windows(p, flip, len, wid, cab);
    box(cab + 0.12, len, 0, wid, sill, sill + 0.28, paint(0x4c5558), 0.04);
    const y0 = sill + 0.28, n = Math.max(1, Math.round((len - cab) / 2.4)), step = (len - cab - 0.12) / n;
    if (p.v % 3 === 1) for (let i = 0; i < n; i++) box(cab + 0.16 + step * i, cab + 0.08 + step * (i + 1), 0.05, wid - 0.05, y0, p.h - (i % 2) * 0.3, { layer: 'wood' }, 0.03);
    else { box(cab + 0.12, len, 0, wid, y0, p.h, { layer: 'corrugated', tint: c === 0xc9962e ? 0x8b9a94 : c }, 0.06, { edge: STEEL }); }
    for (const l of [cab * 0.5, len * 0.62, len * 0.62 + r * 2.3, len - r * 1.4]) if (l < len - r) wheel(l, r);
  } else {
    box(0, len, 0.05, wid - 0.05, sill, p.h * 0.46, body, 0.12); box(0, len * 0.2, 0, wid, sill * 0.6, p.h * 0.62, { layer: 'panel', tint: 0x59636a }, 0.1);
    box(len * 0.2, len * 0.72, 0.1, wid - 0.1, p.h * 0.46, p.h * 0.94, { ...VOID, shade: 0.8 }, 0.04); box(len * 0.16, len * 0.76, 0.02, wid - 0.02, p.h * 0.92, p.h, body, 0.05);
    for (const l of [len * 0.18, len * 0.7]) for (const q of [0.04, wid - 0.16]) box(l, l + 0.12, q, q + 0.12, p.h * 0.44, p.h * 0.94, body, 0.02);
    box(len * 0.78, len * 0.86, 0.08, wid - 0.08, sill * 0.5, p.h, STEEL, 0.02); box(len * 0.86, len, wid * 0.16, wid * 0.84, sill * 0.5, p.h * 0.62, { layer: 'wood' }, 0.02);
    wheel(len * 0.2, r); wheel(len * 0.7, r);
  }
  lightBar(p, flip, len, wid, p.h * (big ? 0.34 : 0.4));
}

function windows(p: Part, flip: boolean, len: number, wid: number, cab: number): void {
  const front = p.face((p.long === 0 ? (flip ? 1 : 0) : flip ? 5 : 4) as 0), y0 = p.h * 0.5, y1 = p.h * 0.76, pane: Surface = { layer: 'plain', tint: 0x1b2a2e, gloss: 0.25 };
  front.plate(wid * 0.1, y0, wid * 0.9, y1, -0.012, pane); front.plate(wid * 0.14, p.h * 0.24, wid * 0.86, p.h * 0.42, -0.012, { layer: 'louver', tint: 0x7d8688 });
  for (const id of p.sides) { const f = p.face(id), left = (id === 5 || id === 0) !== flip; const a = left ? cab * 0.25 : len - cab * 0.8, e = left ? cab * 0.8 : len - cab * 0.25; f.plate(a, y0, e, y1, -0.012, pane); }
}

function lightBar(p: Part, flip: boolean, _len: number, wid: number, y: number): void {
  const front = p.face((p.long === 0 ? (flip ? 1 : 0) : flip ? 5 : 4) as 0), rear = p.face((p.long === 0 ? (flip ? 0 : 1) : flip ? 4 : 5) as 0);
  for (const u of [wid * 0.12, wid * 0.8]) { front.plate(u, y, u + wid * 0.09, y + 0.16, -0.014, { layer: 'plain', tint: 0xcfd6c8, gloss: 0.4 }); rear.plate(u, y, u + wid * 0.09, y + 0.12, -0.014, glow(0xff3b2f, 0.5)); }
}

/** 発電機・電動機: 冷却フィンの胴体と端子箱、排気管 */
export function generator(p: Part): void {
  const c = p.color, trim = paint(c), base = Math.min(0.45, p.h * 0.18);
  p.each(p.sides, (f) => {
    f.plate(0, 0, f.w, base, 0, { layer: 'concreteRough', shade: 0.85 }, [0.7, 0.7, 1, 1]);
    const n = Math.max(6, Math.round(f.w / 0.28)), a = f.w * 0.12, e = f.w * 0.88, dep = 0.24;
    f.inset(0, base, a, f.h, 0.08, 0.05, trim, trim); f.inset(e, base, f.w, f.h, 0.08, 0.05, trim, trim);
    f.reveal(a, base, e, f.h, 0, dep, trim); f.plate(a, base, e, f.h, dep, { ...trim, shade: 0.5 });
    for (let i = 0; i < n; i++) { const u = a + ((e - a) * (i + 0.5)) / n; f.block(u - 0.045, base, u + 0.045, f.h, 0.01, dep, trim); }
    f.block(a, base + (f.h - base) * 0.46, e, base + (f.h - base) * 0.54, 0, dep, trim);
    if (f.w > 2) { controlBox(f, f.w * 0.5 - 0.5, base + (f.h - base) * 0.56, 1, Math.min(0.8, f.h * 0.28), 0, dep, 0x9aa3a2, p.r); }
  });
  p.each(p.ends, (f) => {
    f.plate(0, 0, f.w, base, 0, { layer: 'concreteRough', shade: 0.85 }); f.inset(0, base, f.w, f.h, 0.18, 0.12, trim, { layer: 'machine', tint: c });
    const r = Math.min(f.w, f.h - base) * 0.3, v = base + (f.h - base) / 2; f.boss(f.w / 2, v, r, 0, 0.12, 24, trim, { layer: 'grate', tint: 0x9aa5a3 }); f.boss(f.w / 2, v, r * 0.3, -0.0, 0.02, 12, STEEL);
  });
  if (p.seen[3]) { const f = p.face(3); f.inset(0, 0, p.w, p.d, 0.12, 0.06, trim, { layer: 'louver', tint: c }); f.boss(p.w * 0.22, p.d * 0.3, 0.24, 0, 0.06, 14, RUST, VOID); }
}

/** 多関節アーム: 台座と防護柵の枠の中に、折り畳んだ腕を収める */
export function robotArm(p: Part): void {
  const { b } = p, c = p.t.accent, arm = paint(c), y0 = p.min[1], base = p.h * 0.24, r = Math.min(p.w, p.d) * 0.36;
  b.bevelBox(p.min, [p.max[0], y0 + base * 0.4, p.max[2]], { layer: 'concreteRough' }, 0.05, { aoBase: 0.72 });
  p.each(WALLS, (f) => { f.plate(0.05, base * 0.12, f.w - 0.05, base * 0.32, -0.012, HAZARD); });
  b.tube(1, [p.cx, y0 + base * 0.4, p.cz], base * 0.6, r, r * 0.9, 24, { layer: 'machine', tint: 0x4d585c }, { caps: [false, true] });
  // 胴と腕は太い箱で外形の大半を埋める
  const k = Math.min(p.w, p.d), hw = k * 0.3, top = p.max[1], mid = y0 + p.h * 0.56, dx = p.long === 0 ? p.w * 0.5 - hw : 0, dz = p.long === 2 ? p.d * 0.5 - hw : 0;
  b.bevelBox([p.cx - hw, y0 + base, p.cz - hw], [p.cx + hw, mid, p.cz + hw], arm, 0.1);
  b.bevelBox([p.cx - Math.max(hw * 0.7, dx), mid - k * 0.06, p.cz - Math.max(hw * 0.7, dz)], [p.cx + Math.max(hw * 0.7, dx), mid + k * 0.42, p.cz + Math.max(hw * 0.7, dz)], arm, 0.12);
  b.bevelBox([p.cx - hw * 0.8, mid + k * 0.4, p.cz - hw * 0.8], [p.cx + hw * 0.8, top, p.cz + hw * 0.8], arm, 0.1);
  for (const [y, rr] of [[mid + k * 0.18, k * 0.26], [y0 + base + k * 0.2, k * 0.24]]) { const ax = p.long === 0 ? 2 : 0, from: [number, number, number] = [p.cx, y, p.cz]; from[ax] -= hw * 1.25; b.tube(ax as 0 | 2, from, hw * 2.5, rr, rr, 20, { layer: 'steel' }, { caps: [true, true], capSurface: { layer: 'machine', tint: 0x4d585c } }); }
  const ex = p.long === 0 ? p.w * 0.36 : 0, ez = p.long === 2 ? p.d * 0.36 : 0;
  for (const s of [-1, 1]) b.tube(1, [p.cx + ex * s, y0 + p.h * 0.3, p.cz + ez * s], mid - y0 - p.h * 0.3, k * 0.09, k * 0.12, 12, STEEL, { caps: [true, true] });
  b.rod([p.cx + hw * 0.6, y0 + base, p.cz + hw * 0.9], [p.cx + hw * 0.6, mid + k * 0.3, p.cz + hw * 0.9], 0.05, 6, DARK);
  b.tube(1, [p.cx, top - 0.12, p.cz], 0.12, 0.16, 0.12, 10, glow(0xffb020, 3, 1), { caps: [false, true] });
}
