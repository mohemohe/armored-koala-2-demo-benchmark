import { GUN_LENGTH, GUN_PIVOT_LOCAL, SIM_DT, WEAPONS } from '../src/config/params';
import type { Loadout, V3, Weapon } from '../src/core/types';
import { idleInput, type TickInput } from '../src/sim/input';
import { Sim, StageRuntime } from '../src/sim/sim';
import { solveAim } from '../src/sim/ballistics';
import { arena, BIPED, solid } from './helpers';

/** §4.6 の必須条件（r: 銃口からの相対位置, v: 対象速度） */
export const CASES: { id: string; r: V3; v: V3 }[] = [
  ...[20, 60, 100, 120].map((R, i) => ({ id: `A0${i + 1}`, r: { x: 0, y: 0, z: R }, v: { x: 0, y: 0, z: 0 } })),
  { id: 'A05', r: { x: 0, y: 0, z: 100 }, v: { x: 8, y: 0, z: 0 } },
  { id: 'A06', r: { x: 0, y: 0, z: 100 }, v: { x: -8, y: 0, z: 0 } },
  { id: 'A07', r: { x: 0, y: 0, z: 100 }, v: { x: 0, y: 0, z: 8 } },
  { id: 'A08', r: { x: 0, y: 0, z: 100 }, v: { x: 0, y: 0, z: -8 } },
  { id: 'A09', r: { x: 0, y: 16, z: 100 }, v: { x: 6, y: 0, z: 0 } },
  { id: 'A10', r: { x: 0, y: -16, z: 100 }, v: { x: -6, y: 0, z: 0 } },
  { id: 'A11', r: { x: 0, y: 0, z: 100 }, v: { x: 6, y: 3, z: 0 } },
  { id: 'A12', r: { x: 0, y: 0, z: 100 }, v: { x: 6, y: -3, z: 0 } },
  { id: 'A13', r: { x: 0, y: 0, z: 120 }, v: { x: 6, y: 3, z: 4 } },
];

export type Motion = 'static' | 'glide' | 'fly' | 'quickboost';
export interface BenchResult {
  id: string; weapon: Weapon; motion: Motion; shots: number; hits: number; maxResidual: number;
  /** 発射記録の銃口と (0,20,0)、相対位置・速度と条件値のずれの最大 */
  maxSetupError: number; flight: number | null; v0: V3 | null; statuses: string[];
}

const M: V3 = { x: 0, y: 20, z: 0 };
const YAW = Math.PI; // +Z 向き

