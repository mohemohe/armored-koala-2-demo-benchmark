import { Vec3, Vec3Tuple } from './math';

export type WeaponId = 'machinegun' | 'beam' | 'missile';
export type GameStateName = 'garage' | 'playing' | 'paused' | 'cleared' | 'failed';
export type SolutionStatus = 'inactive' | 'solved' | 'no_solution';
export type FcsId = 'wide' | 'medium' | 'narrow';
export type GeneratorId = 'capacity' | 'balanced' | 'recovery';
export type LegsId = 'biped' | 'quadruped';

export interface Loadout {
  fcs: FcsId;
  generator: GeneratorId;
  legs: LegsId;
}

export interface ControlState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  spaceHeld: boolean;
  ctrlHeld: boolean;
  fireHeld: boolean;
  yaw: number;
  pitch: number;
  viewportWidth: number;
  viewportHeight: number;
  qPressed: boolean;
  shiftPressed: boolean;
  spacePressed: boolean;
  weaponSwitch: WeaponId | null;
}

export const neutralControl = (width = 1280, height = 720): ControlState => ({
  forward: false,
  backward: false,
  left: false,
  right: false,
  spaceHeld: false,
  ctrlHeld: false,
  fireHeld: false,
  yaw: 0,
  pitch: 0,
  viewportWidth: width,
  viewportHeight: height,
  qPressed: false,
  shiftPressed: false,
  spacePressed: false,
  weaponSwitch: null,
});

export interface PlayerMovementState {
  horizontalMode: 'walk' | 'glide' | 'quickboost';
  verticalMode: 'grounded' | 'rising' | 'flying' | 'falling';
  glideEnabled: boolean;
  desiredHorizontalDirection: [number, number];
  qbSuccessfulCount: number;
  qbLastStartedAtSeconds: number | null;
  qbImpulseRemainingSeconds: number;
  lastEnSpentAtSeconds: number | null;
}

export interface PlayerState {
  position: Vec3;
  previousPosition: Vec3;
  velocity: Vec3;
  grounded: boolean;
  hp: number;
  en: number;
  weapon: WeaponId;
  ammo: { machinegun: number; missile: number };
  movement: PlayerMovementState;
  spacePressedAtSeconds: number | null;
  flyingHeld: boolean;
}

export interface EnemyState {
  id: string;
  kind: 'guard' | 'turret';
  isGateControl: boolean;
  sectorId: string;
  position: Vec3;
  previousPosition: Vec3;
  spawnPosition: Vec3;
  velocity: Vec3;
  hp: number;
  maxHp: number;
  alive: boolean;
  alert: boolean;
  hasLineOfSight: boolean;
  lastSeenPosition: Vec3 | null;
  lastSeenVelocity: Vec3;
  lastSeenAtSeconds: number | null;
  lostSightAtSeconds: number | null;
  nextBurstAtSeconds: number | null;
  inBurst: boolean;
  burstIndex: number;
  nextShotInBurstAtSeconds: number | null;
  telegraphing: boolean;
  shotsFired: number;
  lastShotAtSeconds: number | null;
  strafeSign: number;
  sharedAlert: boolean;
  stuckSeconds: number;
  hitRadiusOverride?: number;
}

export interface ProjectileState {
  id: number;
  owner: 'player' | 'enemy';
  kind: 'machinegun' | 'missile' | 'enemyBullet';
  position: Vec3;
  initialPosition: Vec3;
  velocity: Vec3;
  initialVelocity: Vec3;
  acceleration: Vec3;
  ageSeconds: number;
  lifeSeconds: number;
  damage: number;
  targetId: string | null;
  observedTargetPosition: Vec3 | null;
  observedTargetVelocity: Vec3 | null;
  observedAtSeconds: number | null;
  sourceEnemyId?: string;
}

export interface BeamEffect {
  id: number;
  start: Vec3;
  end: Vec3;
  createdAtSeconds: number;
  hitEnemyId: string | null;
}

export interface FireControlState {
  status: SolutionStatus;
  weapon: WeaponId;
  targetId: string | null;
  evaluatedAtSeconds: number | null;
  muzzlePosition: Vec3 | null;
  targetPosition: Vec3 | null;
  targetVelocity: Vec3 | null;
  launchDirection: Vec3 | null;
  predictedFlightSeconds: number | null;
  predictedInterceptPosition: Vec3 | null;
  aimPoint: Vec3 | null;
  residualMeters: number | null;
}

export interface PlayerShotRecord {
  id: number;
  firedAtSeconds: number;
  weapon: WeaponId;
  targetId: string | null;
  solutionStatus: SolutionStatus;
  muzzlePosition: Vec3Tuple;
  targetPositionAtFire: Vec3Tuple | null;
  targetVelocityAtFire: Vec3Tuple | null;
  launchDirection: Vec3Tuple;
  initialVelocity: Vec3Tuple | null;
  accelerationAtFire: Vec3Tuple;
  predictedFlightSeconds: number | null;
  predictedInterceptPosition: Vec3Tuple | null;
}

export interface LockState {
  state: 'none' | 'acquiring' | 'locked';
  targetId: string | null;
  progress: number;
  radiusCssPx: number;
}

export interface DamageFlash {
  direction: Vec3;
  amount: number;
  atSeconds: number;
}
