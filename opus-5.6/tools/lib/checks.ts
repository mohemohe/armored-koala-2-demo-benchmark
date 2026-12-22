import { ENEMY, GUN_PIVOT_LOCAL, PLAYER, CAMERA } from '../../src/config/params';
import { Rng } from '../../src/core/math';
import type { BarrierDef, EnemySpawnDef, SectorDef, StageDef, Vec3Tuple, SolidLook } from '../../src/core/types';
import { CollisionWorld } from '../../src/sim/collision';
import { NavGraph } from '../../src/sim/nav';
import { polylineLength, pullTight, segmentFree, VoxelGrid, worldOf, type Body } from './voxels';

/** 通行できることを示す検査に使う、自機と同寸の円柱 */
export const PLAYER_BODY: Body = { radius: PLAYER.radius, height: PLAYER.height };
/**
 * 「通れない」「これより短くならない」を示す検査に使う縮小円柱。
 * 1m 格子の丸め誤差（水平 0.71m・上下 0.5m）を差し引いてあり、実際に通れる経路を見落とさない側へ倒れる。
 */
export const PROBE_BODY: Body = { radius: PLAYER.radius - 0.75, height: PLAYER.height - 0.6 };
/** 通常ジャンプの頂点 + 自動段差。飛行なしで届く高さの上限 */
export const JUMP_REACH = (PLAYER.jumpSpeed * PLAYER.jumpSpeed) / (2 * 18) + PLAYER.stepHeight;
/** 26近傍格子の距離が直線距離を過大評価する最大の比 */
export const OCTILE_MAX = Math.sqrt(1 + (Math.SQRT2 - 1) ** 2 + (Math.sqrt(3) - Math.SQRT2) ** 2);

export const CHECK_NAMES = ['definitions', 'seal', 'path', 'barriers', 'climbs', 'routes', 'enemies', 'crossfire', 'guide'] as const;
export type CheckName = (typeof CHECK_NAMES)[number];

export interface Result { group: string; name: string; ok: boolean; value: string; need: string }

/** 部屋を仕切る形状 */
const PARTITION: ReadonlySet<SolidLook> = new Set(['wall', 'wallPanel', 'wallBrick', 'glass']);
/** 「4体以上が射線を取り得る」とみなす、自機が立てる床の割合 */
const CROSSFIRE_SHARE = 0.01;

/** README へ書き出す実測値 */
const emptyMeasured = () => ({
  pullLength: 0, gridLength: 0, strictLength: 0, path: [] as Vec3Tuple[], pathSectors: [] as string[],
  climbs: [] as { id: string; sector: string; rise: number; en: number; seconds: number }[],
  branches: [] as { id: string; a: number; b: number }[],
  loops: [] as { id: string; length: number }[],
  crossfire: [] as { sector: string; count: number; /** 4体以上から同時に狙われる床の割合 */ share: number; at: Vec3Tuple; ids: string[]; dims: [number, number] }[],
  guideSeconds: 0,
});
export type Measured = ReturnType<typeof emptyMeasured>;
/** 検査群1つ分の結果（検査ごとの結果と実測値） */
export interface AuditPart { results: Partial<Record<CheckName, Result[]>>; measured: Measured }
export type AuditReport = { results: Result[]; measured: Measured };

export class Audit implements AuditReport {
  readonly results: Result[] = [];
  private readonly byCheck: Partial<Record<CheckName, Result[]>> = {};
  readonly measured = emptyMeasured();
  private readonly open: CollisionWorld;
  private readonly full: VoxelGrid;
  private readonly probe: VoxelGrid;
  /** 全隔壁開放時に自機が到達できる格子点 */
  private readonly reach: Uint8Array;
  private readonly barriers: BarrierDef[];

  constructor(readonly stage: StageDef) {
    this.barriers = [...stage.barriers, stage.finalGate];
    this.open = worldOf(stage.solids, this.barriers.map((b) => ({ ...b, closed: false })));
    this.full = new VoxelGrid(this.open, PLAYER_BODY);
    this.probe = new VoxelGrid(this.open, PROBE_BODY);
    this.reach = this.full.flood(this.full.nearest(stage.start.pos));
  }

  /** 互いに独立した検査。表示順はこの並び、並列実行の割り当ては PARTS で決める */
  private readonly checks = {
    definitions: () => this.checkDefinitions(), seal: () => this.checkSeal(), path: () => this.checkPath(),
    barriers: () => this.checkBarriers(), climbs: () => this.checkClimbs(), routes: () => this.checkRoutes(),
    enemies: () => this.checkEnemies(), crossfire: () => this.checkCrossfire(), guide: () => this.checkGuide(),
  };

  run(only: readonly CheckName[] = CHECK_NAMES): void {
    for (const k of only) { const n = this.results.length; this.checks[k](); this.byCheck[k] = this.results.slice(n); }
  }

  export(): AuditPart { return { results: this.byCheck, measured: this.measured }; }

  /** 検査群ごとの結果を、検査の定義順に並べて1つにまとめる。欠けた検査があれば失敗とする */
  static merge(parts: readonly AuditPart[]): AuditReport {
    const measured = emptyMeasured(), results: Result[] = [];
    for (const k of CHECK_NAMES) {
      const r = parts.map((p) => p.results[k]).find((x) => x);
      if (!r) throw new Error(`検査 ${k} の結果がありません`);
      results.push(...r);
    }
    for (const p of parts) for (const [k, v] of Object.entries(p.measured)) if (Array.isArray(v) ? v.length : v) Object.assign(measured, { [k]: v });
    return { results, measured };
  }

