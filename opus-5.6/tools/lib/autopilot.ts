import { CAMERA, GLIDE_ACCEL_GROUND, PLAYER, WEAPONS } from '../../src/config/params';
import type { EnemyState, GuideNode, V3 } from '../../src/core/types';
import { angleDelta, clamp, DEG, Rng } from '../../src/core/math';
import type { StageRuntime, Sim } from '../../src/sim/sim';
import { idleInput, type TickInput } from '../../src/sim/input';

const HH = PLAYER.height / 2;
export interface PilotOptions {
  /** 敵を見つけたら交戦する。false なら制御砲台だけを撃つ */
  fight: boolean;
  /** 視点の旋回速度上限（rad/s）と、敵に気付いてから反応するまでの秒数。人の操作を模す */
  turnRate?: number;
  reaction?: number;
  seed?: number;
}

type Goal = { x: number; z: number; feet: number; climb: boolean };

/**
 * 通常の入力（視点・WASD・Space・Shift・Q・射撃）だけで stage.guide をたどる自動操縦。
 * ゲーム状態は書き換えない。走破性の監査と難易度調整に使う。
 * 交戦時は「顔を出して撃つ → 遮蔽へ戻って回復」を繰り返す、慎重なプレイヤーを模す。
 */
export class Autopilot {
  index = 0;
  stuckAt: string | null = null;
  readonly arrivals: { id: string; t: number; en: number; hp: number }[] = [];
  private readonly rng: Rng;
  private prevJump = false;
  private climbing = false;
  private strafe: 1 | -1 = 1;
  private strafeAt = 0;
  private dodgeAt = 0;
  private dodgeDir: [number, number] = [0, 0];
  private bestDist = Infinity;
  private progressAt = 0;
  private path: number[] = [];
  private pathAt = -Infinity;
  /** 直近に敵から見られていなかった場所（遮蔽として戻る） */
  private cover: V3 | null = null;
  private coverAt = -Infinity;
  private hiding = false;
  private hideSince = 0;
  private noHideUntil = 0;
  private spotted: EnemyState | null = null;
  private spottedAt = 0;
  private spottedSeen = 0;
  private exposedAt = Infinity;
  private threatAt = -Infinity;
  private visibleFoes: EnemyState[] = [];

  constructor(private readonly sim: Sim, private readonly rt: StageRuntime, private readonly opts: PilotOptions) { this.rng = new Rng((opts.seed ?? 1) ^ 0x51ed); }

  private get node(): GuideNode | undefined { return this.sim.stage.guide[this.index]; }
  private get feet(): number { return this.sim.player.pos.y - HH; }

  private reached(n: GuideNode): boolean {
    const p = this.sim.player.pos, d = this.feet - n.pos[1];
    return Math.hypot(p.x - n.pos[0], p.z - n.pos[2]) < 2.6 && d > -0.8 && d < 2.5;
  }

  /** 60分の1秒ごとに見えている敵を調べる */
  private look(): void {
    const s = this.sim, p = s.player.pos, eye = { x: p.x, y: p.y + 1.2, z: p.z };
    this.visibleFoes = s.enemies.filter((e) => e.alive && Math.hypot(e.pos.x - p.x, e.pos.y - p.y, e.pos.z - p.z) < 118 && this.rt.world.clear(eye, e.pos));
    const seen = this.visibleFoes.some((e) => e.los);
    if (seen) this.threatAt = s.time;
    else if (s.player.grounded && this.visibleFoes.length === 0 && s.time - this.threatAt > 0.4) { this.cover = { ...p }; this.coverAt = s.time; }
  }

  private pickTarget(): EnemyState | null {
    const s = this.sim, p = s.player.pos;
    let best: EnemyState | null = null, bs = Infinity;
    for (const e of this.visibleFoes) {
      if (!e.alive) continue;
      const d = Math.hypot(e.pos.x - p.x, e.pos.y - p.y, e.pos.z - p.z);
      const turn = Math.abs(angleDelta(s.player.yaw, Math.atan2(-(e.pos.x - p.x), -(e.pos.z - p.z))));
      const v = d * 0.5 + turn * 22 + (e.los ? 0 : 25) + (e.kind === 'turret' ? 12 : 0) + (e.hp / e.maxHp) * 20 - (s.lock.targetId === e.id ? 30 : 0);
      if (v < bs) { bs = v; best = e; }
    }
    return best;
  }

