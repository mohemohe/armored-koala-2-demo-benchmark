import { PLAYER, QB } from '../config/params';
import { clamp, dist, len } from '../core/math';
import type { EnemyState, FrameInfo, LockView, Projectile, SimEvent, SimView, V3 } from '../core/types';
import { Ambience } from './Ambience';
import { LoopVoice } from './LoopVoice';
import type { Mixer } from './Mixer';
import type { SoundBank } from './SoundBank';
import { SOUND_MIX, type OneShotId } from './soundMix';
import { Spatializer } from './Spatializer';
import { VoicePool, type PlayOptions } from './VoicePool';

const SOUND_SPEED = 340;
const FLYBY_RANGE = 5.5;
/** 低速の描画でも連射の間隔を保つため、フレーム内の発生時刻を再現する上限 */
const MAX_EVENT_DELAY = 0.25;
const SIGNAL_INTERVAL = 0.3;
const RINGING_SURFACES = new Set(['catwalk', 'floorGrate', 'platform', 'floorPlate']);
const DENY_SOUND = { no_lock: 'denyLock', no_en: 'denyEnergy', qb_en: 'denyEnergy', no_ammo: 'denyAmmo', qb_cooldown: 'denyCooldown' } as const satisfies Record<string, OneShotId>;
const SWITCH_SOUND = { machinegun: 'switchGun', beam: 'switchBeam', missile: 'switchMissile' } as const satisfies Record<string, OneShotId>;

/** シミュレーションの出来事と状態を効果音へ翻訳する */
export class GameSounds {
  private readonly pool: VoicePool;
  private readonly space = new Spatializer();
  private readonly ambience: Ambience;
  private readonly turbine: LoopVoice;
  private readonly air: LoopVoice;
  private readonly thrust: LoopVoice;
  private readonly missiles: LoopVoice[];
  /** 敵ごとの直前の射撃予告値 */
  private telegraphs: number[] = [];
  private readonly passed = new Set<number>();
  private lastTime = 0;
  private lastGunAt = -Infinity;
  private nextLockTick = 0;
  private nextAlarm = 0;
  private signaledAt: Partial<Record<OneShotId, number>> = {};
  private locked = false;
  private stepSide = 1;

  constructor(private readonly ctx: BaseAudioContext, bank: SoundBank, private readonly mixer: Mixer) {
    this.pool = new VoicePool(ctx, mixer, bank);
    this.ambience = new Ambience(ctx, bank, mixer, this.pool);
    this.turbine = new LoopVoice(ctx, bank, 'glideTurbine', mixer, mixer.sfx, -21, 0.08);
    this.air = new LoopVoice(ctx, bank, 'glideAir', mixer, mixer.sfx, -17, 0.05);
    this.thrust = new LoopVoice(ctx, bank, 'thrust', mixer, mixer.sfx, -14, 0.12);
    this.missiles = Array.from({ length: 3 }, () => new LoopVoice(ctx, bank, 'missileFlight', mixer, mixer.sfx, -13, 0.25));
  }

  /** 格納庫。機体は止まっており、環境音だけが鳴る */
  updateGarage(): void { this.ambience.update('garage'); }

  /** 戦闘の停止後（結果画面）。持続音だけを消し、爆発などの余韻は残す */
  settle(): void {
    this.silenceLoops();
    this.ambience.update(null);
  }

  reset(): void {
    this.pool.stopAll();
    this.silenceLoops();
    this.ambience.silence();
    this.telegraphs = [];
    this.passed.clear();
    this.lastTime = 0;
    this.lastGunAt = -Infinity;
    this.nextLockTick = 0;
    this.nextAlarm = 0;
    this.signaledAt = {};
    this.locked = false;
  }

  update(sim: SimView, frame: FrameInfo, events: readonly SimEvent[]): void {
    this.space.listen(sim, frame.pose);
    this.playEvents(sim, frame, events);
    if (frame.state === 'playing') {
      this.updateEngines(sim);
      this.updateMissiles(sim);
      this.updateThreats(sim);
      this.updateInstruments(sim);
      const theme = sim.stage.sectors.find((s) => s.id === sim.player.sectorId)?.theme;
      if (theme) this.ambience.update(theme);
    }
    this.lastTime = sim.time;
  }

