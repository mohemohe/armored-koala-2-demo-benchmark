import { ENEMY, GRAVITY, PLAYER, WEAPONS } from '../config/params';
import type { EnemyState, PlayerState, Projectile, ProjectileKind, SimEvent, V3 } from '../core/types';
import { addScaled, DEG, dot, normalize, sub } from '../core/math';
import { segmentCapsule, type CollisionWorld } from './collision';
import { solveIntercept } from './ballistics';

/** シミュレーション内部で使う弾体の追加情報 */
interface Body extends Projectile {
  gravity: number;
  damage: number;
  origin: V3;
  v0: V3;
  /** ミサイル: 最後に観測した対象の位置・速度・時刻 */
  seenPos: V3 | null;
  seenVel: V3 | null;
  seenAt: number;
}

/** 刻み区間における移動体の始点（終点は現在位置） */
export interface Motion { x: number; y: number; z: number }

export interface HitSink {
  damageEnemy(e: EnemyState, damage: number, t: number): void;
  damagePlayer(damage: number, incoming: V3, t: number): void;
}

const PLAYER_CORE = PLAYER.height / 2 - PLAYER.radius;
const MISSILE_TURN = WEAPONS.missile.turnRateDeg * DEG;

export class Projectiles {
  readonly list: Body[] = [];
  private nextId = 1;

  constructor(
    private readonly world: CollisionWorld, private readonly enemies: readonly EnemyState[], private readonly enemyFrom: readonly Motion[],
    private readonly player: PlayerState, private readonly sink: HitSink, private readonly emit: (e: SimEvent) => void,
  ) {}

  spawn(kind: ProjectileKind, pos: V3, dir: V3, target: EnemyState | null, t: number): Body {
    const spec = kind === 'machinegun' ? { s: WEAPONS.machinegun.speed, l: WEAPONS.machinegun.life, g: GRAVITY, d: WEAPONS.machinegun.damage, p: true }
      : kind === 'missile' ? { s: WEAPONS.missile.speed, l: WEAPONS.missile.life, g: 0, d: WEAPONS.missile.damage, p: true }
        : kind === 'guardBullet' ? { s: ENEMY.guard.bulletSpeed, l: ENEMY.guard.bulletLife, g: 0, d: ENEMY.guard.damage, p: false }
          : { s: ENEMY.turret.bulletSpeed, l: ENEMY.turret.bulletLife, g: 0, d: ENEMY.turret.damage, p: false };
    const v0 = { x: dir.x * spec.s, y: dir.y * spec.s, z: dir.z * spec.s };
    const b: Body = {
      id: this.nextId++, kind, fromPlayer: spec.p, pos: { ...pos }, prev: { ...pos }, vel: { ...v0 }, age: 0, life: spec.l, alive: true,
      targetId: target ? target.id : null, gravity: spec.g, damage: spec.d, origin: { ...pos }, v0,
      seenPos: target ? { ...target.pos } : null, seenVel: target ? { ...target.vel } : null, seenAt: t,
    };
    this.list.push(b);
    return b;
  }

  /** 描画補間用の直前位置を刻みの先頭で記録する */
  beginTick(): void { for (const b of this.list) { b.prev.x = b.pos.x; b.prev.y = b.pos.y; b.prev.z = b.pos.z; } }

  /** 時刻 t から h 秒進める。playerFrom / enemyFrom は区間始点、現在位置が区間終点。 */
  advance(t: number, h: number, playerFrom: Motion): void {
    for (const b of this.list) {
      if (!b.alive) continue;
      const s = Math.min(h, b.life - b.age);
      if (s > 0) this.step(b, t, s, h, playerFrom);
      if (b.alive && b.life - b.age <= 1e-9) b.alive = false;
    }
    let n = 0;
    for (const b of this.list) if (b.alive) this.list[n++] = b;
    this.list.length = n;
  }

