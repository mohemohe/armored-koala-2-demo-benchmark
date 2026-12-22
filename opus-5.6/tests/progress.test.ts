import { describe, expect, it } from 'vitest';
import { createSnapshot } from '../src/app/snapshot';
import { BARRIER_OPEN_SECONDS, SIM_DT } from '../src/config/params';
import type { StageDef } from '../src/core/types';
import { idleInput } from '../src/sim/input';
import { Sim, StageRuntime } from '../src/sim/sim';
import { arena, BIPED, makeSim, run } from './helpers';

/** 6つの隔壁と最終ゲートが一直線に並ぶ小さな試験ステージ */
function gates(): StageDef {
  const st = arena({ size: 130, exit: { min: [-10, 0, -120], max: [10, 10, -100] } });
  st.barriers = Array.from({ length: 6 }, (_, i) => ({ id: `B${i + 1}`, name: `隔壁 B${i + 1}`, min: [-130, 0, -20 - i * 10], max: [130, 12, -19 - i * 10], lift: 12, controlId: `C${i + 1}`, sector: 'range' }));
  st.finalGate = { id: 'GATE', name: '最終ゲート', min: [-130, 0, -90], max: [130, 12, -89], lift: 12, controlId: null, sector: 'range' };
  st.enemies = Array.from({ length: 6 }, (_, i) => ({ id: `C${i + 1}`, kind: 'turret', sector: 'range', pos: [i % 2 ? 8 : -8, 0, -14.5 - i * 10], yaw: 0, barrierId: `B${i + 1}` }));
  st.start = { pos: [0, 0, 60], yaw: 0 };
  return st;
}

describe('進行', () => {
  it('制御砲台の破壊で対応する隔壁だけが開き、6基で最終ゲートが開いて脱出できる', () => {
    const rt = new StageRuntime(gates());
    const s = new Sim(rt, BIPED);
    const kill = (id: string): void => { const e = s.enemies.find((x) => x.id === id)!; e.hp = 0.001; const m = s as unknown as { damageEnemy(e: unknown, d: number, t: number): void }; m.damageEnemy(e, 1, s.time); };
    kill('C3');
    expect(createSnapshot(s, 'playing').objective).toEqual({ controlsDestroyed: 1, controlsRequired: 6, openBarrierIds: ['B3'], gateOpen: false });
    run(s, BARRIER_OPEN_SECONDS + 0.1);
    expect(s.barriers.map((b) => b.openness)).toEqual([0, 0, 1, 0, 0, 0]);
    s.player.pos = { x: 0, y: 2.2, z: -110 };
    run(s, 0.1);
    expect(s.outcome).toBeNull(); // ゲート未開放では脱出領域でもクリアしない
    for (const c of ['C1', 'C2', 'C4', 'C5', 'C6']) kill(c);
    expect(s.objective.gateOpen).toBe(true);
    run(s, SIM_DT);
    expect(s.outcome).toBe('cleared');
    // 終了後は更新が止まる
    const t = s.time; run(s, 0.5); expect(s.time).toBe(t);
  });
  it('クリア条件とHP0が同じ更新で成立したら失敗を優先する', () => {
    const s = new Sim(new StageRuntime(gates()), BIPED);
    s.objective.gateOpen = true;
    s.player.pos = { x: 0, y: 2.2, z: -110 };
    s.player.hp = 0;
    run(s, SIM_DT);
    expect(s.outcome).toBe('failed');
  });
  it('ステージ外への落下は失敗', () => {
    const s = makeSim(arena({ floor: false }));
    run(s, 4);
    expect(s.outcome).toBe('failed'); expect(s.failReason).toBe('fell');
  });
  it('再出撃で全て初期化され、同じシード・構成・入力なら同じ進行になる', () => {
    const rt = new StageRuntime(gates());
    const play = (): string => {
      const s = new Sim(rt, BIPED, { seed: 5 });
      for (let i = 0; i < 6 / SIM_DT; i++) s.tick({ ...idleInput(Math.sin(i / 90) * 0.2, 0), moveX: i % 400 < 200 ? 1 : -1, fireHeld: i > 60, qbPressed: i === 300, glidePressed: i === 100, weapon: i === 240 ? 'beam' : null });
      return JSON.stringify(createSnapshot(s, 'playing'));
    };
    const a = play(), b = play();
    expect(b).toBe(a);
    const fresh = createSnapshot(new Sim(rt, BIPED, { seed: 5 }), 'playing');
    expect(fresh.player.ammo).toEqual({ machinegun: 300, missile: 12 });
    expect(fresh.enemies.every((e) => e.alive && !e.alert && e.shotsFired === 0 && e.lastShotAtSeconds === null)).toBe(true);
    expect(fresh.recentPlayerShots).toEqual([]);
    expect(fresh.player.movement).toMatchObject({ glideEnabled: false, qbSuccessfulCount: 0, qbLastStartedAtSeconds: null, qbImpulseRemainingSeconds: 0, qbCooldownRemainingSeconds: 0, lastEnSpentAtSeconds: null });
  });
  it('スナップショットは複製で、非有限値を含まない', () => {
    const s = new Sim(new StageRuntime(gates()), BIPED);
    run(s, 1, { fireHeld: true });
    const a = createSnapshot(s, 'playing');
    const walk = (v: unknown): void => { if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    walk(a);
    a.player.position[0] = 999; a.enemies[0].hp = 0; a.recentPlayerShots.length = 0;
    const b = createSnapshot(s, 'playing');
    expect(b.player.position[0]).not.toBe(999); expect(b.enemies[0].hp).toBe(240); expect(b.recentPlayerShots.length).toBeGreaterThan(0);
  });
});
