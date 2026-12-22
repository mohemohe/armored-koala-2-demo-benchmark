import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputController } from '../src/app/inputController';
import { createSnapshot } from '../src/app/snapshot';
import { SIM_DT } from '../src/config/params';
import { Sim, StageRuntime } from '../src/sim/sim';
import { buildStage } from '../src/stage/stage';
import { BIPED } from './helpers';

type Listener = (e: unknown) => void;
type Ev = { t: number; type: string; [k: string]: unknown };

const key = (t: number, code: string, down: boolean): Ev => ({ t, type: down ? 'keydown' : 'keyup', code, repeat: false });
const tap = (t: number, code: string, hold = 0.06): Ev[] => [key(t, code, true), key(t + hold, code, false)];
const look = (t: number, dx: number, dy = 0): Ev => ({ t, type: 'mousemove', movementX: dx, movementY: dy });
const fire = (t: number, down: boolean): Ev => ({ t, type: down ? 'mousedown' : 'mouseup', button: 0 });

/** 出撃 → 旋回 → グライド → QB → 飛行 → 3武器の射撃。時刻は刻みにも描画にも揃わない値にする */
const SCRIPT: Ev[] = [
  key(0.013, 'KeyW', true), ...Array.from({ length: 40 }, (_, i) => look(0.5 + i * 0.0173, 9, i % 3)), ...tap(1.507, 'ShiftLeft'), ...tap(2.203, 'KeyQ', 0.9),
  key(3.011, 'KeyD', true), key(3.4031, 'KeyD', false), fire(3.55, true), fire(4.217, false), key(4.401, 'Space', true), key(5.633, 'Space', false), ...tap(5.7, 'Digit2'),
  fire(5.81, true), fire(6.93, false), ...tap(7.05, 'KeyQ'), ...tap(7.4, 'KeyQ'), ...tap(8.13, 'KeyQ'), key(8.6, 'ControlLeft', true), key(9.222, 'ControlLeft', false), ...tap(9.4, 'Digit3'), fire(9.51, true), fire(9.6, false),
].sort((a, b) => a.t - b.t);

const rt = new StageRuntime(buildStage());

/** Game のループと同じ手順で、描画時刻の列に沿って進める */
function play(frames: Generator<number>): unknown[] {
  const on = new Map<string, Listener[]>();
  vi.stubGlobal('window', { addEventListener: (k: string, f: Listener) => { on.set(k, [...(on.get(k) ?? []), f]); } });
  const input = new InputController(() => true, () => undefined), sim = new Sim(rt, BIPED, { seed: 77 }), out: unknown[] = [];
  input.activate(sim.player.yaw, sim.player.pitch);
  let clock = 0, next = 0, sent = 0;
  for (const now of frames) {
    for (; sent < SCRIPT.length && SCRIPT[sent].t <= now; sent++) {
      const e = { ...SCRIPT[sent], timeStamp: SCRIPT[sent].t * 1000, preventDefault: () => undefined };
      for (const f of on.get(e.type) ?? []) f(e);
    }
    while (clock + SIM_DT <= now) {
      clock += SIM_DT;
      sim.tick(input.consume(clock));
      if (++next % 60 === 0) out.push(createSnapshot(sim, 'playing'));
    }
    if (next >= 1200) break;
  }
  return out.slice(0, 20);
}
function* every(fps: number): Generator<number> { for (let i = 1; ; i++) yield i / fps; }
function* irregular(): Generator<number> { for (let t = 0, i = 0; ; i++) yield (t += [0.004, 0.031, 0.0167, 0.12, 0.009][i % 5]); }

describe('描画頻度からの独立', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('同じ入力なら 120 / 60 / 30 / 7fps と不規則な描画で、自機・敵・射撃・ロックが完全に一致する', () => {
    const base = play(every(120));
    expect(base).toHaveLength(20);
    const last = base[19] as ReturnType<typeof createSnapshot>;
    expect(last.player.movement.qbSuccessfulCount).toBeGreaterThanOrEqual(2);
    expect(last.recentPlayerShots.length).toBeGreaterThan(8);
    for (const f of [every(60), every(30), every(7), irregular()]) expect(play(f)).toEqual(base);
  });
});
