import { ENEMY, PLAYER } from '../config/params';
import type { EnemyKind, EnemySpawnDef, EnemyState, PlayerState, SimEvent, V3 } from '../core/types';
import { addScaled, angleDelta, clamp, clone, cross, DEG, normalize, pitchOf, Rng, sub, v3, yawOf } from '../core/math';
import type { CollisionWorld, Solid } from './collision';
import type { NavGraph } from './nav';
import type { Motion, Projectiles } from './projectiles';
import { solveIntercept } from './ballistics';

/** 等速移動する試験標的（AI・攻撃なし）。命中・ロック・補正は本編の敵と同じ処理を通る。 */
export interface TestTargetDef { id: string; pos: V3; vel: V3; radius: number; halfHeight?: number; hp?: number }

type Order = 'idle' | 'engage' | 'hunt' | 'return';

interface Brain {
  e: EnemyState;
  spec: typeof ENEMY.guard | typeof ENEMY.turret;
  scripted: V3 | null;
  solid: Solid | null;
  home: V3;
  /** 次のバースト開始予定時刻（初回の射線確保までは null） */
  nextBurst: number | null;
  /** 進行中のバースト */
  burstStart: number;
  burstLeft: number;
  /** 最後に確認または受信した位置とその時刻 */
  lastKnown: V3 | null;
  lastInfoAt: number;
  sharedAt: number;
  lostAt: number;
  order: Order;
  path: number[];
  repathAt: number;
  waitUntil: number;
  strafe: 1 | -1;
  strafeUntil: number;
  /** 目標水平速度 */
  want: { x: number; z: number };
  mv: { x: number; z: number };
  /** 立っている床の高さ。当たり判定の高さ（e.pos.y）は段差でこれに滑らかに追いつく */
  floor: number;
  /** 停滞の監視: 前回の確認時の道のりと時刻、迂回を終える時刻と方向 */
  probe: { travel: number; t: number };
  /** 実際に動いた道のりの累計 */
  travel: number;
  /** 形状との重なりを押し出しきれていない */
  wedged: boolean;
  detourUntil: number;
  detour: { x: number; z: number };
}

const GUARD = ENEMY.guard;
const EYE = GUARD.muzzleUp;
const EPS = 1e-9;

export class EnemySystem {
  readonly states: EnemyState[] = [];
  /** 現在の部分刻みの始点（弾との相対衝突に使用） */
  readonly from: Motion[] = [];
  private readonly brains: Brain[] = [];
  private tickCount = 0;
  private node = v3();

  constructor(
    spawns: readonly EnemySpawnDef[], targets: readonly TestTargetDef[], solids: ReadonlyMap<string, Solid>,
    private readonly world: CollisionWorld, private readonly nav: NavGraph,
    private readonly player: PlayerState, private readonly rng: Rng, private readonly emit: (e: SimEvent) => void,
  ) {
    for (const s of spawns) {
      const spec = ENEMY[s.kind];
      const pos = { x: s.pos[0], y: s.pos[1] + spec.height / 2, z: s.pos[2] };
      this.add(s.id, s.kind, s.sector, pos, s.yaw, spec.radius, spec.height / 2 - spec.radius, spec.hp, s.barrierId ?? null, null, solids.get(s.id) ?? null);
    }
    for (const d of targets) this.add(d.id, 'guard', 'range', clone(d.pos), 0, d.radius, d.halfHeight ?? 0, d.hp ?? 120, null, d.vel, null);
  }

