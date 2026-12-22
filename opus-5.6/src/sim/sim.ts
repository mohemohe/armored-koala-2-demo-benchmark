import {
  BARRIER_OPEN_SECONDS, DEFAULT_SEED, ENEMY, PLAYER, SHOT_HISTORY, SIM_DT, WEAPONS, effectiveStats, type EffectiveStats,
} from '../config/params';
import type {
  BarrierState, CameraState, EnemyState, FireControlView, Loadout, LockView, ObjectiveView, PlayerState, Projectile, SimEvent,
  SimView, SolutionStatus, StageDef, V3, Weapon,
} from '../core/types';
import { addScaled, clone, forwardFrom, fromTuple, Rng, scale, sub } from '../core/math';
import { CollisionWorld, segmentCapsule, type Solid } from './collision';
import { NavGraph } from './nav';
import { CameraRig } from './cameraRig';
import { createPlayer, PlayerController, updateGunPivot } from './playerController';
import { FireControl } from './fireControl';
import { Projectiles, type HitSink } from './projectiles';
import { EnemySystem, type TestTargetDef } from './enemyAi';
import type { TickInput } from './input';

const EPS = 1e-9;
const HH = PLAYER.height / 2;

/** 出撃をまたいで再利用する、ステージ由来の不変データと動的固体 */
export class StageRuntime {
  readonly world: CollisionWorld;
  readonly nav: NavGraph;
  readonly barrierSolids: Solid[];
  readonly turretSolids = new Map<string, Solid>();

  constructor(readonly stage: StageDef) {
    this.world = new CollisionWorld(stage.solids);
    const gates = [...stage.barriers, stage.finalGate];
    this.nav = new NavGraph(this.world, stage.sectors, gates);
    this.barrierSolids = gates.map((b) => this.world.add({ shape: 'box', min: b.min, max: b.max, sector: b.sector, look: 'barrier' }));
    for (const e of stage.enemies) {
      if (e.kind !== 'turret') continue;
      const r = ENEMY.turret.radius, [x, y, z] = e.pos;
      this.turretSolids.set(e.id, this.world.add(
        { shape: 'cyl', min: [x - r, y, z - r], max: [x + r, y + ENEMY.turret.height, z + r], sector: e.sector, look: 'turret' }, { moveOnly: true },
      ));
    }
  }

  /** 出撃ごとの初期化: 隔壁を閉じ、砲台の台座を戻す */
  reset(): void {
    const gates = [...this.stage.barriers, this.stage.finalGate];
    gates.forEach((b, i) => { this.setBarrier(i, 0, b.min[1], b.max[1], 0); this.nav.gateOpen[i] = false; });
    for (const s of this.turretSolids.values()) s.enabled = true;
  }

  setBarrier(i: number, openness: number, minY: number, maxY: number, lift: number): void {
    const s = this.barrierSolids[i];
    s.minY = minY + lift * openness; s.maxY = maxY + lift * openness;
    this.nav.gateOpen[i] = openness > 0.9;
  }
}

export interface ShotRecord {
  id: number; firedAt: number; weapon: Weapon; targetId: string | null; status: SolutionStatus;
  muzzle: V3; targetPos: V3 | null; targetVel: V3 | null; dir: V3; v0: V3 | null; accel: V3; flight: number | null; intercept: V3 | null;
}

export interface SimOptions {
  seed?: number;
  viewport?: { width: number; height: number };
  testTargets?: readonly TestTargetDef[];
}

/**
 * 出撃1回分のシミュレーション。描画・DOM・実時間に依存しない。
 * tick() は常に 1/120 秒進み、射撃・攻撃・ロック完了の時刻で内部をさらに分割する。
 */
export class Sim implements SimView {
  readonly stage: StageDef;
  readonly loadout: Loadout;
  readonly seed: number;
  readonly stats: EffectiveStats;
  readonly player: PlayerState;
  readonly enemies: EnemyState[];
  readonly projectiles: readonly Projectile[];
  readonly lock: LockView;
  readonly fireControl: FireControlView;
  readonly barriers: BarrierState[];
  readonly finalGate: BarrierState;
  readonly objective: ObjectiveView = { controlsDestroyed: 0, gateOpen: false, guideIndex: 0 };
  readonly recentShots: ShotRecord[] = [];
  readonly visitedSectors: string[] = [];
  outcome: 'cleared' | 'failed' | null = null;
  failReason: 'destroyed' | 'fell' | null = null;
  readonly tally = { shotsFired: 0, shotsHit: 0, damageTaken: 0 };

