import { Rng, yawOf } from '../core/math';
import type {
  DecorDef, DecorType, EnemySpawnDef, GuideKind, GuideNode, LightKind, RampDir, SolidDef, SolidLook, StageDef, Vec3Tuple,
} from '../core/types';
import { BARRIERS, INNER_OPENINGS, PORTALS, SECTORS, WALL, type OpeningPlan, type Range, type Room, type SectorPlan } from './layout';

/**
 * 装飾 (DecorDef) の約束事 — 描画側と共有する解釈:
 *  - 壁面の装飾: dir = 壁から室内へ向く法線。min/max はその装飾が占める薄い直方体。
 *  - pipe / cable / duct / truss / railing: dir = 長手方向の軸。断面は min/max の残り2軸。
 *  - 床面のシール (arrow / stain / crack / hazardStripe): dir='+y'。厚さ 0.04m。
 *  - 天井の装飾 (lamp / skylight / fan / vent): dir='-y'。
 *  - arrow: variant = 指す世界方向 (ARROW の値)。貼る面は dir が決める。
 *  - sign / poster: text は改行 \n 区切り。1行目が大きい見出し。
 */
export const ARROW = { '+x': 0, '-x': 1, '+z': 2, '-z': 3, '+y': 4, '-y': 5 } as const;
export type ArrowDir = keyof typeof ARROW;

export type Side = 'n' | 's' | 'w' | 'e';
export const SIDES: readonly Side[] = ['n', 's', 'w', 'e'];
export const INWARD: Record<Side, '+x' | '-x' | '+z' | '-z'> = { n: '+z', s: '-z', w: '+x', e: '-x' };

export interface Rect { x: Range; z: Range }

export interface ShellStyle {
  floor: SolidLook;
  ceiling?: SolidLook;
  /** 壁の [下段, 上段, 床から切り替わる高さ] */
  wall: [SolidLook, SolidLook, number];
  /** 床を張らない範囲（浅水槽・穴）。底は呼び出し側で必ず塞ぐ */
  floorHoles?: Rect[];
  ceilingThickness?: number;
  variant?: number;
}

/** 矩形から穴を切り抜き、残りを重ならない矩形へ分割する */
export function cutRects(outer: Rect, holes: readonly Rect[]): Rect[] {
  let parts: Rect[] = [outer];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const p of parts) {
      const x0 = Math.max(p.x[0], h.x[0]), x1 = Math.min(p.x[1], h.x[1]);
      const z0 = Math.max(p.z[0], h.z[0]), z1 = Math.min(p.z[1], h.z[1]);
      if (x0 >= x1 || z0 >= z1) { next.push(p); continue; }
      if (p.z[0] < z0) next.push({ x: p.x, z: [p.z[0], z0] });
      if (z1 < p.z[1]) next.push({ x: p.x, z: [z1, p.z[1]] });
      if (p.x[0] < x0) next.push({ x: [p.x[0], x0], z: [z0, z1] });
      if (x1 < p.x[1]) next.push({ x: [x1, p.x[1]], z: [z0, z1] });
    }
    parts = next;
  }
  return parts;
}

const overlaps = (a: Range, b: Range, margin = 0): boolean => a[0] < b[1] + margin && b[0] < a[1] + margin;
export const mid = (r: Range): number => (r[0] + r[1]) / 2;
export const around = (c: number, size: number): Range => [c - size / 2, c + size / 2];

/** 1区画分の形状・装飾・照明・敵・誘導節点を組み立てる作業台 */
export class SectorBuilder {
  readonly plan: SectorPlan;
  readonly rng: Rng;
  /** この区画の壁に開く全開口（区画内の部屋間も含む） */
  readonly openings: OpeningPlan[];

  constructor(readonly stage: StageDef, readonly id: string) {
    const plan = SECTORS.find((s) => s.id === id);
    if (!plan) throw new Error(`未定義の区画: ${id}`);
    this.plan = plan;
    this.rng = new Rng(0x4b0a1a + Number(id.slice(1)) * 7919);
    this.openings = [...PORTALS, ...INNER_OPENINGS].filter((p) => p.a === id || p.b === id);
  }

  room(i = 0): Room { return this.plan.rooms[i]; }

  // ───────── 衝突形状 ─────────

