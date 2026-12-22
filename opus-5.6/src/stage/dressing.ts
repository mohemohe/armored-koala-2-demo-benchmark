import type { DecorType, SolidLook } from '../core/types';
import { around, mid, SIDES, type ArrowDir, type SectorBuilder, type Side } from './builder';
import { SECTORS, type Range, type Room } from './layout';

/** 壁沿いに走る配管・ダクト・ケーブル棚。y は床からの高さ */
export interface RunStyle { type: 'pipe' | 'duct' | 'cable'; y: number; size: number; offset?: number; sides?: Side[]; color?: number; variant?: number }
/** 柱間に貼る小物。y は床からの高さ範囲、w/h は寸法範囲 */
export interface PanelStyle { type: DecorType; w: Range; h: Range; y: Range; depth: number; weight: number; color?: number }

export interface DressStyle {
  /** 付け柱（衝突あり）。壁の長手方向 every m ごと */
  pilaster?: { look: SolidLook; every: number; w: number; d: number; sides?: Side[] };
  runs?: RunStyle[];
  panels?: PanelStyle[];
  /** 柱間ごとに試みる小物の数 */
  panelsPerBay?: number;
  truss?: { every: number; along: 'x' | 'z'; depth: number };
  ceiling?: { type: 'skylight' | 'fan' | 'vent' | 'duct' | 'hook' | 'chain'; size: Range; drop?: number; count: number }[];
  /** 100m2 あたりの床の汚れ・亀裂 */
  grime?: number;
}

const RUST = 0x7a4a30, STEEL = 0x6d7a78;

const alongOf = (r: Room, side: Side): Range => (side === 'n' || side === 's' ? r.x : r.z);

/** 開口を避けて壁の長手方向を区切る */
function freeSpans(s: SectorBuilder, r: Room, side: Side, y: Range, margin: number): Range[] {
  let spans: Range[] = [alongOf(r, side)];
  for (const o of s.openingsOn(r, side)) {
    if (o.y[1] + 1.6 < y[0] || o.y[0] - 1.6 > y[1]) continue;
    const cut = side === 'n' || side === 's' ? o.x : o.z;
    spans = spans.flatMap(([a, b]): Range[] => [[a, Math.min(b, cut[0] - margin)], [Math.max(a, cut[1] + margin), b]]).filter(([a, b]) => b - a > 1.5) as Range[];
  }
  return spans;
}

function pilasters(s: SectorBuilder, i: number, st: NonNullable<DressStyle['pilaster']>): void {
  const r = s.room(i);
  for (const side of st.sides ?? SIDES) {
    const [a, b] = alongOf(r, side);
    const n = Math.max(1, Math.round((b - a) / st.every));
    const doors = s.openingsOn(r, side);
    for (let k = 1; k < n; k++) {
      const c = a + ((b - a) * k) / n;
      const isX = side === 'n' || side === 's';
      if (doors.some((o) => c > (isX ? o.x : o.z)[0] - 2.4 && c < (isX ? o.x : o.z)[1] + 2.4)) continue;
      const deep: Range = side === 'n' ? [r.z[0] - 0.2, r.z[0] + st.d] : side === 's' ? [r.z[1] - st.d, r.z[1] + 0.2]
        : side === 'w' ? [r.x[0] - 0.2, r.x[0] + st.d] : [r.x[1] - st.d, r.x[1] + 0.2];
      if (isX) s.span(st.look, around(c, st.w), r.y, deep); else s.span(st.look, deep, r.y, around(c, st.w));
    }
  }
}

function runs(s: SectorBuilder, i: number, list: readonly RunStyle[]): void {
  const r = s.room(i);
  for (const run of list) {
    const y: Range = [r.y[0] + run.y - run.size / 2, r.y[0] + run.y + run.size / 2];
    for (const side of run.sides ?? SIDES) {
      for (const span of freeSpans(s, r, side, y, 1.6)) {
        s.onWall(i, side, run.type, [span[0] + 0.2, span[1] - 0.2], y, run.size, {
          offset: run.offset ?? 0.1, axis: true, color: run.color ?? (run.type === 'pipe' ? RUST : STEEL), variant: run.variant,
        });
      }
    }
  }
}

function panels(s: SectorBuilder, i: number, list: readonly PanelStyle[], bay: number, perBay: number): void {
  const r = s.room(i), rng = s.rng;
  const total = list.reduce((a, p) => a + p.weight, 0);
  for (const side of SIDES) {
    const [a, b] = alongOf(r, side);
    const n = Math.max(1, Math.round((b - a) / bay)), w = (b - a) / n;
    for (let k = 0; k < n; k++) for (let j = 0; j < perBay; j++) {
      let pick = rng.next() * total, p = list[0];
      for (const c of list) { pick -= c.weight; p = c; if (pick <= 0) break; }
      const pw = Math.min(rng.range(...p.w), w - 2.4), ph = rng.range(...p.h);
      const c = a + w * k + rng.range(1.2 + pw / 2, w - 1.2 - pw / 2);
      const base = r.y[0] + rng.range(...p.y);
      s.onWall(i, side, p.type, around(c, pw), [base, base + ph], p.depth, { offset: 0.02 + j * 0.03, color: p.color, variant: Math.floor(rng.next() * 6) });
    }
  }
}

