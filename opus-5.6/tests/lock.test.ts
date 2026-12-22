import { describe, expect, it } from 'vitest';
import { FCS, LEGS } from '../src/config/params';
import type { FcsId, LegsId, V3 } from '../src/core/types';
import { arena, makeSim, run, solid } from './helpers';

const tgt = (id: string, pos: V3, vel: V3 = { x: 0, y: 0, z: 0 }) => ({ id, pos, vel, radius: 0.5, hp: 1000 });

describe('ロック', () => {
  it('全18構成のロック所要時間が基本時間÷脚部倍率（途中の回復率・最大ENも一致）', () => {
    for (const f of ['wide', 'medium', 'narrow'] as FcsId[]) for (const g of ['capacity', 'balanced', 'recovery'] as const) for (const l of ['biped', 'quadruped'] as LegsId[]) {
      const s = makeSim(arena(), { fcs: f, generator: g, legs: l }, { testTargets: [tgt('A', { x: 1.3, y: 5, z: -50 })] });
      let at = -1;
      run(s, 1.5, {}, {}, (q) => { if (at < 0) for (const e of q.drainEvents()) if (e.type === 'lock' && e.phase === 'complete') at = e.t; });
      expect(at).toBeCloseTo(FCS[f].lockSeconds / LEGS[l].lockSpeed, 6);
      expect(s.lock.radiusCssPx).toBeCloseTo(FCS[f].radius * 720, 9);
      expect(s.player.en).toBe(s.stats.maxEn);
    }
  });
  it('中央に近い対象を選び、維持中は乗り換えず、失効で進捗を破棄する', () => {
    const s = makeSim(arena(), undefined, { testTargets: [tgt('B', { x: 5, y: 5, z: -50 }), tgt('A', { x: 3, y: 5, z: -50 })] });
    run(s, 0.3);
    expect(s.lock.targetId).toBe('A');
    run(s, 0.6, { yaw: -0.06 }); // B が中央に近くなっても維持
    expect(s.lock.targetId).toBe('A');
    expect(s.lock.state).toBe('locked');
    run(s, 1 / 120, { yaw: 2 });
    expect(s.lock.state).toBe('none');
    expect(s.fireControl.status).toBe('inactive');
    expect(s.fireControl.targetId).toBeNull();
    run(s, 1 / 60);
    run(s, 0.1, { yaw: 0 });
    expect(s.lock.progress).toBeLessThan(0.2);
  });
  it('遮蔽・射程外・背後は取得しない', () => {
    const w = makeSim(arena({ solids: [solid([-10, 0, -31], [10, 20, -30])] }), undefined, { testTargets: [tgt('A', { x: 1.3, y: 5, z: -50 })] });
    run(w, 0.5); expect(w.lock.state).toBe('none');
    const f = makeSim(arena(), undefined, { testTargets: [tgt('A', { x: 1.3, y: 5, z: -124 })] });
    run(f, 0.5); expect(f.lock.state).toBe('none');
    const b = makeSim(arena(), undefined, { testTargets: [tgt('A', { x: 1.3, y: 5, z: 40 })] });
    run(b, 0.5); expect(b.lock.state).toBe('none');
  });
  it('武器切り替えはロックを保ち、最初の射撃から新しい武器の補正を使う', () => {
    const s = makeSim(arena(), undefined, { testTargets: [tgt('A', { x: -6, y: 6, z: -80 }, { x: 6, y: 0, z: 0 })] });
    run(s, 0.9);
    expect(s.lock.state).toBe('locked');
    for (const w of ['beam', 'missile', 'machinegun'] as const) {
      run(s, 1 / 120, {}, { weapon: w, firePressed: true });
      const r = s.recentShots.at(-1)!;
      expect(r.weapon).toBe(w); expect(r.targetId).toBe('A'); expect(r.status).toBe('solved');
      expect(s.lock.state).toBe('locked');
    }
    const [beam, missile, mg] = s.recentShots;
    expect(beam.flight).toBe(0);
    expect(missile.flight!).toBeGreaterThan(mg.flight!);
    expect(mg.dir.y).toBeGreaterThan(missile.dir.y);
  });
  it('未ロックのミサイルは弾を生成せず残弾も減らない。連射はマシンガン10発/秒・ビーム4発/秒', () => {
    const s = makeSim(arena());
    run(s, 0.5, { fireHeld: true }, { weapon: 'missile' });
    expect(s.player.ammo.missile).toBe(12); expect(s.recentShots.length).toBe(0);
    run(s, 2, { fireHeld: true }, { weapon: 'machinegun' });
    expect(s.player.ammo.machinegun).toBe(280);
    run(s, 0.99, { fireHeld: true }, { weapon: 'beam' });
    expect(s.player.en).toBeCloseTo(120 - 32, 9);
    expect(s.recentShots.at(-1)!.status).toBe('inactive');
  });
  it('解なしでもロックは維持し、直接照準で1発消費する', () => {
    const s = makeSim(arena({ size: 900 }), { fcs: 'wide', generator: 'balanced', legs: 'quadruped' }, { testTargets: [tgt('A', { x: 1.3, y: 5, z: -20 }, { x: 0, y: 0, z: -110 })] });
    run(s, 0.81);
    expect(s.lock.state).toBe('locked');
    expect(s.fireControl.status).toBe('no_solution');
    expect(s.fireControl.flightSeconds).toBeNull();
    expect(s.fireControl.aimPoint).not.toBeNull();
    run(s, 1 / 120, {}, { firePressed: true });
    expect(s.player.ammo.machinegun).toBe(299);
  });
  it('発射後に急変針した対象へは強制命中しない', () => {
    const v = { x: 8, y: 0, z: 0 };
    const s = makeSim(arena(), undefined, { testTargets: [{ ...tgt('A', { x: 1.3, y: 5, z: -90 }), vel: v }] });
    run(s, 0.9); run(s, 1 / 120, {}, { firePressed: true });
    v.x = -8;
    run(s, 2);
    expect(s.enemies[0].hp).toBe(1000);
  });
});