  private add(id: string, kind: EnemyKind, sectorId: string, pos: V3, yaw: number, radius: number, halfHeight: number, hp: number, barrierId: string | null, scripted: V3 | null, solid: Solid | null): void {
    const e: EnemyState = {
      id, index: this.states.length, kind, sectorId, isControl: barrierId !== null, barrierId, pos, prev: clone(pos), vel: scripted ? clone(scripted) : v3(),
      radius, halfHeight, hp, maxHp: hp, alive: true, alert: false, los: false, yaw, aimYaw: yaw, aimPitch: 0, telegraph: 0,
      shotsFired: 0, lastShotAt: null, destroyedAt: null,
    };
    this.states.push(e);
    this.from.push({ x: pos.x, y: pos.y, z: pos.z });
    this.brains.push({
      e, spec: ENEMY[kind], scripted, solid, home: { x: pos.x, y: pos.y - ENEMY[kind].height / 2, z: pos.z },
      nextBurst: null, burstStart: 0, burstLeft: 0, lastKnown: null, lastInfoAt: -Infinity, sharedAt: -Infinity, lostAt: -Infinity,
      order: 'idle', path: [], repathAt: 0, waitUntil: 1 + (this.states.length % 7) * 0.6, strafe: this.states.length % 2 ? 1 : -1, strafeUntil: 0,
      want: { x: 0, z: 0 }, mv: { x: 0, z: 0 },
      floor: pos.y - ENEMY[kind].height / 2, probe: { travel: 0, t: 0 }, travel: 0, wedged: false, detourUntil: -Infinity, detour: { x: 0, z: 0 },
    });
  }

  beginTick(): void {
    this.tickCount++;
    for (const e of this.states) { e.prev.x = e.pos.x; e.prev.y = e.pos.y; e.prev.z = e.pos.z; }
  }

  // ───────── 知覚 ─────────

  private pivot(e: EnemyState): V3 { return { x: e.pos.x, y: e.pos.y + ENEMY[e.kind].muzzleUp, z: e.pos.z }; }

  /** 射撃機構から自機の当たり判定中心までの距離と遮蔽だけで判定する */
  private canSee(b: Brain): boolean {
    const p = this.player.pos, e = b.e;
    if (Math.hypot(p.x - e.pos.x, p.y - e.pos.y, p.z - e.pos.z) > b.spec.range) return false;
    return this.world.clear(this.pivot(e), p);
  }

  /** 刻みの終わりに、担当分の敵の視線と行動方針を更新する */
  sense(t: number): void {
    const phase = this.tickCount % ENEMY.senseIntervalTicks;
    for (const b of this.brains) {
      if (!b.e.alive || b.scripted || b.e.index % ENEMY.senseIntervalTicks !== phase) continue;
      this.updateSight(b, t);
      if (b.e.kind === 'guard') this.decide(b, t);
    }
  }

  private updateSight(b: Brain, t: number): void {
    const e = b.e, sees = this.canSee(b);
    if (sees) {
      if (!e.los) this.onSight(b, t);
      b.lastKnown = clone(this.player.pos);
      b.lastInfoAt = t;
      if (e.kind === 'guard' && t - b.sharedAt >= 2) this.share(b, t);
    } else if (e.los) { b.lostAt = t; b.detourUntil = t; }
    e.los = sees;
    if (e.alert && t - b.lastInfoAt > ENEMY.memorySeconds) {
      e.alert = false;
      b.nextBurst = null; b.burstLeft = 0; b.lastKnown = null;
      if (e.kind === 'guard') { b.order = 'return'; b.path = []; b.repathAt = 0; }
    }
  }

  private onSight(b: Brain, t: number): void {
    // 初回だけ攻撃開始の待ち時間を置く。以後は保持した発射可能時刻と予告時間のみ
    b.nextBurst = b.nextBurst === null ? t + b.spec.firstDelay : Math.max(b.nextBurst, t + b.spec.telegraph);
    this.setAlert(b, t);
  }

  private setAlert(b: Brain, t: number): void {
    if (b.e.alert) return;
    b.e.alert = true;
    this.emit({ type: 'enemyAlert', enemyId: b.e.id, pos: clone(b.e.pos), t });
  }

