/** 建屋の造形: 床・天井・壁・柱・梁・足場・斜路・枠・低い壁。 */
import type { Surface } from './mesh';
import { Face, type FaceId } from './face';
import { CHECKER, HAZARD, Part, STEEL, WALLS, bolts, glow } from './parts';

const cap = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function floor(p: Part, surface: Surface): void {
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, surface);
  p.each(WALLS, (f) => { f.plate(0, 0, f.w, f.h, 0, { layer: 'concreteRough' }); if (f.h > 0.5) f.plate(0, f.h - 0.28, f.w, f.h, 0, { layer: 'concreteRough', shade: 0.8 }); });
  if (p.seen[2]) soffit(p, Math.min(0.45, p.h * 0.5));
}

/** 下から見上げる面: 奥まった折板と、外形下端に揃えた小梁 */
function soffit(p: Part, depth: number): void {
  const f = p.face(2), deck = p.t.ceiling, beam: Surface = { ...p.t.steel, shade: 0.8 };
  f.plate(0, 0, f.w, f.h, depth, deck);
  f.reveal(0, 0, f.w, f.h, 0, depth, beam);
  const alongU = f.w < f.h, len = alongU ? f.h : f.w, wid = alongU ? f.w : f.h, n = Math.max(1, Math.round(len / 7));
  if (wid < 1.5) return;
  for (let i = 0; i <= n; i++) {
    const c = cap((len * i) / n, 0.2, len - 0.2);
    if (alongU) { f.block(0, c - 0.2, f.w, c + 0.2, 0, 0.05, beam); f.block(0, c - 0.05, f.w, c + 0.05, 0.05, depth, beam); }
    else { f.block(c - 0.2, 0, c + 0.2, f.h, 0, 0.05, beam); f.block(c - 0.05, 0, c + 0.05, f.h, 0.05, depth, beam); }
  }
}

export function ceiling(p: Part): void {
  if (p.seen[2]) soffit(p, Math.min(0.55, p.h * 0.55));
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, { layer: 'concreteRough' });
  p.each(WALLS, (f) => f.plate(0, 0, f.w, f.h, 0, { layer: 'concreteRough' }));
}

/** 壁: ワールド座標で揃う 8m 間隔の柱型と、奥まった鏡板 */
export function wall(p: Part, kind: 'wall' | 'wallPanel' | 'wallBrick'): void {
  const concrete: Surface = { layer: 'concreteRough' }, steel = p.t.steel;
  const inner = kind === 'wall' ? p.t.wall : kind === 'wallBrick' ? ({ layer: 'brick' } as Surface) : p.t.panel;
  const post = kind === 'wallPanel' ? steel : kind === 'wallBrick' ? { ...concrete, shade: 0.58 } : concrete, pw = kind === 'wallPanel' ? 0.42 : 0.7;
  const depth = kind === 'wallPanel' ? 0.17 : 0.1, rowH = kind === 'wallPanel' ? 4 : 5.5;
  p.each(WALLS, (f, id) => {
    if (f.w < 2.6 || f.h < 1.6) { f.plate(0, 0, f.w, f.h, 0, f.w < 2.6 ? post : inner); return; }
    // 面の u=0 のワールド座標から、柱型を 8m 格子へ揃える
    const start = id === 0 ? p.min[2] : id === 1 ? -p.max[2] : id === 4 ? -p.max[0] : p.min[0];
    const cuts = [0];
    for (let g = Math.ceil((start + 1.8) / 8) * 8 - start; g < f.w - 1.8; g += 8) cuts.push(g);
    cuts.push(f.w);
    const rows = Math.max(1, Math.round(f.h / rowH)), rh = f.h / rows, girt = kind === 'wallPanel' ? 0.13 : 0.2;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i] + (i === 0 ? pw * 0.3 : pw / 2), c = cuts[i + 1] - (i + 2 === cuts.length ? pw * 0.3 : pw / 2);
      f.plate(cuts[i] - (i === 0 ? 0 : pw / 2), 0, a, f.h, 0, post, [0.8, 0.8, 1, 1]);
      if (i + 2 === cuts.length) f.plate(c, 0, f.w, f.h, 0, post, [0.8, 0.8, 1, 1]);
      for (let j = 0; j < rows; j++) {
        const y0 = rh * j + (j === 0 ? 0 : girt), y1 = rh * (j + 1) - (j === rows - 1 ? 0 : girt);
        if (j > 0) f.plate(a, y0 - girt * 2, c, y0, 0, post);
        f.reveal(a, y0, c, y1, 0, depth, post);
        f.plate(a, y0, c, y1, depth, bayPanel(p, kind, inner, j, c - a, y1 - y0), [0.82, 0.82, 1, 1]);
      }
    }
    // 腰帯: 接地する壁だけ、床際の巾木と塗り帯
    if (p.min[1] <= p.s.min[1] && f.h > 3.4 && kind !== 'wallPanel') {
      f.block(0, 0, f.w, 0.32, 0, 0.1, { ...concrete, shade: 0.72 });
      f.plate(0, 1.05, f.w, 1.23, -0.012, { layer: 'paint', tint: p.t.accent });
    }
  });
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, concrete);
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, concrete);
}