  private step(b: Body, t: number, s: number, h: number, playerFrom: Motion): void {
    if (b.kind === 'missile') this.guide(b, t, s);
    const a = b.age + s;
    let ex: number, ey: number, ez: number;
    if (b.gravity > 0) {
      // 解析解 m + v0 a - g a^2 / 2
      ex = b.origin.x + b.v0.x * a; ey = b.origin.y + b.v0.y * a - 0.5 * b.gravity * a * a; ez = b.origin.z + b.v0.z * a;
      b.vel.y = b.v0.y - b.gravity * a;
    } else { ex = b.pos.x + b.vel.x * s; ey = b.pos.y + b.vel.y * s; ez = b.pos.z + b.vel.z * s; }
    const dx = ex - b.pos.x, dy = ey - b.pos.y, dz = ez - b.pos.z;
    const wall = this.world.segment(b.pos, { x: ex, y: ey, z: ez });
    let best = wall ? wall.t : 2;
    let hit: EnemyState | null = null, hitPlayer = false;
    const f = s / h;
    if (b.fromPlayer) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const from = this.enemyFrom[e.index];
        const reach = e.radius + e.halfHeight + 3;
        if (Math.abs(e.pos.x - b.pos.x) > reach || Math.abs(e.pos.z - b.pos.z) > reach || Math.abs(e.pos.y - b.pos.y) > reach) continue;
        const k = segmentCapsule(
          b.pos.x - from.x, b.pos.y - from.y, b.pos.z - from.z,
          dx - (e.pos.x - from.x) * f, dy - (e.pos.y - from.y) * f, dz - (e.pos.z - from.z) * f, e.radius, e.halfHeight,
        );
        if (k >= 0 && k < best) { best = k; hit = e; }
      }
    } else {
      const p = this.player.pos;
      const k = segmentCapsule(
        b.pos.x - playerFrom.x, b.pos.y - playerFrom.y, b.pos.z - playerFrom.z,
        dx - (p.x - playerFrom.x) * f, dy - (p.y - playerFrom.y) * f, dz - (p.z - playerFrom.z) * f, PLAYER.radius, PLAYER_CORE,
      );
      if (k >= 0 && k < best) { best = k; hitPlayer = true; }
    }
    if (best > 1) { b.pos.x = ex; b.pos.y = ey; b.pos.z = ez; b.age = a; return; }

    b.pos.x += dx * best; b.pos.y += dy * best; b.pos.z += dz * best;
    b.age += s * best;
    b.alive = false;
    const at = t + s * best;
    const back = normalize({ x: -b.vel.x, y: -b.vel.y, z: -b.vel.z });
    if (hit) {
      this.emit({ type: 'impact', pos: { ...b.pos }, normal: back, target: 'enemy', source: b.kind, enemyId: hit.id, t: at });
      this.sink.damageEnemy(hit, b.damage, at);
    } else if (hitPlayer) {
      this.emit({ type: 'impact', pos: { ...b.pos }, normal: back, target: 'player', source: b.kind, t: at });
      this.sink.damagePlayer(b.damage, back, at);
    } else if (wall) this.emit({ type: 'impact', pos: { ...b.pos }, normal: { x: wall.nx, y: wall.ny, z: wall.nz }, target: 'stage', source: b.kind, t: at });
  }

  /** ミサイル誘導: 自身から見える対象だけを観測し、旋回速度の上限内で偏差方向へ向ける */
  private guide(b: Body, t: number, s: number): void {
    if (b.targetId === null || !b.seenPos || !b.seenVel) return;
    const e = this.enemies.find((x) => x.id === b.targetId);
    if (!e || !e.alive) { b.targetId = null; return; }
    const from = this.enemyFrom[e.index];
    if (this.world.clear(b.pos, from)) {
      b.seenPos.x = from.x; b.seenPos.y = from.y; b.seenPos.z = from.z;
      b.seenVel.x = e.vel.x; b.seenVel.y = e.vel.y; b.seenVel.z = e.vel.z;
      b.seenAt = t;
    }
    const p = addScaled(b.seenPos, b.seenVel, t - b.seenAt);
    const r = sub(p, b.pos);
    const sol = solveIntercept(r, b.seenVel, WEAPONS.missile.speed, 0, Math.max(1e-6, b.life - b.age));
    const cur = normalize(b.vel);
    const want = sol ? sol.dir : normalize(r, cur);
    const dir = rotateToward(cur, want, MISSILE_TURN * s);
    b.vel.x = dir.x * WEAPONS.missile.speed; b.vel.y = dir.y * WEAPONS.missile.speed; b.vel.z = dir.z * WEAPONS.missile.speed;
  }
}

/** 単位ベクトル a を b へ最大 maxAngle だけ回す */
export function rotateToward(a: V3, b: V3, maxAngle: number): V3 {
  const c = Math.max(-1, Math.min(1, dot(a, b)));
  const ang = Math.acos(c);
  if (ang <= maxAngle) return { ...b };
  let o = { x: b.x - a.x * c, y: b.y - a.y * c, z: b.z - a.z * c };
  if (Math.hypot(o.x, o.y, o.z) < 1e-9) {
    // 正反対: 任意の直交方向へ
    o = Math.abs(a.y) < 0.9 ? { x: -a.z, y: 0, z: a.x } : { x: 1, y: 0, z: 0 };
  }
  o = normalize(o);
  const cs = Math.cos(maxAngle), sn = Math.sin(maxAngle);
  return normalize({ x: a.x * cs + o.x * sn, y: a.y * cs + o.y * sn, z: a.z * cs + o.z * sn });
}