  private readonly events: SimEvent[] = [];
  private readonly rt: StageRuntime;
  private readonly world: CollisionWorld;
  private readonly controller: PlayerController;
  private readonly rig: CameraRig;
  private readonly fcs: FireControl;
  private readonly foes: EnemySystem;
  private readonly shots: Projectiles;
  private tickIndex = 0;
  private now = 0;
  private shotSeq = 0;
  private lastDeny = -Infinity;
  private readonly from = { x: 0, y: 0, z: 0 };

  constructor(rt: StageRuntime, loadout: Loadout, opts: SimOptions = {}) {
    this.rt = rt;
    this.stage = rt.stage;
    this.world = rt.world;
    this.loadout = { ...loadout };
    this.seed = (opts.seed ?? DEFAULT_SEED) >>> 0;
    this.stats = effectiveStats(loadout);
    rt.reset();
    const emit = (e: SimEvent): void => { this.events.push(e); };
    this.player = createPlayer(fromTuple(rt.stage.start.pos), rt.stage.start.yaw, this.stats);
    this.controller = new PlayerController(this.player, this.stats, this.world, emit);
    this.foes = new EnemySystem(rt.stage.enemies, opts.testTargets ?? [], rt.turretSolids, this.world, rt.nav, this.player, new Rng(this.seed), emit);
    this.enemies = this.foes.states;
    this.fcs = new FireControl(this.world, this.enemies, this.stats, emit);
    this.lock = this.fcs.lock;
    this.fireControl = this.fcs.view;
    if (opts.viewport) this.fcs.setViewport(opts.viewport.width, opts.viewport.height);
    const sink: HitSink = {
      damageEnemy: (e, d, t) => this.damageEnemy(e, d, t),
      damagePlayer: (d, from, t) => this.damagePlayer(d, from, t),
    };
    this.shots = new Projectiles(this.world, this.enemies, this.foes.from, this.player, sink, emit);
    this.projectiles = this.shots.list;
    this.barriers = rt.stage.barriers.map((b) => ({ id: b.id, name: b.name, controlId: b.controlId, open: false, openness: 0, openedAt: null }));
    const g = rt.stage.finalGate;
    this.finalGate = { id: g.id, name: g.name, controlId: null, open: false, openness: 0, openedAt: null };
    this.rig = new CameraRig(this.world);
    this.rig.reset(this.player);
    this.fcs.aim(this.player, this.freeAim(), 0);
    this.updateSector(0);
    this.events.length = 0;
  }

  get time(): number { return this.now; }
  get camera(): CameraState { return this.rig.state; }
  get distance(): number { return this.controller.distance; }
  setViewport(width: number, height: number): void { this.fcs.setViewport(width, height); }
  /** 溜まった出来事を取り出す（描画・音・HUD用。進行には影響しない） */
  drainEvents(): SimEvent[] { return this.events.splice(0, this.events.length); }

  // ───────── 更新 ─────────

