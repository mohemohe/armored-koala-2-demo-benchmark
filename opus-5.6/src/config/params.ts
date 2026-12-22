/**
 * AK2 主要パラメーターの唯一の定義。
 * ゲームロジック・HUD・格納庫・テスト・監査ツールは全てここを参照する。
 * 単位: m, s, m/s, m/s^2, EN, HP
 */
import type { FcsId, GeneratorId, LegsId, Loadout, Weapon } from '../core/types';

export const VERSION = 'AK2-1.2-candidate' as const;
export const DEFAULT_SEED = 20260908;

/** シミュレーション刻み。描画頻度とは独立に、この幅でのみ世界を進める。 */
export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;
/** 1描画フレームで消化する実時間の上限（超過分は捨て、スパイラルを防ぐ）。 */
export const MAX_FRAME_SECONDS = 0.5;

export const GRAVITY = 18;

export const PLAYER = {
  maxHp: 1000,
  /** 当たり判定: 縦カプセル。中心は足元から height/2。 */
  radius: 1.4,
  height: 4.4,
  walkSpeed: 10,
  glideSpeed: 22,
  airSpeed: 16,
  walkAccel: 120,
  jumpSpeed: 10,
  flySpeed: 8,
  /** 飛行推進が垂直速度を flySpeed へ寄せる加速度 */
  flyAccel: 120,
  flyHoldSeconds: 0.2,
  flyEnPerSecond: 20,
  regenDelaySeconds: 0.75,
  /** 自動で乗り越えられる段差 */
  stepHeight: 0.55,
  /** 復帰不能とみなす高度 */
  killY: -60,
} as const;

export const QB = {
  speed: 80,
  impulseSeconds: 0.15,
  settleSeconds: 0.6,
  cooldownSeconds: 1.0,
  enCost: 36,
} as const;

/** グライド中の水平速度変化上限（脚部倍率適用前） */
export const GLIDE_ACCEL_GROUND = (QB.speed - PLAYER.glideSpeed) / QB.settleSeconds;
export const GLIDE_ACCEL_AIR = (QB.speed - PLAYER.airSpeed) / QB.settleSeconds;

/**
 * 銃: 足元中心・機体ヨー0（前方 = -Z、右 = +X）での銃の回転軸位置と、軸から銃口までの長さ。
 * 銃口 = 回転軸 + 射出方向 * GUN_LENGTH。3武器で共通（切り替えで銃口が跳ばない）。
 */
export const GUN_PIVOT_LOCAL = { x: 1.15, y: 2.75, z: -0.35 } as const;
export const GUN_LENGTH = 2.0;

export const WEAPONS = {
  machinegun: {
    label: 'マシンガン', labelEn: 'MACHINE GUN', damage: 12, interval: 0.1, ammo: 300, enCost: 0,
    speed: 100, gravity: GRAVITY, life: 2, lockRequired: false,
  },
  beam: {
    label: 'ビーム', labelEn: 'BEAM RIFLE', damage: 40, interval: 0.25, ammo: Infinity, enCost: 8,
    range: 120, lockRequired: false,
  },
  missile: {
    label: 'ハンドミサイル', labelEn: 'HAND MISSILE', damage: 180, interval: 1.0, ammo: 12, enCost: 0,
    speed: 45, gravity: 0, life: 4, turnRateDeg: 120, lockRequired: true,
  },
} as const;
export const WEAPON_ORDER: readonly Weapon[] = ['machinegun', 'beam', 'missile'];

export const LOCK = {
  range: 120,
} as const;

export const FCS: Record<FcsId, { label: string; radius: number; lockSeconds: number; pros: string; cons: string }> = {
  wide: { label: '広範囲FCS', radius: 0.3, lockSeconds: 1.2, pros: 'ロック領域が最大。乱戦や高速機動中でも捕捉を保ちやすい', cons: 'ロック完了が遅く、短い露出では撃ち負ける' },
  medium: { label: '中範囲FCS', radius: 0.2, lockSeconds: 0.8, pros: '捕捉範囲とロック速度の均衡がよく扱いやすい', cons: '突出した長所がない' },
  narrow: { label: '狭範囲FCS', radius: 0.1, lockSeconds: 0.4, pros: 'ロック完了が最速。飛び出し撃ちに強い', cons: 'ロック領域が最小。対象を中央に保つ照準力が必要' },
};