function trusses(s: SectorBuilder, r: Room, t: NonNullable<DressStyle['truss']>): void {
  const span = t.along === 'x' ? r.x : r.z, across = t.along === 'x' ? r.z : r.x;
  const n = Math.max(1, Math.round((span[1] - span[0]) / t.every));
  const y: Range = [r.y[1] - t.depth, r.y[1] - 0.05];
  for (let k = 1; k < n; k++) {
    const c = around(span[0] + ((span[1] - span[0]) * k) / n, 0.8);
    if (t.along === 'x') s.decor('truss', c, y, across, '+z', { color: STEEL }); else s.decor('truss', across, y, c, '+x', { color: STEEL });
  }
}

/** 床の汚れ。形状の下に隠れたものも混ざるが、床面より上へは出ない */
function grime(s: SectorBuilder, r: Room, density: number): void {
  const area = (r.x[1] - r.x[0]) * (r.z[1] - r.z[0]);
  const n = Math.round((area / 100) * density);
  for (let k = 0; k < n; k++) {
    const type = s.rng.next() < 0.7 ? 'stain' : 'crack', size = s.rng.range(2.5, 7);
    s.floorMark(type, s.rng.range(r.x[0] + 4, r.x[1] - 4), s.rng.range(r.z[0] + 4, r.z[1] - 4), size, size * s.rng.range(0.6, 1.3), r.y[0], Math.floor(s.rng.next() * 6));
  }
}

/** 壁・天井・床の仕上げを一括で施す */
export function dress(s: SectorBuilder, i: number, st: DressStyle): void {
  const r = s.room(i);
  if (st.pilaster) pilasters(s, i, st.pilaster);
  if (st.runs) runs(s, i, st.runs);
  if (st.panels) panels(s, i, st.panels, st.pilaster?.every ?? 12, st.panelsPerBay ?? 1);
  if (st.truss) trusses(s, r, st.truss);
  for (const c of st.ceiling ?? []) {
    for (let k = 0; k < c.count; k++) {
      const x = s.rng.range(r.x[0] + 6, r.x[1] - 6), z = s.rng.range(r.z[0] + 6, r.z[1] - 6);
      const w = s.rng.range(...c.size), d = c.type === 'skylight' ? w * 0.6 : w, drop = c.drop ?? 0.4;
      s.decor(c.type, around(x, w), [r.y[1] - drop, r.y[1] - 0.02], around(z, d), '-y', { variant: Math.floor(s.rng.next() * 4) });
    }
  }
  if (st.grime) grime(s, r, st.grime);
}

const ARROW_OF: Record<Side, ArrowDir> = { n: '-z', s: '+z', w: '-x', e: '+x' };

/** 開口の上の行き先表示、進行方向なら床の矢印、足元の警戒縞 */
export function doorSign(s: SectorBuilder, i: number, openingId: string, forward: boolean): void {
  const r = s.room(i), o = s.opening(openingId);
  const side = SIDES.find((k) => s.openingsOn(r, k).includes(o));
  if (!side) return;
  const dest = SECTORS.find((p) => p.id === (o.a === s.id ? o.b : o.a))!;
  const isX = side === 'n' || side === 's', along = isX ? o.x : o.z, c = mid(along);
  const text = `${dest.id}\n${dest.name}`, color = forward ? 0x2fb8a0 : 0x8a9490;
  const top = o.y[1] + 1.8;
  const put = (a: Range, y: Range): void => {
    const d: Range = side === 'n' ? [r.z[0], r.z[0] + 0.25] : side === 's' ? [r.z[1] - 0.25, r.z[1]] : side === 'w' ? [r.x[0], r.x[0] + 0.25] : [r.x[1] - 0.25, r.x[1]];
    const dir = ({ n: '+z', s: '-z', w: '+x', e: '-x' } as const)[side];
    if (isX) s.decor('sign', a, y, d, dir, { text, color }); else s.decor('sign', d, y, a, dir, { text, color });
  };
  if (top + 2.2 < r.y[1]) put(around(c, 7), [top, top + 2.2]);
  else {
    const lim = isX ? r.x : r.z, left = along[0] - 6.4 > lim[0];
    put(left ? [along[0] - 6.2, along[0] - 1.8] : [along[1] + 1.8, along[1] + 6.2], [o.y[0] + 4.2, o.y[0] + 5.8]);
  }
  const face = side === 'n' ? r.z[0] : side === 's' ? r.z[1] : side === 'w' ? r.x[0] : r.x[1];
  const into = side === 'n' || side === 'w' ? 1 : -1;
  if (Math.abs(o.y[0] - r.y[0]) < 0.1) {
    const at = face + into * 1.6;
    if (isX) s.floorMark('hazardStripe', c, at, along[1] - along[0], 1.2, o.y[0]); else s.floorMark('hazardStripe', at, c, 1.2, along[1] - along[0], o.y[0]);
    if (forward) for (const k of [6, 13]) {
      if (isX) s.floorArrow(c, face + into * k, o.y[0], ARROW_OF[side]); else s.floorArrow(face + into * k, c, o.y[0], ARROW_OF[side]);
    }
  }
}

/** 壁に区画番号を大書する */
export function sectorNumber(s: SectorBuilder, i: number, side: Side, along: number, y: number, size = 6): void {
  s.onWall(i, side, 'sign', around(along, size), [y, y + size * 0.55], 0.12, { text: `${s.id}\n${s.plan.nameEn}`, color: 0xd9d2bd, variant: 1 });
}

/** 高所の縁に沿った警戒縞 */
export function edgeStripe(s: SectorBuilder, x: Range, z: Range, y: number): void {
  s.decor('hazardStripe', x, [y, y + 0.04], z, '+y');
}