  tick(inp: TickInput): void {
    if (this.outcome) return;
    const p = this.player, t0 = this.tickIndex * SIM_DT, t1 = (this.tickIndex + 1) * SIM_DT;
    this.now = t0;
    p.prev.x = p.pos.x; p.prev.y = p.pos.y; p.prev.z = p.pos.z;
    const cam = this.rig.state;
    cam.prev.x = cam.pos.x; cam.prev.y = cam.pos.y; cam.prev.z = cam.pos.z;
    this.foes.beginTick();
    this.shots.beginTick();

    // 入力（QBの費用 → 射撃の費用 → 飛行の連続消費 の順に判定される）
    if (inp.weapon && inp.weapon !== p.weapon) { p.weapon = inp.weapon; this.emit({ type: 'weaponSwitch', weapon: p.weapon, t: t0 }); }
    this.controller.applyInput(inp, t0);
    p.triggerHeld = inp.fireHeld || inp.firePressed;
    this.observe(t0, 0);
    this.triggerWeapon(t0, inp.firePressed);

    let t = t0;
    for (let guard = 0; guard < 256 && t1 - t > EPS && !this.outcome; guard++) {
      let next = t1;
      if (p.triggerHeld) { const f = p.nextFire[p.weapon]; if (f > t + EPS && f < next) next = f; }
      const lockAt = t + this.fcs.remaining;
      if (lockAt > t + EPS && lockAt < next) next = lockAt;
      const foe = this.foes.nextEvent();
      if (foe < next) next = Math.max(foe, t);
      const h = next - t;
      if (h > EPS) { this.advance(t, h); t = next; } else if (foe > t + EPS) t = next;
      this.now = t;
      if (this.defeated(t)) return;
      this.foes.fire(t, this.shots);
      if (t1 - t > EPS) this.triggerWeapon(t, false);
    }
    this.now = t1;
    if (this.outcome || this.defeated(t1) || this.escaped(t1)) return;
    this.tickIndex++;
    this.foes.sense(t1);
    this.foes.updateTelegraph(t1);
    this.updateSector(t1);
    this.updateGuide();
  }

  /** 世界全体を時刻 t から h 秒進める */
  private advance(t: number, h: number): void {
    const p = this.player;
    this.from.x = p.pos.x; this.from.y = p.pos.y; this.from.z = p.pos.z;
    this.controller.advance(t, h);
    this.foes.advance(t, h);
    this.shots.advance(t, h, this.from);
    this.moveBarriers(h);
    this.observe(t + h, h);
  }

  /** 位置更新後に、カメラ・ロック・射撃解を同一時刻の値へ揃える */
  private observe(t: number, h: number): void {
    updateGunPivot(this.player);
    this.rig.update(this.player, h);
    this.fcs.evaluate(this.player, this.rig.state, t, h);
    this.fcs.aim(this.player, this.freeAim(), t);
  }