/** 柱間ごとの変化: 色あせ・通風ガラリ・錆びた張り替え板 */
function bayPanel(p: Part, kind: string, base: Surface, row: number, w: number, h: number): Surface {
  const q = p.r.next();
  if (kind === 'wallPanel' && w > 3 && h > 2) {
    if (q < 0.07) return { layer: 'louver', tint: 0x9aa39f };
    if (q < 0.15) return { layer: 'rust' };
    if (q < 0.21 && row > 0) return { layer: 'panel', tint: 0x7f8c88 };
  }
  // 打ち直しや補修で色の違う区画を混ぜ、広い壁を単調に見せない
  if (kind === 'wall' && w > 3 && q < 0.13) return { layer: 'concreteRough', shade: 0.86 };
  return { ...base, shade: (q > 0.82 ? 0.74 : 0.86) + p.r.next() * 0.18 };
}

export function pillar(p: Part): void {
  const { b, t } = p, size = Math.max(p.w, p.d), concrete: Surface = { layer: 'concreteRough' };
  if (p.s.shape === 'cyl') {
    b.tube(1, [p.cx, p.min[1], p.cz], p.h, p.w / 2, p.w / 2, 18, concrete, { caps: [false, true], ao: [0.75, 1] });
    if (p.h > 3) b.tube(1, [p.cx, p.min[1] + 0.35, p.cz], 1, p.w / 2 + 0.005, p.w / 2 + 0.005, 18, HAZARD);
    return;
  }
  // 壁際の付け柱や細い柱は鉄骨、太い独立柱はコンクリート＋鋼製の角当て
  if (size <= 1.9 || p.h < 3) {
    const web = p.w >= p.d ? 2 : 0; // 幅広の側へフランジを向ける
    const s = t.steel, core: Surface = { ...s, shade: 0.62 }, k = Math.min(0.16, Math.min(p.w, p.d) * 0.16);
    const f1 = web === 2 ? ([4, 5] as const) : ([0, 1] as const), f2 = web === 2 ? ([0, 1] as const) : ([4, 5] as const);
    // フランジ面は外形いっぱい、ウェブ側は溝にして H 形に見せる（奥は塞ぐ）
    p.each(f1, (f) => f.plate(0, 0, f.w, f.h, 0, s, [0.75, 0.75, 1, 1]));
    p.each(f2, (f) => {
      const dep = Math.min(f.w, web === 2 ? p.w : p.d) * 0.32;
      f.plate(0, 0, k, f.h, 0, s); f.plate(f.w - k, 0, f.w, f.h, 0, s);
      f.reveal(k, 0, f.w - k, f.h, 0, dep, s); f.plate(k, 0, f.w - k, f.h, dep, core);
      p.b.fine(1, () => { for (let y = 2.4; y < f.h - 1; y += 3.2) f.block(k, y, f.w - k, y + 0.06, 0.02, dep, s); });
    });
    if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, s);
    if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, s);
    if (p.h > 4) p.each(f1, (f) => { f.plate(0, 0.4, f.w, 1.5, -0.014, HAZARD); bolts(f, f.w * 0.18, 0.2, f.w * 0.82, 0.2, 2, 0, STEEL, 0.06); });
    return;
  }
  p.each(WALLS, (f) => {
    f.inset(0, 0, f.w, f.h, 0.28, 0.06, concrete, { ...concrete, shade: 0.92 });
    if (p.h > 4) { f.plate(0, 0.3, f.w, 1.6, -0.014, HAZARD); f.plate(0, 1.6, f.w, 1.68, -0.02, STEEL); }
    for (let y = 5; y < f.h - 1; y += 5) f.plate(0, y, f.w, y + 0.25, -0.012, { ...t.steel });
  });
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, concrete);
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, concrete);
}

