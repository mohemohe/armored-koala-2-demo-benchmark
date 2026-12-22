/** AK2 全モジュール共通の型定義（契約）。 */

export type Vec3Tuple = [number, number, number];
export interface V3 { x: number; y: number; z: number }

export type Weapon = 'machinegun' | 'beam' | 'missile';
export type SolutionStatus = 'inactive' | 'solved' | 'no_solution';
export type FcsId = 'wide' | 'medium' | 'narrow';
export type GeneratorId = 'capacity' | 'balanced' | 'recovery';
export type LegsId = 'biped' | 'quadruped';
export interface Loadout { fcs: FcsId; generator: GeneratorId; legs: LegsId }
export type GameState = 'garage' | 'playing' | 'paused' | 'cleared' | 'failed';
export type EnemyKind = 'guard' | 'turret';

// ───────────────────────── ステージ定義 ─────────────────────────

/** 衝突形状。描画はこの形状の外へ（装飾を除き）はみ出さないこと。
 *  box  : 軸並行直方体
 *  cyl  : 縦円柱（min/max はその外接直方体。半径=(max.x-min.x)/2）
 *  ramp : 斜路。rampDir の向きに min.y から max.y へ上る楔（直方体の下側半分）
 */
export type SolidShape = 'box' | 'cyl' | 'ramp';
export type RampDir = '+x' | '-x' | '+z' | '-z';

/** 描画上の見た目分類。描画側は look と寸法から造形・材質を決める。 */
export type SolidLook =
  | 'floor' | 'floorGrate' | 'floorPlate' | 'ceiling' | 'wall' | 'wallPanel' | 'wallBrick' | 'pillar' | 'beam'
  | 'catwalk' | 'platform' | 'ramp' | 'container' | 'crate' | 'machine' | 'press' | 'rollStand' | 'furnace'
  | 'conveyor' | 'rack' | 'tank' | 'silo' | 'turbine' | 'coolingTower' | 'pipeBox' | 'console' | 'barrierFrame'
  | 'lowWall' | 'debris' | 'vehicle' | 'pedestal' | 'glass' | 'generator' | 'robotArm' | 'pool';

export interface SolidDef {
  shape: SolidShape;
  min: Vec3Tuple;
  max: Vec3Tuple;
  rampDir?: RampDir;
  look: SolidLook;
  /** 所属区画ID（描画カリングと監査に使用） */
  sector: string;
  /** 見た目のバリエーション（色違い等） */
  variant?: number;
}

export type SectorTheme =
  | 'dock' | 'yard' | 'mill' | 'shaft' | 'assembly' | 'inspection' | 'pipes' | 'power' | 'cooling' | 'exhaust'
  | 'underground' | 'mainhall' | 'warehouse' | 'road' | 'gate' | 'smelter' | 'corridor' | 'control';
/** 空間構成の種類（仕様2.2「空間構成の違い」） */
export type SpaceKind = 'plaza' | 'machine' | 'multilevel' | 'corridor' | 'shaft' | 'warehouse' | 'maze' | 'tunnel' | 'arena';

export interface SectorDef {
  id: string;
  /** 日本語名 */
  name: string;
  /** 英字名（HUD副題） */
  nameEn: string;
  theme: SectorTheme;
  space: SpaceKind;
  /** 区画の境界。複数の直方体の和集合。区画同士は重ならないこと。 */
  bounds: { min: Vec3Tuple; max: Vec3Tuple }[];
  floorY: number;
  /** 広い戦闘空間（60x50m以上）として数えるか */
  largeCombat: boolean;
}

/** 区画間の開口部。描画の可視判定と監査に使用。 */
export interface PortalDef {
  id: string;
  a: string;
  b: string;
  /** 開口の直方体（壁の厚みを含む） */
  min: Vec3Tuple;
  max: Vec3Tuple;
  barrierId?: string;
}

export interface BarrierDef {
  id: string;
  /** 例: 隔壁 B1 */
  name: string;
  min: Vec3Tuple;
  max: Vec3Tuple;
  /** 開放時に上方へ移動する量 */
  lift: number;
  /** 開放条件となる制御砲台ID。最終ゲートは null（6基全破壊） */
  controlId: string | null;
  sector: string;
}

export interface EnemySpawnDef {
  id: string;
  kind: EnemyKind;
  sector: string;
  /** 足元（床面）の座標 */
  pos: Vec3Tuple;
  yaw: number;
  /** 制御砲台なら対応する隔壁ID */
  barrierId?: string;
}

export type LightKind = 'ceiling' | 'warning' | 'furnace' | 'sky' | 'work' | 'sign';
export interface LightDef {
  kind: LightKind;
  pos: Vec3Tuple;
  /** 0xRRGGBB */
  color: number;
  intensity: number;
  range: number;
  sector: string;
}