  next(dt: number): TickInput {
    const s = this.sim, p = s.player, t = s.time;
    while (this.node && this.node.kind !== 'control' && this.node.kind !== 'exit' && this.reached(this.node) && p.grounded) this.advance(t);
    const n = this.node, inp = idleInput(p.yaw, p.pitch);
    if (!n) return inp;
    if (Math.round(t * 120) % 2 === 0) this.look();

    let target: EnemyState | null = null;
    if (n.kind === 'control') {
      const c = s.enemies.find((e) => e.id === n.controlId)!;
      if (!c.alive) { this.advance(t); return inp; }
      if (this.reached(n) || this.rt.world.clear({ x: p.pos.x, y: p.pos.y + 1, z: p.pos.z }, c.pos)) target = c;
    }
    if (this.opts.fight) {
      // 一度狙った敵は、短く隠れても狙い続ける（ロックを最後まで取る）
      const keep = this.spotted?.alive && (this.visibleFoes.includes(this.spotted) || t - this.spottedSeen < 0.7);
      if (keep && this.visibleFoes.includes(this.spotted!)) this.spottedSeen = t;
      const near = this.visibleFoes.find((e) => e.los && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 30);
      if (!keep || (near && near !== this.spotted && s.lock.state !== 'locked' && t - this.spottedAt > 1.2)) {
        const seen = this.pickTarget();
        if (seen !== this.spotted) { this.spotted = seen; this.spottedAt = this.spottedSeen = t; }
      }
      if (this.spotted && t - this.spottedAt >= (this.opts.reaction ?? 0.2)) target = this.spotted;
    }
    const barrier = n.barrierId ? s.barriers.find((b) => b.id === n.barrierId) : undefined;
    const waiting = !!barrier && barrier.open && barrier.openness < 1;

    if (this.opts.fight) this.updateHiding(t);
    let goal = this.navigate(n, t);
    const inCombat = this.opts.fight && (target !== null || t - this.threatAt < 0.6);
    if (this.hiding && this.cover) goal = { x: this.cover.x, z: this.cover.z, feet: this.cover.y - HH, climb: false };

    // ── 視点 ──
    let dx = goal.x - p.pos.x, dz = goal.z - p.pos.z;
    const flat = Math.hypot(dx, dz), dy = goal.feet - this.feet;
    dx /= flat || 1; dz /= flat || 1;
    const c = s.camera.pos;
    let yaw = p.yaw, pitch = 0;
    if (target) {
      yaw = Math.atan2(-(target.pos.x - c.x), -(target.pos.z - c.z));
      pitch = Math.atan2(target.pos.y - c.y, Math.hypot(target.pos.x - c.x, target.pos.z - c.z));
    } else if (flat > 1 && !this.hiding) yaw = Math.atan2(-dx, -dz);
    const w = (this.opts.turnRate ?? 5) * dt;
    inp.yaw = p.yaw + clamp(angleDelta(p.yaw, yaw), -w, w);
    inp.pitch = clamp(p.pitch + clamp(pitch - p.pitch, -w, w), CAMERA.pitchMinDeg * DEG, CAMERA.pitchMaxDeg * DEG);

    if (target) this.shoot(inp, target, t);

    // ── 移動 ──
    let mx = dx, mz = dz, move = flat > 0.6 && !waiting;
    if (inCombat && target && !this.hiding && !this.climbing && p.grounded) {
      [mx, mz] = this.dodge(target, t, dx, dz, inp);
      move = true;
    } else {
      const climb = goal.climb || dy > 1;
      const fast = !climb && flat > (this.hiding ? 3 : 14) && Math.abs(dy) < 1.2 && !waiting;
      if (fast !== p.glideEnabled && p.qbImpulseRemaining <= 0) inp.glidePressed = true;
      if (climb) {
        const need = Math.min(s.stats.maxEn, (Math.max(dy, 1) / PLAYER.flySpeed + 1.2) * PLAYER.flyEnPerSecond);
        if (p.grounded && !this.climbing && p.en < need) move = flat > 6;
        else if ((!p.grounded || flat < 30) && dy > 0.3) { this.climbing = true; inp.jumpHeld = true; }
      } else if (this.climbing && !p.grounded && dy > -0.5) inp.jumpHeld = p.vel.y < 2 && p.en > 0;
      if (p.grounded && (!climb || p.en <= 1)) this.climbing = false;
      if (this.hiding && flat > 16 && p.grounded && p.en > 60 && t - (p.qbLastStart ?? -9) > 1.5) inp.qbPressed = true;
      if (waiting || (this.hiding && flat < 1.5)) { inp.brakeHeld = true; move = false; }
    }
    if (inp.jumpHeld && !this.prevJump) inp.jumpPressed = true;
    this.prevJump = inp.jumpHeld;
    if (move) this.steer(inp, mx, mz, target !== null, w);

    const left = flat + Math.abs(dy) + (s.stage.guide.length - this.index) * 0.001;
    if (left < this.bestDist - 0.5 || target || waiting || this.hiding) { this.bestDist = Math.min(this.bestDist, left); this.progressAt = t; }
    if (t - this.progressAt > 25) this.stuckAt = n.id;
    return inp;
  }