  private playEvents(sim: SimView, frame: FrameInfo, events: readonly SimEvent[]): void {
    const now = this.ctx.currentTime;
    for (const e of events) this.playEvent(sim, frame, e, now + clamp(e.t - this.lastTime, 0, MAX_EVENT_DELAY));
  }

  /** 自機・計器の音 */
  private play(id: OneShotId, at: number, options: Omit<PlayOptions, 'at'> = {}): void { this.pool.play(id, { at, ...options }); }

  /** 空間内の音。minGain は遠くても残す音量 */
  private playAt(id: OneShotId, at: number, pos: V3, gain = 1, rate = 1, minGain = 0): void {
    const p = this.space.place(pos, SOUND_MIX[id].ref), level = Math.max(minGain, p.gain) * gain;
    if (level < 0.012) return;
    this.pool.play(id, { at: at + Math.min(0.3, Math.max(0, p.distance - 20) / SOUND_SPEED), gain: level, pan: p.pan, cutoff: minGain > 0 ? Math.max(p.cutoff, 2400) : p.cutoff, wet: p.wet, rate });
  }

  private playEvent(sim: SimView, frame: FrameInfo, e: SimEvent, at: number): void {
    switch (e.type) {
      case 'shot':
        if (e.weapon === 'machinegun') {
          this.play('mgShot', at, { gain: 0.9 + Math.random() * 0.2, pan: 0.12 });
          this.lastGunAt = e.t;
        } else {
          this.play('missileLaunch', at, { pan: 0.12 });
          this.mixer.duck(3, 0.15, at);
        }
        break;
      case 'beam': this.play('beamShot', at, { pan: 0.1 }); break;
      case 'impact': this.playImpact(e, at); break;
      case 'enemyShot': this.playAt(e.kind === 'guard' ? 'guardShot' : 'turretShot', at, e.pos); break;
      case 'enemyAlert': this.playAt('enemyAlert', at + Math.random() * 0.12, e.pos); break;
      case 'enemyDestroyed':
        this.playAt(e.kind === 'turret' ? 'explosionLarge' : 'explosionSmall', at, e.pos, e.kind === 'turret' ? 1 : 1.15, e.kind === 'turret' ? 1 : 0.9);
        if (e.isControl) this.playAt('controlDown', at + 0.12, e.pos, 1, 1, 0.35);
        this.mixer.duck(e.kind === 'turret' ? 5 : 3, 0.3, at);
        break;
      case 'playerHit': {
        const heavy = e.damage >= 30, side = e.from.x * Math.cos(frame.pose.yaw) - e.from.z * Math.sin(frame.pose.yaw);
        this.play(heavy ? 'hurtHeavy' : 'hurtLight', at, { pan: side * 0.6 });
        this.mixer.duck(heavy ? 5 : 3, 0.12, at);
        break;
      }
      case 'qb': {
        const side = e.dir.x * Math.cos(frame.pose.yaw) - e.dir.z * Math.sin(frame.pose.yaw);
        // 噴射は進行方向と反対側の推進器から出る
        this.play('qb', at, { pan: -side * 0.35 });
        this.mixer.duck(5, 0.2, at);
        break;
      }
      case 'jump': this.play('jump', at); break;
      case 'land': this.play(e.speed > 11.5 ? 'landHeavy' : 'landLight', at, { gain: clamp(Math.abs(e.speed) / 11, 0.35, 1.15) }); break;
      case 'glide':
        // QB後の自動移行は噴射音の減衰がそのまま担う
        if (!e.on) this.play('glideOff', at); else if (!e.auto) this.play('glideOn', at);
        break;
      case 'thrust': if (e.on) this.play('thrustOn', at); break;
      case 'step': this.playStep(sim, at); break;
      case 'weaponSwitch': this.play(SWITCH_SOUND[e.weapon], at); break;
      case 'deny': this.playThrottled(DENY_SOUND[e.reason], at); break;
      case 'lock':
        this.playLock(sim, e.phase, e.targetId, at);
        break;
      case 'barrierOpen': {
        const b = sim.stage.barriers.find((x) => x.id === e.barrierId);
        this.play('unlock', at + 0.45);
        if (b) this.playAt('barrierOpen', at + 0.1, { x: (b.min[0] + b.max[0]) / 2, y: b.min[1] + 2, z: (b.min[2] + b.max[2]) / 2 }, 1, 1, 0.3);
        break;
      }
      case 'gateOpen':
        this.play('gateOpen', at + 1.1);
        this.mixer.duck(6, 1.2, at + 1.1);
        break;
      case 'sector': this.play('sectorEnter', at); break;
      case 'failed':
        this.play('powerDown', at + 0.05);
        if (e.reason === 'destroyed') this.play('explosionLarge', at);
        break;
      case 'cleared': break;
    }
  }

