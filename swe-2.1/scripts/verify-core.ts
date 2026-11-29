import { Game } from '../src/core/game';
import { createOpenTestStage } from '../src/stage/testStage';
import { createStage, staticCollisionBoxes } from '../src/stage/stage';
import { neutralControl, ControlState, Loadout } from '../src/core/types';
import { len, sub, v3, Vec3 } from '../src/core/math';
import { raycastBoxes, aabbOverlaps } from '../src/core/physics';

const STEP = 1 / 120;
const loadout: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'biped' };

interface CheckResult { name: string; pass: boolean; detail: string }
const results: CheckResult[] = [];
function record(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: ${detail}`);
}
function step(game: Game, control: ControlState, seconds: number, mutateFirst?: (steps: number) => void): void {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    if (mutateFirst) mutateFirst(i);
    game.step(STEP, control);
  }
}
function horizontalDistance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function verifyQb(): void {
  for (const legs of ['biped', 'quadruped'] as const) {
    const game = new Game(20260908);
    game.resetSortie({ fcs: 'medium', generator: 'balanced', legs }, true);
    game.player.position.z = 15;
    game.player.previousPosition.z = 15;
    const control = neutralControl();
    control.yaw = Math.PI / 2;
    control.qPressed = true;
    const start = { ...game.player.position };
    for (let i = 0; i < 90; i++) {
      game.step(STEP, control);
      control.qPressed = false;
    }
    const got = horizontalDistance(game.player.position, start);
    const expected = legs === 'biped' ? 42.6 : 34.08;
    record(`QB distance ${legs}`, Math.abs(got - expected) < 0.03, `${got.toFixed(3)}m / expected ${expected}m, EN=${game.player.en.toFixed(3)}, mode=${game.player.movement.horizontalMode}`);
  }

  const hold = new Game(20260908);
  hold.resetSortie(loadout, true);
  hold.player.position.z = 15;
  hold.player.previousPosition.z = 15;
  const c = neutralControl();
  c.yaw = Math.PI / 2;
  c.qPressed = true;
  // Keep Q physically held for five seconds.  Browser repeat is not an edge, so only the first step carries qPressed.
  for (let i = 0; i < 600; i++) {
    hold.step(STEP, c);
    c.qPressed = false;
  }
  record('QB single edge while held', hold.player.movement.qbSuccessfulCount === 1, `count=${hold.player.movement.qbSuccessfulCount}, EN spent net is visible in EN=${hold.player.en.toFixed(2)} after recovery`);

  for (const en of [35, 36]) {
    const g = new Game(20260908);
    g.resetSortie(loadout, true);
    g.player.en = en;
    const cc = neutralControl();
    cc.qPressed = true;
    g.step(STEP, cc);
    record(`QB EN boundary ${en}`, g.player.movement.qbSuccessfulCount === (en >= 36 ? 1 : 0), `count=${g.player.movement.qbSuccessfulCount}, EN=${g.player.en}`);
  }
}

interface ACase { id: string; r: Vec3; v: Vec3 }
const machinegunCases: ACase[] = [
  { id: 'A01', r: v3(0, 0, 20), v: v3(0, 0, 0) },
  { id: 'A02', r: v3(0, 0, 60), v: v3(0, 0, 0) },
  { id: 'A03', r: v3(0, 0, 100), v: v3(0, 0, 0) },
  { id: 'A04', r: v3(0, 0, 120), v: v3(0, 0, 0) },
  { id: 'A05', r: v3(0, 0, 100), v: v3(8, 0, 0) },
  { id: 'A06', r: v3(0, 0, 100), v: v3(-8, 0, 0) },
  { id: 'A07', r: v3(0, 0, 100), v: v3(0, 0, 8) },
  { id: 'A08', r: v3(0, 0, 100), v: v3(0, 0, -8) },
  { id: 'A09', r: v3(0, 16, 100), v: v3(6, 0, 0) },
  { id: 'A10', r: v3(0, -16, 100), v: v3(-6, 0, 0) },
  { id: 'A11', r: v3(0, 0, 100), v: v3(6, 3, 0) },
  { id: 'A12', r: v3(0, 0, 100), v: v3(6, -3, 0) },
  { id: 'A13', r: v3(0, 0, 120), v: v3(6, 3, 4) },
];

function aimPitchFor(game: Game, control: ControlState, target: Vec3): number {
  let pitch = control.pitch;
  for (let i = 0; i < 3; i++) {
    const pose = game.computeCameraPose(control.yaw, pitch);
    const flat = Math.hypot(target.x - pose.position.x, target.z - pose.position.z);
    pitch = Math.atan2(target.y - pose.position.y, flat);
  }
  return pitch;
}

function prepareBallisticsGame(testCase: ACase, weapon: 'machinegun' | 'beam' | 'missile'): { game: Game; control: ControlState; target: any } {
  const game = new Game(20260908, createOpenTestStage());
  game.resetSortie(loadout, true);
  game.player.weapon = weapon;
  const target = game.enemies[0] as any;
  target.hitRadiusOverride = 0.5;
  target.velocity = v3();
  Object.assign(target.position, { x: 0, y: 20, z: Math.max(20, testCase.r.z) });
  Object.assign(target.previousPosition, target.position);
  const control = neutralControl();
  control.yaw = 0;
  control.pitch = aimPitchFor(game, control, target.position);
  step(game, control, 1.05);
  return { game, control, target };
}

function resetTargetForShot(game: Game, target: any, testCase: ACase): void {
  const muzzle = game.fireControl.muzzlePosition ?? game.getMuzzlePosition(0);
  target.position.x = muzzle.x + testCase.r.x;
  target.position.y = muzzle.y + testCase.r.y;
  target.position.z = muzzle.z + testCase.r.z;
  target.previousPosition = { ...target.position };
  target.velocity = { ...testCase.v };
  target.hp = 240;
  target.alive = true;
  game.projectiles.length = 0;
  game.player.hp = 1000;
  game.player.en = game.maxEn;
  (game as any).nextFireAt[game.player.weapon] = game.elapsedSeconds;
}


function reacquireForCase(game: Game, control: ControlState, target: any, testCase: ACase): void {
  // Every trial enters the normal FCS acquisition path.  The target is stationary while
  // the lock is formed; the prescribed constant velocity is applied only at the firing
  // instant, after which it is never corrected by the test harness.
  target.velocity = v3();
  resetTargetForShot(game, target, { ...testCase, v: v3() });
  control.pitch = aimPitchFor(game, control, target.position);
  step(game, control, 0.88);
  if (game.lock.state !== 'locked') throw new Error(`failed to lock for ${testCase.id}: ${game.lock.state}`);
}

function runMachinegunCase(testCase: ACase): void {
  const { game, control, target } = prepareBallisticsGame(testCase, 'machinegun');
  let hits = 0;
  let maxResidual = 0;
  let shots = 0;
  for (let trial = 0; trial < 20; trial++) {
    reacquireForCase(game, control, target, testCase);
    resetTargetForShot(game, target, testCase);
    control.fireHeld = true;
    game.step(STEP, control);
    control.fireHeld = false;
    const shot = game.recentPlayerShots.at(-1);
    if (shot && shot.weapon === 'machinegun') shots++;
    maxResidual = Math.max(maxResidual, game.fireControl.residualMeters ?? 0);
    step(game, control, 2.15);
    if (target.hp < 240) hits++;
  }
  record(`machinegun FCS ${testCase.id}`, hits === 20 && shots === 20 && maxResidual <= 0.01, `${hits}/20 hits, residual≤${maxResidual.toExponential(2)}, shots=${shots}`);
}

function runBeamCase(testCase: ACase): void {
  const { game, control, target } = prepareBallisticsGame(testCase, 'beam');
  let hits = 0;
  for (let trial = 0; trial < 20; trial++) {
    reacquireForCase(game, control, target, testCase);
    resetTargetForShot(game, target, testCase);
    control.fireHeld = true;
    game.step(STEP, control);
    control.fireHeld = false;
    if (target.hp < 240) hits++;
    step(game, control, 0.27);
  }
  record(`beam FCS ${testCase.id}`, hits === 20, `${hits}/20 hits`);
}

function runMissileCase(testCase: ACase): void {
  const { game, control, target } = prepareBallisticsGame(testCase, 'missile');
  let hits = 0;
  for (let trial = 0; trial < 20; trial++) {
    reacquireForCase(game, control, target, testCase);
    resetTargetForShot(game, target, testCase);
    game.player.ammo.missile = 12;
    control.fireHeld = true;
    game.step(STEP, control);
    control.fireHeld = false;
    step(game, control, 4.05);
    if (target.hp < 240) hits++;
  }
  record(`missile FCS ${testCase.id}`, hits === 20, `${hits}/20 hits`);
}


function verifyMovingShots(mode: 'glide' | 'flying' | 'quickboost'): void {
  let hits = 0;
  let shots = 0;
  for (let trial = 0; trial < 20; trial++) {
    const stage = createOpenTestStage();
    const platform = stage.boxes.find((b) => b.id === 'test-firing-platform')!;
    platform.min.x = -65; platform.max.x = 65; platform.min.z = -12; platform.max.z = 135;
    const game = new Game(20260908 + trial, stage);
    game.resetSortie(loadout, true);
    game.player.weapon = 'machinegun';
    const target = game.enemies[0] as any;
    target.hitRadiusOverride = 0.5;
    target.velocity = v3();
    Object.assign(target.position, { x: 0, y: 20, z: 100 });
    Object.assign(target.previousPosition, target.position);
    const control = neutralControl();
    control.yaw = 0;
    control.pitch = aimPitchFor(game, control, target.position);
    step(game, control, 0.88);

    if (mode === 'glide') {
      control.shiftPressed = true;
      game.step(STEP, control);
      control.shiftPressed = false;
      control.forward = true;
      step(game, control, 0.36);
    } else if (mode === 'flying') {
      control.spacePressed = true;
      control.spaceHeld = true;
      game.step(STEP, control);
      control.spacePressed = false;
      step(game, control, 0.34);
    } else {
      control.qPressed = true;
      game.step(STEP, control);
      control.qPressed = false;
      step(game, control, 0.055);
    }

    const muzzle = game.getMuzzlePosition(control.yaw);
    target.position.x = muzzle.x;
    target.position.y = muzzle.y;
    target.position.z = muzzle.z + 100;
    target.previousPosition = { ...target.position };
    target.velocity = { x: 8, y: 0, z: 0 };
    target.hp = 240;
    target.alive = true;
    game.projectiles.length = 0;
    (game as any).nextFireAt.machinegun = game.elapsedSeconds;
    control.fireHeld = true;
    game.step(STEP, control);
    control.fireHeld = false;
    if (game.recentPlayerShots.length) shots++;
    step(game, control, 2.05);
    if (target.hp < 240) hits++;
  }
  record(`machinegun while ${mode}`, hits === 20 && shots === 20, `${hits}/20 hits, shots=${shots}`);
}

function verifyExposure(): void {
  const game = new Game(20260908, createOpenTestStage());
  game.resetSortie(loadout, true);
  // Use the test range with two mobile guards and one fixed turret, all 35-50 m away.
  const base = game.enemies[0];
  const mk = (id: string, kind: 'guard' | 'turret', x: number, z: number) => {
    const clone = JSON.parse(JSON.stringify(base));
    clone.id = id;
    clone.kind = kind;
    clone.maxHp = kind === 'guard' ? 120 : 240;
    clone.hp = clone.maxHp;
    clone.position = v3(x, kind === 'guard' ? 1.18 : 1.35, z);
    clone.previousPosition = { ...clone.position };
    clone.spawnPosition = { ...clone.position };
    clone.velocity = v3();
    return clone;
  };
  game.enemies.length = 0;
  game.enemies.push(mk('exposure-guard-a', 'guard', 35, 8), mk('exposure-guard-b', 'guard', -35, -8), mk('exposure-turret', 'turret', 0, 44));
  (game as any).enemyById = new Map(game.enemies.map((e) => [e.id, e]));
  game.player.position = v3(0, 1.325, -0.62);
  game.player.previousPosition = { ...game.player.position };
  const control = neutralControl();
  step(game, control, 15);
  record('enemy exposure lethality', game.player.hp <= 0, `HP after 15s=${game.player.hp}, shots=${game.enemies.map((e) => `${e.id}:${e.shotsFired}`).join(',')}`);
}

function verifyStageFacts(): void {
  const stage = createStage();
  let route = 0;
  for (let i = 1; i < stage.routeWaypoints.length; i++) route += len(sub(stage.routeWaypoints[i], stage.routeWaypoints[i - 1]));
  const guards = stage.enemySpawns.filter((e) => e.kind === 'guard').length;
  const turrets = stage.enemySpawns.filter((e) => e.kind === 'turret').length;
  record('stage inventory', stage.sectors.length >= 15 && route >= 1500 && guards === 30 && turrets === 15, `${stage.sectors.length} sectors, documented route ${route.toFixed(1)}m, ${guards} guards + ${turrets} turrets`);

  const closed = new Set(stage.barriers.map((b) => b.id));
  // The documented route is a post-control-destruction route: cleared bulkheads and the
  // final gate are open, while every ordinary wall, machine, platform, and divider remains solid.
  const solids = staticCollisionBoxes(stage, closed, true);
  const blocked: string[] = [];
  for (let i = 1; i < stage.routeWaypoints.length; i++) {
    const a0 = stage.routeWaypoints[i - 1];
    const b0 = stage.routeWaypoints[i];
    const a = v3(a0.x, a0.y + 1.325, a0.z);
    const b = v3(b0.x, b0.y + 1.325, b0.z);
    const d = sub(b, a);
    const hit = raycastBoxes(a, d, len(d), solids);
    if (hit) blocked.push(`${i}:${hit.box.id}`);
  }
  record('documented route centerline', blocked.length === 0, blocked.length ? blocked.join(',') : 'no static/gate intersections');

  const capsuleHalf = v3(0.63, 1.30, 0.63);
  const capsuleHits: string[] = [];
  for (let i = 1; i < stage.routeWaypoints.length; i++) {
    const a0 = stage.routeWaypoints[i - 1];
    const b0 = stage.routeWaypoints[i];
    const segmentLength = len(sub(b0, a0));
    const samples = Math.max(1, Math.ceil(segmentLength / 0.15));
    let hitId: string | null = null;
    for (let j = 0; j <= samples && !hitId; j++) {
      const t = j / samples;
      const p = v3(a0.x + (b0.x - a0.x) * t, a0.y + (b0.y - a0.y) * t + 1.325, a0.z + (b0.z - a0.z) * t);
      for (const box of solids) {
        if (box.kind === 'floor' || box.kind === 'platform') continue;
        if (aabbOverlaps(p, capsuleHalf, box)) {
          hitId = box.id;
          break;
        }
      }
    }
    if (hitId) capsuleHits.push(`${i}:${hitId}`);
  }
  record('documented route capsule clearance', capsuleHits.length === 0, capsuleHits.length ? capsuleHits.join(',') : '0 overlaps at 0.15m samples');

  const overlaps: string[] = [];
  for (const spawn of stage.enemySpawns) {
    const half = spawn.kind === 'guard' ? v3(0.72, 1.17, 0.72) : v3(1.0, 1.34, 1.0);
    for (const box of solids) {
      if (box.kind === 'floor' || box.kind === 'platform') continue;
      if (aabbOverlaps(spawn.position, half, box)) overlaps.push(`${spawn.id}:${box.id}`);
    }
  }
  record('enemy spawn collision clearance', overlaps.length === 0, overlaps.length ? overlaps.slice(0, 8).join(',') : '0 overlaps');
}

console.log('--- AK2 core verification ---');
verifyQb();
for (const c of machinegunCases) runMachinegunCase(c);
for (const c of machinegunCases) runBeamCase(c);
for (const c of machinegunCases.filter((x) => ['A05', 'A06', 'A07'].includes(x.id))) runMissileCase(c);
for (const mode of ['glide', 'flying', 'quickboost'] as const) verifyMovingShots(mode);
verifyExposure();
verifyStageFacts();
const failed = results.filter((r) => !r.pass);
console.log(`summary: ${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