  /** 通路でつながる60m以内の警備ロボットへ、最後に確認した位置だけを伝える */
  private share(b: Brain, t: number): void {
    b.sharedAt = t;
    const at = new Map<number, Brain[]>();
    for (const o of this.brains) {
      if (o === b || !o.e.alive || o.e.kind !== 'guard' || o.scripted || o.e.los) continue;
      if (Math.hypot(o.e.pos.x - b.e.pos.x, o.e.pos.z - b.e.pos.z) > ENEMY.shareRadius) continue;
      const n = this.navNode(o.e);
      if (n >= 0) { const l = at.get(n); if (l) l.push(o); else at.set(n, [o]); }
    }
    if (!at.size) return;
    const heard: Brain[] = [];
    this.nav.flood(this.navNode(b.e), ENEMY.shareRadius, (n) => { const l = at.get(n); if (l) heard.push(...l); });
    for (const o of heard) {
      o.lastKnown = clone(this.player.pos);
      o.lastInfoAt = t;
      if (!o.e.alert) { o.lostAt = t; o.repathAt = 0; o.path = []; }
      this.setAlert(o, t);
    }
  }

  // ───────── 行動（警備ロボット） ─────────

  private feet(e: EnemyState): number { return this.brains[e.index].floor; }
  private navNode(e: EnemyState): number {
    const n = this.nav.at(e.pos.x, this.feet(e), e.pos.z);
    return n >= 0 ? n : this.nav.nearest(e.pos.x, this.feet(e), e.pos.z, 2);
  }

  private decide(b: Brain, t: number): void {
    if (this.unstick(b, t)) return;
    const e = b.e;
    if (e.los) { b.order = 'engage'; this.engage(b, t); return; }
    if (e.alert && b.lastKnown) { this.hunt(b, t); return; }
    if (b.order === 'engage' || b.order === 'hunt') { b.order = 'return'; b.path = []; b.repathAt = 0; }
    if (b.order === 'return') {
      if (Math.hypot(e.pos.x - b.home.x, e.pos.z - b.home.z) < 2.5) { b.order = 'idle'; b.path = []; b.waitUntil = t + 1.5; }
      else { this.route(b, b.home.x, b.home.y, b.home.z, t, 3); this.follow(b, 5); return; }
    }
    this.patrol(b, t);
  }

  /** 動こうとしているのに進めていなければ、経路を捨てて別の方向へ迂回する */
  private unstick(b: Brain, t: number): boolean {
    const q = b.probe, speed = Math.hypot(b.want.x, b.want.z);
    if (t < b.detourUntil) {
      if (this.steer(b, b.detour.x, b.detour.z, GUARD.strafeSpeed)) return true;
      b.detourUntil = t;
    }
    if (speed < 1) { q.travel = b.travel; q.t = t; return false; }
    if (t - q.t < GUARD.stallSeconds) return false;
    // 向きを変えただけの切り返しを停滞と誤らないよう、正味の変位ではなく道のりで見る
    const stalled = b.travel - q.travel < speed * (t - q.t) * 0.2;
    q.travel = b.travel; q.t = t;
    if (!stalled) return false;
    // 進みたい方向に対して斜め後ろへ離れる。左右は交互に試す
    const x = b.want.x / speed, z = b.want.z / speed;
    b.strafe = b.strafe === 1 ? -1 : 1;
    b.detour.x = -z * b.strafe - x * 0.6; b.detour.z = x * b.strafe - z * 0.6;
    b.detourUntil = t + GUARD.detourSeconds;
    b.path = []; b.repathAt = b.detourUntil; b.waitUntil = b.detourUntil;
    return this.steer(b, b.detour.x, b.detour.z, GUARD.strafeSpeed);
  }

  /** 未警戒: 持ち場の周囲6mを巡回 */
  private patrol(b: Brain, t: number): void {
    if (b.path.length) { this.follow(b, 2.6); if (!b.path.length) b.waitUntil = t + this.rng.range(1.5, 4); return; }
    b.want.x = 0; b.want.z = 0;
    if (t < b.waitUntil) return;
    const a = this.rng.range(0, Math.PI * 2), r = this.rng.range(2, 6);
    const x = b.home.x + Math.cos(a) * r, z = b.home.z + Math.sin(a) * r;
    if (this.nav.lineWalkable(b.e.pos.x, this.feet(b.e), b.e.pos.z, x, z) !== null) {
      const n = this.nav.at(x, this.feet(b.e), z);
      if (n >= 0) b.path = [n];
    }
    b.waitUntil = t + 0.5;
  }