  private playImpact(e: Extract<SimEvent, { type: 'impact' }>, at: number): void {
    if (e.target === 'player') return; // playerHit が担う
    if (e.source === 'missile') { this.playAt('explosionSmall', at, e.pos); return; }
    if (e.target === 'enemy') {
      if (e.source === 'beam') this.playAt('hitBeam', at, e.pos);
      this.playAt('hitArmor', at, e.pos, e.source === 'beam' ? 0.7 : 1);
      return;
    }
    if (e.source === 'beam') this.playAt('hitBeam', at, e.pos, 0.8);
    else if (e.source === 'turretBullet') this.playAt('hitStage', at, e.pos, 1.6, 0.62);
    else this.playAt('hitStage', at, e.pos);
  }

  private playStep(sim: SimView, at: number): void {
    const p = sim.player, quad = sim.loadout.legs === 'quadruped', effort = clamp(Math.hypot(p.vel.x, p.vel.z) / PLAYER.walkSpeed, 0.45, 1);
    this.stepSide = -this.stepSide;
    this.play(quad ? 'stepQuad' : 'stepBiped', at, { gain: 0.6 + 0.4 * effort, pan: this.stepSide * 0.14 });
    const surface = this.space.surfaceBelow({ x: p.pos.x, y: p.pos.y - PLAYER.height / 2, z: p.pos.z });
    if (surface && RINGING_SURFACES.has(surface)) this.play('stepMetal', at, { gain: effort * (surface === 'floorPlate' ? 0.5 : 1), pan: this.stepSide * 0.2, rate: quad ? 1.3 : 1 });
  }

  /** 喪失音は、完了したロックを失ったときははっきり、取得途中なら控えめに鳴らす。撃破による解除では鳴らさない */
  private playLock(sim: SimView, phase: 'start' | 'complete' | 'lost', targetId: string, at: number): void {
    if (phase === 'complete') {
      this.locked = true;
      this.play('lockDone', at);
    } else if (phase === 'lost') {
      const alive = sim.enemies.some((e) => e.id === targetId && e.alive);
      if (alive) this.playThrottled('lockLost', at, this.locked ? 1 : 0.4);
      this.locked = false;
    }
  }

  /** 押し続けや明滅で連発される信号音を一定間隔に間引く */
  private playThrottled(id: OneShotId, at: number, gain = 1): void {
    if (at - (this.signaledAt[id] ?? -Infinity) < SIGNAL_INTERVAL) return;
    this.signaledAt[id] = at;
    this.play(id, at, { gain });
  }

