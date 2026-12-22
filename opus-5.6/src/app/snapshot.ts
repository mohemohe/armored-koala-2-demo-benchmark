import { QB, VERSION } from '../config/params';
import type { GameState, V3, Vec3Tuple } from '../core/types';
import type { Sim } from '../sim/sim';

const vec = (a: V3): Vec3Tuple => [a.x, a.y, a.z];
const opt = (a: V3 | null): Vec3Tuple | null => (a ? vec(a) : null);

/** 仕様 §10 の読み取り専用スナップショット。シミュレーションの実値を複製して返す。 */
export function createSnapshot(sim: Sim, state: GameState) {
  const p = sim.player, s = sim.stats, f = sim.fireControl, l = sim.lock;
  const since = p.qbLastStart === null ? Infinity : sim.time - p.qbLastStart;
  return {
    version: VERSION,
    seed: sim.seed,
    state,
    elapsedSeconds: sim.time,
    loadout: { ...sim.loadout },
    player: {
      position: vec(p.pos),
      velocity: vec(p.vel),
      grounded: p.grounded,
      hp: p.hp,
      en: p.en,
      weapon: p.weapon,
      ammo: { machinegun: p.ammo.machinegun, missile: p.ammo.missile },
      movement: {
        horizontalMode: p.horizontalMode,
        verticalMode: p.verticalMode,
        glideEnabled: p.glideEnabled,
        desiredHorizontalDirection: [p.desiredDir.x, p.desiredDir.z] as [number, number],
        qbSuccessfulCount: p.qbCount,
        qbLastStartedAtSeconds: p.qbLastStart,
        qbImpulseRemainingSeconds: p.qbImpulseRemaining,
        qbCooldownRemainingSeconds: Math.max(0, QB.cooldownSeconds - since),
        lastEnSpentAtSeconds: p.lastEnSpent,
      },
    },
    effectiveStats: {
      maxEn: s.maxEn, regenPerSecond: s.regenPerSecond, lockSeconds: s.lockSeconds, horizontalSpeedMultiplier: s.horizontalSpeedMultiplier,
    },
    lock: { state: l.state, targetId: l.targetId, progress: l.progress, radiusCssPx: l.radiusCssPx },
    fireControl: {
      status: f.status,
      weapon: f.weapon,
      targetId: f.targetId,
      evaluatedAtSeconds: f.evaluatedAt,
      muzzlePosition: opt(f.muzzle),
      targetPosition: opt(f.targetPos),
      targetVelocity: opt(f.targetVel),
      launchDirection: opt(f.dir),
      predictedFlightSeconds: f.flightSeconds,
      predictedInterceptPosition: opt(f.intercept),
      aimPoint: opt(f.aimPoint),
      residualMeters: f.residual,
    },
    recentPlayerShots: sim.recentShots.map((r) => ({
      id: r.id,
      firedAtSeconds: r.firedAt,
      weapon: r.weapon,
      targetId: r.targetId,
      solutionStatus: r.status,
      muzzlePosition: vec(r.muzzle),
      targetPositionAtFire: opt(r.targetPos),
      targetVelocityAtFire: opt(r.targetVel),
      launchDirection: vec(r.dir),
      initialVelocity: opt(r.v0),
      accelerationAtFire: vec(r.accel),
      predictedFlightSeconds: r.flight,
      predictedInterceptPosition: opt(r.intercept),
    })),
    enemies: sim.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      isGateControl: e.isControl,
      sectorId: e.sectorId,
      position: vec(e.pos),
      velocity: vec(e.vel),
      hp: e.hp,
      alive: e.alive,
      alert: e.alert,
      hasLineOfSight: e.los,
      shotsFired: e.shotsFired,
      lastShotAtSeconds: e.lastShotAt,
    })),
    objective: {
      controlsDestroyed: sim.objective.controlsDestroyed,
      controlsRequired: 6 as const,
      openBarrierIds: sim.barriers.filter((b) => b.open).map((b) => b.id),
      gateOpen: sim.objective.gateOpen,
    },
    stage: {
      sectorCount: sim.stage.sectors.length,
      currentSectorId: p.sectorId,
      visitedSectorIds: [...sim.visitedSectors],
      totalEnemies: 45 as const,
    },
  };
}
export type Snapshot = ReturnType<typeof createSnapshot>;