  /** 露出したまま消耗したら遮蔽へ戻り、回復してから出直す */
  private updateHiding(t: number): void {
    const s = this.sim, p = s.player, foes = this.visibleFoes.filter((e) => e.los).length;
    const enLow = p.en < Math.min(28, s.stats.maxEn * 0.3), d = this.cover ? Math.hypot(this.cover.x - p.pos.x, this.cover.z - p.pos.z) : Infinity;
    if (!this.hiding && this.cover && t > this.noHideUntil && p.grounded && foes > 0 && (enLow || foes >= 3) && d < 40
      && Math.abs(this.cover.y - p.pos.y) < 1.5 && this.walkable(this.cover)) { this.hiding = true; this.hideSince = t; this.exposedAt = Infinity; }
    if (!this.hiding) return;
    // 遮蔽のつもりの場所で撃たれるなら、すぐ出て戦う
    if (d < 2.5 && foes > 0) { if (this.exposedAt === Infinity) this.exposedAt = t; } else this.exposedAt = Infinity;
    if ((foes === 0 && p.en > s.stats.maxEn * 0.8 && t - this.hideSince > 1.2) || t - this.exposedAt > 0.25 || t - this.hideSince > 10) { this.hiding = false; this.noHideUntil = t + 4; }
  }

  private walkable(q: V3): boolean { return this.rt.nav.lineWalkable(this.sim.player.pos.x, this.feet, this.sim.player.pos.z, q.x, q.z) !== null; }

  /** 誘導経路の節点へ向かう。直進できなければ歩行グラフで迂回し、下へ落ちたら手前の節点へ戻る */
  private navigate(n: GuideNode, t: number): Goal {
    const nav = this.rt.nav, p = this.sim.player, direct: Goal = { x: n.pos[0], z: n.pos[2], feet: n.pos[1], climb: n.kind === 'climb' };
    if (!p.grounded || this.climbing) return direct;
    const prev = this.sim.stage.guide[this.index - 1];
    const onLeg = !prev || distToSegment(p.pos.x, p.pos.z, prev.pos, n.pos) < 1.5;
    if (onLeg && Math.abs(this.feet - (prev ?? n).pos[1]) < 1.5) { this.path = []; return direct; }
    if (t - this.pathAt > 0.5) {
      this.pathAt = t;
      this.path = [];
      const from = nav.nearest(p.pos.x, this.feet, p.pos.z, 3);
      for (let k = this.index; k >= Math.max(0, this.index - 12); k--) {
        const g = this.sim.stage.guide[k], to = nav.at(g.pos[0], g.pos[1], g.pos[2], 1.5) >= 0 ? nav.at(g.pos[0], g.pos[1], g.pos[2], 1.5) : nav.nearest(g.pos[0], g.pos[1], g.pos[2], 3);
        if (from < 0 || to < 0) continue;
        const path = nav.path(from, to, 20000);
        if (from !== to && path.at(-1) !== to) continue;
        if (k < this.index && this.sim.stage.guide.slice(k, this.index).some((q) => q.kind === 'control')) break;
        this.index = k; this.path = path;
        break;
      }
    }
    while (this.path.length && Math.hypot(nav.x[this.path[0]] - p.pos.x, nav.z[this.path[0]] - p.pos.z) < 1.6) this.path.shift();
    if (!this.path.length) return direct;
    const q = this.path[0];
    return { x: nav.x[q], z: nav.z[q], feet: nav.y[q], climb: false };
  }

  private shoot(inp: TickInput, e: EnemyState, t: number): void {
    const s = this.sim, p = s.player, d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    const missiles = p.ammo.missile > (e.isControl ? 0 : e.kind === 'turret' ? 2 : 99);
    if (missiles && p.nextFire.missile <= t && e.hp > 60 && d < 100) inp.weapon = 'missile';
    else if (p.en > (this.opts.fight ? 24 : 20) + WEAPONS.beam.enCost) inp.weapon = 'beam';
    else inp.weapon = p.ammo.machinegun > 0 ? 'machinegun' : 'beam';
    inp.fireHeld = s.lock.state === 'locked' && s.lock.targetId === e.id;
  }

