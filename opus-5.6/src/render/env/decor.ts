/** DecorDef の造形。当たり判定のない装飾を、取り付け面に密着させて作る。 */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { DecorDef, Vec3Tuple } from '../../core/types';
import { CRACKS, POSTERS, STAINS, signKey, type AtlasLayout } from './atlas';
import { Face, type FaceId } from './face';
import { MeshBuilder, type P3, type Surface } from './mesh';
import { DARK, HAZARD, RUST, STEEL, VOID, glow, paint } from './parts';
import type { StageProbe } from './probe';

export interface FanDef { pos: Vec3Tuple; axis: 0 | 1 | 2; radius: number; speed: number; sector: string }
export interface EmitterDef { kind: 'steam' | 'sparks' | 'dust' | 'lightShaft'; min: Vec3Tuple; max: Vec3Tuple; sector: string; color?: number; axis?: 0 | 1 | 2; reverse?: boolean }

/** 装飾のうち毎フレーム動くもの */
export interface MovingDecor { fans: FanDef[]; emitters: EmitterDef[] }

const DIR_FACE: Record<string, FaceId> = { '-x': 0, '+x': 1, '-y': 2, '+y': 3, '-z': 4, '+z': 5 };
/** 標識の前を横切り得る装飾 */
const CROSSING = new Set<DecorDef['type']>(['pipe', 'cable', 'duct', 'vent', 'window', 'truss']);
/** 壁の look ごとの鏡板の奥行 */
const RECESS: Record<string, number> = { wall: 0.1, wallBrick: 0.1, wallPanel: 0.17 };

export class DecorBuilder {
  constructor(private readonly atlas: AtlasLayout, private readonly probe: StageProbe, private readonly moving: MovingDecor) {}

  build(d: DecorDef, index: number, b: MeshBuilder, decal: MeshBuilder): void {
    const r = new Rng(0x77a1 + index * 131), f = new Face(b, d.min, d.max, DIR_FACE[d.dir ?? '+y']);
    switch (d.type) {
      case 'pipe': this.pipe(d, b, r); break;
      case 'cable': this.cable(d, b, r); break;
      case 'duct': this.duct(d, b); break;
      case 'lamp': this.lamp(d, b); break;
      case 'warningLight': this.beacon(d, b); break;
      case 'sign': this.sign(d, b, decal); break;
      case 'arrow': this.arrow(d, decal); break;
      case 'vent': f.inset(0, 0, f.w, f.h, 0.12, 0.1, paint(0x7f8b88), { layer: 'louver', tint: 0x8f9a97 }); this.rim(d, b, f.id, paint(0x7f8b88)); break;
      case 'fan': this.fan(d, b, f); break;
      case 'hook': this.hook(d, b); break;
      case 'skylight': this.skylight(d, b, f); break;
      case 'window': this.window(d, b, f); break;
      case 'stain': this.flat(d, decal, `stain:${(d.variant ?? 0) % STAINS}`, r, 0.85); break;
      case 'crack': this.flat(d, decal, `crack:${(d.variant ?? 0) % CRACKS}`, r, 1); break;
      case 'hazardStripe': b.box(d.min, d.max, HAZARD, { faces: [true, true, false, true, true, true].map((q, i) => q || i === DIR_FACE[d.dir ?? '+y']) }); break;
      case 'railing': this.railing(d, b); break;
      case 'chain': this.chain(d, b); break;
      case 'poster': this.poster(d, b, decal, f); break;
      case 'truss': this.truss(d, b); break;
      case 'steam': case 'sparks': case 'dust': case 'lightShaft':
        this.moving.emitters.push({ kind: d.type, min: d.min, max: d.max, sector: d.sector, color: d.color, axis: this.axis({ ...d, dir: d.dir ?? '-y' }), reverse: (d.dir ?? '-y')[0] === '-' }); break;
    }
  }

  /** 正面以外の側面を張る */
  private rim(d: DecorDef, b: MeshBuilder, front: FaceId, s: Surface): void { b.box(d.min, d.max, s, { faces: [0, 1, 2, 3, 4, 5].map((i) => i !== front && i !== (front ^ 1)) }); }

