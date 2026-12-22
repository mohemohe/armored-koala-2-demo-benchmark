import { describe, expect, it } from 'vitest';
import { Autopilot } from '../tools/lib/autopilot';
import { ENEMY, PLAYER, SIM_DT } from '../src/config/params';
import { Rng } from '../src/core/math';
import { idleInput } from '../src/sim/input';
import { Sim, StageRuntime } from '../src/sim/sim';
import { buildStage } from '../src/stage/stage';
import { waypoint } from '../src/ui/objective';
import { BIPED } from './helpers';

const rt = new StageRuntime(buildStage());

describe('実ステージでの敵の動き', () => {
  it('警備ロボットの速度は、斜路や段差の脇でも水平8m/s・垂直4.5m/sを超えない', () => {
    // 斜路と段差が多い搬出ゲートで、自機の位置を変えながら追わせる
    const { nav, world } = rt, spots: number[] = [], rng = new Rng(8);
    for (let n = 0; n < nav.size; n++) if (nav.x[n] > 95 && nav.x[n] < 185 && nav.z[n] > 195 && nav.z[n] < 260 && world.bodyFree(nav.x[n], nav.y[n] + 0.02, nav.z[n], PLAYER.radius, PLAYER.height)) spots.push(n);
    const sim = new Sim(rt, BIPED, { seed: 41 }), p = sim.player, guards = sim.enemies.filter((e) => ['G28', 'G29', 'G30'].includes(e.id));
    let flat = 0, vertical = 0, moved = 0, at = spots[0], next = 0;
    while (sim.time < 240) {
      if (sim.time >= next) { at = spots[Math.floor(rng.next() * spots.length)]; next = sim.time + 5 + rng.next() * 8; }
      p.pos.x = nav.x[at]; p.pos.y = nav.y[at] + PLAYER.height / 2 + 0.01; p.pos.z = nav.z[at]; p.hp = PLAYER.maxHp;
      sim.tick(idleInput()); sim.drainEvents();
      for (const e of guards) {
        vertical = Math.max(vertical, Math.abs(e.vel.y));
        const v = Math.hypot(e.vel.x, e.vel.z);
        moved += v * SIM_DT;
        // 自機と重なって押しのけられる間は除く
        if (Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) > 4) flat = Math.max(flat, v);
      }
    }
    expect(moved).toBeGreaterThan(1000);
    expect(flat).toBeLessThanOrEqual(ENEMY.guard.approachSpeed * 1.001);
    expect(vertical).toBeLessThanOrEqual(ENEMY.guard.stepSpeed * 1.001);
  });

  it('敵は銃口から自機が見えるときだけ撃ち、射撃数は実際に生成した弾数と一致する', () => {
    const sim = new Sim(rt, BIPED, { seed: 20260909 }), bot = new Autopilot(sim, rt, { fight: true, seed: 20260909 }), p = sim.player;
    let shots = 0, blind = 0;
    while (!sim.outcome && sim.time < 150) {
      p.hp = PLAYER.maxHp;
      sim.tick(bot.next(SIM_DT));
      for (const e of sim.drainEvents()) if (e.type === 'enemyShot') { shots++; if (!rt.world.clear(e.pos, p.pos) && !rt.world.clear(e.pos, p.prev)) blind++; }
    }
    expect(shots).toBeGreaterThan(100);
    expect(blind).toBe(0);
    expect(sim.enemies.reduce((n, e) => n + e.shotsFired, 0)).toBe(shots);
  });
});

describe('目標の案内', () => {
  it('制御砲台を狙える位置へ案内し、着いたら砲台そのものを指す', () => {
    const sim = new Sim(rt, BIPED, { seed: 1 }), first = sim.enemies.find((e) => e.id === 'C1')!;
    const far = waypoint(sim)!;
    expect(far.onTurret).toBe(false);
    const { nav, world } = rt;
    let near = -1;
    for (let n = 0; n < nav.size && near < 0; n++) {
      const eye = { x: nav.x[n], y: nav.y[n] + PLAYER.height / 2, z: nav.z[n] };
      if (Math.hypot(eye.x - first.pos.x, eye.z - first.pos.z) < 40 && world.bodyFree(eye.x, nav.y[n] + 0.02, eye.z, PLAYER.radius, PLAYER.height) && world.clear(eye, first.pos)) near = n;
    }
    sim.player.pos = { x: nav.x[near], y: nav.y[near] + PLAYER.height / 2 + 0.01, z: nav.z[near] };
    for (let i = 0; i < 30; i++) sim.tick(idleInput());
    const at = waypoint(sim)!;
    expect(at.onTurret).toBe(true);
    expect(Math.hypot(at.pos.x - first.pos.x, at.pos.z - first.pos.z)).toBeLessThan(0.01);
  });
});
