import { SIM_DT } from '../src/config/params';
import type { EnemySpawnDef, Loadout, SolidDef, StageDef, Vec3Tuple } from '../src/core/types';
import { idleInput, type TickInput } from '../src/sim/input';
import { Sim, StageRuntime, type SimOptions } from '../src/sim/sim';

const box = (min: Vec3Tuple, max: Vec3Tuple, look: SolidDef['look'] = 'wall'): SolidDef => ({ shape: 'box', min, max, look, sector: 'range' });

/** 本編と同じ Sim をそのまま使う、遮蔽物のない試験場 */
export function arena(opts: {
  solids?: SolidDef[]; enemies?: EnemySpawnDef[]; start?: Vec3Tuple; yaw?: number; floor?: boolean; size?: number; exit?: { min: Vec3Tuple; max: Vec3Tuple };
} = {}): StageDef {
  const s = opts.size ?? 400;
  // 歩行グラフは敵がいる試験だけに必要。標的だけの射撃試験では区画を最小にして生成を省く
  const n = opts.enemies?.length ? s : 8;
  const solids = [...(opts.solids ?? [])];
  if (opts.floor !== false) solids.push(box([-s, -2, -s], [s, 0, s], 'floor'));
  return {
    name: 'test range',
    sectors: [{ id: 'range', name: '試験場', nameEn: 'RANGE', theme: 'yard', space: 'plaza', bounds: [{ min: [-n, -50, -n], max: [n, 200, n] }], floorY: 0, largeCombat: true }],
    solids, portals: [], barriers: [],
    finalGate: { id: 'GATE', name: '最終ゲート', min: [s + 10, 0, 0], max: [s + 11, 5, 5], lift: 5, controlId: null, sector: 'range' },
    exitZone: opts.exit ?? { min: [s + 20, 0, 0], max: [s + 21, 5, 5] },
    enemies: opts.enemies ?? [], lights: [], decor: [],
    start: { pos: opts.start ?? [0, 0, 0], yaw: opts.yaw ?? 0 },
    guide: [{ id: 'x', kind: 'exit', pos: [s, 0, 0], sector: 'range', label: '' }], climbs: [], branches: [], loops: [],
  };
}
export const solid = box;

export const BIPED: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'biped' };
export const QUAD: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'quadruped' };

export function makeSim(stage: StageDef, loadout: Loadout = BIPED, opts: SimOptions = {}): Sim {
  return new Sim(new StageRuntime(stage), loadout, opts);
}

/** seconds 秒間、同じ入力を与えて進める。edge は最初の刻みだけに加える */
export function run(sim: Sim, seconds: number, hold: Partial<TickInput> = {}, edge: Partial<TickInput> = {}, each?: (s: Sim) => void): void {
  const n = Math.round(seconds / SIM_DT);
  const base = { ...idleInput(sim.player.yaw, sim.player.pitch), ...hold };
  for (let i = 0; i < n; i++) {
    sim.tick(i === 0 ? { ...base, ...edge } : base);
    each?.(sim);
  }
}