/** 当たり判定のない装飾。壁面・天井付近（通行領域外）にのみ置く。 */
export type DecorType =
  | 'pipe' | 'cable' | 'lamp' | 'warningLight' | 'sign' | 'arrow' | 'vent' | 'fan' | 'hook' | 'steam' | 'sparks'
  | 'skylight' | 'window' | 'stain' | 'crack' | 'hazardStripe' | 'railing' | 'chain' | 'duct' | 'poster' | 'truss' | 'dust' | 'lightShaft';
export interface DecorDef {
  type: DecorType;
  min: Vec3Tuple;
  max: Vec3Tuple;
  sector: string;
  /** 面の向き（壁面装飾）または軸 */
  dir?: '+x' | '-x' | '+z' | '-z' | '+y' | '-y';
  text?: string;
  color?: number;
  variant?: number;
}

export type GuideKind = 'move' | 'climb' | 'drop' | 'control' | 'barrier' | 'exit';
/** 推奨攻略経路の節点。HUDの次目標表示と自動走行試験に使う。 */
export interface GuideNode {
  id: string;
  kind: GuideKind;
  /** 足元の座標（control は砲台を狙える立ち位置） */
  pos: Vec3Tuple;
  sector: string;
  label: string;
  controlId?: string;
  barrierId?: string;
}

export interface ClimbDef { id: string; sector: string; fromY: number; toY: number; from: Vec3Tuple; to: Vec3Tuple }
/** split / merge / routes の経由点は「名称@x,y,z」。監査が座標として読む */
export interface BranchDef { id: string; description: string; split: string; merge: string; routes: [string[], string[]] }
export interface LoopDef { id: string; description: string; nodes: Vec3Tuple[] }

export interface StageDef {
  name: string;
  sectors: SectorDef[];
  solids: SolidDef[];
  portals: PortalDef[];
  barriers: BarrierDef[];
  finalGate: BarrierDef;
  exitZone: { min: Vec3Tuple; max: Vec3Tuple };
  enemies: EnemySpawnDef[];
  lights: LightDef[];
  decor: DecorDef[];
  start: { pos: Vec3Tuple; yaw: number };
  guide: GuideNode[];
  climbs: ClimbDef[];
  branches: BranchDef[];
  loops: LoopDef[];
}

// ───────────────────────── シミュレーション状態（描画・HUD・音は読み取り専用で参照） ─────────────────────────

export type HorizontalMode = 'walk' | 'glide' | 'quickboost';
export type VerticalMode = 'grounded' | 'rising' | 'flying' | 'falling';

export interface PlayerState {
  /** 当たり判定中心（足元 = pos.y - PLAYER.height/2） */
  pos: V3;
  /** 直前のシミュレーション刻みでの位置（描画補間用） */
  prev: V3;
  vel: V3;
  /** 視点。yaw=0 で -Z を向き、右旋回で yaw は減少。pitch は上が正 */
  yaw: number;
  pitch: number;
  grounded: boolean;
  hp: number;
  en: number;
  weapon: Weapon;
  ammo: { machinegun: number; missile: number };
  /** 武器ごとの次回発射可能時刻 */
  nextFire: Record<Weapon, number>;
  horizontalMode: HorizontalMode;
  verticalMode: VerticalMode;
  glideEnabled: boolean;
  /** 保存されたグライド方向（水平単位ベクトル） */
  glideDir: { x: number; z: number };
  desiredDir: { x: number; z: number };
  braking: boolean;
  qbCount: number;
  qbLastStart: number | null;
  qbImpulseRemaining: number;
  qbDir: { x: number; z: number };
  lastEnSpent: number | null;
  /** 飛行推進中か */
  thrusting: boolean;
  /** 現在の銃の回転軸・射出方向・銃口（シミュレーションの実値。描画の銃はこれに一致させる） */
  gunPivot: V3;
  gunDir: V3;
  muzzle: V3;
  triggerHeld: boolean;
  sectorId: string | null;
}

export interface CameraState { pos: V3; prev: V3; yaw: number; pitch: number; dist: number }

export interface EnemyState {
  id: string;
  index: number;
  kind: EnemyKind;
  sectorId: string;
  isControl: boolean;
  barrierId: string | null;
  /** 当たり判定中心 */
  pos: V3;
  /** 直前刻みの位置（描画補間用） */
  prev: V3;
  /** 当たり判定中心の実速度 */
  vel: V3;
  radius: number;
  /** カプセル芯線の半長（全高/2 − 半径） */
  halfHeight: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  alert: boolean;
  los: boolean;
  /** 本体の向き（ヨー）と砲の向き */
  yaw: number;
  aimYaw: number;
  aimPitch: number;
  /** 0..1 射撃予告の進行（0=予告なし） */
  telegraph: number;
  shotsFired: number;
  lastShotAt: number | null;
  destroyedAt: number | null;
}