export function beam(p: Part): void {
  const s = p.t.steel, vertical = p.h > Math.max(p.w, p.d);
  if (vertical) { pillar(p); return; }
  const [a, c] = p.sides, k = Math.min(0.18, p.h * 0.18);
  p.each([a, c], (f) => {
    const dep = Math.min(0.32, (p.long === 0 ? p.d : p.w) * 0.32);
    f.plate(0, 0, f.w, k, 0, s); f.plate(0, f.h - k, f.w, f.h, 0, s);
    f.reveal(0, k, f.w, f.h - k, 0, dep, s); f.plate(0, k, f.w, f.h - k, dep, { ...s, shade: 0.78 });
    const n = Math.max(1, Math.round(f.w / 3));
    p.b.fine(1, () => { for (let i = 1; i < n; i++) { const u = (f.w * i) / n; f.block(u - 0.04, k, u + 0.04, f.h - k, 0.03, dep, s); } });
    if (f.w > 12 && f.h > 1.2) f.plate(f.w * 0.5 - 1.6, k + 0.1, f.w * 0.5 + 1.6, f.h - k - 0.1, dep - 0.008, HAZARD);
  });
  p.each(p.ends, (f) => f.plate(0, 0, f.w, f.h, 0, s));
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, s);
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, { ...s, shade: 0.85 });
}

/** 歩廊: 格子床・側面の溝形鋼・下面の根太 */
export function catwalk(p: Part): void {
  const s = p.t.steel;
  if (p.seen[3]) { const f = p.face(3), e = Math.min(0.16, f.w * 0.2, f.h * 0.2); f.ring(0, 0, f.w, f.h, e, e, f.w - e, f.h - e, 0, { layer: 'paint', tint: 0xc9992c }); f.plate(e, e, f.w - e, f.h - e, 0, { layer: 'grate', tint: 0xa9b4b2, uvScale: 1.3 }); }
  p.each(WALLS, (f) => { const k = f.h * 0.2; f.plate(0, 0, f.w, k, 0, s); f.plate(0, f.h - k, f.w, f.h, 0, s); f.reveal(0, k, f.w, f.h - k, 0, 0.08, s); f.plate(0, k, f.w, f.h - k, 0.08, { ...s, shade: 0.8 }); });
  if (p.seen[2]) under(p, 0.22);
}

function under(p: Part, depth: number): void {
  const f = p.face(2), s: Surface = { ...p.t.steel, shade: 0.75 }, d = Math.min(depth, p.h * 0.5);
  f.plate(0, 0, f.w, f.h, d, { layer: 'panel', tint: 0x6d7675 });
  f.reveal(0, 0, f.w, f.h, 0, d, s);
  const alongU = f.w < f.h, len = alongU ? f.h : f.w, n = Math.max(1, Math.round(len / 2.4));
  p.b.fine(1, () => { for (let i = 1; i < n; i++) { const c = (len * i) / n; if (alongU) f.block(0, c - 0.07, f.w, c + 0.07, 0, d, s); else f.block(c - 0.07, 0, c + 0.07, f.h, 0, d, s); } });
}

