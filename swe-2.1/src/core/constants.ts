export const SIMULATION_STEP = 1 / 120;
export const DEFAULT_SEED = 20260908;
export const GRAVITY = -18;

export const PLAYER = {
  maxHp: 1000,
  radius: 0.65,
  height: 2.65,
  eyeHeight: 2.05,
  walkSpeed: 10,
  airSpeed: 16,
  glideGroundSpeed: 22,
  jumpSpeed: 10,
  flyRiseSpeed: 8,
  flyEnPerSecond: 20,
  flyHoldSeconds: 0.2,
  normalAccel: 120,
  qbSpeed: 80,
  qbImpulseSeconds: 0.15,
  qbCooldownSeconds: 1.0,
  qbCost: 36,
  enRegenDelay: 0.75,
  machinegunAmmo: 300,
  missileAmmo: 12,
} as const;

export const WEAPONS = {
  machinegun: {
    label: 'マシンガン',
    damage: 12,
    interval: 0.10,
    speed: 100,
    gravity: -18,
    life: 2,
    enCost: 0,
  },
  beam: {
    label: 'ビーム',
    damage: 40,
    interval: 0.25,
    range: 120,
    enCost: 8,
  },
  missile: {
    label: 'ハンドミサイル',
    damage: 180,
    interval: 1.0,
    speed: 45,
    turnRateRad: (120 * Math.PI) / 180,
    life: 4,
    enCost: 0,
  },
} as const;

export const FCS_PARTS = {
  wide: { label: '広範囲FCS', radiusFactor: 0.30, lockSeconds: 1.20, pros: '広いロック円で捕捉しやすい', cons: 'ロック完了は最も遅い' },
  medium: { label: '中範囲FCS', radiusFactor: 0.20, lockSeconds: 0.80, pros: '捕捉範囲とロック速度の均衡', cons: '極端な長所はない' },
  narrow: { label: '狭範囲FCS', radiusFactor: 0.10, lockSeconds: 0.40, pros: '最速でロック完了', cons: '円が狭く捕捉維持が難しい' },
} as const;

export const GENERATORS = {
  capacity: { label: '大容量ジェネレーター', maxEn: 180, regen: 10, pros: 'QB連発や長時間飛行に強い', cons: 'EN回復は最も遅い' },
  balanced: { label: '均衡ジェネレーター', maxEn: 120, regen: 15, pros: '容量と回復の均衡', cons: '極端な長所はない' },
  recovery: { label: '高回復ジェネレーター', maxEn: 90, regen: 20, pros: '接地時の立ち直りが速い', cons: '最大ENが最も少ない' },
} as const;

export const LEGS = {
  biped: { label: '2脚', speedMultiplier: 1.0, regenMultiplier: 1.0, lockMultiplier: 1.0, pros: '最高速度と標準EN回復', cons: 'ロック速度は標準' },
  quadruped: { label: '4脚', speedMultiplier: 0.8, regenMultiplier: 0.75, lockMultiplier: 1.5, pros: 'ロックが速く姿勢制御に優れる', cons: '移動速度とEN回復が低下' },
} as const;

export const ENEMY = {
  guard: {
    hp: 120,
    range: 90,
    firstShotDelay: 0.50,
    damage: 18,
    bulletSpeed: 70,
    burstCount: 3,
    burstInterval: 0.12,
    burstPeriod: 1.20,
    telegraph: 0.15,
    bulletLife: 2,
    radius: 0.85,
    height: 2.35,
  },
  turret: {
    hp: 240,
    range: 120,
    firstShotDelay: 0.70,
    damage: 40,
    bulletSpeed: 60,
    burstCount: 2,
    burstInterval: 0.25,
    burstPeriod: 1.60,
    telegraph: 0.35,
    bulletLife: 3,
    radius: 1.15,
    height: 2.7,
  },
} as const;

export const LOCK_RANGE = 120;
export const ENEMY_LEAD_MAX_SECONDS = 1.20;