  private add(group: string, name: string, ok: boolean, value: string | number, need: string): void {
    this.results.push({ group, name, ok, value: String(value), need });
  }

  private sectorOf(p: Vec3Tuple): SectorDef | undefined {
    return this.stage.sectors.find((s) => s.bounds.some((b) => p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1] && p[2] >= b.min[2] && p[2] <= b.max[2]));
  }

  private inExit(n: number, g: VoxelGrid): boolean {
    const p = g.pos(n), z = this.stage.exitZone;
    return p[0] >= z.min[0] && p[0] <= z.max[0] && p[1] >= z.min[1] - 0.5 && p[1] <= z.max[1] && p[2] >= z.min[2] && p[2] <= z.max[2];
  }

  // ───────── 7. 定義の整合 ─────────

  private checkDefinitions(): void {
    const { stage } = this, G = '区画';
    this.add(G, '区画数', stage.sectors.length >= 15, stage.sectors.length, '15以上');
    this.add(G, '空間構成の種類', new Set(stage.sectors.map((s) => s.space)).size >= 6, new Set(stage.sectors.map((s) => s.space)).size, '6以上');
    let overlap = '';
    for (const a of stage.sectors) for (const b of stage.sectors) {
      if (a.id >= b.id) continue;
      for (const p of a.bounds) for (const q of b.bounds) if ([0, 1, 2].every((k) => Math.min(p.max[k], q.max[k]) - Math.max(p.min[k], q.min[k]) > 1e-6)) overlap += `${a.id}/${b.id} `;
    }
    this.add(G, '境界の重なり', !overlap, overlap || 'なし', 'なし');
    const visited = new Set<string>();
    for (let n = 0; n < this.reach.length; n++) if (this.reach[n]) { const p = this.full.pos(n); const s = this.sectorOf([p[0], p[1] + 2, p[2]]); if (s) visited.add(s.id); }
    const missing = stage.sectors.filter((s) => !visited.has(s.id)).map((s) => s.id);
    this.add(G, '到達できる区画', missing.length === 0, missing.length ? `不可: ${missing.join(' ')}` : `${visited.size}/${stage.sectors.length}`, '全区画');
    const levels = new Set<number>();
    for (const c of [...stage.guide]) levels.add(Math.round(c.pos[1]));
    this.add(G, '必須経路の高度帯', levels.size >= 3, [...levels].sort((a, b) => a - b).join(' / '), '3以上');
    const large = stage.sectors.filter((s) => s.largeCombat).map((s) => ({ s, d: this.openExtent(s) }));
    const okLarge = large.filter(({ d }) => Math.max(...d) >= 60 && Math.min(...d) >= 50);
    this.add(G, '壁で途切れない 60x50m 以上の戦闘区画', okLarge.length >= 5 && okLarge.length === large.length, large.map(({ s, d }) => `${s.id}:${d[0]}x${d[1]}`).join(' '), '5以上');
    this.add(G, '形状数', true, `solid ${stage.solids.length} / decor ${stage.decor.length} / light ${stage.lights.length}`, '参考');
    // 記録済みの開口: 区画をまたぐ格子点の隣接が、必ずいずれかの portal の中で起きること
    const inPortal = ([x, y, z]: Vec3Tuple): boolean => stage.portals.some((o) => x >= o.min[0] - 1.1 && x <= o.max[0] + 1.1 && y + 2 >= o.min[1] - 1.1 && y + 2 <= o.max[1] + 1.1 && z >= o.min[2] - 1.1 && z <= o.max[2] + 1.1);
    let unlisted = 0;
    for (let n = 0; n < this.reach.length; n++) {
      if (!this.reach[n]) continue;
      const p = this.full.pos(n), a = this.sectorOf([p[0], p[1] + 2, p[2]]);
      for (const d of [1, this.full.nx, this.full.nx * this.full.nz]) {
        if (!this.reach[n + d]) continue;
        const q = this.full.pos(n + d), b = this.sectorOf([q[0], q[1] + 2, q[2]]);
        if (a !== b && !inPortal(p)) unlisted++;
      }
    }
    this.add(G, '未記録の開口', unlisted === 0, unlisted, '0');
  }

  /**
   * 区画の主な床で、長さ8m以上・高さ5m以上の壁やガラスに途切れない最大の長方形（x, z）。
   * 柱、機械、棚、コンテナなどの設備は、戦闘空間の中の遮蔽物として含める。通路や隣の部屋は壁で切れるので入らない。
   */
  private openExtent(s: SectorDef): [number, number] {
    const g = this.full, plane = g.nx * g.nz, levels = new Map<number, Set<number>>();
    for (let n = 0; n < this.reach.length; n++) {
      if (!this.reach[n] || Number.isNaN(g.supportAt(n))) continue;
      const p = g.pos(n);
      if (this.sectorOf([p[0], p[1] + 2, p[2]]) !== s) continue;
      const lv = Math.round(p[1]);
      if (!levels.has(lv)) levels.set(lv, new Set());
      levels.get(lv)!.add(n % plane);
    }
    const [lv, floor] = [...levels].reduce((a, b) => (b[1].size > a[1].size ? b : a));
    const x0 = Math.min(...s.bounds.map((b) => b.min[0])), x1 = Math.max(...s.bounds.map((b) => b.max[0]));
    const z0 = Math.min(...s.bounds.map((b) => b.min[2])), z1 = Math.max(...s.bounds.map((b) => b.max[2]));
    const walls = this.stage.solids.filter((o) => PARTITION.has(o.look) && o.min[1] <= lv + 2 && o.max[1] >= lv + 5 && Math.max(o.max[0] - o.min[0], o.max[2] - o.min[2]) >= 8
      && o.max[0] > x0 && o.min[0] < x1 && o.max[2] > z0 && o.min[2] < z1);
    const free = (x: number, z: number): boolean => s.bounds.some((b) => x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2] && b.min[1] <= lv + 1 && b.max[1] >= lv + 4)
      && !walls.some((o) => x + 0.5 > o.min[0] && x - 0.5 < o.max[0] && z + 0.5 > o.min[2] && z - 0.5 < o.max[2]);
    // 列ごとの連続長から、面積が最大の長方形を求める。立てる床が3割に満たない範囲（吹き抜けなど）は数えない
    const w = Math.floor(x1 - x0), run = new Array<number>(w).fill(0);
    let best: [number, number] = [0, 0];
    for (let k = 0; k < Math.floor(z1 - z0); k++) {
      for (let c = 0; c < w; c++) run[c] = free(x0 + c + 0.5, z0 + k + 0.5) ? run[c] + 1 : 0;
      for (let a = 0; a < w; a++) for (let b = a, low = Infinity; b < w; b++) {
        low = Math.min(low, run[b]);
        if (!low) break;
        if ((b - a + 1) * low <= best[0] * best[1]) continue;
        let stand = 0;
        for (const c of floor) { const x = g.x0 + (c % g.nx) * g.h - x0, z = g.z0 + Math.floor(c / g.nx) * g.h - z0; if (x >= a && x <= b + 1 && z >= k + 1 - low && z <= k + 1) stand++; }
        if (stand >= (b - a + 1) * low * 0.3) best = [b - a + 1, low];
      }
    }
    return best;
  }

  // ───────── 2. 密閉性 ─────────

  private checkSeal(): void {
    const G = '密閉性', probe = this.probe.flood(this.probe.nearest(this.stage.start.pos));
    let leak = 0, where = '';
    for (let n = 0; n < probe.length; n++) if (probe[n]) {
      const p = this.probe.pos(n);
      if (!this.sectorOf([p[0], p[1] + 1.9, p[2]])) { if (!leak) where = ` 例 ${p.map((v) => v.toFixed(1))}`; leak++; }
    }
    this.add(G, '境界外へ漏れた格子点', leak === 0, leak + where, '0');
    // 細い隙間: 到達域の中から放った光線は必ずどこかの形状に当たる
    const rng = new Rng(77), cells: number[] = [];
    for (let n = 0; n < this.reach.length; n++) if (this.reach[n]) cells.push(n);
    let escaped = 0, ex = '';
    const N = 400000;
    for (let i = 0; i < N; i++) {
      const p = this.full.pos(cells[Math.floor(rng.next() * cells.length)]);
      const u = rng.next() * 2 - 1, a = rng.next() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      if (!this.open.raycast(p[0], p[1] + 2.2, p[2], r * Math.cos(a), u, r * Math.sin(a), 900)) { if (!escaped) ex = ` 例 ${p.map((v) => v.toFixed(1))}`; escaped++; }
    }
    this.add(G, `外へ抜けた光線 (${N / 1000}k本)`, escaped === 0, escaped + ex, '0');
    const gaps = this.shellGaps();
    this.add(G, '厚さ1mの外殻で覆われていない境界面', gaps.length === 0, gaps.length ? `${gaps.length}か所 例 ${gaps[0]}` : 'なし', 'なし');
  }

  /**
   * 区画境界の各面のうち、外側 1m が箱で埋まっていない部分。面に接する箱の辺で座標を圧縮するので、
   * 標本点の間隔より細い隙間も漏らさない。外側が別の境界（開口や隣室）に続く部分は対象外。
   */
  private shellGaps(): string[] {
    const { stage } = this, bounds = stage.sectors.flatMap((s) => s.bounds.map((b) => ({ ...b, id: s.id })));
    const boxes = stage.solids.filter((s) => s.shape === 'box'), gaps: string[] = [];
    const has = (b: { min: Vec3Tuple; max: Vec3Tuple }, p: Vec3Tuple): boolean => p.every((v, k) => v >= b.min[k] && v <= b.max[k]);
    for (const b of bounds) for (let k = 0; k < 3; k++) for (const sign of [-1, 1]) {
      const face = sign < 0 ? b.min[k] : b.max[k], u = (k + 1) % 3, v = (k + 2) % 3;
      const lo = Math.min(face, face + sign), hi = lo + 1;
      const touches = (s: { min: Vec3Tuple; max: Vec3Tuple }): boolean => s.max[k] > lo && s.min[k] < hi && [u, v].every((q) => s.max[q] > b.min[q] && s.min[q] < b.max[q]);
      const near = boxes.filter(touches), next = bounds.filter((o) => o !== b && touches(o));
      const cuts = (q: number): number[] => [...new Set([b.min[q], b.max[q], ...[...near, ...next].flatMap((s) => [s.min[q], s.max[q]])])].filter((c) => c >= b.min[q] && c <= b.max[q]).sort((m, n) => m - n);
      const us = cuts(u), vs = cuts(v);
      for (let i = 1; i < us.length; i++) for (let j = 1; j < vs.length; j++) {
        if (us[i] - us[i - 1] < 1e-3 || vs[j] - vs[j - 1] < 1e-3) continue;
        const at = (depth: number): Vec3Tuple => { const p: Vec3Tuple = [0, 0, 0]; p[k] = face + sign * depth; p[u] = (us[i] + us[i - 1]) / 2; p[v] = (vs[j] + vs[j - 1]) / 2; return p; };
        if (next.some((o) => has(o, at(0.01)))) continue;
        if (![0.01, 0.35, 0.65, 0.99].every((d) => near.some((s) => has(s, at(d))))) gaps.push(`${b.id} ${'xyz'[k]}=${face} (${at(0.01).map((c) => c.toFixed(1))})`);
      }
    }
    return gaps;
  }

  // ───────── 1. 最短経路 ─────────

  private checkPath(): void {
    const G = '最短経路', { start } = this.stage;
    const full = this.full.shortest(this.full.nearest(start.pos), (n) => this.inExit(n, this.full));
    if (!full) { this.add(G, '出発→脱出', false, '到達不能', '到達可能'); return; }
    const tight = pullTight(this.open, PLAYER_BODY, [start.pos, ...full.nodes.map((n) => this.full.pos(n))]);
    const relaxed = this.probe.shortest(this.probe.nearest(start.pos), (n) => this.inExit(n, this.probe))!;
    const m = this.measured;
    m.pullLength = polylineLength(tight); m.gridLength = relaxed.length; m.strictLength = relaxed.length / OCTILE_MAX; m.path = tight;
    for (const n of full.nodes) { const p = this.full.pos(n), s = this.sectorOf([p[0], p[1] + 2, p[2]]); if (s && m.pathSectors.at(-1) !== s.id) m.pathSectors.push(s.id); }
    this.add(G, '引き締め後の連続長', m.pullLength >= 1650, `${m.pullLength.toFixed(0)}m`, '1650m以上');
    this.add(G, '厳密下限 (縮小円柱の格子長/1.128)', m.strictLength >= 1500, `${m.strictLength.toFixed(0)}m (格子長 ${m.gridLength.toFixed(0)}m)`, '1500m以上');
    this.add(G, '必須経路が通る区画', new Set(m.pathSectors).size >= 12, new Set(m.pathSectors).size, '12以上');
    const wide = new VoxelGrid(this.open, { radius: 3, height: PLAYER.height }), seen = wide.flood(wide.nearest(start.pos));
    let exits = false;
    for (let n = 0; n < seen.length && !exits; n++) exits = seen[n] === 1 && this.inExit(n, wide);
    this.add(G, '幅6mの円柱での脱出', exits, exits ? '到達可能' : '6m未満の狭窄あり', '到達可能');
  }

  // ───────── 3. 隔壁の直列性 ─────────

  private checkBarriers(): void {
    const G = '隔壁', { stage } = this;
    const order = stage.sectors.map((s) => s.id);
    const controls = stage.barriers.map((b) => b.controlId);
    this.add(G, '制御砲台と隔壁の対応', stage.barriers.length === 6 && new Set(controls).size === 6 && controls.every((c) => stage.enemies.some((e) => e.id === c && e.kind === 'turret')), controls.join(' '), '6組');
    this.barriers.forEach((b, i) => {
      const world = worldOf(stage.solids, this.barriers.map((o) => ({ ...o, closed: o === b })));
      const blocked = this.probe.blocked.slice();
      const closed = world.solids.at(-this.barriers.length + i)!;
      this.probe.rasterize(closed, (n) => { blocked[n] = 1; });
      const seen = this.probe.flood(this.probe.nearest(stage.start.pos), blocked);
      const reached = new Set<string>();
      let exit = false;
      for (let n = 0; n < seen.length; n++) if (seen[n]) {
        const p = this.probe.pos(n), s = this.sectorOf([p[0], p[1] + 1.9, p[2]]);
        if (s) reached.add(s.id);
        if (!exit && this.inExit(n, this.probe)) exit = true;
      }
      const last = order.indexOf(b.sector), beyond = order.filter((id, k) => k > last && reached.has(id));
      if (b === stage.finalGate) { this.add(G, '最終ゲート閉鎖時の脱出', !exit, exit ? '到達できる' : '到達不能', '不可'); return; }
      this.add(G, `${b.id} 閉鎖時に届く以降の区画`, beyond.length === 0 && !exit && reached.has(b.sector), beyond.join(' ') || 'なし', 'なし');
      // 閉鎖側から以降の制御砲台が見えないこと（銃の高さから当たり判定の上中下へ）
      const later = stage.enemies.filter((e) => e.id[0] === 'C' && Number(e.id[1]) > i + 1);
      let seenBy = '';
      for (const e of later) {
        const near = this.inside(e, world, seen);
        if (near) seenBy += `${e.id} `;
      }
      this.add(G, `${b.id} 閉鎖時に狙える以降の制御砲台`, !seenBy, seenBy || 'なし', 'なし');
    });
  }

  /** seen の領域から敵 e へ射線が通るか（200m 以内、2m 間隔） */
  private inside(e: EnemySpawnDef, world: CollisionWorld, seen: Uint8Array): boolean {
    const g = this.probe, h = ENEMY[e.kind].height;
    for (let n = 0; n < seen.length; n++) {
      if (!seen[n] || (n % g.nx) % 2 || Math.floor(n / g.nx) % g.nz % 2) continue;
      const p = g.pos(n);
      if (Math.hypot(p[0] - e.pos[0], p[1] - e.pos[1], p[2] - e.pos[2]) > 200) continue;
      for (const up of [0.3, h / 2, h - 0.1]) if (world.clear({ x: p[0], y: p[1] + GUN_PIVOT_LOCAL.y, z: p[2] }, { x: e.pos[0], y: e.pos[1] + up, z: e.pos[2] })) return true;
    }
    return false;
  }

  // ───────── 4. 必須昇降 ─────────

  private checkClimbs(): void {
    const G = '必須昇降', { stage } = this;
    let mandatory = 0;
    for (const c of stage.climbs) {
      const rise = c.toY - c.fromY;
      const reachable = this.reachWithoutThrust(c.sector, c.fromY, c.toY);
      const ok = !reachable && rise >= 6 && rise <= 16;
      if (ok) mandatory++;
      this.add(G, `${c.id} ${c.sector} y${c.fromY}→${c.toY}`, ok, reachable ? '飛行なしで通過できる' : `${rise}m 飛行必須`, '6〜16m・飛行必須');
    }
    this.add(G, '必須の昇降箇所数', mandatory >= 6, mandatory, '6以上');
  }

  /**
   * 対象区画の高度 [fromY, toY) でだけ推進を禁じ、他では自由に飛べるとして脱出できるかを調べる。
   * 推進なしの上昇は「最後に立った支持面 + 3.33m」まで。いったん下がると、立ち直すまで元の高さ以上へは戻れない。
   * 水平移動は無制限（QB・滑空の飛距離を過小評価しない）とする保守的な模型。
   */
  private reachWithoutThrust(sector: string, fromY: number, toY: number): boolean {
    const g = this.probe, def = this.stage.sectors.find((s) => s.id === sector)!;
    const inZone = (n: number): boolean => {
      const p = g.pos(n);
      return p[1] >= fromY - 0.5 && p[1] < toY - 0.6 && def.bounds.some((b) => p[0] >= b.min[0] && p[0] <= b.max[0] && p[2] >= b.min[2] && p[2] <= b.max[2] && p[1] + 1.9 >= b.min[1] && p[1] + 1.9 <= b.max[1]);
    };
    const start = g.nearest(this.stage.start.pos);
    const cap = new Float32Array(g.size).fill(-Infinity), zone = new Int8Array(g.size).fill(-1), sup = new Float32Array(g.size).fill(-Infinity);
    const isZone = (n: number): boolean => { if (zone[n] < 0) zone[n] = inZone(n) ? 1 : 0; return zone[n] === 1; };
    const FREE = 1e6;
    const queue: number[] = [];
    const arrive = (n: number, c: number): void => {
      let v = c;
      if (!isZone(n)) v = FREE;
      else {
        if (sup[n] === -Infinity) { const s = g.supportAt(n); sup[n] = Number.isNaN(s) ? -1e9 : s; }
        v = Math.max(Math.min(v, 1e5), sup[n] + JUMP_REACH);
      }
      if (v > cap[n] + 1e-3) { cap[n] = v; queue.push(n); }
    };
    arrive(start, FREE);
    for (let head = 0; head < queue.length; head++) {
      const n = queue[head];
      if (g.isEdge(n)) continue;
      const y = g.yOf(n), free = !isZone(n), c = free ? y + JUMP_REACH : cap[n];
      if (this.inExit(n, g)) return true;
      for (const s of g.steps) {
        const m = n + s.d;
        if (g.blocked[m]) continue;
        const ny = y + s.dy;
        if (!free && ny > c) continue;
        arrive(m, s.dy < 0 && !free ? Math.min(c, ny + 0.05) : c);
      }
    }
    return false;
  }

  // ───────── 5. 分岐と環状路 ─────────

  private checkRoutes(): void {
    const { stage } = this, g = this.full;
    const parse = (s: string): Vec3Tuple => s.split('@')[1].split(',').map(Number) as Vec3Tuple;
    let good = 0;
    for (const b of stage.branches) {
      const ends = [parse(b.split), parse(b.merge)], mids = b.routes.map((r) => r.map(parse));
      const lens = mids.map((own) => polylineLength(this.chain([ends[0], ...own, ends[1]], () => true)));
      const apart = Math.max(...mids[0].map((p) => Math.min(...mids[1].map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
      const separate = this.twoCorridors(ends[0], ends[1], mids);
      const ok = lens.every((l) => l > 0) && apart >= 12 && separate;
      if (ok) good++;
      this.measured.branches.push({ id: b.id, a: lens[0], b: lens[1] });
      this.add('分岐・環状', `${b.id} 両経路`, ok, `${lens.map((l) => (l > 0 ? `${l.toFixed(0)}m` : '不通')).join(' / ')} 離隔${apart.toFixed(0)}m ${separate ? '別の通路' : '通路が共通'}`, '片方を塞いでも通れ、両方で不通');
    }
    this.add('分岐・環状', '成立した分岐', good >= 3, good, '3以上');
    let loops = 0;
    for (const l of stage.loops) {
      const walk = (n: number): boolean => Math.abs(g.yOf(n) - l.nodes[0][1]) < 3.4;
      // 一巡し、かつ各節点を塞いでも残りの輪で反対側へ行ける
      const len = polylineLength(this.chain([...l.nodes, l.nodes[0]], (n) => walk(n) && !Number.isNaN(g.supportAt(n))));
      const detour = l.nodes.every((q, i) => {
        const a = l.nodes[(i + l.nodes.length - 1) % l.nodes.length], c = l.nodes[(i + 1) % l.nodes.length];
        return this.chain([a, c], (n) => { const p = g.pos(n); return walk(n) && Math.hypot(p[0] - q[0], p[2] - q[2]) > 4.5 && !Number.isNaN(g.supportAt(n)); }).length > 0;
      });
      const hollow = l.nodes.some((p, i) => { const q = l.nodes[(i + Math.floor(l.nodes.length / 2)) % l.nodes.length]; return !this.walkStraight(p, q); });
      const ok = len > 0 && detour && hollow;
      if (ok) loops++;
      this.measured.loops.push({ id: l.id, length: len });
      this.add('分岐・環状', `${l.id} 環状路`, ok, len > 0 ? `一周 ${len.toFixed(0)}m${detour ? '' : ' 迂回不可'}` : '不通', '往復以外で戻れる');
    }
    this.add('分岐・環状', '成立した環状路', loops >= 2, loops, '2以上');
  }

  /**
   * 2経路が別々の通路であることの証明。経由点を通る断面（軸に垂直な1格子の層で、経由点と連なる空間すべて）を塞ぎ、
   * 片方ずつなら分岐点から合流点へ行けて、両方だと行けない断面の組があるかを調べる。
   */
  private twoCorridors(split: Vec3Tuple, merge: Vec3Tuple, mids: Vec3Tuple[][]): boolean {
    const g = this.full, home = this.sectorOf([split[0], split[1] + 2, split[2]]), a = g.nearest(split), z = g.nearest(merge);
    const base = g.blocked.slice();
    for (let n = 0; n < base.length; n++) if (!base[n]) { const p = g.pos(n); if (this.sectorOf([p[0], p[1] + 2, p[2]]) !== home) base[n] = 1; }
    const joined = (cuts: number[][]): boolean => {
      const blocked = base.slice();
      for (const c of cuts) for (const n of c) blocked[n] = 1;
      return !blocked[a] && !blocked[z] && g.flood(a, blocked)[z] === 1;
    };
    const section = (at: Vec3Tuple, axis: 'dx' | 'dy' | 'dz'): number[] => {
      const from = g.nearest(at), seen = new Set([from]), list = [from], steps = g.steps.filter((s) => s[axis] === 0);
      for (let i = 0; i < list.length; i++) for (const s of steps) { const m = list[i] + s.d; if (!base[m] && !seen.has(m)) { seen.add(m); list.push(m); } }
      return list;
    };
    const [first, second] = mids.map((own) => own.flatMap((p) => (['dx', 'dy', 'dz'] as const).map((k) => section(p, k))).filter((c) => joined([c])));
    return first.some((c) => second.some((d) => !joined([c, d])));
  }

  /** 経由点を順に結ぶ格子経路。途切れたら空 */
  private chain(points: Vec3Tuple[], allow: (n: number) => boolean): Vec3Tuple[] {
    const path: Vec3Tuple[] = [];
    for (let i = 1; i < points.length; i++) {
      const goal = this.full.nearest(points[i]);
      const r = this.full.shortest(this.full.nearest(points[i - 1]), (n) => n === goal, { allow: (n) => n === goal || allow(n), hint: this.full.pos(goal < 0 ? 0 : goal) });
      if (goal < 0 || !r) return [];
      path.push(...r.nodes.map((n) => this.full.pos(n)));
    }
    return path;
  }

  /** 同じ高さのまま床を直線で歩けるか（環の内側が壁か吹き抜けであることの確認用） */
  private walkStraight(a: Vec3Tuple, b: Vec3Tuple): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]));
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[2] + ((b[2] - a[2]) * i) / n;
      if (!this.open.bodyFree(x, a[1] + 0.1, z, 1.3, 4.3) || this.open.groundBelow(x, a[1] + 0.1, z, 1.3, 1) === null) return false;
    }
    return true;
  }

  // ───────── 6. 敵 ─────────

  private checkEnemies(): void {
    const G = '敵', { stage } = this, E = stage.enemies;
    const guards = E.filter((e) => e.kind === 'guard').length, turrets = E.length - guards;
    this.add(G, '総数', E.length === 45 && guards === 30 && turrets === 15, `guard ${guards} + turret ${turrets}`, '30 + 15');
    this.add(G, '固有ID', new Set(E.map((e) => e.id)).size === E.length, new Set(E.map((e) => e.id)).size, '45');
    // 足元の支持・埋まり・所属・周囲の広さ
    const bad: Record<string, string[]> = { support: [], buried: [], sector: [], cramped: [], stranded: [], unseen: [], start: [] };
    const nav = new NavGraph(this.open, stage.sectors, []);
    for (const e of E) {
      const p = ENEMY[e.kind], [x, y, z] = e.pos;
      const g = this.open.groundBelow(x, y, z, p.radius, 0.5);
      if (g === null || Math.abs(g - y) > 0.02) bad.support.push(e.id);
      if (!this.open.bodyFree(x, y + 0.01, z, p.radius, p.height)) bad.buried.push(e.id);
      if (this.sectorOf([x, y + 1, z])?.id !== e.sector) bad.sector.push(e.id);
      if (!this.visibleFromFloor(e)) bad.unseen.push(e.id);
      const spots = e.kind === 'guard' ? this.guardArea(e) : [e.pos];
      if (e.kind === 'guard' && spots.length < 90) bad.cramped.push(`${e.id}(${spots.length})`);
      if (e.kind === 'guard') {
        let nodes = 0;
        const at = nav.at(x, y, z);
        if (at >= 0) nav.flood(at, 30, () => { nodes++; });
        if (nodes < 60) bad.stranded.push(`${e.id}(${nodes})`);
      }
      const s = stage.start.pos;
      for (const q of spots) {
        const eye = { x: q[0], y: q[1] + p.height / 2 + p.muzzleUp, z: q[2] };
        if ([0.4, 2.2, 4.2].some((up) => this.open.clear(eye, { x: s[0], y: s[1] + up, z: s[2] }))) { bad.start.push(e.id); break; }
      }
    }
    const row = (k: keyof typeof bad, name: string): void => this.add(G, name, bad[k].length === 0, bad[k].join(' ') || 'なし', 'なし');
    row('support', '足元が支持面にない敵'); row('buried', '形状に埋まった敵'); row('sector', '所属区画の外にいる敵');
    row('cramped', '周囲12mの歩行面が90m2未満の警備ロボット'); row('stranded', '経路網で30m以内に60節点(240m2)歩けない警備ロボット'); row('unseen', '到達できる床から射線が通らない敵'); row('start', '出発点を見通せる敵 (警備は周囲12mの移動を含む)');
  }

  /** 自機が立てる床から、射程 110m 以内で敵の中心を狙えるか */
  private visibleFromFloor(e: EnemySpawnDef): boolean {
    const g = this.full, up = ENEMY[e.kind].height / 2;
    for (let n = 0; n < this.reach.length; n++) {
      if (!this.reach[n]) continue;
      const p = g.pos(n), d = Math.hypot(p[0] - e.pos[0], p[1] - e.pos[1], p[2] - e.pos[2]);
      if (d > 60 || d < 6 || Number.isNaN(g.supportAt(n))) continue;
      if (this.open.clear({ x: p[0], y: p[1] + GUN_PIVOT_LOCAL.y, z: p[2] }, { x: e.pos[0], y: e.pos[1] + up, z: e.pos[2] })) return true;
    }
    return false;
  }

  /** 警備ロボットが初期位置から 12m 以内で歩いて行ける足元位置（1m 間隔） */
  private guardArea(e: EnemySpawnDef): Vec3Tuple[] {
    const { radius, height } = ENEMY.guard, seen = new Map<string, Vec3Tuple>([[`0,0`, e.pos]]), queue: [number, number, number][] = [[0, 0, e.pos[1]]];
    for (let q = 0; q < queue.length; q++) {
      const [i, k, y] = queue[q];
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + a, nk = k + b, key = `${ni},${nk}`;
        if (seen.has(key) || Math.hypot(ni, nk) > 12) continue;
        const x = e.pos[0] + ni, z = e.pos[2] + nk, g = this.open.groundBelow(x, y + PLAYER.stepHeight, z, radius, 1.2);
        if (g === null || !this.open.bodyFree(x, g + 0.02, z, radius, height)) continue;
        seen.set(key, [x, g, z]); queue.push([ni, nk, g]);
      }
    }
    return [...seen.values()];
  }

  private checkCrossfire(): void {
    const g = this.full, { stage } = this;
    const combat = new Set(stage.sectors.filter((s) => s.largeCombat || stage.enemies.filter((e) => e.sector === s.id).length >= 4));
    const cells = new Map<SectorDef, number[]>();
    for (let n = 0; n < this.reach.length; n++) {
      if (!this.reach[n] || (n % g.nx) % 2 || Math.floor(n / g.nx) % g.nz % 2) continue;
      const p = g.pos(n), s = this.sectorOf([p[0], p[1] + 2, p[2]]);
      if (!s || !combat.has(s) || Number.isNaN(g.supportAt(n))) continue;
      if (!cells.has(s)) cells.set(s, []);
      cells.get(s)!.push(n);
    }
    let zones = 0;
    for (const [s, list] of cells) {
      let best: string[] = [], at: Vec3Tuple = [0, 0, 0], four = 0;
      for (const n of list) {
        const p = g.pos(n), ids = this.threats(p).filter((id) => stage.enemies.some((e) => e.id === id && e.sector === s.id));
        if (ids.length > best.length) { best = ids; at = p; }
        if (ids.length >= 4) four++;
      }
      const share = four / list.length;
      if (share >= CROSSFIRE_SHARE) zones++;
      this.measured.crossfire.push({ sector: s.id, count: best.length, share, at, ids: best, dims: this.openExtent(s) });
    }
    this.measured.crossfire.sort((a, b) => stage.sectors.findIndex((s) => s.id === a.sector) - stage.sectors.findIndex((s) => s.id === b.sector));
    this.add('敵', '同じ区画の4体以上が同時に狙える戦闘区画', zones >= 5, this.measured.crossfire.map((c) => `${c.sector}:${c.count}(${(c.share * 100).toFixed(1)}%)`).join(' '), `床の${CROSSFIRE_SHARE * 100}%以上で成立する区画が5以上`);
  }

  /** 足元 p の自機に射線と射程が通っている敵 */
  threats(p: Vec3Tuple): string[] {
    const body = { x: p[0], y: p[1] + PLAYER.height / 2, z: p[2] };
    return this.stage.enemies.filter((e) => {
      const c = ENEMY[e.kind], eye = { x: e.pos[0], y: e.pos[1] + c.height / 2 + c.muzzleUp, z: e.pos[2] };
      return Math.hypot(eye.x - body.x, eye.y - body.y, eye.z - body.z) <= c.range && this.open.clear(eye, body);
    }).map((e) => e.id);
  }

  // ───────── 8. 誘導経路 ─────────

  private checkGuide(): void {
    const G = '誘導経路', { guide, start } = this.stage;
    const seq: { id: string; pos: Vec3Tuple; kind: string }[] = [{ id: 'START', pos: start.pos, kind: 'move' }, ...guide];
    const stuck: string[] = [], costly: string[] = [], floating: string[] = [];
    for (const n of guide) {
      const g = this.open.groundBelow(n.pos[0], n.pos[1] + 0.05, n.pos[2], PLAYER.radius, 0.6);
      if (g === null || Math.abs(g - n.pos[1]) > 0.55 || !this.open.bodyFree(n.pos[0], n.pos[1] + 0.02, n.pos[2], PLAYER.radius, PLAYER.height)) floating.push(n.id);
    }
    this.add(G, '足場上にない節点', floating.length === 0, floating.join(' ') || 'なし', 'なし');
    let seconds = 0;
    for (let i = 1; i < seq.length; i++) {
      const r = this.walk(seq[i - 1].pos, seq[i].pos);
      if (!r.ok) stuck.push(`${seq[i - 1].id}→${seq[i].id}@${r.at.map((v) => v.toFixed(1))}`);
      if (r.en > 90) costly.push(`${seq[i].id}(${r.en.toFixed(0)})`);
      seconds += r.seconds;
      const climb = this.stage.climbs.find((c) => guide[i - 1].kind === 'climb' && c.to.every((v, k) => v === guide[i - 1].pos[k]));
      if (climb) this.measured.climbs.push({ id: climb.id, sector: climb.sector, rise: climb.toY - climb.fromY, en: r.en, seconds: r.seconds });
    }
    this.measured.guideSeconds = seconds;
    this.add(G, '円柱で通れない区間', stuck.length === 0, stuck.join(' ') || `なし (${seq.length - 1}区間)`, 'なし');
    this.add(G, '最も非力な構成のEN(90)を超える区間', costly.length === 0, costly.join(' ') || `最大 ${Math.max(...this.measured.climbs.map((c) => c.en)).toFixed(0)}EN`, '90EN未満');
    this.add(G, '昇降の誘導節点', this.measured.climbs.length === this.stage.climbs.length, this.measured.climbs.length, `${this.stage.climbs.length}`);
    // 制御砲台の立ち位置: 銃とカメラの双方から射線があり、すぐ近くに遮蔽がある
    for (const n of guide) {
      if (n.kind !== 'control') continue;
      const e = this.stage.enemies.find((k) => k.id === n.controlId)!, t = { x: e.pos[0], y: e.pos[1] + ENEMY.turret.height / 2, z: e.pos[2] };
      const dx = t.x - n.pos[0], dz = t.z - n.pos[2], L = Math.hypot(dx, dz), fx = dx / L, fz = dz / L;
      const gun = { x: n.pos[0] - fz * GUN_PIVOT_LOCAL.x, y: n.pos[1] + GUN_PIVOT_LOCAL.y, z: n.pos[2] + fx * GUN_PIVOT_LOCAL.x };
      const px = n.pos[0] - fz * CAMERA.shoulder, py = n.pos[1] + CAMERA.pivotHeight, pz = n.pos[2] + fx * CAMERA.shoulder;
      const back = this.open.raycast(px, py, pz, -fx, 0, -fz, CAMERA.distance, CAMERA.collisionRadius)?.t ?? CAMERA.distance;
      const cam = { x: px - fx * back, y: py, z: pz - fz * back };
      const los = this.open.clear(gun, t) && this.open.clear(cam, t);
      let cover = Infinity;
      for (let a = 0; a < 24; a++) for (const r of [3, 5, 7, 9, 12]) {
        const q: Vec3Tuple = [n.pos[0] + r * Math.cos((a * Math.PI) / 12), n.pos[1], n.pos[2] + r * Math.sin((a * Math.PI) / 12)];
        if (r < cover && segmentFree(this.open, PLAYER_BODY, n.pos, q) && !this.threats(q).includes(e.id)) cover = r;
      }
      this.add(G, `${e.id} への射撃位置 ${n.id}`, los && L < 110 && cover <= 12, `${los ? '射線あり' : '射線なし'} 距離${L.toFixed(0)}m 遮蔽まで${cover === Infinity ? 'なし' : `${cover}m`}`, '射線・遮蔽12m以内');
    }
  }

  /**
   * 最も非力な構成（4脚: 空中 12.8m/s、歩行 8m/s、上昇 8m/s）で a から b へ動かす。
   * 目標へ水平に進みながら、足元が目標より低ければ飛ぶだけの単純な操縦。
   */
  private walk(a: Vec3Tuple, b: Vec3Tuple): { ok: boolean; en: number; seconds: number; at: Vec3Tuple } {
    const dt = 1 / 60, half = PLAYER.height / 2, pos = { x: a[0], y: a[1] + half + 0.02, z: a[2] };
    let vy = 0, grounded = true, en = 0, t = 0;
    const limit = 6 + Math.hypot(b[0] - a[0], b[2] - a[2]) / 6 + Math.abs(b[1] - a[1]) / 4;
    for (; t < limit; t += dt) {
      const dx = b[0] - pos.x, dz = b[2] - pos.z, d = Math.hypot(dx, dz), feet = pos.y - half;
      if (d < 1 && grounded && Math.abs(feet - b[1]) < 0.8) return { ok: true, en, seconds: t, at: b };
      const thrust: boolean = b[1] - feet > 0.7 || (!grounded && d > 1.2 && feet < b[1] + 0.8 && b[1] - a[1] > 1);
      if (thrust) { vy = PLAYER.flySpeed; en += PLAYER.flyEnPerSecond * dt; } else vy = grounded ? 0 : vy - 18 * dt;
      const sp = Math.min(grounded ? 8 : 12.8, d / dt);
      const v = { x: 0, y: vy, z: 0 };
      const r = this.open.moveBody(pos, PLAYER.radius, half, { x: d > 0.01 ? (dx / d) * sp * dt : 0, y: vy * dt, z: d > 0.01 ? (dz / d) * sp * dt : 0 }, v, PLAYER.stepHeight);
      pos.x = r.x; pos.y = r.y; pos.z = r.z; vy = v.y;
      // 接地中は支持面へ吸着させる（playerController と同じ扱い）
      const g: number | null = grounded && !thrust ? this.open.groundBelow(pos.x, pos.y - half, pos.z, PLAYER.radius, 0.6) : null;
      if (g !== null) pos.y = g + half;
      grounded = g !== null || (r.grounded && !thrust);
    }
    return { ok: false, en, seconds: t, at: [pos.x, pos.y - half, pos.z] };
  }
}
