/**
 * 実際の Sim を通常入力だけで操作する走破試験。
 *   npx tsx tools/playthrough.ts            … 制御砲台だけを残し、全18構成で脱出できるかを確認
 *   npx tsx tools/playthrough.ts --fight    … 全45体と交戦しながら脱出を試みる（難易度の目安）
 *   npx tsx tools/playthrough.ts --rush     … 全45体がいる中を、制御砲台だけを撃って駆け抜ける（難易度の目安）
 *   --seeds=5  --loadout=medium,balanced,biped  --verbose
 */
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { SIM_DT } from '../src/config/params';
import type { Loadout } from '../src/core/types';
import { Sim, StageRuntime } from '../src/sim/sim';
import { buildStage } from '../src/stage/stage';
import { Autopilot } from './lib/autopilot';

interface Job { loadout: Loadout; seed: number; fight: boolean; full: boolean; verbose: boolean }
interface Result { loadout: string; seed: number; outcome: string; time: number; distance: number; hp: number; kills: number; controls: number; sectors: number; at: string; minEn: number; /** カメラが機体上部から CLOSE m 未満に寄った時間の割合と、連続で最も長い秒数 */ near: number; nearRun: number; lines: string[] }

/** これより近いと機体が画面からはみ出し、姿勢が見えにくくなるカメラ距離 [m]（通常は約9m） */
const CLOSE = 4;

function play(rt: StageRuntime, j: Job): Result {
  const sim = new Sim(rt, j.loadout, { seed: j.seed });
  const bot = new Autopilot(sim, rt, { fight: j.fight, seed: j.seed });
  let minEn = Infinity, ticks = 0, near = 0, run = 0, nearRun = 0;
  while (!sim.outcome && sim.time < 1500 && !bot.stuckAt) {
    sim.tick(bot.next(SIM_DT)); minEn = Math.min(minEn, sim.player.en); sim.drainEvents();
    const c = sim.camera.pos, p = sim.player.pos;
    ticks++;
    if (Math.hypot(c.x - p.x, c.y - p.y - 1, c.z - p.z) < CLOSE) { near++; run++; nearRun = Math.max(nearRun, run); } else run = 0;
  }
  const n = sim.stage.guide[bot.index];
  return {
    loadout: Object.values(j.loadout).join('/'), seed: j.seed, outcome: sim.outcome ?? (bot.stuckAt ? 'stuck' : 'timeout'), time: sim.time, distance: sim.distance, hp: sim.player.hp,
    kills: sim.enemies.filter((e) => !e.alive).length, controls: sim.objective.controlsDestroyed, sectors: sim.visitedSectors.length, minEn, near: near / ticks, nearRun: nearRun * SIM_DT,
    at: `${n?.id ?? '-'} (${sim.player.pos.x.toFixed(1)}, ${(sim.player.pos.y - 2.2).toFixed(1)}, ${sim.player.pos.z.toFixed(1)}) ${sim.player.sectorId}`,
    lines: j.verbose ? bot.arrivals.map((a) => `${a.id} t=${a.t.toFixed(1)} en=${a.en.toFixed(0)} hp=${a.hp}`) : [],
  };
}

if (process.send) {
  const stage = buildStage();
  const only = { ...stage, enemies: stage.enemies.filter((e) => e.barrierId) };
  let full: StageRuntime | null = null, bare: StageRuntime | null = null;
  process.on('message', (j: Job) => { const rt = j.full ? (full ??= new StageRuntime(stage)) : (bare ??= new StageRuntime(only)); process.send!(play(rt, j)); });
  process.send('ready');
} else {
  const args = process.argv.slice(2), opt = (k: string): string | undefined => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
  const fight = args.includes('--fight'), full = fight || args.includes('--rush'), verbose = args.includes('--verbose'), seeds = Number(opt('seeds') ?? 1);
  const jobs: Job[] = [];
  const pick = opt('loadout')?.split(',');
  for (const fcs of ['wide', 'medium', 'narrow'] as const) for (const generator of ['capacity', 'balanced', 'recovery'] as const) for (const legs of ['biped', 'quadruped'] as const) {
    if (pick && (pick[0] !== fcs || pick[1] !== generator || pick[2] !== legs)) continue;
    for (let i = 0; i < seeds; i++) jobs.push({ loadout: { fcs, generator, legs }, seed: 20260908 + i, fight, full, verbose });
  }
  const total = jobs.length, results: Result[] = [];
  const workers = Math.min(total, Math.max(1, Math.floor(availableParallelism() / 2)));
  for (let i = 0; i < workers; i++) {
    const c = fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv });
    c.on('message', (m: Result | 'ready') => {
      if (m !== 'ready') {
        results.push(m);
        console.log(`${m.outcome.padEnd(8)} ${m.loadout.padEnd(30)} seed=${m.seed} t=${m.time.toFixed(0)}s dist=${m.distance.toFixed(0)}m hp=${m.hp} kills=${m.kills} ctrl=${m.controls}/6 sectors=${m.sectors} minEN=${m.minEn.toFixed(0)} cam<${CLOSE}m=${(m.near * 100).toFixed(1)}%/${m.nearRun.toFixed(2)}s at=${m.at}`);
        for (const l of m.lines) console.log(`    ${l}`);
      }
      const j = jobs.shift();
      if (j) c.send(j); else c.kill();
      if (results.length === total) {
        const ok = results.filter((r) => r.outcome === 'cleared').length;
        console.log(`\ncleared ${ok}/${total}  カメラが${CLOSE}m未満に寄った時間: 最大 ${(Math.max(...results.map((r) => r.near)) * 100).toFixed(1)}%、連続で最長 ${Math.max(...results.map((r) => r.nearRun)).toFixed(2)}s`);
        process.exitCode = full || ok === total ? 0 : 1;
      }
    });
  }
}