  /** 射線あり: 距離に応じて接近・側方移動・後退 */
  private engage(b: Brain, t: number): void {
    const e = b.e, p = this.player.pos;
    const dx = p.x - e.pos.x, dz = p.z - e.pos.z, flat = Math.hypot(dx, dz) || 1;
    const range = Math.hypot(dx, p.y - e.pos.y, dz);
    const nx = dx / flat, nz = dz / flat;
    if (range > GUARD.approachBeyond) {
      this.route(b, p.x, p.y - PLAYER.height / 2, p.z, t, 1);
      if (b.path.length) { this.follow(b, GUARD.approachSpeed); return; }
    }
    b.path = [];
    if (t >= b.strafeUntil) { b.strafe = this.rng.sign(); b.strafeUntil = t + this.rng.range(1.2, 2.8); }
    let radial: number, speed: number;
    if (range < GUARD.retreatBelow) { radial = -1; speed = GUARD.retreatSpeed; }
    else if (range < GUARD.strafeMin) { radial = -0.7; speed = GUARD.strafeSpeed; }
    else if (range > GUARD.approachBeyond) { radial = 1; speed = GUARD.approachSpeed; }
    else { radial = clamp((range - 40) / 40, -0.3, 0.3); speed = GUARD.strafeSpeed; }
    const side = range < GUARD.retreatBelow ? 0.45 : 1;
    if (!this.steer(b, -nz * b.strafe * side + nx * radial, nx * b.strafe * side + nz * radial, speed)) {
      b.strafe = b.strafe === 1 ? -1 : 1;
      b.strafeUntil = t + this.rng.range(0.8, 1.6);
    }
  }

  /** 射線なし・警戒中: 最後の確認位置へ接近、または側方から射線を取り直す */
  private hunt(b: Brain, t: number): void {
    const e = b.e, k = b.lastKnown!;
    if (b.order !== 'hunt') { b.order = 'hunt'; b.path = []; b.repathAt = 0; }
    if (t >= b.repathAt) {
      const near = Math.hypot(e.pos.x - k.x, e.pos.z - k.z);
      const goal = near < 6 || e.index % 2 === 0 ? this.flankPoint(b, k, near) : null;
      if (goal) this.route(b, goal.x, goal.y, goal.z, t, 1.6);
      else this.route(b, k.x, k.y - PLAYER.height / 2, k.z, t, 1.6);
    }
    if (b.path.length) this.follow(b, GUARD.approachSpeed);
    else {
      // 行き止まり: 側方へ動いて別の角度を探す
      const dx = k.x - e.pos.x, dz = k.z - e.pos.z, l = Math.hypot(dx, dz) || 1;
      if (!this.steer(b, (-dz / l) * b.strafe, (dx / l) * b.strafe, GUARD.strafeSpeed)) b.strafe = b.strafe === 1 ? -1 : 1;
    }
  }

  /** 最後の確認位置へ射線が通る周辺の歩行点を選ぶ */
  private flankPoint(b: Brain, k: V3, near: number): V3 | null {
    const e = b.e;
    let best: V3 | null = null, bs = Infinity;
    const base = this.rng.range(0, Math.PI * 2);
    for (let i = 0; i < 10; i++) {
      const a = base + (i / 10) * Math.PI * 2, r = near < 6 ? 12 + (i % 3) * 7 : 16 + (i % 3) * 9;
      const n = this.nav.at(k.x + Math.cos(a) * r, this.feet(e), k.z + Math.sin(a) * r, 3);
      if (n < 0) continue;
      const q = this.nav.node(n);
      const eye = { x: q.x, y: q.y + GUARD.height / 2 + EYE, z: q.z };
      if (!this.world.clear(eye, k)) continue;
      const d = Math.hypot(q.x - e.pos.x, q.z - e.pos.z);
      if (d > 4 && d < bs) { bs = d; best = q; }
    }
    return best;
  }

