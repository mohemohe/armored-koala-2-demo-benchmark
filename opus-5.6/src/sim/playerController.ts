import {
  GLIDE_ACCEL_AIR, GLIDE_ACCEL_GROUND, GRAVITY, GUN_LENGTH, GUN_PIVOT_LOCAL, PLAYER, QB, WEAPONS,
  type EffectiveStats,
} from '../config/params';
import type { PlayerState, SimEvent, V3 } from '../core/types';
import { addScaled, forwardFrom, rightFrom, v3 } from '../core/math';
import type { CollisionWorld } from './collision';
import type { TickInput } from './input';

const HH = PLAYER.height / 2;
const EPS = 1e-9;
/** 接地中に下り斜面・小段差へ吸着する距離 */
const SNAP = 0.45;

export function createPlayer(start: V3, yaw: number, stats: EffectiveStats): PlayerState {
  const pos = { x: start.x, y: start.y + HH, z: start.z };
  const p: PlayerState = {
    pos, prev: { ...pos }, vel: v3(), yaw, pitch: 0, grounded: true, hp: PLAYER.maxHp, en: stats.maxEn,
    weapon: 'machinegun', ammo: { machinegun: WEAPONS.machinegun.ammo, missile: WEAPONS.missile.ammo },
    nextFire: { machinegun: 0, beam: 0, missile: 0 },
    horizontalMode: 'walk', verticalMode: 'grounded', glideEnabled: false, glideDir: { x: 0, z: 0 }, desiredDir: { x: 0, z: 0 },
    braking: false, qbCount: 0, qbLastStart: null, qbImpulseRemaining: 0, qbDir: { x: 0, z: 0 }, lastEnSpent: null, thrusting: false,
    gunPivot: v3(), gunDir: forwardFrom(yaw, 0), muzzle: v3(), triggerHeld: false, sectorId: null,
  };
  updateGunPivot(p);
  p.muzzle = addScaled(p.gunPivot, p.gunDir, GUN_LENGTH);
  return p;
}

export function updateGunPivot(p: PlayerState): void {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), l = GUN_PIVOT_LOCAL;
  p.gunPivot.x = p.pos.x + l.x * c + l.z * s;
  p.gunPivot.y = p.pos.y - HH + l.y;
  p.gunPivot.z = p.pos.z - l.x * s + l.z * c;
}

/**
 * 自機の移動とENの管理。
 * 水平（通常/グライド/QB）と垂直（接地/飛行/落下）を独立に扱い、
 * QB噴射終了・目標速度到達・飛行開始・EN枯渇・回復開始の時刻で刻みを分割して解析的に積分する。
 */
export class PlayerController {
  /** Space 押下の継続時間（離している間は 0） */
  private holdTime = 0;
  private jumpHeld = false;
  /** EN枯渇後は Space を離すまで飛行を再開しない */
  private flightExhausted = false;
  private inputDir = { x: 0, z: 0 };
  private hasInput = false;
  private brake = false;
  private strideDistance = 0;
  distance = 0;

  constructor(
    private readonly p: PlayerState, private readonly stats: EffectiveStats,
    private readonly world: CollisionWorld, private readonly emit: (e: SimEvent) => void,
  ) {}