  private axis(d: DecorDef): 0 | 1 | 2 {
    if (d.dir) return d.dir[1] === 'x' ? 0 : d.dir[1] === 'y' ? 1 : 2;
    const s = [0, 1, 2].map((k) => d.max[k] - d.min[k]); return s.indexOf(Math.max(...s)) as 0 | 1 | 2;
  }

  private pipe(d: DecorDef, b: MeshBuilder, r: Rng): void {
    const a = this.axis(d), len = d.max[a] - d.min[a], o = ([0, 1, 2] as const).filter((k) => k !== a), rad = Math.min(d.max[o[0]] - d.min[o[0]], d.max[o[1]] - d.min[o[1]]) / 2;
    const from = d.min.map((v, k) => (k === a ? v : (v + d.max[k]) / 2)) as Vec3Tuple, s = d.color === undefined || d.color === 0x7a4a30 ? RUST : paint(d.color), seg = rad > 0.4 ? 14 : 8, body = rad * 0.86;
    b.tube(a, from, len, body, body, seg, s, { caps: [true, true] });
    const n = Math.max(1, Math.round(len / 6));
    for (let i = 0; i <= n; i++) { // フランジ継手と吊り金具
      const t = Math.min(len - 0.12, Math.max(0, (len * i) / n - 0.06)), p = [...from] as Vec3Tuple; p[a] += t;
      b.fine(1, () => b.tube(a, p, 0.12, rad, rad, seg, STEEL, { caps: [true, true] }));
      if (a !== 1 && i < n) { const q = [...p] as Vec3Tuple; q[a] += len / n / 2; const lo = [...q] as Vec3Tuple, hi = [...q] as Vec3Tuple; for (const k of o) { lo[k] -= k === 1 ? rad * 1.05 : rad * 0.96; hi[k] += k === 1 ? rad * 1.05 : rad * 0.96; } hi[a] += 0.07; b.fine(1, () => b.box(lo, hi, { ...STEEL, shade: 0.6 })); }
    }
    if (rad > 0.25 && len > 9 && a !== 1) { // バルブ
      const p = [...from] as Vec3Tuple; p[a] += len * r.range(0.3, 0.7); b.tube(1, p, rad * 1.5, rad * 0.4, rad * 0.4, 10, STEEL); b.tube(1, [p[0], p[1] + rad * 1.5, p[2]], 0.05, rad * 0.8, rad * 0.8, 14, paint(0xb8402c), { caps: [true, true] });
    }
  }

  private cable(d: DecorDef, b: MeshBuilder, r: Rng): void {
    const a = this.axis(d);
    if (a === 1) { b.rod([(d.min[0] + d.max[0]) / 2, d.min[1], (d.min[2] + d.max[2]) / 2], [(d.min[0] + d.max[0]) / 2, d.max[1], (d.min[2] + d.max[2]) / 2], (d.max[0] - d.min[0]) * 0.4, 6, DARK); return; }
    const c = a === 0 ? 2 : 0, h = d.max[1] - d.min[1], lo = d.min, hi = d.max, tray: Surface = { layer: 'duct', shade: 0.9 };
    b.box([lo[0], lo[1], lo[2]], [hi[0], lo[1] + h * 0.12, hi[2]], tray);
    for (const side of [0, 1]) { const p = [...lo] as Vec3Tuple, q = [...hi] as Vec3Tuple; if (side) p[c] = q[c] - 0.04; else q[c] = p[c] + 0.04; q[1] = lo[1] + h * 0.55; b.box(p, q, tray); }
    const w = hi[c] - lo[c], n = 4, cols = [DARK, paint(0x2b3a40), paint(0x5a2f26), DARK];
    for (let i = 0; i < n; i++) { const from = [...lo] as Vec3Tuple, rr = (w / n) * 0.42; from[c] += (w * (i + 0.5)) / n; from[1] += h * 0.12 + rr * r.range(0.9, 1.4); b.fine(1, () => b.tube(a, from, hi[a] - lo[a], rr, rr, 6, cols[i])); }
  }