  /** グライド・飛行の持続音と、連射終わりの残響 */
  private updateEngines(sim: SimView): void {
    const p = sim.player, speed = Math.hypot(p.vel.x, p.vel.z), gliding = p.horizontalMode !== 'walk' || p.glideEnabled;
    const drive = clamp(speed / PLAYER.glideSpeed, 0, 1), rush = clamp((speed - PLAYER.glideSpeed) / (QB.speed - PLAYER.glideSpeed), 0, 1);
    this.turbine.set({ gain: gliding ? 0.45 + 0.55 * drive + 0.5 * rush : 0, rate: 0.72 + 0.3 * drive + 0.55 * rush, cutoff: 1400 + 3200 * drive + 9000 * rush }, gliding ? 0.07 : 0.16);
    this.air.set({ gain: clamp((speed - 9) / 26, 0, 1) * 0.8 + rush * 0.9, rate: 0.85 + 0.2 * drive + 0.35 * rush, cutoff: 900 + 2600 * drive + 9000 * rush }, 0.08);
    this.thrust.set({ gain: p.thrusting ? 1 : 0, rate: 0.95 + clamp(p.vel.y, -8, 8) * 0.012 }, p.thrusting ? 0.04 : 0.1);
    if (this.lastGunAt > 0 && sim.time - this.lastGunAt > 0.13) {
      this.play('mgTail', this.ctx.currentTime);
      this.lastGunAt = -Infinity;
    }
  }

  private updateMissiles(sim: SimView): void {
    const flying = sim.projectiles.filter((p) => p.alive && p.kind === 'missile').slice(-this.missiles.length);
    this.missiles.forEach((loop, i) => {
      const m = flying[i];
      if (!m) { loop.set({ gain: 0 }, 0.03); return; }
      const place = this.space.place(m.pos, 14), closing = this.closingSpeed(m, sim.camera.pos);
      loop.set({ gain: place.gain, pan: place.pan, cutoff: place.cutoff, rate: SOUND_SPEED / (SOUND_SPEED - clamp(closing, -120, 120)) }, 0.05);
    });
  }

  /** 弾が point へ近づく速さ（遠ざかるときは負） */
  private closingSpeed(p: Projectile, point: V3): number {
    const dx = point.x - p.pos.x, dy = point.y - p.pos.y, dz = point.z - p.pos.z;
    return (dx * p.vel.x + dy * p.vel.y + dz * p.vel.z) / (Math.hypot(dx, dy, dz) || 1);
  }

  /** 射撃予告と、至近を通過する敵弾 */
  private updateThreats(sim: SimView): void {
    const now = this.ctx.currentTime;
    for (const e of sim.enemies) this.watchTelegraph(e, now);
    for (const p of sim.projectiles) {
      if (p.fromPlayer || this.passed.has(p.id) || dist(p.pos, sim.player.pos) > FLYBY_RANGE + len(p.vel) * 0.02) continue;
      if (this.closingSpeed(p, sim.player.pos) > 0) continue;
      this.passed.add(p.id);
      this.playAt('flyby', now, p.pos, p.kind === 'turretBullet' ? 1.3 : 1, p.kind === 'turretBullet' ? 0.75 : 1);
    }
    if (this.passed.size > 64) for (const id of this.passed) if (!sim.projectiles.some((p) => p.id === id)) this.passed.delete(id);
  }

  private watchTelegraph(e: EnemyState, now: number): void {
    const before = this.telegraphs[e.index] ?? 0, value = e.alive ? e.telegraph : 0;
    this.telegraphs[e.index] = value;
    if (value > 0 && before <= 0) this.playAt(e.kind === 'guard' ? 'guardCharge' : 'turretCharge', now, e.pos);
  }

  /** ロック取得中の断続音と低HP警告 */
  private updateInstruments(sim: SimView): void {
    const now = this.ctx.currentTime, hp = sim.player.hp / PLAYER.maxHp;
    if (sim.lock.state === 'acquiring' && now >= this.nextLockTick) this.tickLock(sim.lock, now);
    if (hp > 0 && hp <= 0.3 && now >= this.nextAlarm) {
      this.play('alarm', now, { rate: hp <= 0.15 ? 1.12 : 1 });
      this.nextAlarm = now + (hp <= 0.15 ? 0.75 : 1.5);
    }
  }

  private tickLock(lock: LockView, now: number): void {
    this.play('lockTick', now, { rate: 0.9 + 0.35 * lock.progress });
    this.nextLockTick = now + 0.15 - 0.09 * lock.progress;
  }

  private silenceLoops(): void { for (const loop of [this.turbine, this.air, this.thrust, ...this.missiles]) loop.silence(); }
}
