import { describe, expect, it } from 'vitest';
import { PLAYER, SIM_DT } from '../src/config/params';
import type { SolidDef } from '../src/core/types';
import { Rng } from '../src/core/math';
import { CollisionWorld, segmentCapsule } from '../src/sim/collision';
import { arena, BIPED, makeSim, solid } from './helpers';

function room(seed: number): SolidDef[] {
  const r = new Rng(seed), out: SolidDef[] = [
    solid([-42, -1, -42], [42, 0, 42], 'floor'), solid([-42, 24, -42], [42, 25, 42], 'ceiling'),
    solid([-42, 0, -42], [-41, 24, 42]), solid([41, 0, -42], [42, 24, 42]), solid([-42, 0, -42], [42, 24, -41]), solid([-42, 0, 41], [42, 24, 42]),
  ];
  for (let i = 0; i < 45; i++) {
    const x = r.range(-38, 38), z = r.range(-38, 38), w = r.range(0.5, 6), d = r.range(0.5, 6), y = r.next() < 0.6 ? 0 : r.range(0, 14), h = r.range(0.3, 9);
    if (Math.hypot(x, z) < 9) continue;
    const k = r.next();
    if (k < 0.65) out.push(solid([x - w, y, z - d], [x + w, y + h, z + d]));
    else if (k < 0.85) out.push({ shape: 'cyl', min: [x - w, y, z - w], max: [x + w, y + h, z + w], look: 'tank', sector: 'range' });
    else out.push({ shape: 'ramp', min: [x - w - 4, 0, z - d - 1], max: [x + w + 4, 3, z + d + 1], rampDir: (['+x', '-x', '+z', '-z'] as const)[i % 4], look: 'ramp', sector: 'range' });
  }
  return out;
}