  private duct(d: DecorDef, b: MeshBuilder): void {
    const a = this.axis(d), len = d.max[a] - d.min[a], n = Math.max(1, Math.round(len / 2.4)), lo = [...d.min] as Vec3Tuple, hi = [...d.max] as Vec3Tuple, g = 0.05;
    for (const k of [0, 1, 2]) if (k !== a) { lo[k] += g; hi[k] -= g; }
    b.box(lo, hi, { layer: 'duct' });
    for (let i = 0; i <= n; i++) { const p = [...d.min] as Vec3Tuple, q = [...d.max] as Vec3Tuple; p[a] += Math.min(len - 0.08, Math.max(0, (len * i) / n - 0.04)); q[a] = p[a] + 0.08; b.fine(1, () => b.box(p, q, STEEL)); }
  }

  /** 小屋組や吊り荷と重なる灯具はその下へ、柱と重なる灯具は横へ逃がす */
  private freeLamp(d: DecorDef): DecorDef {
    const min = [...d.min] as Vec3Tuple, max = [...d.max] as Vec3Tuple, move = (k: number, v: number): void => { min[k] += v; max[k] += v; };
    const hits = (o: { min: Vec3Tuple; max: Vec3Tuple }): boolean => [0, 1, 2].every((k) => min[k] < o.max[k] && max[k] > o.min[k]);
    for (const o of this.probe.stage.decor) if ((o.type === 'truss' || o.type === 'duct') && hits(o)) move(1, o.min[1] - max[1] - 0.12);
    for (const o of this.probe.stage.solids) {
      if (!hits(o)) continue;
      const [k, v] = [[0, o.min[0] - max[0]], [0, o.max[0] - min[0]], [2, o.min[2] - max[2]], [2, o.max[2] - min[2]]].sort((p, q) => Math.abs(p[1]) - Math.abs(q[1]))[0];
      move(k, v + Math.sign(v) * 0.1);
    }
    return { ...d, min, max };
  }

  /** 高天井灯: 反射笠・発光面・天井からの吊り棒 */
  private lamp(def: DecorDef, b: MeshBuilder): void {
    const d = this.freeLamp(def);
    const [x0, y0, z0] = d.min, [x1, y1, z1] = d.max, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = y1 - y0, long = x1 - x0 >= z1 - z0, tint = d.color ?? 0xffe2b0, shell = paint(0x59666a), m = 0.16;
    b.bevelBox([long ? x0 : x0 + m, y0 + h * 0.45, long ? z0 + m : z0], [long ? x1 : x1 - m, y1, long ? z1 - m : z1], shell, 0.08);
    // 下向きに開く笠
    const top = y0 + h * 0.45, i = 0.14, T: P3[] = [[x0 + i, top, z0 + i], [x1 - i, top, z0 + i], [x1 - i, top, z1 - i], [x0 + i, top, z1 - i]], B: P3[] = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    for (let k = 0; k < 4; k++) { const q = (k + 1) % 4; b.quad(B[q], B[k], T[k], T[q], shell); b.quad(B[k], B[q], T[q], T[k], { ...glow(tint, 1.6) }); }
    b.quad([x0 + i, top - 0.02, z0 + i], [x1 - i, top - 0.02, z0 + i], [x1 - i, top - 0.02, z1 - i], [x0 + i, top - 0.02, z1 - i], glow(tint, 9));
    const up = this.probe.world.raycast(cx, y1 + 0.1, cz, 0, 1, 0, 20), reach = up ? up.t + 0.6 : 1.5;
    for (const s of [-1, 1]) { const px = long ? cx + s * (x1 - x0) * 0.32 : cx, pz = long ? cz : cz + s * (z1 - z0) * 0.32; b.fine(1, () => b.tube(1, [px, y1, pz], reach + 0.1, 0.03, 0.03, 5, STEEL)); }
  }