export type ProjectileKind = 'machinegun' | 'missile' | 'guardBullet' | 'turretBullet';
export interface Projectile {
  id: number;
  kind: ProjectileKind;
  fromPlayer: boolean;
  pos: V3;
  /** 直前刻みの位置（描画補間用） */
  prev: V3;
  vel: V3;
  age: number;
  life: number;
  alive: boolean;
  targetId: string | null;
}

export interface LockView {
  state: 'none' | 'acquiring' | 'locked';
  targetId: string | null;
  progress: number;
  radiusCssPx: number;
}

export interface FireControlView {
  status: SolutionStatus;
  weapon: Weapon;
  targetId: string | null;
  evaluatedAt: number | null;
  muzzle: V3 | null;
  targetPos: V3 | null;
  targetVel: V3 | null;
  dir: V3 | null;
  flightSeconds: number | null;
  intercept: V3 | null;
  aimPoint: V3 | null;
  residual: number | null;
}

export interface BarrierState {
  id: string;
  name: string;
  controlId: string | null;
  open: boolean;
  /** 0=閉, 1=全開。衝突形状も同じ量だけ上昇する */
  openness: number;
  openedAt: number | null;
}

export interface ObjectiveView {
  controlsDestroyed: number;
  gateOpen: boolean;
  /** 現在の誘導節点（stage.guide の添字） */
  guideIndex: number;
}

/** 1描画フレーム分まとめて描画・音・HUDへ渡す出来事。ゲーム進行には使わない。 */
export type SimEvent = { t: number } & (
  | { type: 'shot'; weapon: 'machinegun' | 'missile'; pos: V3; dir: V3 }
  | { type: 'beam'; from: V3; to: V3; hit: 'none' | 'stage' | 'enemy' }
  | { type: 'impact'; pos: V3; normal: V3; target: 'stage' | 'enemy' | 'player'; source: ProjectileKind | 'beam'; enemyId?: string }
  | { type: 'enemyShot'; kind: EnemyKind; enemyId: string; pos: V3; dir: V3 }
  | { type: 'enemyAlert'; enemyId: string; pos: V3 }
  | { type: 'enemyDestroyed'; enemyId: string; kind: EnemyKind; isControl: boolean; pos: V3 }
  | { type: 'playerHit'; damage: number; /** 弾が飛んできた向き（プレイヤーから見た発射元方向の水平単位ベクトル） */ from: V3 }
  | { type: 'qb'; pos: V3; dir: { x: number; z: number } }
  | { type: 'jump' } | { type: 'land'; speed: number }
  | { type: 'glide'; on: boolean; auto: boolean }
  | { type: 'thrust'; on: boolean }
  | { type: 'step'; }
  | { type: 'weaponSwitch'; weapon: Weapon }
  | { type: 'deny'; reason: 'no_lock' | 'no_en' | 'no_ammo' | 'qb_cooldown' | 'qb_en' }
  | { type: 'lock'; phase: 'start' | 'complete' | 'lost'; targetId: string }
  | { type: 'barrierOpen'; barrierId: string; name: string }
  | { type: 'gateOpen' }
  | { type: 'sector'; sectorId: string }
  | { type: 'cleared' } | { type: 'failed'; reason: 'destroyed' | 'fell' }
);

/** 描画・HUD・音が参照するシミュレーションの読み取り窓口（Sim クラスが実装する）。 */
export interface SimView {
  readonly stage: StageDef;
  readonly loadout: Loadout;
  /** 出撃ごとの経過時間（一時停止中は進まない） */
  readonly time: number;
  readonly player: PlayerState;
  readonly camera: CameraState;
  readonly enemies: readonly EnemyState[];
  readonly projectiles: readonly Projectile[];
  readonly lock: LockView;
  readonly fireControl: FireControlView;
  readonly barriers: readonly BarrierState[];
  readonly finalGate: BarrierState;
  readonly objective: ObjectiveView;
}

/** 描画フレームのカメラ姿勢（刻み間を補間済み）。HUDのマーカー投影も同じ値を使う。 */
export interface ViewPose { pos: V3; yaw: number; pitch: number; fovYDeg: number; aspect: number }

/** 1描画フレームの情報 */
export interface FrameInfo {
  /** prev→pos の補間係数 0..1 */
  alpha: number;
  /** 描画の実経過秒（演出用。一時停止中は 0） */
  dt: number;
  /** ページ起動からの秒（待機演出用） */
  now: number;
  pose: ViewPose;
  state: GameState;
}
