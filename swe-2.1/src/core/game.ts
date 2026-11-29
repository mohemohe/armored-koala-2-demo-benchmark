import { missileAimDirection, solveLeadQuadratic, solveMachinegunBallistics } from './ballistics';
import { ENEMY, FCS_PARTS, GENERATORS, GRAVITY, LEGS, LOCK_RANGE, PLAYER, WEAPONS } from './constants';
import {
  Vec3, add, arr, clamp, clone, cross, distance, dot, horizontalLen, len, moveVecToward,
  normalize, normalizeHorizontal, rotateTowardsDirection, scale, sub, v3,
} from './math';
import { AABB, aabbOverlaps, groundProbe, moveAABB, raycastBoxes, segmentBlocked, sweptMovingSphereHit } from './physics';
import { mulberry32 } from './rng';
import { createStage, sectorAt, Stage, staticCollisionBoxes } from '../stage/stage';
import {
  BeamEffect, ControlState, DamageFlash, EnemyState, FireControlState, GameStateName,
  Loadout, LockState, PlayerShotRecord, PlayerState, ProjectileState, WeaponId,
} from './types';

interface CameraPose {
  position: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  fovYDeg: number;
}

const PLAYER_HALF = v3(PLAYER.radius, PLAYER.height / 2, PLAYER.radius);
const GUARD_HALF = v3(0.72, ENEMY.guard.height / 2, 0.72);
const WORLD_UP = v3(0, 1, 0);

function horizontalCameraForward(yaw: number): Vec3 {
  return v3(Math.sin(yaw), 0, Math.cos(yaw));
}

function horizontalCameraRight(yaw: number): Vec3 {
  return v3(Math.cos(yaw), 0, -Math.sin(yaw));
}

function cameraForward(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return normalize(v3(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp));
}

function raySphereDistance(origin: Vec3, dir: Vec3, center: Vec3, radius: number, maxDistance: number): number | null {
  const oc = sub(center, origin);
  const tca = dot(oc, dir);
  if (tca < 0 || tca > maxDistance + radius) return null;
  const d2 = dot(oc, oc) - tca * tca;
  const r2 = radius * radius;
  if (d2 > r2) return null;
  const thc = Math.sqrt(Math.max(0, r2 - d2));
  const t = tca - thc;
  if (t >= 0 && t <= maxDistance) return t;
  const t2 = tca + thc;
  return t2 >= 0 && t2 <= maxDistance ? 0 : null;
}

function finiteVecOrNull(a: Vec3 | null): [number, number, number] | null {
  if (!a) return null;
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) return null;
  return [a.x, a.y, a.z];
}