  private push(shape: SolidDef['shape'], look: SolidLook, x: Range, y: Range, z: Range, variant?: number, rampDir?: RampDir): void {
    if (!(x[0] < x[1] && y[0] < y[1] && z[0] < z[1])) throw new Error(`${this.id}: 寸法が不正な ${look} x${x} y${y} z${z}`);
    this.stage.solids.push({
      shape, look, sector: this.id, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]],
      ...(rampDir ? { rampDir } : {}), ...(variant === undefined ? {} : { variant }),
    });
  }

  /** 範囲指定の直方体 */
  span(look: SolidLook, x: Range, y: Range, z: Range, variant?: number): void { this.push('box', look, x, y, z, variant); }

  /** 中心と寸法で置く直方体。y は底面 */
  block(look: SolidLook, cx: number, cz: number, w: number, d: number, y: number, h: number, variant?: number): void {
    this.push('box', look, around(cx, w), [y, y + h], around(cz, d), variant);
  }

  /** 縦円柱。y は底面 */
  cyl(look: SolidLook, cx: number, cz: number, r: number, y: number, h: number, variant?: number): void {
    this.push('cyl', look, [cx - r, cx + r], [y, y + h], [cz - r, cz + r], variant);
  }

  /** dir の向きへ y[0]→y[1] に上る斜路 */
  ramp(x: Range, y: Range, z: Range, dir: RampDir, look: SolidLook = 'ramp'): void { this.push('ramp', look, x, y, z, undefined, dir); }

  /** 上面 top・厚さ thick の床板。holes は抜く */
  slab(look: SolidLook, x: Range, z: Range, top: number, thick: number, holes: readonly Rect[] = [], variant?: number): void {
    for (const r of cutRects({ x, z }, holes)) this.span(look, r.x, [top - thick, top], r.z, variant);
  }

  /** 床板と、それを支える柱（地面 base から床板の下面まで） */
  deck(look: SolidLook, x: Range, z: Range, top: number, thick: number, base: number, posts: readonly [number, number][], postSize = 1.2): void {
    this.slab(look, x, z, top, thick);
    for (const [px, pz] of posts) this.block('pillar', px, pz, postSize, postSize, base, top - thick - base);
  }

  /** 同じ寸法の箱を積む。levels 段、段ごとに variant を変える */
  stack(look: SolidLook, cx: number, cz: number, w: number, d: number, y: number, h: number, levels: number, variant = 0): void {
    for (let i = 0; i < levels; i++) this.block(look, cx, cz, w, d, y + h * i, h, (variant + i * 3) % 6);
  }

  // ───────── 外殻 ─────────

  /** 部屋 i の床・壁・天井を、登録済みの開口を切り抜いて作る */
  shell(i: number, style: ShellStyle): void {
    const r = this.room(i);
    const ox: Range = [r.x[0] - WALL, r.x[1] + WALL], oz: Range = [r.z[0] - WALL, r.z[1] + WALL];
    const inner = (o: OpeningPlan): Rect => ({ x: o.x, z: o.z });
    const floorCuts = this.openings.filter((o) => o.axis === 'y' && overlaps(o.y, [r.y[0] - WALL, r.y[0]])).map(inner);
    this.slab(style.floor, ox, oz, r.y[0], WALL, [...floorCuts, ...(style.floorHoles ?? [])], style.variant);
    const t = style.ceilingThickness ?? 1;
    const ceilCuts = this.openings.filter((o) => o.axis === 'y' && overlaps(o.y, [r.y[1], r.y[1] + t])).map(inner);
    this.slab(style.ceiling ?? 'ceiling', ox, oz, r.y[1] + t, t, ceilCuts);
    for (const side of SIDES) this.wall(r, side, style);
  }

  private wall(r: Room, side: Side, style: ShellStyle): void {
    const alongX = side === 'n' || side === 's';
    const along: Range = alongX ? [r.x[0] - WALL, r.x[1] + WALL] : r.z;
    const at: Range = side === 'n' ? [r.z[0] - WALL, r.z[0]] : side === 's' ? [r.z[1], r.z[1] + WALL]
      : side === 'w' ? [r.x[0] - WALL, r.x[0]] : [r.x[1], r.x[1] + WALL];
    const holes: Rect[] = this.openingsOn(r, side).map((o) => ({ x: alongX ? o.x : o.z, z: o.y }));
    const split = r.y[0] + style.wall[2];
    const bands: [SolidLook, Range][] = split < r.y[1]
      ? [[style.wall[0], [r.y[0], split]], [style.wall[1], [split, r.y[1]]]] : [[style.wall[0], r.y]];
    for (const [look, y] of bands) {
      for (const p of cutRects({ x: along, z: y }, holes)) {
        if (alongX) this.span(look, p.x, p.z, at, style.variant); else this.span(look, at, p.z, p.x, style.variant);
      }
    }
  }

  /** 部屋 r の指定した壁に掛かる開口 */
  openingsOn(r: Room, side: Side): OpeningPlan[] {
    const alongX = side === 'n' || side === 's';
    const at: Range = side === 'n' ? [r.z[0] - WALL, r.z[0]] : side === 's' ? [r.z[1], r.z[1] + WALL]
      : side === 'w' ? [r.x[0] - WALL, r.x[0]] : [r.x[1], r.x[1] + WALL];
    return this.openings.filter((o) => o.axis === (alongX ? 'z' : 'x')
      && overlaps(alongX ? o.z : o.x, at) && overlaps(alongX ? o.x : o.z, alongX ? r.x : r.z) && overlaps(o.y, r.y));
  }

  /** 壁厚を超えて伸びる開口（連絡路）の内張り。床・両側壁・天井を張る */
  lining(openingId: string, floor: SolidLook, wall: SolidLook, ceiling: SolidLook = 'ceiling'): void {
    const o = this.opening(openingId);
    const x: Range = o.axis === 'x' ? [o.x[0] + WALL, o.x[1] - WALL] : o.x;
    const z: Range = o.axis === 'z' ? [o.z[0] + WALL, o.z[1] - WALL] : o.z;
    const T = 1.5;
    if (o.axis === 'x') {
      this.span(wall, x, [o.y[0] - T, o.y[1] + T], [z[0] - T, z[0]]);
      this.span(wall, x, [o.y[0] - T, o.y[1] + T], [z[1], z[1] + T]);
    } else {
      this.span(wall, [x[0] - T, x[0]], [o.y[0] - T, o.y[1] + T], z);
      this.span(wall, [x[1], x[1] + T], [o.y[0] - T, o.y[1] + T], z);
    }
    this.span(floor, x, [o.y[0] - T, o.y[0]], z);
    this.span(ceiling, x, [o.y[1], o.y[1] + T], z);
  }

  opening(id: string): OpeningPlan {
    const o = this.openings.find((p) => p.id === id);
    if (!o) throw new Error(`${this.id}: 開口 ${id} は接していない`);
    return o;
  }

  /** 開口の室内側に立てる枠。開口の内側へ inset だけ張り出し、壁面から out だけ突き出す */
  frame(openingId: string, look: SolidLook, out = 0.7, inset = 0.4, width = 1.4): void {
    const o = this.opening(openingId);
    if (o.axis === 'y') return;
    const k = o.axis, along = k === 'x' ? o.z : o.x, depth = o[k];
    for (const r of this.plan.rooms) {
      const low = Math.abs(r[k][1] - depth[0]) < 0.01, high = Math.abs(r[k][0] - depth[1]) < 0.01;
      if (!(low || high) || !overlaps(along, k === 'x' ? r.z : r.x) || !overlaps(o.y, r.y)) continue;
      const d: Range = low ? [depth[0] - out, depth[0] + 0.6] : [depth[1] - 0.6, depth[1] + out];
      const put = (a: Range, y: Range): void => { if (k === 'x') this.span(look, d, y, a); else this.span(look, a, y, d); };
      const top = Math.min(o.y[1] + width, r.y[1]);
      put([along[0] - width, along[0] + inset], [o.y[0], top]);
      put([along[1] - inset, along[1] + width], [o.y[0], top]);
      put([along[0] + inset, along[1] - inset], [o.y[1] - inset, top]);
    }
  }

  // ───────── 装飾・照明 ─────────

  decor(type: DecorType, x: Range, y: Range, z: Range, dir?: DecorDef['dir'], opt: { text?: string; color?: number; variant?: number } = {}): void {
    this.stage.decor.push({ type, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], sector: this.id, ...(dir ? { dir } : {}), ...opt });
  }

  /** 部屋 i の壁面に装飾を貼る。開口に掛かる場合は置かずに false */
  onWall(i: number, side: Side, type: DecorType, along: Range, y: Range, depth: number, opt: { text?: string; color?: number; variant?: number; offset?: number; axis?: boolean } = {}): boolean {
    const r = this.room(i);
    const alongX = side === 'n' || side === 's';
    const lim = alongX ? r.x : r.z;
    if (along[0] < lim[0] || along[1] > lim[1] || y[0] < r.y[0] || y[1] > r.y[1]) return false;
    for (const o of this.openingsOn(r, side)) {
      if (overlaps(alongX ? o.x : o.z, along, 1.5) && overlaps(o.y, y, 1.5)) return false;
    }
    const { offset = 0, axis = false, ...rest } = opt;
    const d: Range = side === 'n' ? [r.z[0] + offset, r.z[0] + offset + depth] : side === 's' ? [r.z[1] - offset - depth, r.z[1] - offset]
      : side === 'w' ? [r.x[0] + offset, r.x[0] + offset + depth] : [r.x[1] - offset - depth, r.x[1] - offset];
    const dir = axis ? (alongX ? '+x' : '+z') : INWARD[side];
    if (alongX) this.decor(type, along, y, d, dir, rest); else this.decor(type, d, y, along, dir, rest);
    return true;
  }

  /** 床のシール */
  floorMark(type: 'stain' | 'crack' | 'hazardStripe', cx: number, cz: number, w: number, d: number, y: number, variant?: number): void {
    this.decor(type, around(cx, w), [y, y + 0.04], around(cz, d), '+y', variant === undefined ? {} : { variant });
  }

  floorArrow(cx: number, cz: number, y: number, to: ArrowDir, size = 5): void {
    const long = to === '+x' || to === '-x';
    this.decor('arrow', around(cx, long ? size : size * 0.55), [y, y + 0.04], around(cz, long ? size * 0.55 : size), '+y', { variant: ARROW[to], color: 0xffb020 });
  }

  light(kind: LightKind, x: number, y: number, z: number, color: number, intensity: number, range: number): void {
    this.stage.lights.push({ kind, pos: [x, y, z], color, intensity, range, sector: this.id });
  }

  /** 吊り下げ照明: 光源と灯具の装飾を対で置く */
  lamp(x: number, y: number, z: number, color: number, intensity = 1, range = 30): void {
    this.light('ceiling', x, y, z, color, intensity, range);
    this.decor('lamp', around(x, 2.4), [y, y + 0.5], around(z, 0.9), '-y', { color });
  }

  /** 回転警告灯: 壁や柱の上に置く */
  beacon(x: number, y: number, z: number, color = 0xff3b2f, intensity = 1.2, range = 18): void {
    this.light('warning', x, y + 0.4, z, color, intensity, range);
    this.decor('warningLight', around(x, 0.7), [y, y + 0.8], around(z, 0.7), '+y', { color });
  }

  // ───────── 敵・誘導 ─────────

  /** toward: 最初に向いている方向（x, z） */
  enemy(id: string, x: number, y: number, z: number, toward: readonly [number, number]): void {
    const control = id[0] === 'C', yaw = yawOf({ x: toward[0], z: toward[1] });
    const def: EnemySpawnDef = { id, kind: id[0] === 'G' ? 'guard' : 'turret', sector: this.id, pos: [x, y, z], yaw };
    if (control) def.barrierId = BARRIERS.find((b) => b.controlId === id)!.id;
    this.stage.enemies.push(def);
  }

  guide(kind: GuideKind, pos: Vec3Tuple, label: string, extra: Pick<GuideNode, 'controlId' | 'barrierId'> = {}): void {
    const n = this.stage.guide.filter((g) => g.sector === this.id).length + 1;
    this.stage.guide.push({ id: `${this.id}-${String(n).padStart(2, '0')}`, kind, pos, sector: this.id, label, ...extra });
  }

  climb(id: string, from: Vec3Tuple, to: Vec3Tuple): void {
    this.stage.climbs.push({ id, sector: this.id, fromY: from[1], toY: to[1], from, to });
  }
}
