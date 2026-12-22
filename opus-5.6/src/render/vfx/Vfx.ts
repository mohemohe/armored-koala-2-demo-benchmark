import * as THREE from 'three';
import { PLAYER, SIM_DT } from '../../config/params';
import type { BarrierDef, FrameInfo, PlayerState, SimEvent, SimView, V3 } from '../../core/types';
import type { RenderContext } from '../context';
import { thrustersOf, type Thruster } from '../mech/thrusters';
import { Beams } from './Beams';
import { Debris } from './Debris';
import { Decals } from './Decals';
import { Effects } from './Effects';
import { GlowSprites } from './GlowSprites';
import { LightPool } from './LightPool';
import { ParticlePool } from './ParticlePool';
import { ProjectileView } from './ProjectileView';
import { createPuffMaterial, createSharedUniforms, createSparkMaterial } from './shaders';
import { SurfaceProbe } from './SurfaceProbe';
import { createPuffAtlas } from './textures';
import { Trails, type TrailStyle } from './Trails';

const SMOLDER_SECONDS = 7;
const SMOLDER_SLOTS = 12;
/** これより遠い出来事の粒子は省く */
const EVENT_RANGE = 220;

/** 噴射口から後ろへ残る光の帯。色は炎に合わせて毎フレーム書き換える */
const PLUME: TrailStyle = { core: [0, 0, 0], width: 0.1, coreTime: 0.08, tail: [0, 0, 0], tailTime: 0.2, gravity: 0, minPx: 0 };
/** 噴流が噴射口を離れる速さ(m/s) */
const JET_SPEED = 13;
/** QB の後、光が残る秒数 */
const BOOST_FADE = 0.3;
/** 気流の線を出し始める速さ(m/s) */
const WIND_SPEED = 13;

interface Smolder { x: number; y: number; z: number; age: number; wait: number }

/** 戦闘エフェクトの窓口。シミュレーションの出来事と実状態を読み取り、演出へ振り分ける。 */
export class Vfx {
  readonly root = new THREE.Group();
  private readonly shared = createSharedUniforms();
  private readonly puffs: ParticlePool;
  private readonly sparks: ParticlePool;
  private readonly decals: Decals;
  private readonly debris: Debris;
  private readonly beams: Beams;
  private readonly lights: LightPool;
  private readonly probe = new SurfaceProbe();
  private readonly fx: Effects;
  private readonly projectiles: ProjectileView;
  private readonly trails: Trails;
  private readonly glows: GlowSprites;
  private readonly smolders: Smolder[] = [];
  private readonly at: V3 = { x: 0, y: 0, z: 0 };
  /** 移動距離・時間に応じて等間隔に放出するための繰り越し */
  private glideRun = 0;
  private skidRun = 0;
  private windRun = 0;
  /** QB の余韻 0..1 */
  private boost = 0;
  private boostRun = 0;
  private readonly forward = new THREE.Vector3();
  private thrustRun = 0;
  private barrierRun = 0;
  private time = 0;

  constructor(private readonly ctx: RenderContext) {
    this.root.name = 'vfx';
    const atlas = createPuffAtlas(Math.min(4, ctx.quality.anisotropy));
    this.decals = new Decals(this.shared, atlas, 5);
    this.puffs = new ParticlePool(1536, createPuffMaterial(this.shared, atlas), 20);
    this.sparks = new ParticlePool(2560, createSparkMaterial(this.shared), 22);
    this.beams = new Beams(this.shared, 23);
    this.debris = new Debris(ctx);
    this.lights = new LightPool(() => ctx.quality.dynamicLights);
    this.fx = new Effects(ctx, {
      puffs: this.puffs, sparks: this.sparks, decals: this.decals, debris: this.debris, beams: this.beams, lights: this.lights, probe: this.probe,
    });
    this.trails = new Trails(256, this.shared, 24);
    this.glows = new GlowSprites(256, this.shared, 25);
    this.projectiles = new ProjectileView(ctx, this.trails, this.glows, this.fx);
    this.root.add(this.decals.mesh, this.debris.root, this.puffs.mesh, this.sparks.mesh, this.beams.mesh, this.trails.mesh, this.glows.mesh, this.lights.root, this.projectiles.root);
  }

