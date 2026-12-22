/** 工場の静的形状を組み立てる。描画環境に触れない純粋な計算なので、ワーカーで主スレッドと並行して進められる。 */
import type { DecorDef, SolidDef, StageDef, Vec3Tuple } from '../../../core/types';
import { AtlasLayout } from '../atlas';
import { DecorBuilder, type MovingDecor } from '../decor';
import { SolidBuilder } from '../looks';
import { MeshBuilder, type PackedMesh, type Surface } from '../mesh';
import { HAZARD, paint } from '../parts';
import { StageProbe } from '../probe';

/** 材質ごとの結合済み形状と、動く装飾の一覧 */
export interface ShapeResult {
  solid: PackedMesh; fixture: PackedMesh; decal: PackedMesh; glass: PackedMesh;
  /** 影の描画だけに使う簡易形状 */
  shadow: { positions: Float32Array; index: Uint32Array };
  moving: MovingDecor;
  /** 搬出口の先の空を張る4隅 */
  exitWindow: [number, number, number][];
}
type Kind = 'solid' | 'fixture' | 'decal' | 'glass';
interface Chunk { sectors: number[]; mesh: MeshBuilder }

/** 塊の大きさ(m)。貼り込みと硝子は数が少ないので粗くまとめる */
const CELL: Record<Kind, readonly [number, number, number]> = { solid: [24, 16, 24], fixture: [24, 16, 24], decal: [32, 64, 32], glass: [32, 64, 32] };
/** 壁に取り付ける設備。重なった場合は先の1つだけを描く */
const WALL_UNITS = new Set<DecorDef['type']>(['vent', 'window', 'fan', 'poster', 'skylight', 'sign']);
const overlaps = (a: DecorDef, b: DecorDef): boolean => [0, 1, 2].every((k) => a.min[k] < b.max[k] - 0.02 && a.max[k] > b.min[k] + 0.02);

export function buildShapes(stage: StageDef): ShapeResult {
  const probe = new StageProbe(stage), moving: MovingDecor = { fans: [], emitters: [] };
  const maps: Record<Kind, Map<string, Chunk>> = { solid: new Map(), fixture: new Map(), decal: new Map(), glass: new Map() };
  const seeing = sectorFinder(stage);
  /** 見え得る区画の組と位置から結合先を選ぶ */
  const target = (kind: Kind, min: Vec3Tuple, max: Vec3Tuple, sectors: number[]): MeshBuilder => {
    const map = maps[kind], key = `${sectors.join(',')}|${[0, 1, 2].map((k) => Math.floor((min[k] + max[k]) / 2 / CELL[kind][k])).join(',')}`;
    let c = map.get(key);
    if (!c) map.set(key, (c = { sectors, mesh: new MeshBuilder() }));
    return c.mesh;
  };

  const solids = new SolidBuilder(stage, probe), decor = new DecorBuilder(new AtlasLayout(stage.decor, [...stage.barriers, stage.finalGate]), probe, moving);
  stage.solids.forEach((s, i) => { const near = seeing(s.min, s.max, s.sector); solids.build(s, i, target('solid', s.min, s.max, near), target('glass', s.min, s.max, near)); });
  const mounted: DecorDef[] = [];
  stage.decor.forEach((d, i) => {
    if (WALL_UNITS.has(d.type)) { if (mounted.some((o) => overlaps(d, o))) return; mounted.push(d); }
    const near = seeing(d.min, d.max, d.sector);
    decor.build(d, i, target('fixture', d.min, d.max, near), target('decal', d.min, d.max, near));
  });
  const { exitZone: z, finalGate } = stage, exitWindow = exitGantry(stage, probe, target('solid', z.min, z.max, seeing(z.min, z.max, finalGate.sector)));

  const pos: number[] = [], idx: number[] = [];
  for (const s of stage.solids) if (s.look !== 'ceiling' && s.look !== 'glass' && s.look !== 'pool') proxy(s, pos, idx);
  const pack = (k: Kind): PackedMesh => MeshBuilder.pack([...maps[k].values()]);
  return { solid: pack('solid'), fixture: pack('fixture'), decal: pack('decal'), glass: pack('glass'), shadow: { positions: new Float32Array(pos), index: new Uint32Array(idx) }, moving, exitWindow };
}

/** 結果のうち、写さずに受け渡すバッファ */
export const shapeBuffers = (r: ShapeResult): ArrayBufferLike[] =>
  [...[r.solid, r.fixture, r.decal, r.glass].flatMap((p) => [p.floats.buffer, p.normals.buffer, p.colors.buffer, p.index.buffer, p.boxes.buffer, p.ranges.buffer]), r.shadow.positions.buffer, r.shadow.index.buffer];