  /** 刻みの先頭で入力を反映する。QB の費用は他の消費より先に判定する。 */
  applyInput(inp: TickInput, t: number): void {
    const p = this.p;
    p.yaw = inp.yaw;
    p.pitch = inp.pitch;
    const f = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) }, r = rightFrom(p.yaw);
    const dx = f.x * inp.moveZ + r.x * inp.moveX, dz = f.z * inp.moveZ + r.z * inp.moveX;
    const l = Math.hypot(dx, dz);
    this.hasInput = l > 1e-6;
    this.inputDir.x = this.hasInput ? dx / l : 0;
    this.inputDir.z = this.hasInput ? dz / l : 0;
    this.brake = inp.brakeHeld;

    if (inp.jumpPressed || (inp.jumpHeld && !this.jumpHeld)) {
      this.holdTime = 0;
      this.flightExhausted = false;
      if (p.grounded) {
        p.vel.y = PLAYER.jumpSpeed;
        p.grounded = false;
        this.emit({ type: 'jump', t });
      }
    }
    this.jumpHeld = inp.jumpHeld;
    if (!inp.jumpHeld) this.holdTime = 0;

    if (inp.qbPressed) this.tryQuickBoost(f, t);
    if (p.qbImpulseRemaining <= 0) {
      if (inp.glidePressed && !this.brake) {
        p.glideEnabled = !p.glideEnabled;
        if (p.glideEnabled) this.setGlideDir(this.hasInput ? this.inputDir : f);
        this.emit({ type: 'glide', on: p.glideEnabled, auto: false, t });
      }
      this.applyModeInput(t);
    }
    this.refreshModes();
  }

  private setGlideDir(d: { x: number; z: number }): void { this.p.glideDir.x = d.x; this.p.glideDir.z = d.z; }

  /** 噴射中以外に有効な、ブレーキとグライド方向の入力 */
  private applyModeInput(t: number): void {
    const p = this.p;
    if (this.brake) {
      if (p.glideEnabled) this.emit({ type: 'glide', on: false, auto: false, t });
      p.glideEnabled = false;
    } else if (p.glideEnabled && this.hasInput) this.setGlideDir(this.inputDir);
  }

  private tryQuickBoost(forward: { x: number; z: number }, t: number): void {
    const p = this.p;
    if (this.brake) return;
    if (p.qbLastStart !== null && t - p.qbLastStart < QB.cooldownSeconds - EPS) { this.emit({ type: 'deny', reason: 'qb_cooldown', t }); return; }
    if (p.en < QB.enCost - EPS) { this.emit({ type: 'deny', reason: 'qb_en', t }); return; }
    const d = this.hasInput ? this.inputDir : forward;
    const speed = QB.speed * this.stats.horizontalSpeedMultiplier;
    p.en = Math.max(0, p.en - QB.enCost);
    p.lastEnSpent = t;
    p.qbLastStart = t;
    p.qbImpulseRemaining = QB.impulseSeconds;
    p.qbCount++;
    p.qbDir.x = d.x; p.qbDir.z = d.z;
    this.setGlideDir(d);
    p.vel.x = d.x * speed; p.vel.z = d.z * speed;
    this.emit({ type: 'qb', pos: { ...p.pos }, dir: { ...p.qbDir }, t });
  }

  /** 時刻 t から h 秒進める */
  advance(t: number, h: number): void {
    const p = this.p;
    let done = 0;
    for (let guard = 0; guard < 64 && h - done > 1e-12; guard++) {
      const now = t + done;
      let s = h - done;
      if (p.qbImpulseRemaining > 0) s = Math.min(s, p.qbImpulseRemaining);
      let thrust = false;
      if (this.jumpHeld && !this.flightExhausted) {
        if (this.holdTime < PLAYER.flyHoldSeconds - EPS) s = Math.min(s, PLAYER.flyHoldSeconds - this.holdTime);
        else if (p.en > EPS) { thrust = true; s = Math.min(s, p.en / PLAYER.flyEnPerSecond); }
        else this.flightExhausted = true;
      }
      const regenAt = p.lastEnSpent === null ? -Infinity : p.lastEnSpent + PLAYER.regenDelaySeconds;
      if (now < regenAt - EPS) s = Math.min(s, regenAt - now);
      if (thrust !== p.thrusting) { p.thrusting = thrust; this.emit({ type: 'thrust', on: thrust, t: now }); }

      const wasGrounded = p.grounded && !thrust;
      this.move(s, thrust, now + s);

      if (this.jumpHeld) this.holdTime += s;
      if (thrust) {
        p.en -= PLAYER.flyEnPerSecond * s;
        if (p.en <= EPS) { p.en = 0; this.flightExhausted = true; }
        p.lastEnSpent = now + s;
      } else if (wasGrounded && p.grounded && now >= regenAt - EPS) {
        p.en = Math.min(this.stats.maxEn, p.en + this.stats.regenPerSecond * s);
      }
      if (p.qbImpulseRemaining > 0) {
        p.qbImpulseRemaining -= s;
        if (p.qbImpulseRemaining <= EPS) {
          p.qbImpulseRemaining = 0;
          p.glideEnabled = true;
          this.emit({ type: 'glide', on: true, auto: true, t: now + s });
          this.applyModeInput(now + s);
        }
      }
      done += s;
    }
    this.refreshModes();
  }

  private move(s: number, thrust: boolean, tEnd: number): void {
    const p = this.p, mult = this.stats.horizontalSpeedMultiplier;
    const airborne = !p.grounded || thrust;
    // ── 水平 ──
    let dx: number, dz: number;
    if (p.qbImpulseRemaining > 0) {
      dx = p.vel.x * s; dz = p.vel.z * s;
    } else {
      let ux = 0, uz = 0, accel: number;
      if (p.glideEnabled) {
        const v = (airborne ? PLAYER.airSpeed : PLAYER.glideSpeed) * mult;
        ux = p.glideDir.x * v; uz = p.glideDir.z * v;
        accel = (airborne ? GLIDE_ACCEL_AIR : GLIDE_ACCEL_GROUND) * mult;
      } else {
        if (!this.brake && this.hasInput) {
          const v = (airborne ? PLAYER.airSpeed : PLAYER.walkSpeed) * mult;
          ux = this.inputDir.x * v; uz = this.inputDir.z * v;
        }
        accel = PLAYER.walkAccel * mult;
      }
      const ex = ux - p.vel.x, ez = uz - p.vel.z, e = Math.hypot(ex, ez), reach = e / accel;
      if (reach <= s) {
        dx = (p.vel.x + ux) * 0.5 * reach + ux * (s - reach);
        dz = (p.vel.z + uz) * 0.5 * reach + uz * (s - reach);
        p.vel.x = ux; p.vel.z = uz;
      } else {
        const nx = p.vel.x + (ex / e) * accel * s, nz = p.vel.z + (ez / e) * accel * s;
        dx = (p.vel.x + nx) * 0.5 * s; dz = (p.vel.z + nz) * 0.5 * s;
        p.vel.x = nx; p.vel.z = nz;
      }
    }
    // ── 垂直 ──
    let dy = 0;
    if (thrust) {
      const e = PLAYER.flySpeed - p.vel.y, reach = Math.abs(e) / PLAYER.flyAccel;
      if (reach <= s) {
        dy = (p.vel.y + PLAYER.flySpeed) * 0.5 * reach + PLAYER.flySpeed * (s - reach);
        p.vel.y = PLAYER.flySpeed;
      } else {
        const ny = p.vel.y + Math.sign(e) * PLAYER.flyAccel * s;
        dy = (p.vel.y + ny) * 0.5 * s;
        p.vel.y = ny;
      }
    } else if (!p.grounded) {
      dy = p.vel.y * s - 0.5 * GRAVITY * s * s;
      p.vel.y -= GRAVITY * s;
    } else p.vel.y = 0;

    const wasGrounded = p.grounded, fall = p.vel.y;
    const x0 = p.pos.x, z0 = p.pos.z;
    const res = this.world.moveBody(p.pos, PLAYER.radius, HH, { x: dx, y: dy, z: dz }, p.vel, PLAYER.stepHeight);
    p.pos.x = res.x; p.pos.y = res.y; p.pos.z = res.z;
    this.distance += Math.hypot(res.x - x0, res.z - z0);

    if (thrust || p.vel.y > EPS) p.grounded = false;
    else if (wasGrounded) {
      const g = this.world.groundBelow(p.pos.x, p.pos.y - HH, p.pos.z, PLAYER.radius, SNAP);
      if (g !== null) { p.pos.y = g + HH; p.grounded = true; } else p.grounded = false;
    } else if (res.grounded) {
      p.grounded = true;
      p.vel.y = 0;
      this.emit({ type: 'land', speed: Math.max(0, -fall), t: tEnd });
    }

    if (p.grounded && !p.glideEnabled && p.qbImpulseRemaining <= 0) {
      this.strideDistance += Math.hypot(res.x - x0, res.z - z0);
      if (this.strideDistance > 2.9) { this.strideDistance = 0; this.emit({ type: 'step', t: tEnd }); }
    }
  }

  private refreshModes(): void {
    const p = this.p;
    p.braking = this.brake && p.qbImpulseRemaining <= 0;
    if (p.qbImpulseRemaining > 0) {
      p.horizontalMode = 'quickboost';
      p.desiredDir.x = p.qbDir.x; p.desiredDir.z = p.qbDir.z;
    } else if (p.glideEnabled) {
      p.horizontalMode = 'glide';
      p.desiredDir.x = p.glideDir.x; p.desiredDir.z = p.glideDir.z;
    } else {
      p.horizontalMode = 'walk';
      const on = this.hasInput && !this.brake;
      p.desiredDir.x = on ? this.inputDir.x : 0; p.desiredDir.z = on ? this.inputDir.z : 0;
    }
    p.verticalMode = p.thrusting ? 'flying' : p.grounded ? 'grounded' : p.vel.y > 0 ? 'rising' : 'falling';
  }
}