  update(sim: SimView, frame: FrameInfo, events: readonly SimEvent[], camera: THREE.PerspectiveCamera): void {
    const dt = frame.dt;
    this.probe.setStage(sim.stage);
    this.time += dt;
    this.fx.time = this.time;
    this.shared.uTime.value = this.time;
    this.shared.uAspect.value = camera.aspect;
    this.shared.uPxScale.value = this.ctx.targetHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
    this.puffs.tick(this.time);
    this.sparks.tick(this.time);
    this.lights.update(dt);

    const p = sim.player, a = frame.alpha;
    const x = p.prev.x + (p.pos.x - p.prev.x) * a, y = p.prev.y + (p.pos.y - p.prev.y) * a, z = p.prev.z + (p.pos.z - p.prev.z) * a;
    const renderTime = sim.time - (1 - a) * SIM_DT;
    for (const e of events) this.handle(e, sim, x, y, z, renderTime, camera.position);
    this.trails.begin(); this.glows.begin();
    this.projectiles.update(sim, a, dt, events);
    this.thrusters(p, dt);
    this.trails.end(); this.glows.end();
    if (dt > 0) {
      this.playerMotion(p, x, y, z, dt);
      this.wind(p, x, y, z, camera, dt);
      this.barriers(sim, dt, camera.position);
      this.smolder(dt);
    }
    this.debris.update(dt, this.probe);
    this.puffs.commit();
    this.sparks.commit();
  }

  private floorUnder(x: number, y: number, z: number, maxDrop: number): number | null { return this.probe.floor(x, y, z, maxDrop); }

  /** 銃は機体とともに動くため、発射位置を描画時刻まで機体速度で進めて銃口に重ねる。 */
  private muzzleAt(e: { t: number }, pos: V3, vel: V3, renderTime: number): V3 {
    const k = Math.max(0, renderTime - e.t);
    this.at.x = pos.x + vel.x * k; this.at.y = pos.y + vel.y * k; this.at.z = pos.z + vel.z * k;
    return this.at;
  }

  private handle(e: SimEvent, sim: SimView, x: number, y: number, z: number, renderTime: number, cam: V3): void {
    const fx = this.fx, p = sim.player, feet = y - PLAYER.height / 2;
    const far = (q: V3): boolean => Math.abs(q.x - cam.x) > EVENT_RANGE || Math.abs(q.z - cam.z) > EVENT_RANGE;
    switch (e.type) {
      case 'shot': {
        const m = this.muzzleAt(e, e.pos, p.vel, renderTime);
        if (e.weapon === 'machinegun') fx.machinegunShot(m, e.dir, p.vel); else fx.missileLaunch(m, e.dir, p.vel);
        break;
      }
      case 'beam': fx.beamShot(e.from, e.to, e.hit, p.vel); break;
      case 'enemyShot': if (!far(e.pos)) fx.enemyShot(e.kind, e.pos, e.dir); break;
      case 'impact':
        if (far(e.pos)) break;
        if (e.target === 'enemy') fx.impactEnemy(e.pos, e.normal, e.source);
        else if (e.target === 'player') fx.impactPlayer(this.muzzleAt(e, e.pos, p.vel, renderTime), e.normal, e.source, p.vel);
        else fx.impactStage(e.pos, e.normal, e.source, !this.onBarrier(sim, e.pos));
        break;
      case 'enemyDestroyed': {
        if (far(e.pos)) break;
        const floor = this.floorUnder(e.pos.x, e.pos.y, e.pos.z, 5);
        fx.enemyDestroyed(e.kind, e.isControl, e.pos, floor);
        if (this.smolders.length >= SMOLDER_SLOTS) this.smolders.shift();
        this.smolders.push({ x: e.pos.x, y: floor ?? e.pos.y - 1.6, z: e.pos.z, age: 0, wait: 0.4 });
        break;
      }
      case 'qb':
        this.boost = 1; this.boostRun = 0;
        fx.quickBoost({ x, y, z }, e.dir, p.grounded ? this.floorUnder(x, feet + 0.6, z, 1.6) : null);
        break;
      case 'land': { const f = this.floorUnder(x, feet + 0.8, z, 2); if (f !== null) fx.land(x, f, z, Math.abs(e.speed)); break; }
      case 'jump': { const f = this.floorUnder(x, feet + 0.4, z, 2.5); if (f !== null) fx.jump(x, f, z); break; }
      case 'step': { const f = this.floorUnder(x, feet + 0.6, z, 1.5); if (f !== null) fx.step(x, f, z); break; }
      case 'barrierOpen': { const b = sim.stage.barriers.find((d) => d.id === e.barrierId); if (b) fx.barrierUnlock(b); break; }
      case 'gateOpen': fx.barrierUnlock(sim.stage.finalGate); break;
      case 'failed': if (e.reason === 'destroyed') fx.explosion(x, y, z, 1.5, null); break;
    }
  }