  /** 中央照準線が最初に当たる点（自由射撃の照準点） */
  private freeAim(): V3 {
    const o = this.rig.pivot, d = forwardFrom(this.player.yaw, this.player.pitch), max = 400;
    let best = max;
    const w = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max);
    if (w) best = w.t;
    const e = this.rayEnemy(o, d, best);
    if (e) best = e.t;
    // 至近の壁では照準線がほぼ横を向くため、最低4m先を狙う
    return addScaled(o, d, Math.max(4, best));
  }

  private rayEnemy(o: V3, d: V3, max: number): { e: EnemyState; t: number } | null {
    let best = max, hit: EnemyState | null = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const k = segmentCapsule(o.x - e.pos.x, o.y - e.pos.y, o.z - e.pos.z, d.x * max, d.y * max, d.z * max, e.radius, e.halfHeight);
      if (k >= 0 && k * max < best) { best = k * max; hit = e; }
    }
    return hit ? { e: hit, t: best } : null;
  }

  // ───────── 自機の射撃 ─────────

  private deny(reason: 'no_lock' | 'no_en' | 'no_ammo', t: number, pressed: boolean): void {
    if (!pressed && t - this.lastDeny < 0.6) return;
    this.lastDeny = t;
    this.emit({ type: 'deny', reason, t });
  }

  /** 引き金が引かれ発射可能時刻に達していれば、現在時刻の状態だけで発射する */
  private triggerWeapon(t: number, pressed: boolean): void {
    const p = this.player, w = p.weapon;
    if (!p.triggerHeld || p.nextFire[w] > t + EPS) return;
    const target = this.fcs.lockedTarget;
    if (w === 'missile') {
      if (p.ammo.missile <= 0) return this.deny('no_ammo', t, pressed);
      if (!target) return this.deny('no_lock', t, pressed);
    } else if (w === 'machinegun') {
      if (p.ammo.machinegun <= 0) return this.deny('no_ammo', t, pressed);
    } else if (p.en < WEAPONS.beam.enCost - EPS) return this.deny('no_en', t, pressed);

    const sol = this.fcs.aim(p, this.freeAim(), t);
    const muzzle = clone(p.muzzle), dir = clone(p.gunDir);
    p.nextFire[w] = t + WEAPONS[w].interval;
    this.tally.shotsFired++;
    if (w === 'beam') { p.en = Math.max(0, p.en - WEAPONS.beam.enCost); p.lastEnSpent = t; } else p.ammo[w]--;

    this.recentShots.push({
      id: ++this.shotSeq, firedAt: t, weapon: w, targetId: target ? target.id : null, status: sol ? sol.status : 'inactive',
      muzzle, targetPos: target ? clone(target.pos) : null, targetVel: target ? clone(target.vel) : null, dir,
      v0: w === 'beam' ? null : scale(dir, WEAPONS[w].speed), accel: { x: 0, y: w === 'machinegun' ? -WEAPONS.machinegun.gravity : 0, z: 0 },
      flight: sol ? sol.t : null, intercept: sol?.intercept ? clone(sol.intercept) : null,
    });
    if (this.recentShots.length > SHOT_HISTORY) this.recentShots.shift();

    if (w === 'beam') { this.fireBeam(muzzle, dir, t); return; }
    this.emit({ type: 'shot', weapon: w, pos: clone(muzzle), dir: clone(dir), t });
    // 銃身区間（回転軸→銃口）に壁や敵があれば、そこで命中・停止する
    const barrel = this.traceBarrel(muzzle);
    if (barrel) { this.resolveHit(barrel, w, t); return; }
    this.shots.spawn(w, muzzle, dir, target, t);
  }

  private traceBarrel(muzzle: V3): { pos: V3; normal: V3; enemy: EnemyState | null } | null {
    const p = this.player, d = sub(muzzle, p.gunPivot);
    return this.trace(p.gunPivot, d);
  }

  /** 始点から変位 d までの最初の衝突（ステージと敵） */
  private trace(o: V3, d: V3): { pos: V3; normal: V3; enemy: EnemyState | null } | null {
    const wall = this.world.segment(o, { x: o.x + d.x, y: o.y + d.y, z: o.z + d.z });
    let best = wall ? wall.t : 1;
    let enemy: EnemyState | null = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const k = segmentCapsule(o.x - e.pos.x, o.y - e.pos.y, o.z - e.pos.z, d.x, d.y, d.z, e.radius, e.halfHeight);
      if (k >= 0 && (k < best || (k === best && !wall))) { best = k; enemy = e; }
    }
    if (!enemy && !wall) return null;
    const pos = addScaled(o, d, best), l = Math.hypot(d.x, d.y, d.z) || 1;
    const normal = enemy || !wall ? { x: -d.x / l, y: -d.y / l, z: -d.z / l } : { x: wall.nx, y: wall.ny, z: wall.nz };
    return { pos, normal, enemy };
  }

  private fireBeam(muzzle: V3, dir: V3, t: number): void {
    const hit = this.traceBarrel(muzzle) ?? this.trace(muzzle, scale(dir, WEAPONS.beam.range));
    this.emit({
      type: 'beam', from: clone(muzzle), to: hit ? clone(hit.pos) : addScaled(muzzle, dir, WEAPONS.beam.range),
      hit: !hit ? 'none' : hit.enemy ? 'enemy' : 'stage', t,
    });
    if (hit) this.resolveHit(hit, 'beam', t);
  }

  private resolveHit(h: { pos: V3; normal: V3; enemy: EnemyState | null }, source: Weapon, t: number): void {
    this.emit({ type: 'impact', pos: h.pos, normal: h.normal, target: h.enemy ? 'enemy' : 'stage', source, enemyId: h.enemy?.id, t });
    if (h.enemy) this.damageEnemy(h.enemy, WEAPONS[source].damage, t);
  }

  // ───────── 被害と進行 ─────────

  private damageEnemy(e: EnemyState, damage: number, t: number): void {
    if (!e.alive) return;
    this.tally.shotsHit++;
    e.hp -= damage;
    if (e.hp > 0) return;
    this.foes.destroy(e, t);
    this.emit({ type: 'enemyDestroyed', enemyId: e.id, kind: e.kind, isControl: e.isControl, pos: clone(e.pos), t });
    if (!e.isControl) return;
    this.objective.controlsDestroyed++;
    const b = this.barriers.find((x) => x.id === e.barrierId);
    if (b && !b.open) { b.open = true; b.openedAt = t; this.emit({ type: 'barrierOpen', barrierId: b.id, name: b.name, t }); }
    if (this.objective.controlsDestroyed >= this.barriers.length && !this.finalGate.open) {
      this.finalGate.open = true; this.finalGate.openedAt = t; this.objective.gateOpen = true;
      this.emit({ type: 'gateOpen', t });
    }
  }

  private damagePlayer(damage: number, incoming: V3, t: number): void {
    const p = this.player;
    p.hp = Math.max(0, p.hp - damage);
    this.tally.damageTaken += damage;
    const l = Math.hypot(incoming.x, incoming.z) || 1;
    this.emit({ type: 'playerHit', damage, from: { x: incoming.x / l, y: 0, z: incoming.z / l }, t });
  }

  private moveBarriers(h: number): void {
    const n = this.barriers.length;
    for (let i = 0; i <= n; i++) {
      const b = i < n ? this.barriers[i] : this.finalGate;
      if (!b.open || b.openness >= 1) continue;
      const d = i < n ? this.stage.barriers[i] : this.stage.finalGate;
      b.openness = Math.min(1, b.openness + h / BARRIER_OPEN_SECONDS);
      this.rt.setBarrier(i, b.openness, d.min[1], d.max[1], d.lift);
    }
  }

  private defeated(t: number): boolean {
    const p = this.player;
    if (p.hp <= 0) { this.finish('failed', 'destroyed', t); return true; }
    if (p.pos.y - HH < PLAYER.killY) { this.finish('failed', 'fell', t); return true; }
    return false;
  }

  /** 脱出の判定は更新の終わりに一度だけ行い、同じ更新内で撃破された場合は失敗を優先する */
  private escaped(t: number): boolean {
    const p = this.player.pos, z = this.stage.exitZone;
    if (!this.objective.gateOpen || p.x < z.min[0] || p.x > z.max[0] || p.y < z.min[1] || p.y > z.max[1] || p.z < z.min[2] || p.z > z.max[2]) return false;
    this.finish('cleared', null, t);
    return true;
  }

  private finish(outcome: 'cleared' | 'failed', reason: 'destroyed' | 'fell' | null, t: number): void {
    this.outcome = outcome; this.failReason = reason;
    this.now = t;
    this.emit(outcome === 'cleared' ? { type: 'cleared', t } : { type: 'failed', reason: reason!, t });
  }

  private updateSector(t: number): void {
    const p = this.player, s = this.stage.sectors;
    let id: string | null = null;
    for (const d of s) {
      if (d.bounds.some((b) => p.pos.x >= b.min[0] && p.pos.x <= b.max[0] && p.pos.y >= b.min[1] && p.pos.y <= b.max[1] && p.pos.z >= b.min[2] && p.pos.z <= b.max[2])) { id = d.id; break; }
    }
    if (!id || id === p.sectorId) return;
    p.sectorId = id;
    if (!this.visitedSectors.includes(id)) this.visitedSectors.push(id);
    this.emit({ type: 'sector', sectorId: id, t });
  }

  /** 次の目標表示。制御砲台の節点は破壊で、その他は到達（または先の節点への到達）で進む */
  private updateGuide(): void {
    const g = this.stage.guide, o = this.objective, p = this.player.pos;
    const done = (id: string | undefined): boolean => { const e = this.enemies.find((x) => x.id === id); return !!e && !e.alive; };
    while (o.guideIndex < g.length - 1 && g[o.guideIndex].kind === 'control' && done(g[o.guideIndex].controlId)) o.guideIndex++;
    for (let i = o.guideIndex; i < g.length - 1; i++) {
      const n = g[i];
      if (n.kind === 'control') { if (done(n.controlId)) continue; break; }
      if (Math.hypot(p.x - n.pos[0], p.z - n.pos[2]) < 9 && Math.abs(p.y - HH - n.pos[1]) < 5) o.guideIndex = i + 1;
    }
  }

  private emit(e: SimEvent): void { this.events.push(e); }
}