/** 壁厚を見込んで境界を広げ、少しでも見え得る区画をすべて挙げる */
function sectorFinder(stage: StageDef): (min: Vec3Tuple, max: Vec3Tuple, own: string) => number[] {
  const indexOf = new Map(stage.sectors.map((s, i) => [s.id, i]));
  return (min, max, own) => {
    const out = new Set<number>(), hit = (a: Vec3Tuple, b: Vec3Tuple, m: number): boolean => [0, 1, 2].every((k) => min[k] < b[k] + m && max[k] > a[k] - m);
    if (indexOf.has(own)) out.add(indexOf.get(own)!);
    stage.sectors.forEach((s, i) => { if (s.bounds.some((b) => hit(b.min, b.max, 1.2))) out.add(i); });
    for (const p of stage.portals) if (hit(p.min, p.max, 2.4)) { out.add(indexOf.get(p.a)!); out.add(indexOf.get(p.b)!); }
    return [...out].sort((a, b) => a - b);
  };
}

/** 脱出領域の突き当たりに、夜明けの空が見える搬出口の枠と標識を吊る門型の骨組みを作る。空を張る4隅を返す */
function exitGantry(stage: StageDef, probe: StageProbe, b: MeshBuilder): [number, number, number][] {
  const { exitZone: z, finalGate: g } = stage, c = [0, 1, 2].map((k) => (z.min[k] + z.max[k]) / 2), gate = [0, 1, 2].map((k) => (g.min[k] + g.max[k]) / 2);
  const axis = Math.abs(c[0] - gate[0]) > Math.abs(c[2] - gate[2]) ? 0 : 2, dir = Math.sign(c[axis] - gate[axis]), side = axis === 0 ? 2 : 0;
  const hit = probe.world.raycast(c[0], z.max[1] - 1.5, c[2], axis === 0 ? dir : 0, 0, axis === 2 ? dir : 0, 80);
  const at = hit ? c[axis] + dir * hit.t : dir > 0 ? z.max[axis] : z.min[axis], s0 = z.min[side] + 0.7, s1 = z.max[side] - 0.7, y0 = z.min[1], y1 = z.max[1] - 1;
  const box = (u0: number, v0: number, u1: number, v1: number, depth: number, s: Surface): void => {
    const lo: Vec3Tuple = [0, v0, 0], hi: Vec3Tuple = [0, v1, 0]; lo[side] = u0; hi[side] = u1; lo[axis] = dir > 0 ? at - depth : at; hi[axis] = dir > 0 ? at : at + depth;
    b.box(lo, hi, s);
  };
  const steel = paint(0x46655f);
  box(s0 - 0.35, y0, s0, y1 + 0.35, 0.4, HAZARD); box(s1, y0, s1 + 0.35, y1 + 0.35, 0.4, HAZARD); box(s0, y1, s1, y1 + 0.35, 0.4, HAZARD);
  for (const u of [0.25, 0.5, 0.75]) { const m = s0 + (s1 - s0) * u; if (u !== 0.5) box(m - 0.16, y0, m + 0.16, y1, 0.18, steel); }
  for (const v of [0.4, 0.72]) box(s0, y0 + (y1 - y0) * v - 0.12, s1, y0 + (y1 - y0) * v + 0.12, 0.16, steel);
  const p = (s: number, y: number): [number, number, number] => { const q: [number, number, number] = [0, y, 0]; q[axis] = at - dir * 0.03; q[side] = s; return q; };
  return [p(s0, y0), p(s1, y0), p(s1, y1), p(s0, y1)];
}

/** 影用の箱・円柱・斜路 */
function proxy(s: SolidDef, pos: number[], idx: number[]): void {
  const [x0, y0, z0] = s.min, [x1, y1, z1] = s.max, base = pos.length / 3;
  if (s.shape === 'cyl') {
    const n = 14, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = (x1 - x0) / 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pos.push(cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r, cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r); }
    for (let i = 0; i < n; i++) { const a = base + i * 2, b = base + ((i + 1) % n) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1); if (i > 1) idx.push(base + 1, a + 1, a - 1, base, a - 2, a); }
    return;
  }
  const h = (x: number, z: number): number => {
    if (s.shape !== 'ramp') return y1;
    const d = s.rampDir!, t = d[1] === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0);
    return y0 + (d[0] === '+' ? t : 1 - t) * (y1 - y0);
  };
  for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) pos.push(x, y0, z, x, h(x, z), z);
  const q = (a: number, b: number, c: number, d: number): void => { idx.push(base + a, base + b, base + c, base + a, base + c, base + d); };
  q(1, 7, 5, 3); q(0, 2, 4, 6); q(0, 1, 3, 2); q(2, 3, 5, 4); q(4, 5, 7, 6); q(6, 7, 1, 0);
}