export const GENERATORS: Record<GeneratorId, { label: string; maxEn: number; regen: number; pros: string; cons: string }> = {
  capacity: { label: '大容量ジェネレーター', maxEn: 180, regen: 10, pros: 'QBとビームを連続使用できる最大の容量', cons: '回復が遅く、使い切ると立て直しに時間がかかる' },
  balanced: { label: '均衡ジェネレーター', maxEn: 120, regen: 15, pros: '容量と回復の均衡がよい', cons: '突出した長所がない' },
  recovery: { label: '高回復ジェネレーター', maxEn: 90, regen: 20, pros: '接地中の回復が最速。小刻みな消費に強い', cons: '容量が最小。長い飛行や連続QBに向かない' },
};

export const LEGS: Record<LegsId, { label: string; speed: number; regen: number; lockSpeed: number; pros: string; cons: string }> = {
  biped: { label: '2脚', speed: 1.0, regen: 1.0, lockSpeed: 1.0, pros: '水平機動とEN回復に優れる', cons: 'ロック速度の補正はない' },
  quadruped: { label: '4脚', speed: 0.8, regen: 0.75, lockSpeed: 1.5, pros: 'ロック速度1.5倍。安定した射撃戦向き', cons: '水平速度0.8倍、EN回復0.75倍' },
};

export const DEFAULT_LOADOUT: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'biped' };

export interface EffectiveStats {
  maxEn: number;
  regenPerSecond: number;
  lockSeconds: number;
  horizontalSpeedMultiplier: number;
  /** ロック円半径 / D */
  lockRadius: number;
}
export function effectiveStats(l: Loadout): EffectiveStats {
  const g = GENERATORS[l.generator], f = FCS[l.fcs], k = LEGS[l.legs];
  return {
    maxEn: g.maxEn,
    regenPerSecond: g.regen * k.regen,
    lockSeconds: f.lockSeconds / k.lockSpeed,
    horizontalSpeedMultiplier: k.speed,
    lockRadius: f.radius,
  };
}

export const ENEMY = {
  guard: {
    label: '警備ロボット', hp: 120, range: 90, firstDelay: 0.5, damage: 18, bulletSpeed: 70, burst: 3,
    burstGap: 0.12, cycle: 1.2, telegraph: 0.15, bulletLife: 2,
    /** 当たり判定: 縦カプセル。中心は足元から height/2。 */
    radius: 1.1, height: 3.2,
    /** 銃口 = 当たり判定中心 + (0,muzzleUp,0) + 射撃方向*muzzleForward */
    muzzleUp: 0.55, muzzleForward: 1.45,
    approachSpeed: 8, strafeSpeed: 6, retreatSpeed: 8, approachBeyond: 55, strafeMin: 25, retreatBelow: 15,
    accel: 40,
    /** 乗り越えられる段差、降りられる段差、昇降時に当たり判定の高さが変わる速さ */
    stepHeight: 0.6, dropHeight: 1.5, stepSpeed: 4.5,
    /** これだけの間ほとんど進めなければ、別の方向へ迂回する */
    stallSeconds: 0.35, detourSeconds: 0.7,
  },
  turret: {
    label: '固定砲台', hp: 240, range: 120, firstDelay: 0.7, damage: 40, bulletSpeed: 60, burst: 2,
    burstGap: 0.25, cycle: 1.6, telegraph: 0.35, bulletLife: 3,
    radius: 1.5, height: 3.6,
    muzzleUp: 0.6, muzzleForward: 2.1,
  },
  memorySeconds: 8,
  shareRadius: 60,
  leadMaxSeconds: 1.2,
  spreadMaxDeg: 0.5,
  /** 視線判定の更新間隔（0.05秒以下） */
  senseIntervalTicks: 4,
} as const;

export const CAMERA = {
  fovYDeg: 60,
  near: 0.15,
  far: 900,
  /** 足元からの注視点高さと右肩オフセット、後方距離 */
  pivotHeight: 5.1,
  shoulder: 1.3,
  distance: 9.5,
  collisionRadius: 0.35,
  pitchMinDeg: -70,
  pitchMaxDeg: 78,
  /** マウス1pxあたりの旋回(rad) */
  sensitivity: 0.0022,
} as const;

export const BARRIER_OPEN_SECONDS = 2.5;
export const SHOT_HISTORY = 32;