  /** 足元座標 (x,y,z) への経路を、最短 every 秒間隔で引き直す */
  private route(b: Brain, x: number, y: number, z: number, t: number, every: number): void {
    if (t < b.repathAt) return;
    b.repathAt = t + every + (b.e.index % 5) * 0.06;
    b.path = this.nav.path(this.navNode(b.e), this.nav.nearest(x, y, z));
  }

  private follow(b: Brain, speed: number): void {
    const e = b.e;
    while (b.path.length) {
      const n = b.path[0];
      this.node.x = this.nav.x[n]; this.node.z = this.nav.z[n];
      if (Math.hypot(this.node.x - e.pos.x, this.node.z - e.pos.z) < 1.1) b.path.shift(); else break;
    }
    if (!b.path.length) { b.want.x = 0; b.want.z = 0; return; }
    let dx = this.node.x - e.pos.x, dz = this.node.z - e.pos.z;
    const l = Math.hypot(dx, dz);
    dx /= l; dz /= l;
    const s = this.separation(e);
    dx += s.x * 0.6; dz += s.z * 0.6;
    const m = Math.hypot(dx, dz) || 1;
    b.want.x = (dx / m) * speed; b.want.z = (dz / m) * speed;
  }

  private separation(e: EnemyState): { x: number; z: number } {
    let x = 0, z = 0;
    for (const o of this.states) {
      if (o === e || !o.alive || Math.abs(o.pos.y - e.pos.y) > 3) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d < 4.5 && d > 1e-6) { const w = (4.5 - d) / 4.5; x += (dx / d) * w; z += (dz / d) * w; }
    }
    return { x, z };
  }

  /** 希望方向に最も近い、歩いて進める方向へ動く。希望方向に進めなければ false */
  private steer(b: Brain, dx: number, dz: number, speed: number): boolean {
    const e = b.e, s = this.separation(e);
    dx += s.x; dz += s.z;
    const base = Math.atan2(dz, dx), feet = this.feet(e);
    for (let i = 0; i < 9; i++) {
      const off = Math.ceil(i / 2) * (Math.PI / 6) * (i % 2 ? b.strafe : -b.strafe);
      const x = Math.cos(base + off), z = Math.sin(base + off);
      if (this.nav.lineWalkable(e.pos.x, feet, e.pos.z, e.pos.x + x * 3, e.pos.z + z * 3) === null) continue;
      b.want.x = x * speed; b.want.z = z * speed;
      return i < 5;
    }
    b.want.x = 0; b.want.z = 0;
    return false;
  }

  // ───────── 運動 ─────────

  advance(t: number, h: number): void {
    for (const b of this.brains) {
      const e = b.e, f = this.from[e.index];
      f.x = e.pos.x; f.y = e.pos.y; f.z = e.pos.z;
      if (b.scripted) {
        if (e.alive) { e.pos.x += b.scripted.x * h; e.pos.y += b.scripted.y * h; e.pos.z += b.scripted.z * h; }
        continue;
      }
      if (!e.alive) continue;
      if (e.kind === 'guard') this.moveGuard(b, h);
      this.turn(b, t, h);
    }
  }

  private moveGuard(b: Brain, h: number): void {
    const e = b.e, m = b.mv;
    const ex = b.want.x - m.x, ez = b.want.z - m.z, l = Math.hypot(ex, ez), k = GUARD.accel * h;
    if (l <= k) { m.x = b.want.x; m.z = b.want.z; } else { m.x += (ex / l) * k; m.z += (ez / l) * k; }
    let dx = m.x * h, dz = m.z * h;
    // 自機と重なったら押しのけられる
    const px = e.pos.x - this.player.pos.x, pz = e.pos.z - this.player.pos.z, pd = Math.hypot(px, pz), gap = GUARD.radius + PLAYER.radius;
    if (pd < gap && Math.abs(e.pos.y - this.player.pos.y) < (GUARD.height + PLAYER.height) / 2) {
      const push = Math.min(gap - pd, 10 * h), q = pd > 1e-6 ? 1 / pd : 0;
      dx += (q ? px * q : 1) * push; dz += pz * q * push;
    }
    const ox = e.pos.x, oy = e.pos.y, oz = e.pos.z, half = GUARD.height / 2;
    if (dx !== 0 || dz !== 0 || b.wedged) {
      const feet = b.floor;
      // 縁から落ちない: 歩行グラフの外へは出ず、軸ごとに滑る
      if (this.nav.at(ox, feet, oz) >= 0) {
        if (this.nav.at(ox + dx, feet, oz + dz) < 0) {
          if (this.nav.at(ox + dx, feet, oz) >= 0) dz = 0;
          else if (this.nav.at(ox, feet, oz + dz) >= 0) dx = 0;
          else { dx = 0; dz = 0; }
        }
      }
      if (dx !== 0 || dz !== 0 || b.wedged) {
        const r = this.world.moveBody({ x: ox, y: feet + half, z: oz }, GUARD.radius, half, { x: dx, y: 0, z: dz }, null, GUARD.stepHeight);
        // 斜路の脇へ降りたときなどの押し出しは、歩く速さを超えない分だけ反映して残りを次へ回す
        const gone = Math.hypot(r.x - ox, r.z - oz), cap = Math.max(Math.hypot(dx, dz), GUARD.approachSpeed * h);
        b.wedged = gone > cap * (1 + 1e-6);
        if (b.wedged) { r.x = ox + (r.x - ox) * cap / gone; r.z = oz + (r.z - oz) * cap / gone; }
        const g = this.world.groundBelow(r.x, r.y - half, r.z, GUARD.radius, GUARD.dropHeight);
        e.pos.x = r.x; e.pos.z = r.z; b.floor = g ?? r.y - half;
      }
    }
    // 段差では高さを一定の速さで追従させ、位置と速度を連続に保つ（FCS は実際の速度を使う）
    const rise = b.floor + half - oy, most = GUARD.stepSpeed * h;
    e.pos.y = oy + clamp(rise, -most, most);
    e.vel.x = (e.pos.x - ox) / h; e.vel.y = (e.pos.y - oy) / h; e.vel.z = (e.pos.z - oz) / h;
    b.travel += Math.hypot(e.pos.x - ox, e.pos.z - oz);
  }

  /** 見た目の向き: 警戒中は最後の確認位置へ、未警戒なら進行方向へ旋回する */
  private turn(b: Brain, t: number, h: number): void {
    const e = b.e, sp = Math.hypot(e.vel.x, e.vel.z);
    if (sp > 0.8) e.yaw += clamp(angleDelta(e.yaw, yawOf(e.vel)), -6 * h, 6 * h);
    let yaw = e.kind === 'turret' ? e.aimYaw + Math.sin(t * 0.5 + e.index) * 0.25 * h : e.yaw, pitch = 0;
    if (b.lastKnown) {
      const d = sub(b.lastKnown, this.pivot(e));
      yaw = yawOf(d); pitch = pitchOf(d);
      if (sp <= 0.8 && e.kind === 'guard') e.yaw += clamp(angleDelta(e.yaw, yaw), -4 * h, 4 * h);
    }
    const w = (e.kind === 'guard' ? 9 : 5.5) * h;
    e.aimYaw += clamp(angleDelta(e.aimYaw, yaw), -w, w);
    e.aimPitch += clamp(pitch - e.aimPitch, -w, w);
  }

  // ───────── 攻撃 ─────────

  /** 次の攻撃イベントの時刻（なければ Infinity） */
  nextEvent(): number {
    let best = Infinity;
    for (const b of this.brains) {
      if (!b.e.alive) continue;
      const t = this.eventTime(b);
      if (t < best) best = t;
    }
    return best;
  }

  private eventTime(b: Brain): number {
    if (b.burstLeft > 0) return b.burstStart + (b.spec.burst - b.burstLeft) * b.spec.burstGap;
    return b.nextBurst !== null && b.e.los ? b.nextBurst : Infinity;
  }

  /** 時刻 t に到来した発射を処理する */
  fire(t: number, shots: Projectiles): void {
    for (const b of this.brains) {
      if (!b.e.alive || b.scripted) continue;
      for (let guard = 0; guard < 8 && this.eventTime(b) <= t + EPS; guard++) {
        if (b.burstLeft === 0) {
          if (!this.canSee(b)) { b.e.los = false; b.lostAt = t; break; }
          b.burstStart = b.nextBurst!;
          b.nextBurst = b.burstStart + b.spec.cycle;
          b.burstLeft = b.spec.burst;
        }
        b.burstLeft--;
        if (this.canSee(b)) this.shoot(b, t, shots);
      }
    }
  }

  private shoot(b: Brain, t: number, shots: Projectiles): void {
    const e = b.e, s = b.spec, o = this.pivot(e), p = this.player;
    // 定速運動の迎撃時刻（上限1.20秒）だけ先の位置を狙う
    const r = sub(p.pos, o);
    const sol = solveIntercept(r, p.vel, s.bulletSpeed, 0, 10, s.muzzleForward);
    const lead = sol ? Math.min(sol.t, ENEMY.leadMaxSeconds) : 0;
    const dir = this.scatter(normalize(addScaled(r, p.vel, lead)));
    const muzzle = addScaled(o, dir, s.muzzleForward);
    // 偏差で横を向けた銃身が設備に触れる、または銃口から自機が見えない発は撃たない
    if (!this.world.clear(o, muzzle) || !this.world.clear(muzzle, p.pos)) return;
    b.lastKnown = clone(p.pos); b.lastInfoAt = t;
    e.aimYaw = yawOf(dir); e.aimPitch = pitchOf(dir);
    e.shotsFired++;
    e.lastShotAt = t;
    this.emit({ type: 'enemyShot', kind: e.kind, enemyId: e.id, pos: muzzle, dir, t });
    shots.spawn(e.kind === 'guard' ? 'guardBullet' : 'turretBullet', muzzle, dir, null, t);
  }

  /** 照準方向から最大0.5度の円錐内で一様にばらつかせる */
  private scatter(d: V3): V3 {
    const a = Math.sqrt(this.rng.next()) * ENEMY.spreadMaxDeg * DEG, b = this.rng.next() * Math.PI * 2;
    const u = normalize(cross(d, Math.abs(d.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }));
    const w = cross(d, u), s = Math.sin(a), c = Math.cos(a), x = Math.cos(b) * s, y = Math.sin(b) * s;
    return normalize({ x: d.x * c + u.x * x + w.x * y, y: d.y * c + u.y * x + w.y * y, z: d.z * c + u.z * x + w.z * y });
  }

  /** 射撃予告の表示量を更新する */
  updateTelegraph(t: number): void {
    for (const b of this.brains) {
      const e = b.e;
      e.telegraph = e.alive && e.los && b.burstLeft === 0 && b.nextBurst !== null
        ? clamp(1 - (b.nextBurst - t) / b.spec.telegraph, 0, 1) : e.alive && b.burstLeft > 0 ? 1 : 0;
    }
  }

  destroy(e: EnemyState, t: number): void {
    const b = this.brains[e.index];
    e.alive = false; e.hp = 0; e.los = false; e.alert = false; e.telegraph = 0; e.destroyedAt = t;
    if (!b.scripted) { e.vel.x = 0; e.vel.y = 0; e.vel.z = 0; }
    b.nextBurst = null; b.burstLeft = 0;
    if (b.solid) b.solid.enabled = false;
  }
}