/** 作業床: 縞鋼板の天面、縁の警戒縞、側面の補強リブ */
export function platform(p: Part, top: Surface = CHECKER): void {
  const s = p.t.steel;
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, top);
  p.each(WALLS, (f) => {
    const lip = Math.min(0.3, f.h * 0.4);
    f.plate(0, f.h - lip, f.w, f.h, 0, HAZARD);
    if (f.h < 0.9) { f.plate(0, 0, f.w, f.h - lip, 0, s); return; }
    const y1 = f.h - lip, n = Math.max(1, Math.round(f.w / 2.6));
    f.reveal(0, 0, f.w, y1, 0, 0.14, s);
    f.plate(0, 0, f.w, y1, 0.14, f.h > 2 ? { layer: 'machine', tint: 0x8d9896 } : { layer: 'panel', tint: 0x87918f }, [0.75, 0.75, 1, 1]);
    for (let i = 0; i <= n; i++) { const u = cap((f.w * i) / n, 0.09, f.w - 0.09); f.block(u - 0.09, 0, u + 0.09, y1, 0, 0.14, s); }
  });
  if (p.seen[2]) under(p, 0.35);
}

export function ramp(p: Part): void {
  const { b, min, max } = p, dir = p.s.rampDir ?? '+x', x = dir[1] === 'x', up = dir[0] === '+', s = p.t.steel;
  const hi = max[1], lo = min[1], run = x ? p.w : p.d, wide = x ? p.d : p.w;
  // 走行面を上り方向 t と幅方向 q で描く
  const at = (t: number, q: number, dy = 0): [number, number, number] => {
    const a = up ? t : run - t, y = lo + (hi - lo) * (t / run) + dy;
    return x ? [min[0] + a, y, min[2] + q] : [min[0] + q, y, min[2] + a];
  };
  const strip = (t0: number, t1: number, q0: number, q1: number, dy: number, sf: Surface): void => {
    const flip = x === up, a = at(t0, q0, dy), c = at(t0, q1, dy), d = at(t1, q1, dy), e = at(t1, q0, dy);
    if (flip) b.quad(a, c, d, e, sf); else b.quad(c, a, e, d, sf);
  };
  const edge = Math.min(0.35, wide * 0.1);
  strip(0, run, edge, wide - edge, 0, CHECKER);
  strip(0, run, 0, edge, 0, HAZARD); strip(0, run, wide - edge, wide, 0, HAZARD);
  const n = Math.floor(run / 1.6);
  for (let i = 1; i < n; i++) b.fine(2, () => { const t = (run * i) / n; strip(t - 0.05, t + 0.05, edge, wide - edge, 0.012, { layer: 'steel', shade: 0.9 }); });
  // 側面の三角壁
  const tri = (q: number, face: 1 | -1): void => {
    const a = at(0, q), c = at(run, q), d: [number, number, number] = x ? [c[0], lo, c[2]] : [c[0], lo, c[2]];
    const ccw = (x === up) === (face > 0);
    const base = b.vertexCount, sf: Surface = { layer: 'panel', tint: s.tint }, nn = x ? [0, 0, face] : [face, 0, 0];
    for (const v of ccw ? [a, d, c] : [d, a, c]) b.vertex(v[0], v[1], v[2], nn[0], nn[1], nn[2], (x ? v[0] : v[2]) / 4, v[1] / 4, sf, v[1] < lo + 0.1 ? 0.75 : 1);
    b.tri(base, base + 1, base + 2);
  };
  tri(wide, x ? 1 : 1); tri(0, -1);
  const back = (dir === '+x' ? 1 : dir === '-x' ? 0 : dir === '+z' ? 5 : 4) as FaceId;
  if (p.seen[back]) { const f = p.face(back); f.inset(0, 0, f.w, f.h, 0.3, 0.1, s, { layer: 'panel', tint: 0x87918f }); }
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, { layer: 'panel', tint: 0x6d7675 });
}

/** 隔壁を収める厚い枠。警戒縞と縦の案内灯 */
export function barrierFrame(p: Part): void {
  const s: Surface = { layer: 'paint', tint: 0x59666a };
  p.each(WALLS, (f) => {
    if (f.w < 0.9 || f.h < 0.9) { f.plate(0, 0, f.w, f.h, 0, HAZARD); return; }
    const m = Math.min(0.3, Math.min(f.w, f.h) * 0.22), tall = f.h > f.w;
    f.ring(0, 0, f.w, f.h, m, m, f.w - m, f.h - m, 0, HAZARD);
    f.reveal(m, m, f.w - m, f.h - m, 0, 0.1, s);
    f.plate(m, m, f.w - m, f.h - m, 0.1, { layer: 'machine', tint: 0x7d8a8c });
    if (tall && f.w > 1) for (let y = 1.4; y < f.h - 1; y += 1.7) f.block(f.w / 2 - 0.05, y, f.w / 2 + 0.05, y + 0.6, 0.02, 0.1, glow(0xffb020, 1.6, 4));
  });
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, HAZARD);
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, s);
}