/** 対象を追う視点操作だけを行う（偏差・仰角は一切加えない） */
function lookAt(s: Sim, target: V3): { yaw: number; pitch: number } {
  const o = s.camera.pos;
  const d = { x: target.x - o.x, y: target.y - o.y, z: target.z - o.z };
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

/**
 * 1発だけ撃って命中を調べる。ロックは通常処理で完了させ、発射も通常の引き金入力で行う。
 * 静止時は銃口が正確に (0,20,0) となる足場に立つ。移動中は同じ操作を一度走らせて
 * 発射時の銃口を求め、発射時の r と v が条件値になる標的の初期位置を決める。
 */
function shoot(c: { r: V3; v: V3 }, weapon: Weapon, motion: Motion, loadout: Loadout, seed: number): { hit: boolean; residual: number; setup: number; sim: Sim } {
  const FIRE_AT = 1.6; // 全FCSでロック完了後
  const p = { x: M.x + c.r.x, y: M.y + c.r.y, z: M.z + c.r.z };
  // 静止時の足元位置: pivot = m - d*L から逆算
  let feet = { x: 0, y: 0, z: 0 };
  let dir = { x: 0, y: 0, z: 1 };
  for (let i = 0; i < 30; i++) {
    const pivot = { x: M.x - dir.x * GUN_LENGTH, y: M.y - dir.y * GUN_LENGTH, z: M.z - dir.z * GUN_LENGTH };
    dir = solveAim(weapon, pivot, p, c.v).dir;
  }
  const place = (yaw: number): void => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), l = GUN_PIVOT_LOCAL;
    feet = { x: M.x - dir.x * GUN_LENGTH - (l.x * cy + l.z * sy), y: M.y - dir.y * GUN_LENGTH - l.y, z: M.z - dir.z * GUN_LENGTH - (-l.x * sy + l.z * cy) };
  };
  place(YAW);

  const build = (targetStart: V3): Sim => {
    const moving = motion !== 'static';
    const half = moving ? 150 : 1.4;
    const st = arena({
      floor: false, size: 600, start: [feet.x, feet.y, feet.z], yaw: YAW,
      solids: [solid([feet.x - half, feet.y - 1, feet.z - half], [feet.x + half, feet.y, feet.z + half], 'platform')],
    });
    return new Sim(new StageRuntime(st), loadout, { seed, testTargets: [{ id: 'TGT', pos: targetStart, vel: c.v, radius: 0.5, hp: 1000 }] });
  };
  const n = Math.round(FIRE_AT / SIM_DT);
  const drive = (s: Sim, track: boolean, fire: boolean): void => {
    s.tick({ ...idleInput(YAW, 0), weapon });
    for (let i = 1; i <= n; i++) {
      const left = (n - i) * SIM_DT;
      const look = track ? lookAt(s, s.enemies[0].pos) : { yaw: s.player.yaw, pitch: 0 };
      const inp: TickInput = { ...idleInput(motion === 'static' ? YAW : look.yaw, look.pitch) };
      if (motion === 'glide') { inp.moveX = 1; inp.glidePressed = i === 1; }
      if (motion === 'fly') { inp.moveX = 1; inp.jumpHeld = left < 0.9; inp.jumpPressed = Math.abs(left - 0.9 + SIM_DT) < SIM_DT * 0.6; }
      if (motion === 'quickboost') { inp.qbPressed = Math.abs(left - 0.05) < SIM_DT * 0.6; inp.moveX = 1; }
      if (i === n && fire) inp.firePressed = true;
      s.tick(inp);
    }
  };
  const t = n * SIM_DT; // n番目の刻みの先頭で発射される
  let muzzle = M;
  const startOf = (m: V3): V3 => ({ x: m.x + c.r.x - c.v.x * t, y: m.y + c.r.y - c.v.y * t, z: m.z + c.r.z - c.v.z * t });
  if (motion !== 'static') {
    // 移動は標的に依存しない視点・入力で再現されるため、数回の反復で発射時の銃口が定まる
    for (let k = 0; k < 12; k++) {
      const probe = build(startOf(muzzle));
      drive(probe, true, true);
      const shot = probe.recentShots[0];
      if (!shot) throw new Error(`probe failed to fire: lock=${probe.lock.state}`);
      if (Math.hypot(shot.muzzle.x - muzzle.x, shot.muzzle.y - muzzle.y, shot.muzzle.z - muzzle.z) < 1e-10) break;
      muzzle = shot.muzzle;
    }
  }
  const s = build(startOf(muzzle));
  drive(s, true, true);
  const shot = s.recentShots[0];
  if (!shot) throw new Error(`no shot: lock=${s.lock.state} weapon=${s.player.weapon}`);
  if (shot.status !== 'solved') throw new Error(`status=${shot.status} lock=${s.lock.state}`);
  const e = s.enemies[0];
  const hold = idleInput(s.player.yaw, s.player.pitch);
  for (let i = 0; i < Math.ceil(4.2 / SIM_DT) && e.hp === 1000; i++) s.tick(hold);
  let residual = 0;
  if (weapon === 'machinegun') {
    // 記録された初速・銃口だけから、予測時刻での弾体と等速対象の中心間距離を計算する
    const T = shot.flight!, b = { x: shot.muzzle.x + shot.v0!.x * T, y: shot.muzzle.y + shot.v0!.y * T - 9 * T * T, z: shot.muzzle.z + shot.v0!.z * T };
    const q = { x: shot.targetPos!.x + c.v.x * T, y: shot.targetPos!.y + c.v.y * T, z: shot.targetPos!.z + c.v.z * T };
    residual = Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z);
  } else if (weapon === 'missile') {
    const T = shot.flight!, q = { x: shot.targetPos!.x + c.v.x * T, y: shot.targetPos!.y + c.v.y * T, z: shot.targetPos!.z + c.v.z * T };
    residual = Math.hypot(shot.muzzle.x + shot.v0!.x * T - q.x, shot.muzzle.y + shot.v0!.y * T - q.y, shot.muzzle.z + shot.v0!.z * T - q.z);
  } else {
    // 射線（銃口と射出方向の直線）と、発射時の標的中心との距離
    const d = shot.dir, r = { x: shot.targetPos!.x - shot.muzzle.x, y: shot.targetPos!.y - shot.muzzle.y, z: shot.targetPos!.z - shot.muzzle.z };
    residual = Math.hypot(r.y * d.z - r.z * d.y, r.z * d.x - r.x * d.z, r.x * d.y - r.y * d.x);
  }
  const setup = Math.max(
    motion === 'static' ? Math.hypot(shot.muzzle.x - M.x, shot.muzzle.y - M.y, shot.muzzle.z - M.z) : 0,
    Math.hypot(shot.targetPos!.x - shot.muzzle.x - c.r.x, shot.targetPos!.y - shot.muzzle.y - c.r.y, shot.targetPos!.z - shot.muzzle.z - c.r.z),
    Math.hypot(shot.targetVel!.x - c.v.x, shot.targetVel!.y - c.v.y, shot.targetVel!.z - c.v.z),
  );
  return { hit: e.hp === 1000 - WEAPONS[weapon].damage, residual, setup, sim: s };
}

export function bench(id: string, weapon: Weapon, motion: Motion = 'static', shots = 20, loadout: Loadout = BIPED): BenchResult {
  const c = CASES.find((x) => x.id === id)!;
  const out: BenchResult = { id, weapon, motion, shots, hits: 0, maxResidual: 0, maxSetupError: 0, flight: null, v0: null, statuses: [] };
  for (let i = 0; i < shots; i++) {
    const r = shoot(c, weapon, motion, loadout, 1000 + i);
    if (r.hit) out.hits++;
    out.maxResidual = Math.max(out.maxResidual, r.residual);
    out.maxSetupError = Math.max(out.maxSetupError, r.setup);
    const s = r.sim.recentShots[0];
    out.flight = s.flight; out.v0 = s.v0;
  }
  return out;
}
