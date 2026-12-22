/**
 * 開発サーバー専用: 自動操縦で本編を通しで動かし、画面を確認する（本番ビルドには含めない）。
 *   /tests/autoplay/?fcs=narrow&legs=biped&generator=balanced&fight=1
 * window.__AUTO__.advance(秒) で描画を待たずに進め、run() / stop() で実時間の再生を切り替える。
 */
import { Game } from '../../src/app/game';
import { SIM_DT } from '../../src/config/params';
import type { GameState, Loadout } from '../../src/core/types';
import type { StageRuntime, Sim } from '../../src/sim/sim';
import type { TickInput } from '../../src/sim/input';
import { buildStage } from '../../src/stage/stage';
import { Autopilot } from '../../tools/lib/autopilot';

/** 試験のために触れる Game の内部 */
interface Inside {
  sim: Sim; runtime: StageRuntime; loadout: Loadout; clock: number;
  input: { consume(t: number): TickInput; latestLook(): { yaw: number; pitch: number } };
  reset(): void; setState(s: GameState): void; finish(): void;
}

const q = new URLSearchParams(location.search);
const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui') as HTMLElement, buildStage());
window.__AK2__ = Object.freeze({ getSnapshot: () => game.snapshot() });
void game.start().then(() => {
  const g = game as unknown as Inside;
  g.loadout = { fcs: 'narrow', generator: 'balanced', legs: 'biped', ...Object.fromEntries([...q].filter(([k]) => ['fcs', 'generator', 'legs'].includes(k))) } as Loadout;
  game.renderer.setLoadout(g.loadout);
  g.reset();
  const bot = new Autopilot(g.sim, g.runtime, { fight: q.get('fight') !== '0', seed: Number(q.get('seed') ?? 20260908) });
  g.input.consume = () => bot.next(SIM_DT);
  g.input.latestLook = () => ({ yaw: g.sim.player.yaw, pitch: g.sim.player.pitch });
  const advance = (seconds: number): number => {
    for (let i = Math.round(seconds / SIM_DT); i > 0 && !g.sim.outcome; i--) { g.sim.tick(bot.next(SIM_DT)); g.sim.drainEvents(); }
    if (g.sim.outcome) g.finish();
    return g.sim.time;
  };
  Object.assign(window, { __AUTO__: { advance, bot, run: () => { g.clock = performance.now() / 1000; g.setState('playing'); }, stop: () => g.setState('paused') } });
});