  private beacon(d: DecorDef, b: MeshBuilder): void {
    const cx = (d.min[0] + d.max[0]) / 2, cz = (d.min[2] + d.max[2]) / 2, y0 = d.min[1], h = d.max[1] - y0, r = Math.min(d.max[0] - d.min[0], d.max[2] - d.min[2]) / 2, c = d.color ?? 0xff3b2f;
    b.tube(1, [cx, y0, cz], h * 0.3, r, r, 14, { layer: 'rubber', tint: 0x8a9290 }, { caps: [true, true] });
    b.tube(1, [cx, y0 + h * 0.3, cz], h * 0.45, r * 0.72, r * 0.68, 14, glow(c, 6, 1)); b.dome([cx, y0 + h * 0.75, cz], r * 0.68, h * 0.22, 14, 3, glow(c, 6, 1));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.78, x = cx + Math.cos(a) * r * 0.86, z = cz + Math.sin(a) * r * 0.86; b.fine(2, () => b.rod([x, y0 + h * 0.2, z], [x, y0 + h * 0.8, z], 0.018, 4, STEEL)); }
  }

  private put(decal: MeshBuilder, f: Face, u0: number, v0: number, u1: number, v1: number, depth: number, key: string, s: Surface, rot = 0, flip = false): void {
    const r = this.atlas.rect(key), c: [number, number][] = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
    if (flip) { [c[0], c[1]] = [c[1], c[0]]; [c[2], c[3]] = [c[3], c[2]]; }
    const uv = [0, 1, 2, 3].map((i) => c[(i + rot) % 4]);
    decal.quad(f.at(u0, v0, depth), f.at(u1, v0, depth), f.at(u1, v1, depth), f.at(u0, v1, depth), s, undefined, uv);
  }

  /** 柱などに隠れる標識や矢印を、壁に沿って最小限ずらす */
  private clearOf(d: DecorDef): DecorDef {
    const id = DIR_FACE[d.dir ?? '+y'], u = id >> 1 === 0 ? 2 : 0;
    for (let k = 0; k <= 24; k++) {
      const off = Math.ceil(k / 2) * 0.35 * (k & 1 ? 1 : -1), min = [...d.min] as Vec3Tuple, max = [...d.max] as Vec3Tuple; min[u] += off; max[u] += off;
      const f = new Face(this.probeOnly, min, max, id), wall = f.at(f.w / 2, f.h / 2, 0.6);
      let free = this.probe.at(wall[0], wall[1], wall[2]) !== null;
      for (let i = 0; i <= 6 && free; i++) for (const v of [0.05, 0.5, 0.95]) { const p = f.at((f.w * i) / 6, f.h * v, -0.12); if (this.probe.at(p[0], p[1], p[2])) free = false; }
      if (free) return { ...d, min, max };
    }
    return d;
  }

  /** 配管などが前を横切る標識は、その手前まで箱を張り出させる */
  private inFront(d: DecorDef, id: FaceId): DecorDef {
    const a = id >> 1, plus = (id & 1) === 1, min = [...d.min] as Vec3Tuple, max = [...d.max] as Vec3Tuple;
    let reach = 0;
    for (const o of this.probe.stage.decor) {
      if (!CROSSING.has(o.type) || [0, 1, 2].some((k) => (k === a ? o.min[k] > d.max[k] + 2 || o.max[k] < d.min[k] - 2 : o.min[k] >= d.max[k] || o.max[k] <= d.min[k]))) continue;
      reach = Math.max(reach, plus ? o.max[a] - d.max[a] : d.min[a] - o.min[a]);
    }
    if (reach > 0) { if (plus) max[a] += reach + 0.06; else min[a] -= reach + 0.06; }
    return { ...d, min, max };
  }
  private readonly probeOnly = new MeshBuilder();

  private sign(def: DecorDef, b: MeshBuilder, decal: MeshBuilder): void {
    // 大きな型抜き文字は壁の桟をまたぐので、桟の表面に合わせる
    const at = this.clearOf(def);
    if (def.variant === 1) { const g = new Face(decal, at.min, at.max, DIR_FACE[def.dir ?? '+y']); this.put(decal, g, 0, 0, g.w, g.h, this.recess(at, g, true), signKey(def), { layer: 'plain', shade: 0.95 }); return; }
    const id = DIR_FACE[def.dir ?? '+y'], d = this.inFront(at, id), key = signKey(def), f = new Face(b, d.min, d.max, id), df = new Face(decal, d.min, d.max, id);
    this.rim(d, b, f.id, paint(0x4a565a)); f.plate(0, 0, f.w, f.h, 0, VOID);
    this.put(decal, df, 0.04, 0.04, f.w - 0.04, f.h - 0.04, -0.015, key, { layer: 'plain', emissive: 1.5 });
  }

  /** 壁の鏡板まで沈める量（装飾の正面からの奥行） */
  private recess(d: DecorDef, f: Face, flush = false): number {
    const a = f.id >> 1, thick = d.max[a] - d.min[a], p = f.at(f.w / 2, f.h / 2, thick + 0.35), look = this.probe.lookBehind(p[0], p[1], p[2]);
    // 装飾の背面から壁面までの隙間も詰める
    let gap = 0; while (gap < 0.3) { const q = f.at(f.w / 2, f.h / 2, thick + gap + 0.005); if (this.probe.at(q[0], q[1], q[2])) break; gap += 0.02; }
    return look && look in RECESS && !flush ? thick + gap + RECESS[look] - 0.012 : thick + (flush ? gap : 0) - 0.012;
  }

  private flat(d: DecorDef, decal: MeshBuilder, key: string, r: Rng, strength: number): void {
    const id = DIR_FACE[d.dir ?? '+y'], f = new Face(decal, d.min, d.max, id), floor = id === 3;
    this.put(decal, f, 0, 0, f.w, f.h, floor ? 0.02 : this.recess(d, f), key, { layer: 'plain', shade: strength, gloss: key[0] === 's' ? 0.55 : 1.2 }, floor ? Math.floor(r.next() * 4) : 0, r.next() < 0.5);
  }

  private arrow(def: DecorDef, decal: MeshBuilder): void {
    const id = DIR_FACE[def.dir ?? '+y'], d = id >> 1 === 1 ? def : this.clearOf(def), f = new Face(decal, d.min, d.max, id), want = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]][(d.variant ?? 0) % 6];
    // 面の u/v のどちらへ向けるかを内積で決める
    const o = f.at(0, 0, 0), u = f.at(1, 0, 0).map((v, i) => v - o[i]), v = f.at(0, 1, 0).map((q, i) => q - o[i]), du = u[0] * want[0] + u[1] * want[1] + u[2] * want[2], dv = v[0] * want[0] + v[1] * want[1] + v[2] * want[2];
    const rot = Math.abs(du) >= Math.abs(dv) ? (du >= 0 ? 0 : 2) : dv >= 0 ? 3 : 1;
    this.put(decal, f, 0, 0, f.w, f.h, id === 3 ? 0.015 : this.recess(d, f, true), 'arrow', { layer: 'plain', tint: d.color ?? 0xffb020, emissive: id === 3 ? 0.12 : 0.5 }, rot);
  }

  private poster(d: DecorDef, b: MeshBuilder, decal: MeshBuilder, f: Face): void {
    if (f.w < 4) { // 壁の桟をまたぐ薄い掲示板
      const front = this.recess(d, f, true) - 0.03, back = this.recess(d, f) + 0.012;
      f.block(0, 0, f.w, f.h, front, back, paint(0x4a565a));
      this.put(decal, new Face(decal, d.min, d.max, f.id), 0.03, 0.03, f.w - 0.03, f.h - 0.03, front - 0.012, `poster:${(d.variant ?? 0) % POSTERS}`, { layer: 'plain' });
      return;
    }
    // 大判は荷捌き口のシャッター扉として作る
    const s = paint(0x6b7a7a); f.ring(0, 0, f.w, f.h, 0.22, 0.12, f.w - 0.22, f.h - 0.3, 0, s); this.rim(d, b, f.id, s);
    f.plate(0.22, 0.12, f.w - 0.22, f.h - 0.3, 0.08, { layer: 'louver', tint: 0xa8b2ac, uvScale: 1.4 }); f.plate(0.22, 0.12, f.w - 0.22, 0.5, 0.06, HAZARD);
    f.block(f.w / 2 - 0.3, 0.8, f.w / 2 + 0.3, 0.92, 0, 0.08, STEEL);
  }

  private fan(d: DecorDef, b: MeshBuilder, f: Face): void {
    const a = f.id >> 1, r = Math.min(f.w, f.h) / 2, u = f.w / 2, v = f.h / 2, s = paint(0x5b686b), depth = d.max[a] - d.min[a];
    f.inset(u - r, v - r, u + r, v + r, 0.08, depth * 0.9, s, VOID); this.rim(d, b, f.id, s);
    // 羽根の手前に保護格子
    for (const q of [0.35, 0.65, 0.95]) { const seg = 24; for (let i = 0; i < seg; i++) { const a0 = (i / seg) * 6.283, a1 = ((i + 1) / seg) * 6.283, k = r * q * 0.92; b.fine(2, () => b.rod(f.at(u + Math.cos(a0) * k, v + Math.sin(a0) * k, 0.02), f.at(u + Math.cos(a1) * k, v + Math.sin(a1) * k, 0.02), 0.014, 3, STEEL)); } }
    for (const [cu, cv] of [[1, 0], [0, 1]]) b.fine(2, () => b.rod(f.at(u - cu * r * 0.92, v - cv * r * 0.92, 0.02), f.at(u + cu * r * 0.92, v + cv * r * 0.92, 0.02), 0.022, 4, STEEL));
    this.moving.fans.push({ pos: f.at(u, v, depth * 0.45) as Vec3Tuple, axis: a as 0 | 1 | 2, radius: r * 0.84, speed: 2.2 + (d.variant ?? 0) * 0.7, sector: d.sector });
  }

  private hook(d: DecorDef, b: MeshBuilder): void {
    const cx = (d.min[0] + d.max[0]) / 2, cz = (d.min[2] + d.max[2]) / 2, y0 = d.min[1], y1 = d.max[1], k = Math.min(1, (d.max[0] - d.min[0]) * 0.5), block = y0 + Math.min(1.9, (y1 - y0) * 0.45);
    for (const o of [-0.24, 0.24]) for (const q of [-0.1, 0.1]) b.rod([cx + o * k, block, cz + q * k], [cx + o * k, y1 + 0.4, cz + q * k], 0.025, 5, DARK);
    b.bevelBox([cx - 0.42 * k, block - 0.7 * k, cz - 0.24 * k], [cx + 0.42 * k, block, cz + 0.24 * k], paint(0xd9a62c), 0.06); b.box([cx - 0.42 * k, block - 0.7 * k, cz - 0.24 * k], [cx + 0.42 * k, block - 0.69 * k, cz + 0.24 * k], DARK, { faces: [false, false, true, false, false, false] });
    b.box([cx - 0.44 * k, block - 0.45 * k, cz - 0.25 * k], [cx + 0.44 * k, block - 0.25 * k, cz + 0.25 * k], HAZARD);
    const pts = 10, R = 0.34 * k, hy = block - 1.3 * k; b.rod([cx, block - 0.7 * k, cz], [cx, hy + R, cz], 0.07 * k, 8, STEEL);
    for (let i = 0; i < pts; i++) { const a0 = Math.PI / 2 - (i / pts) * 4.4, a1 = Math.PI / 2 - ((i + 1) / pts) * 4.4; b.rod([cx + Math.cos(a0) * R, hy + Math.sin(a0) * R, cz], [cx + Math.cos(a1) * R, hy + Math.sin(a1) * R, cz], 0.08 * k * (1 - i * 0.05), 8, STEEL); }
  }

  private skylight(d: DecorDef, b: MeshBuilder, f: Face): void {
    const s = paint(0x515d60), t = d.max[1] - d.min[1];
    f.ring(0, 0, f.w, f.h, 0.18, 0.18, f.w - 0.18, f.h - 0.18, 0, s); this.rim(d, b, f.id, s);
    f.plate(0.18, 0.18, f.w - 0.18, f.h - 0.18, t * 0.6, { layer: 'windowGrid', tint: d.color ?? 0x9fd3e6, emissive: 2.4, uvScale: 1.6 });
  }

  private window(d: DecorDef, b: MeshBuilder, f: Face): void {
    const s = paint(0x4f5b5e); this.rim(d, b, f.id, s); f.ring(0, 0, f.w, f.h, 0.14, 0.14, f.w - 0.14, f.h - 0.14, 0, s);
    f.plate(0.14, 0.14, f.w - 0.14, f.h - 0.14, 0.08, { layer: 'windowGrid', tint: d.color ?? 0x8cc4d6, emissive: 1.15 });
    f.block(0, -0.0, f.w, 0.14, -0.08, 0.05, s);
  }

  private railing(d: DecorDef, b: MeshBuilder): void {
    const a = this.axis(d), len = d.max[a] - d.min[a], c = a === 0 ? 2 : 0, mid = (d.min[c] + d.max[c]) / 2, y0 = d.min[1], h = d.max[1] - y0, n = Math.max(1, Math.round(len / 1.6)), s = paint(d.color ?? 0xd9a62c);
    const p = (t: number, y: number): P3 => { const q = [0, y, 0]; q[a] = d.min[a] + t; q[c] = mid; return [q[0], q[1], q[2]]; };
    for (let i = 0; i <= n; i++) { const t = Math.min(len - 0.03, Math.max(0.03, (len * i) / n)); b.fine(1, () => b.rod(p(t, y0), p(t, y0 + h), 0.035, 5, s)); }
    for (const k of [0.98, 0.55]) b.fine(k > 0.9 ? 0 : 1, () => b.rod(p(0, y0 + h * k), p(len, y0 + h * k), k > 0.9 ? 0.04 : 0.028, 6, s));
    const lo = [...d.min] as Vec3Tuple, hi = [...d.max] as Vec3Tuple; lo[c] = mid - 0.015; hi[c] = mid + 0.015; hi[1] = y0 + 0.16; b.box(lo, hi, HAZARD);
  }

  private chain(d: DecorDef, b: MeshBuilder): void { b.fine(1, () => this.links(d, b)); }

  private links(d: DecorDef, b: MeshBuilder): void {
    const cx = (d.min[0] + d.max[0]) / 2, cz = (d.min[2] + d.max[2]) / 2, link = 0.34, n = Math.floor((d.max[1] - d.min[1]) / (link * 0.78));
    for (let i = 0; i < n; i++) { const y = d.max[1] - i * link * 0.78, x = i & 1 ? 0.075 : 0, z = i & 1 ? 0 : 0.075; for (const s of [-1, 1]) b.rod([cx + x * s, y, cz + z * s], [cx + x * s, y - link, cz + z * s], 0.022, 4, RUST); b.rod([cx - x, y - link, cz - z], [cx + x, y - link, cz + z], 0.022, 4, RUST); }
    b.tube(1, [cx, d.min[1] - 0.05, cz], 0.18, 0.1, 0.06, 8, STEEL, { caps: [true, true] });
  }

  /** 小屋組: 上下弦材と斜材 */
  private truss(d: DecorDef, b: MeshBuilder): void {
    const a = this.axis(d), c = a === 0 ? 2 : 0, len = d.max[a] - d.min[a], h = d.max[1] - d.min[1], w = d.max[c] - d.min[c], s = paint(d.color ?? 0x6d7a78), n = Math.max(2, Math.round(len / (h * 1.45))), t = Math.min(0.24, h * 0.16);
    const lo = (y: number, off: number, th: number): [Vec3Tuple, Vec3Tuple] => { const p = [...d.min] as Vec3Tuple, q = [...d.max] as Vec3Tuple; p[1] = y; q[1] = y + t; p[c] = d.min[c] + off; q[c] = p[c] + th; return [p, q]; };
    for (const y of [d.min[1], d.max[1] - t]) { const [p, q] = lo(y, 0, w); b.box(p, q, s); }
    const mid = (d.min[c] + d.max[c]) / 2, pt = (u: number, y: number, o: number): P3 => { const q = [0, y, 0]; q[a] = d.min[a] + u; q[c] = mid + o; return [q[0], q[1], q[2]]; }, r = 0.055;
    for (let i = 0; i < n; i++) { const u0 = (len * i) / n, u1 = (len * (i + 1)) / n, um = (u0 + u1) / 2; for (const o of [-w * 0.32, w * 0.32]) { b.rod(pt(u0, d.max[1] - t, o), pt(um, d.min[1] + t, o), r, 3, s); b.rod(pt(um, d.min[1] + t, o), pt(u1, d.max[1] - t, o), r, 3, s); } }
  }
}

/** 回転する羽根の共有形状（+Z 軸まわり、半径1） */
export function fanBladeGeometry(b: MeshBuilder): void {
  const n = 5, s: Surface = { layer: 'paint', tint: 0x3f4a4d };
  for (let i = 0; i < n; i++) {
    const m = new THREE.Matrix4().makeRotationZ((i / n) * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationX(0.5));
    b.setMatrix(m); b.box([0.12, -0.2, -0.015], [0.97, 0.2, 0.015], s); b.setMatrix(null);
  }
  b.tube(2, [0, 0, -0.12], 0.24, 0.17, 0.17, 14, STEEL, { caps: [true, true] });
}