export function lowWall(p: Part): void {
  const c: Surface = { layer: 'concreteRough' }, k = Math.min(0.12, Math.min(p.w, p.d) * 0.2), [x0, y0, z0] = p.min, [x1, y1, z1] = p.max;
  const lip = Math.min(0.3, p.h * 0.3), m = Math.max(y0, y1 - lip);
  p.b.box([x0, y0, z0], [x1, y0 + 0.35, z1], { ...c, shade: 0.9 }, { aoBase: 0.7 });
  p.b.box([x0 + k, y0 + 0.35, z0 + k], [x1 - k, m, z1 - k], c, { faces: [true, true, false, false, true, true] });
  p.b.bevelBox([x0, m, z0], [x1, y1, z1], HAZARD, 0.05, { top: c });
  p.b.box([x0, m, z0], [x1, m + 0.01, z1], c, { faces: [false, false, true, false, false, false] });
}

export function pedestal(p: Part): void {
  const c: Surface = { layer: 'concreteRough' };
  if (p.s.shape === 'cyl') {
    const r = p.w / 2; p.b.tube(1, [p.cx, p.min[1], p.cz], p.h * 0.6, r, r, 24, c, { ao: [0.72, 1] });
    p.b.tube(1, [p.cx, p.min[1] + p.h * 0.6, p.cz], p.h * 0.4, r, r, 24, HAZARD, { caps: [false, true], capSurface: CHECKER });
    return;
  }
  p.b.bevelBox(p.min, p.max, c, 0.08, { aoBase: 0.72, top: p.h > 1.4 ? CHECKER : c });
  p.each(WALLS, (f) => { f.plate(0.08, Math.max(0, f.h - 0.36), f.w - 0.08, f.h - 0.1, -0.012, HAZARD); });
  if (p.seen[3]) p.b.fine(2, () => { for (const [u, v] of [[0.3, 0.3], [p.w - 0.3, 0.3], [0.3, p.d - 0.3], [p.w - 0.3, p.d - 0.3]]) p.face(3).boss(u, v, 0.09, 0, 0.02, 6, STEEL); });
}

export function glassWall(p: Part): void {
  const s: Surface = { layer: 'paint', tint: 0x4e5a5c }, thin = p.w < p.d ? 0 : 2;
  p.each(thin === 0 ? [0, 1] : [4, 5], (f) => {
    const n = Math.max(1, Math.round(f.w / 2.2)), rows = Math.max(1, Math.round(f.h / 2.4)), k = 0.09;
    for (let i = 0; i <= n; i++) { const u = cap((f.w * i) / n, k, f.w - k); f.block(u - k, 0, u + k, f.h, 0, 0.12, s); }
    for (let j = 0; j <= rows; j++) { const v = cap((f.h * j) / rows, k, f.h - k); f.block(0, v - k, f.w, v + k, 0.02, 0.12, s); }
    new Face(p.glass, p.min, p.max, f.id).plate(0, 0, f.w, f.h, 0.1, { layer: 'windowGrid', tint: 0x9fd0cc, uvScale: 3, gloss: 0.4 });
  });
  p.each(thin === 0 ? [4, 5] : [0, 1], (f) => f.plate(0, 0, f.w, f.h, 0, s));
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, s);
  if (p.seen[2]) p.face(2).plate(0, 0, p.w, p.d, 0, s);
}

/** 水槽: 縁と、わずかに下がった水面 */
export function pool(p: Part): void {
  const c: Surface = { layer: 'concreteRough', shade: 0.85 };
  if (p.seen[3]) p.face(3).plate(0, 0, p.w, p.d, 0, { layer: 'water', wet: 0, gloss: 0.8 });
  p.each(WALLS, (f) => f.plate(0, 0, f.w, f.h, 0, c));
}