describe('衝突', () => {
  it('ランダム操作（QB・グライド・飛行）で壁を抜けず、外へ出ず、深く埋まらない', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const solids = room(seed), s = makeSim(arena({ solids, floor: false }), BIPED), r = new Rng(seed * 77), w = new CollisionWorld(solids);
      let yaw = 0, mx = 0, mz = 1, jump = false, deep = 0;
      for (let i = 0; i < 25 / SIM_DT; i++) {
        if (i % 40 === 0) { yaw = r.range(-3.1, 3.1); mx = Math.round(r.range(-1, 1)); mz = Math.round(r.range(-1, 1)); jump = r.next() < 0.45; s.player.en = 120; }
        s.tick({ moveX: mx, moveZ: mz, yaw, pitch: 0, jumpHeld: jump, jumpPressed: false, qbPressed: i % 125 === 0, glidePressed: r.next() < 0.004, brakeHeld: r.next() < 0.01, fireHeld: false, firePressed: false, weapon: null });
        const p = s.player.pos;
        expect(Math.abs(p.x) < 41 && Math.abs(p.z) < 41 && p.y > 2.1 && p.y < 24).toBe(true);
        if (!w.bodyFree(p.x, p.y - 2.2 + 0.56, p.z, PLAYER.radius - 0.12, PLAYER.height - 0.7)) deep++;
      }
      expect(deep / (25 / SIM_DT)).toBeLessThan(0.01);
    }
  });
  it('レイは総当たりの検査と一致する', () => {
    const solids = room(3), w = new CollisionWorld(solids), r = new Rng(9);
    const inside = (x: number, y: number, z: number): boolean => solids.some((q) => {
      if (x <= q.min[0] || x >= q.max[0] || y <= q.min[1] || y >= q.max[1] || z <= q.min[2] || z >= q.max[2]) return false;
      if (q.shape === 'cyl') return Math.hypot(x - (q.min[0] + q.max[0]) / 2, z - (q.min[2] + q.max[2]) / 2) < (q.max[0] - q.min[0]) / 2;
      if (q.shape === 'ramp') return y < CollisionWorld.rampHeight(w.solids[solids.indexOf(q)], x, z);
      return true;
    });
    for (let i = 0; i < 1500; i++) {
      const o = [r.range(-40, 40), r.range(0.2, 23), r.range(-40, 40)] as const;
      let d = [r.range(-1, 1), r.range(-0.6, 0.6), r.range(-1, 1)]; const l = Math.hypot(...d); d = d.map((v) => v / l);
      const h = w.raycast(o[0], o[1], o[2], d[0], d[1], d[2], 60), t = h ? h.t : 60;
      for (let k = 0.05; k < t - 0.02; k += 0.25) expect(inside(o[0] + d[0] * k, o[1] + d[1] * k, o[2] + d[2] * k)).toBe(false);
      if (h && h.t > 1e-6) expect(inside(o[0] + d[0] * (t + 1e-4), o[1] + d[1] * (t + 1e-4), o[2] + d[2] * (t + 1e-4)) || inside(o[0] + d[0] * (t + 1e-3), o[1] + d[1] * (t + 1e-3), o[2] + d[2] * (t + 1e-3))).toBe(true);
    }
  });
  it('線分とカプセルの交差時刻', () => {
    expect(segmentCapsule(0, 0, -5, 0, 0, 10, 1, 1)).toBeCloseTo(0.4, 9);
    expect(segmentCapsule(0, 5, 0, 0, -10, 0, 1, 1)).toBeCloseTo(0.3, 9);
    expect(segmentCapsule(3, 0, -5, 0, 0, 10, 1, 1)).toBe(-1);
    expect(segmentCapsule(0.2, 0, 0, 1, 0, 0, 1, 1)).toBe(0);
  });
  it('0.55m以下の段差は歩行・グライド・QBの速度で上り、それより高い段差は壁になる', () => {
    for (const h of [0.25, 0.5, 0.55]) for (const v of [2, 10, 22, 80]) {
      const w = new CollisionWorld([solid([-20, -1, -9], [0, 0, 9]), solid([0, -1, -9], [200, h, 9])]);
      const p = { x: -5, y: 2.2, z: 0 }, vel = { x: v, y: 0, z: 0 };
      for (let i = 0; i < 480; i++) { const r = w.moveBody(p, 1.4, 2.2, { x: vel.x / 120, y: 0, z: 0 }, vel, PLAYER.stepHeight); p.x = r.x; p.y = r.y; }
      expect(vel.x).toBe(v);
      expect(p.x).toBeCloseTo(-5 + v * 4, 6);
      expect(p.y - 2.2).toBeCloseTo(v * 4 > 5 ? h : 0, 6);
    }
    const w = new CollisionWorld([solid([-20, -1, -9], [0, 0, 9]), solid([0, -1, -9], [40, 0.6, 9])]);
    const p = { x: -5, y: 2.2, z: 0 };
    for (let i = 0; i < 120; i++) { const r = w.moveBody(p, 1.4, 2.2, { x: 10 / 120, y: 0, z: 0 }, null, PLAYER.stepHeight); p.x = r.x; p.y = r.y; }
    expect(p.x).toBeCloseTo(-1.4, 6);
  });
  it('床の継ぎ目への着地と、天井の継ぎ目の下での上昇で水平速度を失わない', () => {
    const w = new CollisionWorld([solid([-20, -1, -9], [0, 0, 9]), solid([0, -1, -9], [40, 0, 9]), solid([-20, 9, -9], [0, 10, 9]), solid([0, 9, -9], [40, 10, 9])]);
    for (let x = -1.6; x <= 1.6; x += 0.05) {
      const vel = { x: 22, y: -8, z: 0 };
      const r = w.moveBody({ x, y: 2.22, z: 0 }, 1.4, 2.2, { x: 22 / 120, y: -8 / 120, z: 0 }, vel, PLAYER.stepHeight);
      expect(vel).toEqual({ x: 22, y: 0, z: 0 });
      expect(r.x).toBeCloseTo(x + 22 / 120, 9); expect(r.grounded).toBe(true);
      const up = { x: 16, y: 8, z: 0 };
      const c = w.moveBody({ x, y: 6.78, z: 0 }, 1.4, 2.2, { x: 16 / 120, y: 8 / 120, z: 0 }, up, PLAYER.stepHeight);
      expect(up).toEqual({ x: 16, y: 0, z: 0 });
      expect(c.x).toBeCloseTo(x + 16 / 120, 9); expect(c.hitCeiling).toBe(true);
    }
  });
});