  /** 動く隔壁に当たった弾は、弾痕が宙に残らないよう痕を付けない。 */
  private onBarrier(sim: SimView, p: V3): boolean {
    const inside = (b: BarrierDef): boolean => p.x > b.min[0] - 0.12 && p.x < b.max[0] + 0.12 && p.z > b.min[2] - 0.12 && p.z < b.max[2] + 0.12
      && p.y > b.min[1] - 0.12 && p.y < b.max[1] + b.lift + 0.12;
    return sim.stage.barriers.some(inside) || inside(sim.stage.finalGate);
  }

  private playerMotion(p: PlayerState, x: number, y: number, z: number, dt: number): void {
    const speed = Math.hypot(p.vel.x, p.vel.z), feet = y - PLAYER.height / 2, rig = thrustersOf(this.ctx);
    if (p.grounded && p.braking && speed > 4) {
      // 制動: 足元から進む先へ火花と粉塵が噴き出す
      this.skidRun = Math.min(this.skidRun + dt, 0.1);
      const floor = this.skidRun >= 0.016 ? this.floorUnder(x, feet + 0.6, z, 1.6) : null;
      for (; this.skidRun >= 0.016; this.skidRun -= 0.016) {
        if (floor === null) continue;
        if (rig) for (const f of rig.feet) this.fx.skid(f.x, floor, f.z, p.vel.x, p.vel.z); else this.fx.skid(x, floor, z, p.vel.x, p.vel.z);
      }
    } else if (p.grounded && speed > 11 && p.glideEnabled) {
      this.glideRun = Math.min(this.glideRun + speed * dt, 8);
      const step = 0.8, floor = this.glideRun >= step ? this.floorUnder(x, feet + 0.6, z, 1.6) : null;
      for (; this.glideRun >= step; this.glideRun -= step) {
        const back = (this.glideRun - step) / speed;
        if (floor !== null) this.fx.glideDust(x - p.vel.x * back, floor, z - p.vel.z * back, p.vel.x, p.vel.z);
      }
    }
    if (p.thrusting) {
      this.thrustRun = Math.min(this.thrustRun + dt, 0.2);
      const step = 0.036, floor = this.thrustRun >= step ? this.floorUnder(x, feet + 0.3, z, 9) : null;
      for (let i = 0; this.thrustRun >= step; this.thrustRun -= step, i++) {
        const t = rig?.main[i & 1];
        if (t) this.fx.thrustSmoke(t.pos.x + t.dir.x * 1.4, t.pos.y + t.dir.y * 1.4, t.pos.z + t.dir.z * 1.4, feet, p.vel.x, p.vel.z, floor);
        else this.fx.thrustSmoke(x, feet + 0.7, z, feet, p.vel.x, p.vel.z, floor);
      }
    }
    // QB の軌跡に残る光。噴射口の実位置から世界に置いていく
    if (rig && p.qbImpulseRemaining > 0) {
      this.boostRun = Math.min(this.boostRun + speed * dt, 6);
      for (; this.boostRun >= 0.55; this.boostRun -= 0.55) {
        const back = this.boostRun / Math.max(1, speed);
        for (const t of rig.main) this.fx.afterglow(t.pos.x - p.vel.x * back, t.pos.y, t.pos.z - p.vel.z * back, p.vel.x, p.vel.z);
      }
    }
  }

  /** 噴射口の光芒・後ろへ引く光の帯・床と機体を照らす灯を、炎の実位置に置く */
  private thrusters(p: PlayerState, dt: number): void {
    const rig = thrustersOf(this.ctx);
    if (!rig) return;
    if (p.qbImpulseRemaining <= 0) this.boost = Math.max(0, this.boost - dt / BOOST_FADE);
    const plume = (t: Thruster, size: number, bright: number): void => {
      if (t.power < 0.04) return;
      const k = Math.min(1.5, t.power), { r, g, b } = t.color, j = JET_SPEED * k, l = bright * k * (0.88 + 0.12 * Math.sin(this.time * 71 + size * 40));
      // 光芒は噴流の中ほどに置き、真後ろからでも太さが分かるようにする
      this.glows.add(t.pos.x + t.dir.x * 0.25, t.pos.y + t.dir.y * 0.25, t.pos.z + t.dir.z * 0.25, size * (0.75 + 0.35 * k), r * l * 0.8 + 0.1 * l, g * l * 0.8 + 0.1 * l, b * l * 0.8 + 0.1 * l, 3);
      PLUME.core[0] = r * l * 1.1; PLUME.core[1] = g * l * 1.1; PLUME.core[2] = b * l * 1.1;
      PLUME.tail[0] = r * l * 0.3; PLUME.tail[1] = g * l * 0.3; PLUME.tail[2] = b * l * 0.3;
      PLUME.width = size * 0.11; PLUME.tailTime = 0.12 + 0.1 * this.boost;
      this.trails.add(t.pos.x, t.pos.y, t.pos.z, p.vel.x - t.dir.x * j, p.vel.y - t.dir.y * j, p.vel.z - t.dir.z * j, 1, 0, PLUME);
    };
    const [a, b] = rig.main;
    plume(a, 0.95, 0.85); plume(b, 0.95, 0.85);
    for (const t of rig.side) plume(t, 0.6, 0.75);
    const power = Math.max(a.power, b.power), lead = rig.side[0].power > rig.side[1].power ? rig.side[0] : rig.side[1], side = lead.power > power;
    if (dt <= 0) return;
    if (side) this.lights.hold(lead.pos.x + lead.dir.x, lead.pos.y + lead.dir.y, lead.pos.z + lead.dir.z, lead.color.r, lead.color.g, lead.color.b, 9 * lead.power, 12);
    else if (power > 0.05) {
      const c = a.color, d = 1.3;
      this.lights.hold((a.pos.x + b.pos.x) / 2 + a.dir.x * d, (a.pos.y + b.pos.y) / 2 + a.dir.y * d, (a.pos.z + b.pos.z) / 2 + a.dir.z * d, c.r, c.g, c.b, (10 + 4 * this.boost) * power, 14);
    }
  }

