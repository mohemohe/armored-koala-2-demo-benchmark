import type { SoundId } from './synth/catalog';

export interface SoundMix {
  /** 音量 (dB) */
  gain: number;
  /** 発音枠が足りないとき、大きいほど残る */
  priority: number;
  /** 同じ音の同時発音数 */
  limit: number;
  /** この距離(m)までは減衰しない。位置を持つ音だけが使う */
  ref: number;
  /** 再生速度の揺らぎ幅 */
  jitter: number;
  /** 残響への送り量 */
  wet: number;
}

const mix = (gain: number, priority: number, limit: number, ref = 12, jitter = 0, wet = 0.2): SoundMix => ({ gain, priority, limit, ref, jitter, wet });

/** 一度きりの効果音の配合表。音量・優先度・同時数はここだけで調整する。 */
export const SOUND_MIX = {
  mgShot: mix(-6.5, 7, 4, 12, 0.03, 0.16),
  mgTail: mix(-13, 5, 2, 12, 0.03, 0.5),
  beamShot: mix(-7.5, 7, 4, 12, 0.02, 0.3),
  missileLaunch: mix(-7, 8, 2, 12, 0.03, 0.3),
  guardShot: mix(-5.5, 4, 7, 14, 0.05, 0.3),
  turretShot: mix(-1, 5, 5, 20, 0.04, 0.4),
  guardCharge: mix(-18, 3, 4, 16, 0.04, 0.15),
  turretCharge: mix(-16, 4, 3, 22, 0.03, 0.2),
  flyby: mix(-11, 3, 4, 5, 0.08, 0.1),
  hitStage: mix(-12, 2, 6, 10, 0.12, 0.3),
  hitArmor: mix(-12, 6, 5, 26, 0.06, 0.2),
  hitBeam: mix(-12, 5, 4, 22, 0.06, 0.25),
  explosionSmall: mix(-2.5, 8, 4, 22, 0.06, 0.45),
  explosionLarge: mix(0, 9, 3, 30, 0.05, 0.5),
  controlDown: mix(-6, 9, 1, 40, 0, 0.4),
  hurtLight: mix(-6, 9, 3, 12, 0.05, 0.12),
  hurtHeavy: mix(-2.5, 9, 3, 12, 0.05, 0.15),
  qb: mix(-3, 9, 2, 12, 0.03, 0.3),
  glideOn: mix(-14, 5, 1, 12, 0.03, 0.15),
  glideOff: mix(-15, 5, 1, 12, 0.03, 0.15),
  thrustOn: mix(-11, 5, 1, 12, 0.03, 0.2),
  jump: mix(-12, 5, 1, 12, 0.04, 0.2),
  landLight: mix(-9, 6, 1, 12, 0.05, 0.25),
  landHeavy: mix(-3.5, 7, 1, 12, 0.04, 0.35),
  stepBiped: mix(-9.5, 3, 3, 12, 0.06, 0.2),
  stepQuad: mix(-10.5, 3, 3, 12, 0.07, 0.2),
  stepMetal: mix(-22, 2, 3, 12, 0.08, 0.35),
  switchGun: mix(-9, 6, 1),
  switchBeam: mix(-17, 6, 1),
  switchMissile: mix(-9, 6, 1),
  lockTick: mix(-24, 5, 2, 12, 0, 0),
  lockDone: mix(-18, 7, 1, 12, 0, 0.08),
  lockLost: mix(-21, 6, 1, 12, 0, 0.05),
  denyLock: mix(-19, 7, 1, 12, 0, 0.03),
  denyEnergy: mix(-17, 7, 1, 12, 0, 0.03),
  denyAmmo: mix(-12, 7, 1, 12, 0.02, 0.05),
  denyCooldown: mix(-15, 6, 1, 12, 0.03, 0.05),
  alarm: mix(-22, 8, 1, 12, 0, 0.05),
  enemyAlert: mix(-14, 4, 3, 18, 0.05, 0.35),
  unlock: mix(-15, 9, 1, 12, 0, 0.3),
  sectorEnter: mix(-14, 5, 1, 12, 0, 0.4),
  powerDown: mix(-8, 10, 1, 12, 0, 0.3),
  barrierOpen: mix(-7, 9, 2, 45, 0, 0.5),
  gateOpen: mix(-11, 10, 1, 12, 0, 0.5),
  farClang: mix(-23, 1, 2, 30, 0.12, 0.8),
  creak: mix(-22, 1, 1, 30, 0.1, 0.7),
  drip: mix(-26, 1, 2, 14, 0.15, 0.7),
  steamBurst: mix(-27, 1, 1, 14, 0.08, 0.4),
  sparkBurst: mix(-22, 1, 1, 14, 0.08, 0.4),
} satisfies Partial<Record<SoundId, SoundMix>>;

export type OneShotId = keyof typeof SOUND_MIX;
