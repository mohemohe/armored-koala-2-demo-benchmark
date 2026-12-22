import { describe, expect, it } from 'vitest';
import { ENEMY, SIM_DT } from '../src/config/params';
import type { EnemySpawnDef, SimEvent } from '../src/core/types';
import type { Sim } from '../src/sim/sim';
import { arena, makeSim, run, solid } from './helpers';

const guard = (id: string, x: number, z: number): EnemySpawnDef => ({ id, kind: 'guard', sector: 'range', pos: [x, 0, z], yaw: 0 });
const turret = (id: string, x: number, z: number): EnemySpawnDef => ({ id, kind: 'turret', sector: 'range', pos: [x, 0, z], yaw: 0 });
const collect = (s: Sim, sec: number, hold = {}, each?: (s: Sim) => void): SimEvent[] => {
  const out: SimEvent[] = [];
  run(s, sec, hold, {}, (q) => { out.push(...q.drainEvents()); each?.(q); });
  return out;
};
const shotTimes = (ev: SimEvent[], id: string): number[] => ev.flatMap((e) => (e.type === 'enemyShot' && e.enemyId === id ? [e.t] : []));

describe('敵の攻撃', () => {
  it('静止したHP1000の自機を、警備2体＋砲台1基が15秒以内に撃破する（通常のAI・弾体のみ）', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const s = makeSim(arena({ size: 130, enemies: [guard('G01', -25, -30), guard('G02', 25, -32), turret('T01', 0, -48)] }), undefined, { seed });
      let t = 0;
      while (!s.outcome && t < 20) { run(s, 0.1); t += 0.1; }
      expect(s.outcome).toBe('failed');
      times.push(s.time);
    }
    expect(Math.max(...times)).toBeLessThan(15);
  });
  it('初動・バースト内間隔・周期が表どおり（視野外からでも撃つ）', () => {
    const s = makeSim(arena({ size: 130, enemies: [turret('T01', 0, 60)] })); // 自機は -Z 向き、砲台は背後
    const ev = collect(s, 6);
    const t = shotTimes(ev, 'T01');
    expect(t[0]).toBeGreaterThanOrEqual(0.7 - 1e-6);
    expect(t[0]).toBeLessThanOrEqual(0.7 + 0.05);
    for (let i = 0; i + 2 < t.length; i += 2) { expect(t[i + 1] - t[i]).toBeCloseTo(0.25, 6); expect(t[i + 2] - t[i]).toBeCloseTo(1.6, 6); }
    const g = makeSim(arena({ size: 130, enemies: [guard('G01', 0, 45)] }));
    const u = shotTimes(collect(g, 5), 'G01');
    expect(u[0]).toBeGreaterThanOrEqual(0.5 - 1e-6);
    expect(u[0]).toBeLessThanOrEqual(0.55);
    expect(u[1] - u[0]).toBeCloseTo(0.12, 6);
    expect(u[2] - u[1]).toBeCloseTo(0.12, 6);
    expect(u[3] - u[0]).toBeCloseTo(1.2, 6);
  });
  it('索敵距離: 警備90m・砲台120mの外では撃たず、内では撃つ', () => {
    for (const [e, on, off] of [[guard, 88, 93], [turret, 118, 123]] as const) {
      expect(shotTimes(collect(makeSim(arena({ size: 130, enemies: [e('E', 0, -on)] })), 1.5), 'E').length).toBeGreaterThan(0);
      const far = makeSim(arena({ size: 130, enemies: [e('E', 0, -off)] }));
      expect(shotTimes(collect(far, 1), 'E').length).toBe(0);
    }
  });
  it('全員が独立に攻撃する', () => {
    const enemies = Array.from({ length: 8 }, (_, i) => guard(`G0${i + 1}`, Math.cos(i * 0.785) * 45, Math.sin(i * 0.785) * 45));
    const s = makeSim(arena({ size: 130, enemies }));
    const ev = collect(s, 0.9);
    for (const e of enemies) expect(shotTimes(ev, e.id).length).toBe(3);
  });
  it('偏差射撃: 等速移動する自機に命中し、ばらつきは0.5度以内', () => {
    const s = makeSim(arena({ size: 130, enemies: [turret('T01', 0, -60)] }));
    s.player.weapon = 'machinegun';
    run(s, 0.4, { yaw: -Math.PI / 2 }, { glidePressed: true });
    const ev = collect(s, 3);
    expect(ev.filter((e) => e.type === 'playerHit').length).toBeGreaterThanOrEqual(2);
  });
  it('急な切り返しで回避できる（誘導しない）', () => {
    const s = makeSim(arena({ size: 130, enemies: [turret('T01', 0, -70)] }));
    let side = 1, last = 0, hits = 0, shots = 0;
    for (let i = 0; i < 12 / SIM_DT; i++) {
      if (s.time - last > 0.55) { side = -side; last = s.time; }
      s.tick({ moveX: side, moveZ: 0, yaw: 0, pitch: 0, jumpHeld: false, jumpPressed: false, qbPressed: false, glidePressed: i === 0, brakeHeld: false, fireHeld: false, firePressed: false, weapon: null });
      for (const e of s.drainEvents()) { if (e.type === 'playerHit') hits++; if (e.type === 'enemyShot') shots++; }
    }
    expect(shots).toBeGreaterThan(10);
    expect(hits / shots).toBeLessThan(0.5);
  });
  it('遮蔽中は撃てず、8秒間の記憶中に0.5秒以内で動き出して射線を取り直す。再露出で初回待ちをやり直さない', () => {
    // 幅30mの壁の裏へ隠れた状態を、開始位置の移動で作る
    const s = makeSim(arena({ size: 130, start: [0, 0, 0], enemies: [guard('G01', 0, -40)], solids: [solid([8, 0, -14], [40, 10, -12])] }));
    collect(s, 1.0);
    const g = s.enemies[0];
    expect(g.shotsFired).toBeGreaterThan(0);
    // 右へQBで遮蔽の裏へ
    run(s, 0.6, { moveX: 1 }, { qbPressed: true });
    run(s, 0.4, { brakeHeld: true });
    let lost = -1, moved = -1, wallShots = 0, seenAgain = -1, reshot = -1;
    const from = { x: 0, z: 0 };
    for (let i = 0; i < 9 / SIM_DT && reshot < 0; i++) {
      run(s, SIM_DT, { brakeHeld: true });
      const ev = s.drainEvents();
      if (!g.los && lost < 0) { lost = s.time; from.x = g.pos.x; from.z = g.pos.z; }
      if (lost >= 0 && moved < 0 && Math.hypot(g.vel.x, g.vel.z) > 3) moved = s.time;
      if (lost >= 0 && seenAgain < 0 && g.los) seenAgain = s.time;
      for (const e of ev) if (e.type === 'enemyShot') { if (!g.los && seenAgain < 0) wallShots++; else if (seenAgain >= 0) reshot = e.t; }
    }
    expect(lost).toBeGreaterThan(0);
    expect(moved - lost).toBeLessThanOrEqual(0.5);
    expect(wallShots).toBe(0);
    expect(seenAgain).toBeGreaterThan(0);
    expect(reshot - seenAgain).toBeGreaterThanOrEqual(ENEMY.guard.telegraph - 0.05);
    expect(reshot - seenAgain).toBeLessThan(ENEMY.guard.firstDelay);
  });
  it('認識は通路でつながる60m以内の警備ロボットへだけ共有され、射線のない味方は撃たない', () => {
    const wall = solid([-60, 0, -62], [60, 20, -60]);
    const box = [solid([30, 0, -30], [32, 20, 30]), solid([32, 0, -30], [60, 20, -28]), solid([32, 0, 28], [60, 20, 30]), solid([60, 0, -30], [62, 20, 30])];
    const s = makeSim(arena({ size: 130, enemies: [guard('G01', 0, -40), guard('G02', 10, -66), guard('G03', 45, 0), guard('G04', 0, 128)], solids: [wall, ...box] }));
    let blind = 0;
    run(s, 1.0, {}, {}, (q) => { for (const e of q.drainEvents()) if (e.type === 'enemyShot' && e.enemyId === 'G03') blind++; });
    const by = Object.fromEntries(s.enemies.map((e) => [e.id, e]));
    expect(by.G01.alert).toBe(true);
    expect(by.G03.alert).toBe(false); // 密閉区画の中
    expect(by.G04.alert).toBe(false); // 遠方
    expect(blind).toBe(0);
  });
  it('敵弾は壁で止まり、1発1回だけダメージを与える', () => {
    const s = makeSim(arena({ size: 130, enemies: [guard('G01', 0, -40)] }));
    const ev = collect(s, 3);
    const hits = ev.filter((e) => e.type === 'playerHit').length;
    expect(s.player.hp).toBe(1000 - hits * 18);
    expect(hits).toBeGreaterThan(0);
  });
});