  /** 速さを感じさせる気流の線。画面の中央（照準）を避け、視界の縁だけに置く */
  private wind(p: PlayerState, x: number, y: number, z: number, camera: THREE.PerspectiveCamera, dt: number): void {
    const v = p.vel, speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z), falling = !p.grounded && !p.thrusting && v.y < -5;
    if (speed < WIND_SPEED && !falling) { this.windRun = 0; return; }
    this.windRun = Math.min(this.windRun + dt * (falling ? 60 : 16 + (speed - WIND_SPEED) * 3), 14);
    const f = camera.getWorldDirection(this.forward), e = camera.matrixWorld.elements;
    // 横へ動く線は画面を横切るので、照準の高さを空けて上下の帯だけに置く
    const sideways = Math.abs(v.x * e[0] + v.z * e[2]) > speed * 0.4;
    for (; this.windRun >= 1; this.windRun--) {
      if (falling) { this.fx.updraft(x, y, z, v.y); continue; }
      const d = 6 + Math.random() * 15, s = Math.random() < 0.5 ? -1 : 1, across = s * (0.5 + Math.random() * 0.6) * d, up = (sideways ? (Math.random() < 0.6 ? 1 : -1) * (0.24 + Math.random() * 0.3) : Math.random() * 0.7 - 0.3) * d;
      this.fx.windStreak(camera.position.x + f.x * d + e[0] * across + e[4] * up, camera.position.y + f.y * d + e[1] * across + e[5] * up, camera.position.z + f.z * d + e[2] * across + e[6] * up, v, speed, this.boost);
    }
  }

  private barriers(sim: SimView, dt: number, cam: V3): void {
    this.barrierRun = Math.min(this.barrierRun + dt, 0.2);
    const n = Math.floor(this.barrierRun / 0.045);
    this.barrierRun -= n * 0.045;
    if (n === 0) return;
    const emit = (def: BarrierDef, open: boolean, openness: number): void => {
      if (!open || openness <= 0 || openness >= 1) return;
      if (Math.abs(def.min[0] - cam.x) > 140 || Math.abs(def.min[2] - cam.z) > 140) return;
      for (let i = 0; i < n; i++) this.fx.barrierMoving(def, openness);
    };
    for (let i = 0; i < sim.barriers.length; i++) emit(sim.stage.barriers[i], sim.barriers[i].open, sim.barriers[i].openness);
    emit(sim.stage.finalGate, sim.finalGate.open, sim.finalGate.openness);
  }

  private smolder(dt: number): void {
    for (let i = this.smolders.length - 1; i >= 0; i--) {
      const s = this.smolders[i];
      s.age += dt; s.wait -= dt;
      if (s.age > SMOLDER_SECONDS) { this.smolders.splice(i, 1); continue; }
      if (s.wait > 0) continue;
      s.wait = 0.16 + Math.random() * 0.12;
      this.fx.smolder(s.x, s.y, s.z, 1 - s.age / SMOLDER_SECONDS);
    }
  }

  /** 出撃のやり直し。全プールを空にする（GPU資源は使い回す）。 */
  reset(): void {
    this.time = 0;
    this.glideRun = this.boost = this.boostRun = this.thrustRun = this.barrierRun = this.skidRun = this.windRun = 0;
    this.smolders.length = 0;
    this.puffs.reset(); this.sparks.reset(); this.decals.reset(); this.debris.reset(); this.beams.reset(); this.lights.reset(); this.projectiles.reset();
    this.trails.begin(); this.trails.end(); this.glows.begin(); this.glows.end();
  }
}