export class Game {
  readonly stage: Stage;
  readonly seed: number;
  state: GameStateName = 'garage';
  loadout: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'biped' };
  player!: PlayerState;
  enemies: EnemyState[] = [];
  projectiles: ProjectileState[] = [];
  beamEffects: BeamEffect[] = [];
  damageFlashes: DamageFlash[] = [];
  lock: LockState = { state: 'none', targetId: null, progress: 0, radiusCssPx: 0 };
  fireControl!: FireControlState;
  elapsedSeconds = 0;
  openBarrierIds = new Set<string>();
  finalGateOpen = false;
  visitedSectorIds: string[] = [];
  currentSectorId: string | null = null;
  recentPlayerShots: PlayerShotRecord[] = [];
  lastReject: { kind: string; atSeconds: number } | null = null;
  readonly rngVisual: () => number;
  rngGameplay: () => number;

  private collisionCache: AABB[] | null = null;
  private projectileIdCounter = 1;
  private shotIdCounter = 1;
  private beamIdCounter = 1;
  private nextFireAt: Record<WeaponId, number> = { machinegun: 0, beam: 0, missile: 0 };
  private enemyById = new Map<string, EnemyState>();
  private lastInputWidth = 1280;
  private lastInputHeight = 720;

  constructor(seed: number, stage?: Stage) {
    this.seed = seed >>> 0;
    this.stage = stage ?? createStage();
    this.rngVisual = mulberry32((this.seed ^ 0x9e3779b9) >>> 0);
    this.rngGameplay = mulberry32(this.seed);
    this.fireControl = this.inactiveFireControl('machinegun');
    this.resetSortie(this.loadout, false);
    this.state = 'garage';
  }

  get maxEn(): number {
    return GENERATORS[this.loadout.generator].maxEn;
  }

  get regenPerSecond(): number {
    return GENERATORS[this.loadout.generator].regen * LEGS[this.loadout.legs].regenMultiplier;
  }

  get lockSeconds(): number {
    return FCS_PARTS[this.loadout.fcs].lockSeconds / LEGS[this.loadout.legs].lockMultiplier;
  }

  get horizontalSpeedMultiplier(): number {
    return LEGS[this.loadout.legs].speedMultiplier;
  }

  private inactiveFireControl(weapon: WeaponId): FireControlState {
    return {
      status: 'inactive', weapon, targetId: null, evaluatedAtSeconds: null,
      muzzlePosition: null, targetPosition: null, targetVelocity: null, launchDirection: null,
      predictedFlightSeconds: null, predictedInterceptPosition: null, aimPoint: null, residualMeters: null,
    };
  }

  resetSortie(loadout: Loadout, enterPlaying = true): void {
    this.loadout = { ...loadout };
    this.rngGameplay = mulberry32(this.seed);
    this.elapsedSeconds = 0;
    this.player = {
      position: clone(this.stage.playerSpawn),
      previousPosition: clone(this.stage.playerSpawn),
      velocity: v3(),
      grounded: true,
      hp: PLAYER.maxHp,
      en: this.maxEn,
      weapon: 'machinegun',
      ammo: { machinegun: PLAYER.machinegunAmmo, missile: PLAYER.missileAmmo },
      movement: {
        horizontalMode: 'walk',
        verticalMode: 'grounded',
        glideEnabled: false,
        desiredHorizontalDirection: [0, 0],
        qbSuccessfulCount: 0,
        qbLastStartedAtSeconds: null,
        qbImpulseRemainingSeconds: 0,
        lastEnSpentAtSeconds: null,
      },
      spacePressedAtSeconds: null,
      flyingHeld: false,
    };
    this.enemies = this.stage.enemySpawns.map((spawn, index) => ({
      id: spawn.id,
      kind: spawn.kind,
      isGateControl: spawn.isGateControl,
      sectorId: spawn.sectorId,
      position: clone(spawn.position),
      previousPosition: clone(spawn.position),
      spawnPosition: clone(spawn.position),
      velocity: v3(),
      hp: spawn.kind === 'guard' ? ENEMY.guard.hp : ENEMY.turret.hp,
      maxHp: spawn.kind === 'guard' ? ENEMY.guard.hp : ENEMY.turret.hp,
      alive: true,
      alert: false,
      hasLineOfSight: false,
      lastSeenPosition: null,
      lastSeenVelocity: v3(),
      lastSeenAtSeconds: null,
      lostSightAtSeconds: null,
      nextBurstAtSeconds: null,
      inBurst: false,
      burstIndex: 0,
      nextShotInBurstAtSeconds: null,
      telegraphing: false,
      shotsFired: 0,
      lastShotAtSeconds: null,
      strafeSign: index % 2 === 0 ? 1 : -1,
      sharedAlert: false,
      stuckSeconds: 0,
    }));
    this.enemyById = new Map(this.enemies.map((e) => [e.id, e]));
    this.projectiles = [];
    this.beamEffects = [];
    this.damageFlashes = [];
    this.lock = { state: 'none', targetId: null, progress: 0, radiusCssPx: 0 };
    this.fireControl = this.inactiveFireControl('machinegun');
    this.openBarrierIds = new Set();
    this.finalGateOpen = false;
    this.visitedSectorIds = [];
    this.currentSectorId = null;
    this.recentPlayerShots = [];
    this.lastReject = null;
    this.projectileIdCounter = 1;
    this.shotIdCounter = 1;
    this.beamIdCounter = 1;
    this.nextFireAt = { machinegun: 0, beam: 0, missile: 0 };
    this.collisionCache = null;
    if (enterPlaying) this.state = 'playing';
  }

  pause(): void {
    if (this.state === 'playing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'playing';
  }

  private solids(): AABB[] {
    if (!this.collisionCache) this.collisionCache = staticCollisionBoxes(this.stage, this.openBarrierIds, this.finalGateOpen);
    return this.collisionCache;
  }

  private rayClear(a: Vec3, b: Vec3): boolean {
    return !segmentBlocked(a, b, this.solids());
  }

  private spendEn(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.player.en + 1e-9 < amount) return false;
    this.player.en = clamp(this.player.en - amount, 0, this.maxEn);
    this.player.movement.lastEnSpentAtSeconds = this.elapsedSeconds;
    return true;
  }

  private spendEnPartial(rate: number, seconds: number): number {
    const affordable = Math.min(seconds, this.player.en / rate);
    const cost = affordable * rate;
    if (cost > 0) {
      this.player.en = clamp(this.player.en - cost, 0, this.maxEn);
      this.player.movement.lastEnSpentAtSeconds = this.elapsedSeconds + affordable;
    }
    return affordable;
  }

  computeCameraPose(inputYaw: number, inputPitch: number): CameraPose {
    const pitch = clamp(inputPitch, -1.25, 1.25);
    const forward = cameraForward(inputYaw, pitch);
    const eye = add(this.player.position, v3(0, 0.82, 0));
    const shoulder = horizontalCameraRight(inputYaw);
    const desired = add(add(add(eye, scale(forward, -5.8)), v3(0, 1.05, 0)), scale(shoulder, 0.82));
    const toDesired = sub(desired, eye);
    const d = len(toDesired);
    let cameraPos = desired;
    const hit = raycastBoxes(eye, toDesired, d, this.solids());
    if (hit) cameraPos = add(eye, scale(normalize(toDesired), Math.max(0.55, hit.distance - 0.35)));
    const actualRight = horizontalCameraRight(inputYaw);
    const up = normalize(cross(forward, actualRight));
    return { position: cameraPos, forward, right: actualRight, up, fovYDeg: 70 };
  }

  projectPointForHud(point: Vec3, yaw: number, pitch: number, width: number, height: number): { x: number; y: number; depth: number } | null {
    return this.projectPoint(point, this.computeCameraPose(yaw, pitch), width, height);
  }

  private projectPoint(point: Vec3, pose: CameraPose, width: number, height: number): { x: number; y: number; depth: number } | null {
    const rel = sub(point, pose.position);
    const z = dot(rel, pose.forward);
    if (z <= 0.05) return null;
    const x = dot(rel, pose.right);
    const y = dot(rel, pose.up);
    const tanY = Math.tan((pose.fovYDeg * Math.PI / 180) / 2);
    const aspect = width / Math.max(1, height);
    const ndcX = (x / z) / (tanY * aspect);
    const ndcY = (y / z) / tanY;
    return { x: (ndcX * 0.5 + 0.5) * width, y: (0.5 - ndcY * 0.5) * height, depth: z };
  }

  getMuzzlePosition(yaw: number): Vec3 {
    const f = horizontalCameraForward(yaw);
    const r = horizontalCameraRight(yaw);
    return add(add(add(this.player.position, v3(0, 0.48, 0)), scale(f, 0.62)), scale(r, 0.48));
  }

  private inputMoveDirection(control: ControlState): Vec3 {
    const f = horizontalCameraForward(control.yaw);
    const r = horizontalCameraRight(control.yaw);
    const out = v3();
    if (control.forward) {
      out.x += f.x; out.z += f.z;
    }
    if (control.backward) {
      out.x -= f.x; out.z -= f.z;
    }
    if (control.right) {
      out.x += r.x; out.z += r.z;
    }
    if (control.left) {
      out.x -= r.x; out.z -= r.z;
    }
    return normalizeHorizontal(out);
  }

  private updateLock(dt: number, control: ControlState): void {
    const fcs = FCS_PARTS[this.loadout.fcs];
    const radius = Math.min(control.viewportWidth, control.viewportHeight) * fcs.radiusFactor;
    this.lock.radiusCssPx = radius;
    const pose = this.computeCameraPose(control.yaw, control.pitch);
    const muzzle = this.getMuzzlePosition(control.yaw);
    const cx = control.viewportWidth / 2;
    const cy = control.viewportHeight / 2;

    const validity = new Map<string, { screenDistanceSq: number }>();
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (distance(muzzle, enemy.position) > LOCK_RANGE) continue;
      const projected = this.projectPoint(enemy.position, pose, control.viewportWidth, control.viewportHeight);
      if (!projected) continue;
      const dsq = (projected.x - cx) ** 2 + (projected.y - cy) ** 2;
      if (dsq > radius * radius) continue;
      if (!this.rayClear(pose.position, enemy.position)) continue;
      if (!this.rayClear(muzzle, enemy.position)) continue;
      validity.set(enemy.id, { screenDistanceSq: dsq });
    }

    if (this.lock.targetId) {
      const target = this.enemyById.get(this.lock.targetId);
      if (!target || !target.alive || !validity.has(target.id)) {
        this.lock.targetId = null;
        this.lock.progress = 0;
        this.lock.state = 'none';
      }
    }

    if (!this.lock.targetId) {
      let best: EnemyState | null = null;
      let bestDsq = Infinity;
      for (const enemy of this.enemies) {
        const v = validity.get(enemy.id);
        if (!v) continue;
        if (v.screenDistanceSq < bestDsq - 1e-9 || (Math.abs(v.screenDistanceSq - bestDsq) <= 1e-9 && best && enemy.id < best.id)) {
          best = enemy;
          bestDsq = v.screenDistanceSq;
        }
      }
      if (best) {
        this.lock.targetId = best.id;
        this.lock.progress = 0;
        this.lock.state = 'acquiring';
      }
    }

    if (this.lock.targetId) {
      this.lock.progress = clamp(this.lock.progress + dt / this.lockSeconds, 0, 1);
      this.lock.state = this.lock.progress >= 1 ? 'locked' : 'acquiring';
    } else {
      this.lock.progress = 0;
      this.lock.state = 'none';
    }
  }

  private updateFireControl(control: ControlState): void {
    const weapon = this.player.weapon;
    if (this.lock.state !== 'locked' || !this.lock.targetId) {
      this.fireControl = this.inactiveFireControl(weapon);
      return;
    }
    const target = this.enemyById.get(this.lock.targetId);
    if (!target || !target.alive) {
      this.fireControl = this.inactiveFireControl(weapon);
      return;
    }
    const muzzle = this.getMuzzlePosition(control.yaw);
    const p = clone(target.position);
    const v = clone(target.velocity);
    const base: FireControlState = {
      status: 'no_solution', weapon, targetId: target.id, evaluatedAtSeconds: this.elapsedSeconds,
      muzzlePosition: muzzle, targetPosition: p, targetVelocity: v,
      launchDirection: normalize(sub(p, muzzle)), predictedFlightSeconds: null,
      predictedInterceptPosition: null, aimPoint: clone(p), residualMeters: null,
    };
    if (weapon === 'machinegun') {
      const solution = solveMachinegunBallistics(muzzle, p, v, WEAPONS.machinegun.speed, WEAPONS.machinegun.gravity, WEAPONS.machinegun.life);
      if (solution) {
        base.status = 'solved';
        base.launchDirection = clone(solution.direction);
        base.predictedFlightSeconds = solution.time;
        base.predictedInterceptPosition = clone(solution.interceptPosition);
        base.aimPoint = clone(solution.aimPoint);
        base.residualMeters = solution.residualMeters;
      }
    } else if (weapon === 'beam') {
      base.status = 'solved';
      base.launchDirection = normalize(sub(p, muzzle));
      base.predictedFlightSeconds = 0;
      base.predictedInterceptPosition = clone(p);
      base.aimPoint = clone(p);
      base.residualMeters = 0;
    } else {
      const solution = missileAimDirection(muzzle, p, v, WEAPONS.missile.speed, WEAPONS.missile.life);
      base.launchDirection = clone(solution.direction);
      base.aimPoint = clone(solution.aimPoint);
      if (solution.time !== null && solution.intercept) {
        base.status = 'solved';
        base.predictedFlightSeconds = solution.time;
        base.predictedInterceptPosition = clone(solution.intercept);
        base.residualMeters = 0;
      }
    }
    this.fireControl = base;
  }

  private freeAimDirection(control: ControlState, muzzle: Vec3): Vec3 {
    const pose = this.computeCameraPose(control.yaw, control.pitch);
    const maxDistance = 150;
    const hit = raycastBoxes(pose.position, pose.forward, maxDistance, this.solids());
    const aim = hit ? hit.point : add(pose.position, scale(pose.forward, maxDistance));
    const d = sub(aim, muzzle);
    return len(d) > 1e-8 ? normalize(d) : clone(pose.forward);
  }

  private tryPlayerFire(control: ControlState): void {
    if (!control.fireHeld) return;
    const weapon = this.player.weapon;
    if (this.elapsedSeconds + 1e-9 < this.nextFireAt[weapon]) return;
    const muzzle = this.getMuzzlePosition(control.yaw);
    const locked = this.lock.state === 'locked' && this.lock.targetId && this.fireControl.targetId === this.lock.targetId;
    const target = locked && this.lock.targetId ? this.enemyById.get(this.lock.targetId) ?? null : null;
    if (locked && (!target || !target.alive)) return;

    let direction: Vec3;
    let solutionStatus = this.fireControl.status;
    let targetPositionAtFire: Vec3 | null = null;
    let targetVelocityAtFire: Vec3 | null = null;
    let initialVelocity: Vec3 | null = null;
    let acceleration = v3();
    let predictedFlightSeconds: number | null = null;
    let predictedInterceptPosition: Vec3 | null = null;

    if (weapon === 'machinegun') {
      if (this.player.ammo.machinegun <= 0) {
        this.lastReject = { kind: 'ammo', atSeconds: this.elapsedSeconds };
        return;
      }
      if (locked && this.fireControl.launchDirection) {
        direction = clone(this.fireControl.launchDirection);
        targetPositionAtFire = clone(target!.position);
        targetVelocityAtFire = clone(target!.velocity);
        predictedFlightSeconds = this.fireControl.predictedFlightSeconds;
        predictedInterceptPosition = this.fireControl.predictedInterceptPosition ? clone(this.fireControl.predictedInterceptPosition) : null;
      } else {
        direction = this.freeAimDirection(control, muzzle);
        solutionStatus = 'inactive';
      }
      initialVelocity = scale(direction, WEAPONS.machinegun.speed);
      acceleration = v3(0, WEAPONS.machinegun.gravity, 0);
      this.player.ammo.machinegun -= 1;
      this.spawnProjectile('player', 'machinegun', muzzle, initialVelocity, acceleration, WEAPONS.machinegun.life, WEAPONS.machinegun.damage, null);
    } else if (weapon === 'beam') {
      if (this.player.en < WEAPONS.beam.enCost) {
        this.lastReject = { kind: 'en', atSeconds: this.elapsedSeconds };
        return;
      }
      if (locked && this.fireControl.launchDirection) {
        direction = clone(this.fireControl.launchDirection);
        targetPositionAtFire = clone(target!.position);
        targetVelocityAtFire = clone(target!.velocity);
        predictedFlightSeconds = 0;
        predictedInterceptPosition = clone(target!.position);
      } else {
        direction = this.freeAimDirection(control, muzzle);
        solutionStatus = 'inactive';
      }
      if (!this.spendEn(WEAPONS.beam.enCost)) return;
      this.fireBeam(muzzle, direction);
    } else {
      if (!locked || !target) {
        this.lastReject = { kind: 'lock', atSeconds: this.elapsedSeconds };
        return;
      }
      if (this.player.ammo.missile <= 0) {
        this.lastReject = { kind: 'ammo', atSeconds: this.elapsedSeconds };
        return;
      }
      direction = this.fireControl.launchDirection ? clone(this.fireControl.launchDirection) : normalize(sub(target.position, muzzle));
      targetPositionAtFire = clone(target.position);
      targetVelocityAtFire = clone(target.velocity);
      predictedFlightSeconds = this.fireControl.predictedFlightSeconds;
      predictedInterceptPosition = this.fireControl.predictedInterceptPosition ? clone(this.fireControl.predictedInterceptPosition) : null;
      initialVelocity = scale(direction, WEAPONS.missile.speed);
      this.player.ammo.missile -= 1;
      const projectile = this.spawnProjectile('player', 'missile', muzzle, initialVelocity, v3(), WEAPONS.missile.life, WEAPONS.missile.damage, target.id);
      projectile.observedTargetPosition = clone(target.position);
      projectile.observedTargetVelocity = clone(target.velocity);
      projectile.observedAtSeconds = this.elapsedSeconds;
    }

    this.nextFireAt[weapon] = this.elapsedSeconds + WEAPONS[weapon].interval;
    const record: PlayerShotRecord = {
      id: this.shotIdCounter++,
      firedAtSeconds: this.elapsedSeconds,
      weapon,
      targetId: locked && target ? target.id : null,
      solutionStatus,
      muzzlePosition: arr(muzzle),
      targetPositionAtFire: finiteVecOrNull(targetPositionAtFire),
      targetVelocityAtFire: finiteVecOrNull(targetVelocityAtFire),
      launchDirection: arr(direction),
      initialVelocity: finiteVecOrNull(initialVelocity),
      accelerationAtFire: arr(acceleration),
      predictedFlightSeconds,
      predictedInterceptPosition: finiteVecOrNull(predictedInterceptPosition),
    };
    this.recentPlayerShots.push(record);
    if (this.recentPlayerShots.length > 32) this.recentPlayerShots.splice(0, this.recentPlayerShots.length - 32);
  }

  private spawnProjectile(owner: 'player' | 'enemy', kind: ProjectileState['kind'], position: Vec3, velocity: Vec3, acceleration: Vec3, life: number, damage: number, targetId: string | null, sourceEnemyId?: string): ProjectileState {
    const p: ProjectileState = {
      id: this.projectileIdCounter++, owner, kind,
      position: clone(position), initialPosition: clone(position), velocity: clone(velocity), initialVelocity: clone(velocity),
      acceleration: clone(acceleration), ageSeconds: 0, lifeSeconds: life, damage, targetId,
      observedTargetPosition: null, observedTargetVelocity: null, observedAtSeconds: null, sourceEnemyId,
    };
    this.projectiles.push(p);
    return p;
  }

  private fireBeam(muzzle: Vec3, direction: Vec3): void {
    const range = WEAPONS.beam.range;
    const staticHit = raycastBoxes(muzzle, direction, range, this.solids());
    let nearestEnemy: EnemyState | null = null;
    let enemyDistance = Infinity;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const radius = enemy.hitRadiusOverride ?? (enemy.kind === 'guard' ? 0.95 : 1.25);
      const d = raySphereDistance(muzzle, direction, enemy.position, radius, range);
      if (d !== null && d < enemyDistance) {
        enemyDistance = d;
        nearestEnemy = enemy;
      }
    }
    const staticDistance = staticHit ? staticHit.distance : Infinity;
    let end = add(muzzle, scale(direction, range));
    let hitEnemyId: string | null = null;
    if (nearestEnemy && enemyDistance <= staticDistance) {
      end = add(muzzle, scale(direction, enemyDistance));
      hitEnemyId = nearestEnemy.id;
      this.damageEnemy(nearestEnemy, WEAPONS.beam.damage);
    } else if (staticHit) {
      end = staticHit.point;
    }
    this.beamEffects.push({ id: this.beamIdCounter++, start: clone(muzzle), end, createdAtSeconds: this.elapsedSeconds, hitEnemyId });
  }

  private damageEnemy(enemy: EnemyState, damage: number): void {
    if (!enemy.alive) return;
    enemy.hp -= damage;
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
      enemy.velocity = v3();
      enemy.telegraphing = false;
      if (enemy.isGateControl) {
        const barrier = this.stage.barriers.find((b) => b.controlTurretId === enemy.id);
        if (barrier) {
          this.openBarrierIds.add(barrier.id);
          this.collisionCache = null;
        }
        if (this.stage.barriers.every((b) => this.openBarrierIds.has(b.id))) {
          this.finalGateOpen = true;
          this.collisionCache = null;
        }
      }
    }
  }

  private damagePlayer(amount: number, projectilePosition: Vec3): void {
    if (this.state !== 'playing' || this.player.hp <= 0) return;
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.damageFlashes.push({ direction: normalize(sub(projectilePosition, this.player.position)), amount, atSeconds: this.elapsedSeconds });
    if (this.damageFlashes.length > 12) this.damageFlashes.shift();
  }

  private tryQuickBoost(control: ControlState): void {
    const mv = this.player.movement;
    if (control.ctrlHeld) return;
    if (mv.qbLastStartedAtSeconds !== null && this.elapsedSeconds - mv.qbLastStartedAtSeconds < PLAYER.qbCooldownSeconds) return;
    if (this.player.en < PLAYER.qbCost) return;
    let direction = this.inputMoveDirection(control);
    if (horizontalLen(direction) <= 1e-8) direction = horizontalCameraForward(control.yaw);
    direction = normalizeHorizontal(direction);
    if (!this.spendEn(PLAYER.qbCost)) return;
    const speed = PLAYER.qbSpeed * this.horizontalSpeedMultiplier;
    this.player.velocity.x = direction.x * speed;
    this.player.velocity.z = direction.z * speed;
    mv.horizontalMode = 'quickboost';
    mv.glideEnabled = false;
    mv.desiredHorizontalDirection = [direction.x, direction.z];
    mv.qbSuccessfulCount += 1;
    mv.qbLastStartedAtSeconds = this.elapsedSeconds;
    mv.qbImpulseRemainingSeconds = PLAYER.qbImpulseSeconds;
  }

  private updatePlayer(dt: number, control: ControlState): void {
    const p = this.player;
    const mv = p.movement;
    p.previousPosition = clone(p.position);
    const speedMult = this.horizontalSpeedMultiplier;
    const inputDirection = this.inputMoveDirection(control);
    const hasInput = horizontalLen(inputDirection) > 1e-8;

    if (control.qPressed) this.tryQuickBoost(control);

    if (control.shiftPressed && mv.qbImpulseRemainingSeconds <= 0) {
      if (mv.glideEnabled) {
        mv.glideEnabled = false;
        mv.horizontalMode = 'walk';
      } else {
        mv.glideEnabled = true;
        mv.horizontalMode = 'glide';
        const direction = hasInput ? inputDirection : horizontalCameraForward(control.yaw);
        mv.desiredHorizontalDirection = [direction.x, direction.z];
      }
    }

    if (control.ctrlHeld && mv.qbImpulseRemainingSeconds <= 0) {
      mv.glideEnabled = false;
      mv.horizontalMode = 'walk';
    }

    // Horizontal mode integration.  QB is a single inertial impulse: no steering or
    // acceleration is applied while the 0.15 s thruster event remains active.
    let glideControlTime = dt;
    if (mv.qbImpulseRemainingSeconds > 0) {
      const impulseHere = Math.min(dt, mv.qbImpulseRemainingSeconds);
      mv.qbImpulseRemainingSeconds = Math.max(0, mv.qbImpulseRemainingSeconds - dt);
      glideControlTime = Math.max(0, dt - impulseHere);
      if (mv.qbImpulseRemainingSeconds <= 0) {
        mv.horizontalMode = 'glide';
        mv.glideEnabled = true;
      }
    } else if (mv.horizontalMode === 'quickboost') {
      mv.horizontalMode = 'glide';
      mv.glideEnabled = true;
    }

    const horizontalAtStepStart = v3(p.velocity.x, 0, p.velocity.z);
    if (mv.horizontalMode !== 'quickboost') {
      const currentH = v3(p.velocity.x, 0, p.velocity.z);
      let targetH = v3();
      let accelLimit = PLAYER.normalAccel * speedMult;
      if (mv.horizontalMode === 'glide') {
        if (hasInput) mv.desiredHorizontalDirection = [inputDirection.x, inputDirection.z];
        let desired = v3(mv.desiredHorizontalDirection[0], 0, mv.desiredHorizontalDirection[1]);
        if (horizontalLen(desired) <= 1e-8) desired = horizontalCameraForward(control.yaw);
        desired = normalizeHorizontal(desired);
        mv.desiredHorizontalDirection = [desired.x, desired.z];
        const targetSpeed = (p.grounded ? PLAYER.glideGroundSpeed : PLAYER.airSpeed) * speedMult;
        targetH = scale(desired, targetSpeed);
        const baseDelta = p.grounded ? PLAYER.qbSpeed - PLAYER.glideGroundSpeed : PLAYER.qbSpeed - PLAYER.airSpeed;
        const baseTarget = p.grounded ? PLAYER.glideGroundSpeed : PLAYER.airSpeed;
        accelLimit = ((baseDelta) / 0.60) * speedMult;
        // The formula above is explicit in the specification.  Keep the target term
        // referenced so accidental edits do not turn it into a fixed constant.
        void baseTarget;
      } else {
        const targetSpeed = (control.ctrlHeld || !hasInput) ? 0 : (p.grounded ? PLAYER.walkSpeed : PLAYER.airSpeed) * speedMult;
        targetH = scale(inputDirection, targetSpeed);
        if (!hasInput && !mv.glideEnabled) mv.desiredHorizontalDirection = [0, 0];
      }
      const newH = moveVecToward(currentH, targetH, accelLimit * glideControlTime);
      p.velocity.x = newH.x;
      p.velocity.z = newH.z;
    }

    // Vertical state: a short Space press is an ordinary jump; holding Space for
    // 0.20 s transitions to powered flight, including when pressed while airborne.
    if (control.spacePressed) {
      p.spacePressedAtSeconds = this.elapsedSeconds;
      if (p.grounded) {
        p.velocity.y = PLAYER.jumpSpeed;
        p.grounded = false;
        mv.verticalMode = 'rising';
      }
    }
    if (!control.spaceHeld) {
      p.spacePressedAtSeconds = null;
      p.flyingHeld = false;
    }

    let dy: number;
    const canFly = control.spaceHeld
      && p.spacePressedAtSeconds !== null
      && this.elapsedSeconds - p.spacePressedAtSeconds >= PLAYER.flyHoldSeconds
      && !p.grounded
      && p.en > 0;
    if (canFly) {
      const powered = this.spendEnPartial(PLAYER.flyEnPerSecond, dt);
      p.flyingHeld = powered > 0;
      const rest = dt - powered;
      dy = PLAYER.flyRiseSpeed * powered;
      if (rest <= 1e-12) {
        dy += 0;
        p.velocity.y = PLAYER.flyRiseSpeed;
        mv.verticalMode = 'flying';
      } else {
        // After EN exhaustion the remaining interval is ordinary ballistic motion
        // beginning from the powered climb velocity.
        dy += PLAYER.flyRiseSpeed * rest + 0.5 * GRAVITY * rest * rest;
        p.velocity.y = PLAYER.flyRiseSpeed + GRAVITY * rest;
        mv.verticalMode = p.velocity.y >= 0 ? 'rising' : 'falling';
      }
    } else {
      if (p.grounded) p.velocity.y = 0;
      const vy0 = p.velocity.y;
      const vy1 = vy0 + GRAVITY * dt;
      dy = (vy0 + vy1) * 0.5 * dt;
      p.velocity.y = vy1;
      p.flyingHeld = false;
      if (!p.grounded) mv.verticalMode = p.velocity.y >= 0 ? 'rising' : 'falling';
    }

    // Velocity represents the end of the integration interval.  Use the interval-average
    // horizontal velocity for displacement so capped acceleration produces the specified
    // trapezoidal QB distance instead of a timestep-size-dependent rectangular estimate.
    const dx = (horizontalAtStepStart.x + p.velocity.x) * 0.5 * dt;
    const dz = (horizontalAtStepStart.z + p.velocity.z) * 0.5 * dt;
    const delta = v3(dx, dy, dz);
    const result = moveAABB(p.position, PLAYER_HALF, delta, this.solids());
    p.position = result.position;
    if (result.hitX) p.velocity.x = 0;
    if (result.hitZ) p.velocity.z = 0;
    if (result.hitY) {
      if (result.hitFloor) {
        p.grounded = true;
        mv.verticalMode = 'grounded';
      } else if (result.hitCeiling) {
        p.grounded = false;
        if (mv.verticalMode === 'flying') mv.verticalMode = 'falling';
      }
      p.velocity.y = 0;
    } else {
      p.grounded = groundProbe(p.position, PLAYER_HALF, this.solids());
      if (p.grounded) {
        mv.verticalMode = 'grounded';
        if (p.velocity.y < 0) p.velocity.y = 0;
      } else if (mv.verticalMode !== 'flying') {
        mv.verticalMode = p.velocity.y >= 0 ? 'rising' : 'falling';
      }
    }

    // EN recovery: grounded, no current expenditure, and 0.75 s after the last real cost.
    const lastSpend = mv.lastEnSpentAtSeconds;
    const recoveryAllowed = p.grounded && (lastSpend === null || this.elapsedSeconds - lastSpend >= PLAYER.enRegenDelay - 1e-9);
    if (recoveryAllowed) {
      p.en = clamp(p.en + this.regenPerSecond * dt, 0, this.maxEn);
    }
  }

  private enemyEyePosition(enemy: EnemyState): Vec3 {
    return add(enemy.position, v3(0, enemy.kind === 'guard' ? 0.48 : 0.62, 0));
  }

  private shareGuardAlert(source: EnemyState): void {
    if (!source.lastSeenPosition) return;
    for (const other of this.enemies) {
      if (other === source || other.kind !== 'guard' || !other.alive) continue;
      if (distance(source.position, other.position) > 60) continue;
      // Passage-connected approximation: same or directly adjacent elevation band.  The
      // distance restriction prevents unrelated stage-wide knowledge.
      if (Math.abs(source.spawnPosition.y - other.spawnPosition.y) > 5) continue;
      other.alert = true;
      other.sharedAlert = true;
      other.lastSeenPosition = clone(source.lastSeenPosition);
      other.lastSeenVelocity = clone(source.lastSeenVelocity);
      other.lastSeenAtSeconds = this.elapsedSeconds;
    }
  }

  private updateEnemyPerception(enemy: EnemyState): void {
    if (!enemy.alive) {
      enemy.hasLineOfSight = false;
      enemy.telegraphing = false;
      return;
    }
    const params = ENEMY[enemy.kind];
    const eye = this.enemyEyePosition(enemy);
    const playerCenter = add(this.player.position, v3(0, 0.08, 0));
    const dist = distance(eye, playerCenter);
    const wasLos = enemy.hasLineOfSight;
    const los = dist <= params.range && this.rayClear(eye, playerCenter);
    enemy.hasLineOfSight = los;
    enemy.telegraphing = false;

    if (los) {
      enemy.lastSeenPosition = clone(this.player.position);
      enemy.lastSeenVelocity = clone(this.player.velocity);
      enemy.lastSeenAtSeconds = this.elapsedSeconds;
      enemy.lostSightAtSeconds = null;
      if (!enemy.alert) {
        enemy.alert = true;
        enemy.sharedAlert = false;
        if (enemy.kind === 'guard') this.shareGuardAlert(enemy);
      }
      if (enemy.nextBurstAtSeconds === null) {
        enemy.nextBurstAtSeconds = this.elapsedSeconds + params.firstShotDelay;
      } else if (!wasLos && enemy.nextBurstAtSeconds < this.elapsedSeconds + params.telegraph) {
        // A re-exposed weapon still needs its visible warning, but its original cooldown
        // is preserved whenever that cooldown is already later than the warning time.
        enemy.nextBurstAtSeconds = this.elapsedSeconds + params.telegraph;
      }
    } else {
      if (wasLos) enemy.lostSightAtSeconds = this.elapsedSeconds;
      enemy.inBurst = false;
      enemy.nextShotInBurstAtSeconds = null;
      if (enemy.lastSeenAtSeconds !== null && this.elapsedSeconds - enemy.lastSeenAtSeconds > 8) {
        enemy.alert = false;
        enemy.sharedAlert = false;
      }
    }
  }

  private updateEnemyAttack(enemy: EnemyState): void {
    if (!enemy.alive || !enemy.hasLineOfSight || enemy.nextBurstAtSeconds === null) return;
    const params = ENEMY[enemy.kind];
    const now = this.elapsedSeconds;
    const nextBurst = enemy.nextBurstAtSeconds;
    if (!enemy.inBurst && now >= nextBurst - params.telegraph && now < nextBurst) enemy.telegraphing = true;
    if (!enemy.inBurst && now >= nextBurst) {
      enemy.inBurst = true;
      enemy.burstIndex = 0;
      enemy.nextShotInBurstAtSeconds = nextBurst;
    }
    if (enemy.inBurst && enemy.nextShotInBurstAtSeconds !== null && now + 1e-9 >= enemy.nextShotInBurstAtSeconds) {
      const eye = this.enemyEyePosition(enemy);
      const playerCenter = add(this.player.position, v3(0, 0.08, 0));
      if (this.rayClear(eye, playerCenter)) {
        this.fireEnemyBullet(enemy, eye, playerCenter);
      }
      enemy.burstIndex += 1;
      if (enemy.burstIndex >= params.burstCount) {
        enemy.inBurst = false;
        enemy.nextShotInBurstAtSeconds = null;
        enemy.nextBurstAtSeconds = nextBurst + params.burstPeriod;
      } else {
        enemy.nextShotInBurstAtSeconds += params.burstInterval;
      }
    }
  }

  private fireEnemyBullet(enemy: EnemyState, eye: Vec3, playerCenter: Vec3): void {
    const params = ENEMY[enemy.kind];
    const tLead = solveLeadQuadratic(eye, playerCenter, this.player.velocity, params.bulletSpeed, 1.20);
    const fallbackTime = Math.min(distance(eye, playerCenter) / params.bulletSpeed, 1.20);
    const t = tLead ?? fallbackTime;
    const predicted = add(playerCenter, scale(this.player.velocity, t));
    const direction = normalize(sub(predicted, eye));
    const muzzle = add(eye, scale(direction, enemy.kind === 'guard' ? 0.72 : 1.1));
    const velocity = scale(direction, params.bulletSpeed);
    this.spawnProjectile('enemy', 'enemyBullet', muzzle, velocity, v3(), params.bulletLife, params.damage, null, enemy.id);
    enemy.shotsFired += 1;
    enemy.lastShotAtSeconds = this.elapsedSeconds;
  }

  private steeringDirection(enemy: EnemyState, desired: Vec3): Vec3 {
    const d = normalizeHorizontal(desired);
    if (horizontalLen(d) <= 1e-8) return v3();
    const origin = add(enemy.position, v3(0, 0.15, 0));
    const rayLength = 4.2;
    const isClear = (dir: Vec3) => !segmentBlocked(origin, add(origin, scale(dir, rayLength)), this.solids(), 0.15);
    if (isClear(d)) return d;
    let best = v3();
    let bestScore = -Infinity;
    for (const deg of [30, -30, 60, -60, 90, -90, 125, -125, 160, -160]) {
      const a = (deg * Math.PI) / 180;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const candidate = normalizeHorizontal(v3(d.x * ca - d.z * sa, 0, d.x * sa + d.z * ca));
      if (!isClear(candidate)) continue;
      const score = dot(candidate, d) - Math.abs(deg) / 500;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }

  private updateGuardMovement(enemy: EnemyState, dt: number): void {
    enemy.previousPosition = clone(enemy.position);
    const memoryValid = enemy.lastSeenPosition && enemy.lastSeenAtSeconds !== null && this.elapsedSeconds - enemy.lastSeenAtSeconds <= 8;
    let desiredDir = v3();
    let speed = 0;
    if (enemy.hasLineOfSight) {
      const toPlayer = sub(this.player.position, enemy.position);
      const horizontalDistance = Math.hypot(toPlayer.x, toPlayer.z);
      const radial = normalizeHorizontal(toPlayer);
      const tangent = normalizeHorizontal(v3(-radial.z * enemy.strafeSign, 0, radial.x * enemy.strafeSign));
      if (horizontalDistance > 55) {
        desiredDir = radial;
        speed = 8;
      } else if (horizontalDistance >= 25) {
        desiredDir = normalizeHorizontal(add(tangent, scale(radial, horizontalDistance > 45 ? 0.35 : 0)));
        speed = 6;
      } else if (horizontalDistance < 15) {
        desiredDir = scale(radial, -1);
        speed = 8;
      } else {
        desiredDir = normalizeHorizontal(add(tangent, scale(radial, horizontalDistance < 20 ? -0.35 : 0.25)));
        speed = 4;
      }
    } else if (enemy.alert && memoryValid && enemy.lastSeenPosition) {
      // Hidden players are pursued toward the last confirmed position.  Pursuit starts
      // immediately, well inside the required 0.5 s, because this runs every AI tick.
      desiredDir = normalizeHorizontal(sub(enemy.lastSeenPosition, enemy.position));
      speed = horizontalLen(desiredDir) > 0.05 ? 8 : 0;
    } else {
      const home = normalizeHorizontal(sub(enemy.spawnPosition, enemy.position));
      if (horizontalLen(home) > 0.1) {
        desiredDir = home;
        speed = 3;
      }
    }

    if (speed > 0) {
      const steered = this.steeringDirection(enemy, desiredDir);
      if (horizontalLen(steered) > 1e-8) {
        enemy.velocity.x = steered.x * speed;
        enemy.velocity.z = steered.z * speed;
      } else {
        enemy.velocity.x = 0;
        enemy.velocity.z = 0;
        enemy.stuckSeconds += dt;
      }
    } else {
      enemy.velocity.x = 0;
      enemy.velocity.z = 0;
    }

    enemy.velocity.y += GRAVITY * dt;
    const delta = scale(enemy.velocity, dt);
    const result = moveAABB(enemy.position, GUARD_HALF, delta, this.solids());
    enemy.position = result.position;
    if (result.hitX) enemy.velocity.x = 0;
    if (result.hitZ) enemy.velocity.z = 0;
    if (result.hitY) enemy.velocity.y = 0;
  }

  private updateEnemies(dt: number): void {
    for (const enemy of this.enemies) {
      if (enemy.kind === 'turret') enemy.previousPosition = clone(enemy.position);
      this.updateEnemyPerception(enemy);
      this.updateEnemyAttack(enemy);
      if (enemy.alive && enemy.kind === 'guard') this.updateGuardMovement(enemy, dt);
      else if (enemy.alive && enemy.kind === 'turret' && (Math.abs(enemy.velocity.x) > 1e-12 || Math.abs(enemy.velocity.y) > 1e-12 || Math.abs(enemy.velocity.z) > 1e-12)) {
        // Normally turrets are fixed and therefore have exactly zero velocity.  The
        // ballistics verification range may prescribe a constant velocity to a test
        // turret; integrating that prescribed motion here keeps the production swept
        // collision path unchanged instead of creating a separate hit test.
        enemy.previousPosition = clone(enemy.position);
        enemy.position = add(enemy.position, scale(enemy.velocity, dt));
      }
    }
  }

  private projectilePositionAt(projectile: ProjectileState, age: number): Vec3 {
    if (projectile.kind === 'machinegun') {
      return add(add(projectile.initialPosition, scale(projectile.initialVelocity, age)), scale(projectile.acceleration, 0.5 * age * age));
    }
    return add(projectile.initialPosition, scale(projectile.initialVelocity, age));
  }

  private updateMissileGuidance(projectile: ProjectileState, dt: number): void {
    if (projectile.kind !== 'missile' || !projectile.targetId) return;
    const target = this.enemyById.get(projectile.targetId);
    if (!target || !target.alive) return;
    const canObserve = this.rayClear(projectile.position, target.position);
    if (canObserve) {
      projectile.observedTargetPosition = clone(target.position);
      projectile.observedTargetVelocity = clone(target.velocity);
      projectile.observedAtSeconds = this.elapsedSeconds;
    }
    if (!projectile.observedTargetPosition || !projectile.observedTargetVelocity || projectile.observedAtSeconds === null) return;
    const elapsedSinceObservation = Math.max(0, this.elapsedSeconds - projectile.observedAtSeconds);
    const predictedBase = add(projectile.observedTargetPosition, scale(projectile.observedTargetVelocity, elapsedSinceObservation));
    const remainingLife = Math.max(0.05, projectile.lifeSeconds - projectile.ageSeconds);
    const aim = missileAimDirection(projectile.position, predictedBase, projectile.observedTargetVelocity, WEAPONS.missile.speed, remainingLife);
    projectile.velocity = rotateTowardsDirection(projectile.velocity, scale(aim.direction, WEAPONS.missile.speed), WEAPONS.missile.turnRateRad * dt);
    const speed = len(projectile.velocity);
    if (speed > 1e-8) projectile.velocity = scale(projectile.velocity, WEAPONS.missile.speed / speed);
  }

  private updateProjectiles(dt: number): void {
    const survivors: ProjectileState[] = [];
    for (const projectile of this.projectiles) {
      if (projectile.kind === 'missile') this.updateMissileGuidance(projectile, dt);
      const startAge = projectile.ageSeconds;
      const endAge = Math.min(projectile.lifeSeconds, projectile.ageSeconds + dt);
      const actualDt = Math.max(0, endAge - startAge);
      const start = clone(projectile.position);
      let end: Vec3;
      if (projectile.kind === 'machinegun') {
        end = this.projectilePositionAt(projectile, endAge);
      } else {
        end = add(start, scale(projectile.velocity, actualDt));
      }

      const segment = sub(end, start);
      const segmentLength = len(segment);
      let staticFraction = Infinity;
      if (segmentLength > 1e-9) {
        const hit = raycastBoxes(start, segment, segmentLength, this.solids());
        if (hit) staticFraction = hit.distance / segmentLength;
      }

      let hitFraction = Infinity;
      let hitEnemy: EnemyState | null = null;
      let hitPlayer = false;
      if (projectile.owner === 'player') {
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          const radius = enemy.hitRadiusOverride ?? (enemy.kind === 'guard' ? 0.90 : 1.18);
          const displacement = sub(enemy.position, enemy.previousPosition);
          const f = sweptMovingSphereHit(start, end, enemy.previousPosition, displacement, radius);
          if (f !== null && f < hitFraction) {
            hitFraction = f;
            hitEnemy = enemy;
          }
        }
      } else {
        const radius = 1.02;
        const displacement = sub(this.player.position, this.player.previousPosition);
        const f = sweptMovingSphereHit(start, end, this.player.previousPosition, displacement, radius);
        if (f !== null && f < hitFraction) {
          hitFraction = f;
          hitPlayer = true;
        }
      }

      if (hitFraction <= staticFraction && hitFraction <= 1) {
        projectile.position = add(start, scale(segment, hitFraction));
        if (hitEnemy) this.damageEnemy(hitEnemy, projectile.damage);
        if (hitPlayer) this.damagePlayer(projectile.damage, projectile.position);
        continue;
      }
      if (staticFraction <= 1) {
        projectile.position = add(start, scale(segment, Math.max(0, staticFraction)));
        continue;
      }

      projectile.position = end;
      projectile.ageSeconds = endAge;
      if (endAge < projectile.lifeSeconds - 1e-12) survivors.push(projectile);
    }
    this.projectiles = survivors;
    this.beamEffects = this.beamEffects.filter((b) => this.elapsedSeconds - b.createdAtSeconds <= 0.12);
    this.damageFlashes = this.damageFlashes.filter((f) => this.elapsedSeconds - f.atSeconds <= 1.2);
  }

  private updateObjectives(): void {
    const sector = sectorAt(this.stage, this.player.position);
    if (sector) {
      this.currentSectorId = sector;
      if (!this.visitedSectorIds.includes(sector)) this.visitedSectorIds.push(sector);
    }
    // Failure intentionally wins when destruction and escape overlap in one update.
    if (this.player.hp <= 0 || this.player.position.y < -80) {
      this.state = 'failed';
      return;
    }
    if (this.finalGateOpen && aabbOverlaps(this.player.position, PLAYER_HALF, this.stage.escapeZone)) {
      this.state = 'cleared';
    }
  }

  step(dt: number, control: ControlState): void {
    if (this.state !== 'playing') return;
    this.lastInputWidth = control.viewportWidth;
    this.lastInputHeight = control.viewportHeight;

    if (control.weaponSwitch) this.player.weapon = control.weaponSwitch;

    // Discrete EN expenditure order within one update: QB first, then weapon fire,
    // then continuous flight expenditure inside movement integration.
    this.updateLock(dt, control);
    this.updateFireControl(control);
    if (control.qPressed) {
      // The actual validity check and one-shot edge semantics live in updatePlayer;
      // calling it here only establishes QB-before-beam ordering for this tick.
      this.tryQuickBoost(control);
    }
    this.tryPlayerFire(control);
    this.updatePlayer(dt, { ...control, qPressed: false });
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateObjectives();
    this.elapsedSeconds += dt;
  }

  getSnapshot(): Record<string, unknown> {
    const mv = this.player.movement;
    const fc = this.fireControl;
    const copyVec = (a: Vec3): [number, number, number] => [a.x, a.y, a.z];
    return JSON.parse(JSON.stringify({
      version: 'AK2-1.2-candidate',
      seed: this.seed,
      state: this.state,
      elapsedSeconds: this.elapsedSeconds,
      loadout: { ...this.loadout },
      player: {
        position: copyVec(this.player.position),
        velocity: copyVec(this.player.velocity),
        grounded: this.player.grounded,
        hp: this.player.hp,
        en: this.player.en,
        weapon: this.player.weapon,
        ammo: { ...this.player.ammo },
        movement: {
          horizontalMode: mv.horizontalMode,
          verticalMode: mv.verticalMode,
          glideEnabled: mv.glideEnabled,
          desiredHorizontalDirection: [...mv.desiredHorizontalDirection],
          qbSuccessfulCount: mv.qbSuccessfulCount,
          qbLastStartedAtSeconds: mv.qbLastStartedAtSeconds,
          qbImpulseRemainingSeconds: mv.qbImpulseRemainingSeconds,
          qbCooldownRemainingSeconds: mv.qbLastStartedAtSeconds === null ? 0 : Math.max(0, PLAYER.qbCooldownSeconds - (this.elapsedSeconds - mv.qbLastStartedAtSeconds)),
          lastEnSpentAtSeconds: mv.lastEnSpentAtSeconds,
        },
      },
      effectiveStats: {
        maxEn: this.maxEn,
        regenPerSecond: this.regenPerSecond,
        lockSeconds: this.lockSeconds,
        horizontalSpeedMultiplier: this.horizontalSpeedMultiplier,
      },
      lock: { ...this.lock },
      fireControl: {
        status: fc.status,
        weapon: fc.weapon,
        targetId: fc.targetId,
        evaluatedAtSeconds: fc.evaluatedAtSeconds,
        muzzlePosition: finiteVecOrNull(fc.muzzlePosition),
        targetPosition: finiteVecOrNull(fc.targetPosition),
        targetVelocity: finiteVecOrNull(fc.targetVelocity),
        launchDirection: finiteVecOrNull(fc.launchDirection),
        predictedFlightSeconds: fc.predictedFlightSeconds,
        predictedInterceptPosition: finiteVecOrNull(fc.predictedInterceptPosition),
        aimPoint: finiteVecOrNull(fc.aimPoint),
        residualMeters: fc.residualMeters,
      },
      recentPlayerShots: this.recentPlayerShots,
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        isGateControl: e.isGateControl,
        sectorId: e.sectorId,
        position: copyVec(e.position),
        velocity: copyVec(e.velocity),
        hp: e.hp,
        alive: e.alive,
        alert: e.alert,
        hasLineOfSight: e.hasLineOfSight,
        shotsFired: e.shotsFired,
        lastShotAtSeconds: e.lastShotAtSeconds,
      })),
      objective: {
        controlsDestroyed: this.openBarrierIds.size,
        controlsRequired: 6,
        openBarrierIds: Array.from(this.openBarrierIds).sort(),
        gateOpen: this.finalGateOpen,
      },
      stage: {
        sectorCount: this.stage.sectors.length,
        currentSectorId: this.currentSectorId,
        visitedSectorIds: [...this.visitedSectorIds],
        totalEnemies: 45,
      },
    })) as Record<string, unknown>;
  }
}