  /**
   * 8方向から、飛来中の弾と最も離れられる移動方向を選ぶ。弾がなければ不規則に切り返す横滑りをする。
   * 見えている弾の現在位置と速度だけを使う（未発射の弾や敵の内部状態は参照しない）。
   */
  private dodge(e: EnemyState, t: number, gx: number, gz: number, inp: TickInput): [number, number] {
    const s = this.sim, p = s.player, ex = e.pos.x - p.pos.x, ez = e.pos.z - p.pos.z, l = Math.hypot(ex, ez) || 1;
    if (t > this.strafeAt) { this.strafe = this.strafe === 1 ? -1 : 1; this.strafeAt = t + this.rng.range(0.35, 0.85); }
    if (t < this.dodgeAt) return this.dodgeDir;
    this.dodgeAt = t + 0.1;
    const m = s.stats.horizontalSpeedMultiplier, vmax = PLAYER.glideSpeed * m, acc = GLIDE_ACCEL_GROUND * m;
    const radial = l > 55 ? 0.5 : l < 20 ? -0.5 : 0.2 * (ex * gx + ez * gz > 0 ? 1 : -1);
    const wx = (-ez / l) * this.strafe + (ex / l) * radial, wz = (ex / l) * this.strafe + (ez / l) * radial;
    const shots = s.projectiles.filter((b) => !b.fromPlayer && (p.pos.x - b.pos.x) * b.vel.x + (p.pos.z - b.pos.z) * b.vel.z > 0 && Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < 60);
    let best: [number, number] = [gx, gz], bs = -Infinity, danger = 0;
    for (let k = 0; k < 8; k++) {
      const a = p.yaw + (k * Math.PI) / 4, x = -Math.sin(a), z = -Math.cos(a);
      if (!this.walkable({ x: p.pos.x + x * 4, y: p.pos.y, z: p.pos.z + z * 4 })) continue;
      let v = (x * wx + z * wz) * 0.5 + (this.walkable({ x: p.pos.x + x * 9, y: p.pos.y, z: p.pos.z + z * 9 }) ? 0.4 : 0), hits = 0;
      // ロックを取り切れるよう、カメラと銃から狙った敵が見え続ける側へ動く
      for (const q of [2.5, 6]) if (this.rt.world.clear({ x: p.pos.x + x * q, y: p.pos.y + 1, z: p.pos.z + z * q }, e.pos) && this.rt.world.clear({ x: s.camera.pos.x + x * q, y: s.camera.pos.y, z: s.camera.pos.z + z * q }, e.pos)) v += 0.6;
      for (const b of shots) {
        // 加速度制限つきで動いた自機と、直進する弾との最接近距離
        let px = p.pos.x, pz = p.pos.z, vx = p.vel.x, vz = p.vel.z, near = Infinity;
        for (let q = 1; q <= 20; q++) {
          const h = 0.04, dx = x * vmax - vx, dz = z * vmax - vz, d = Math.hypot(dx, dz), c = d > acc * h ? (acc * h) / d : 1;
          vx += dx * c; vz += dz * c; px += vx * h; pz += vz * h;
          near = Math.min(near, Math.hypot(px - b.pos.x - b.vel.x * h * q, p.pos.y - b.pos.y - b.vel.y * h * q, pz - b.pos.z - b.vel.z * h * q));
        }
        if (near < 2.6) { hits += b.kind === 'turretBullet' ? 2 : 1; }
      }
      v -= hits * 2;
      if (v > bs) { bs = v; best = [x, z]; danger = hits; }
    }
    if (bs > -Infinity && !p.glideEnabled && p.qbImpulseRemaining <= 0) inp.glidePressed = true;
    if (danger >= 2 && p.en > 60 && t - (p.qbLastStart ?? -9) > 1.6 && this.walkable({ x: p.pos.x + best[0] * 18, y: p.pos.y, z: p.pos.z + best[1] * 18 })) inp.qbPressed = true;
    return (this.dodgeDir = best);
  }

  /** 移動方向をキーボードの8方向へ変換する。照準中でなければ視点を進行方向へ合わせて前進する */
  private steer(inp: TickInput, mx: number, mz: number, aiming: boolean, w: number): void {
    const p = this.sim.player;
    if (!aiming && !this.hiding) {
      const yaw = Math.atan2(-mx, -mz);
      inp.yaw = p.yaw + clamp(angleDelta(p.yaw, yaw), -w, w);
      if (Math.abs(angleDelta(inp.yaw, yaw)) < 0.6) inp.moveZ = 1; else inp.brakeHeld = p.grounded;
      return;
    }
    const c = Math.cos(inp.yaw), sn = Math.sin(inp.yaw), a = Math.round(Math.atan2(mx * c - mz * sn, -mx * sn - mz * c) / (Math.PI / 4)) * (Math.PI / 4);
    inp.moveZ = Math.round(Math.cos(a)); inp.moveX = Math.round(Math.sin(a));
  }

  private advance(t: number): void {
    this.arrivals.push({ id: this.node!.id, t, en: this.sim.player.en, hp: this.sim.player.hp });
    this.index++; this.bestDist = Infinity; this.progressAt = t; this.climbing = false; this.path = [];
  }
}

function distToSegment(x: number, z: number, a: readonly number[], b: readonly number[]): number {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz;
  const k = l > 0 ? clamp(((x - a[0]) * dx + (z - a[2]) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - a[0] - dx * k, z - a[2] - dz * k);
}
