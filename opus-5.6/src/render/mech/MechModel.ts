/**
 * 自機モデル。剛体部品をワールド軸に平行な「足元座標系」へ直接配置し、姿勢・歩容・IK・推進炎を更新する。
 * 銃だけはシミュレーションの実値（gunPivot / gunDir / muzzle）にそのまま従い、姿勢演出の影響を受けない。
 */
import * as THREE from 'three';
import { GUN_LENGTH, GUN_PIVOT_LOCAL, PLAYER, WEAPON_ORDER } from '../../config/params';
import type { FrameInfo, LegsId, Loadout, PlayerState, SimEvent, V3, Weapon } from '../../core/types';
import type { RenderContext } from '../context';
import { FLAME, Flame, type FlameLook } from './flames';
import { Gait, type GaitInput, type GaitSpec } from './gait';
import { EAR_MOUNT } from './head';
import { Spring, damp, placeBone, solveTwoBone } from './ik';
import type { Detail, P3 } from './kit';
import { ARM, BIPED, GRIP_WRIST, QUAD } from './limbs';
import { createArmorMaterial, type ArmorMaterial } from './materials';
import { createThrusterRig, shareThrusters, type Thruster } from './thrusters';
import { WAIST, buildParts, type BakePose, type PartKey, type PartSet } from './parts';
import { HIP_BIPED, HIP_QUAD_R, HIP_QUAD_Y, MAIN_NOZZLE, RACK, SHOULDER, SIDE_POD } from './torso';
import { GRIP } from './weapons';

const V = THREE.Vector3;
const HALF = PLAYER.height / 2;
/** 首の関節と頭の中心 */
const NECK: P3 = [0, 3.4, 0.02];
const HEAD_CENTER: P3 = [0, 3.87, -0.03];
const HEAD_SCALE = 1.04;
/** ラックに載せた銃のうち、把持爪が掴む点（銃口方向の距離） */
const RACK_GRAB = 0.5;
const SWITCH_SECONDS = 0.18;
/** 格納庫で予備の形状を作る間隔（描画回数） */
const IDLE_STEP_FRAMES = 6;
const EMPTY = new THREE.BufferGeometry();
const IDENTITY = new THREE.Matrix4();
export const LEG_SWAP_SECONDS = 0.9;

const GAIT: Record<LegsId, GaitSpec> = {
  biped: { homes: [{ x: 0.54, z: -0.02 }, { x: -0.54, z: -0.02 }], offsets: [0, 0.5], stance: 1.65, duty: 0.34, lift: 0.42, concurrent: 1 },
  quadruped: {
    // 後方視点でも4本が重ならないよう、前脚を広く後脚を狭く開く
    homes: [{ x: 0.86, z: 1.16 }, { x: -0.86, z: 1.16 }, { x: -1.26, z: -0.86 }, { x: 1.26, z: -0.86 }],
    offsets: [0, 0.5, 0, 0.5], stance: 1.2, duty: 0.4, lift: 0.3, concurrent: 2,
  },
};

/** 右側部品と、反転した左側部品 */
interface Pair { r: THREE.Mesh; l: THREE.Mesh }
interface BipedLeg { thigh: THREE.Mesh; shin: THREE.Mesh; meta: THREE.Mesh; foot: THREE.Mesh }
interface QuadLeg { thigh: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Mesh }

// 作業用
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e0 = new THREE.Euler();
const t0 = new V(), t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), pole = new V(), front = new V();
const m0 = new THREE.Matrix4();
const AXIS_Y = new V(0, 1, 0), AXIS_Z = new V(0, 0, 1);

export class MechModel {
  readonly root = new THREE.Group();
  /** 噴射口。各 Object3D のローカル +Z が噴射方向（getWorldDirection で取得できる） */
  readonly nozzles: { main: THREE.Object3D[]; side: THREE.Object3D[] } = { main: [], side: [] };

  private readonly frame = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly ears: [THREE.Mesh, THREE.Mesh];
  private readonly pauldron: Pair;
  private readonly upper: Pair;
  private readonly fore: Pair;
  private readonly leftHand: THREE.Mesh;
  private readonly gunRig = new THREE.Group();
  private readonly rightHand: THREE.Mesh;
  private readonly guns: Record<Weapon, THREE.Mesh>;
  private readonly mainNozzle: Pair;
  private readonly sidePod: Pair;
  private readonly mainFlames: Flame[];
  private readonly podFlames: Flame[][];
  private readonly legGroup: Record<LegsId, THREE.Group> = { biped: new THREE.Group(), quadruped: new THREE.Group() };
  private readonly pelvis: Record<LegsId, THREE.Mesh>;
  private readonly bipedLegs: BipedLeg[] = [];
  private readonly quadLegs: QuadLeg[] = [];

  private readonly bodyMat: ArmorMaterial;
  private readonly gunMat: ArmorMaterial;
  /** 脚部だけを個別に光らせるための同一シェーダーの材質 */
  private readonly legMat: ArmorMaterial;
  private readonly gaits: Record<LegsId, Gait> = { biped: new Gait(GAIT.biped), quadruped: new Gait(GAIT.quadruped) };
  private legs: LegsId = 'biped';

  // ── 姿勢の状態 ──
  private started = false;
  private readonly last = new V();
  private readonly velLag = new V();
  private readonly leanF = new Spring();
  private readonly leanS = new Spring();
  private readonly crouch = new Spring(0.05);
  private readonly kick = new Spring();
  private readonly earF = new Spring();
  private pelvisYaw = 0;
  private slope = 0;
  private groundY = 0;
  private air = 0;
  private fall = 0;
  private glide = 0;
  private qbGlow = 0;
  private legSwap = 0;
  private breath = 0;
  private clock = 0;
  private flash = 0;
  private beamCharge = 1;
  private readonly armL = new V(-1.24, 2.1, -0.24);

  // ── 武器の懸架 ──
  private held: Weapon = 'machinegun';
  private slot: Record<Weapon, -1 | 0 | 1> = { machinegun: 0, beam: -1, missile: 1 };
  private switchT = 1;
  private stowing: Weapon | null = null;
  private readonly stowFrom = { p: new V(), q: new THREE.Quaternion() };

  private readonly thrusters = createThrusterRig();
  private readonly footPoints: Record<LegsId, THREE.Vector3[]> = { biped: [], quadruped: [] };

  // ── 形状 ──
  private readonly slots: { key: PartKey; mesh: THREE.Mesh }[] = [];
  private readonly sets: Partial<Record<Detail, PartSet>> = {};
  private detail: Detail | null = null;
  private readonly bakePoses: BakePose[];
  private work: { detail: Detail; steps: Generator<void, PartSet>; wait: number } | null = null;

  private readonly gaitIn: GaitInput = { dt: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, slope: 0, yaw: 0, march: 0 };
  private readonly garageState: PlayerState;

  constructor(private readonly ctx: RenderContext) {
    this.bodyMat = createArmorMaterial(ctx);
    this.gunMat = createArmorMaterial(ctx);
    this.legMat = createArmorMaterial(ctx);
    const mesh = (key: PartKey, mat: THREE.Material = this.bodyMat): THREE.Mesh => {
      const m = new THREE.Mesh(EMPTY, mat);
      m.castShadow = m.receiveShadow = true;
      this.slots.push({ key, mesh: m });
      return m;
    };
    const pair = (name: 'ear' | 'pauldron' | 'nozzle' | 'pod' | 'upper' | 'fore' | 'thighB' | 'shinB' | 'metaB' | 'footB', mat?: THREE.Material): Pair =>
      ({ r: mesh(`${name}R` as PartKey, mat), l: mesh(`${name}L` as PartKey, mat) });

    this.root.add(this.frame);
    this.frame.position.y = -HALF;
    this.frame.add(this.torso, this.gunRig, this.legGroup.biped, this.legGroup.quadruped);

    // 胴体・頭・肩
    this.torso.add(mesh('torso'));
    this.head.position.set(NECK[0] - WAIST[0], NECK[1] - WAIST[1], NECK[2] - WAIST[2]);
    const skull = mesh('head');
    skull.position.set(HEAD_CENTER[0] - NECK[0], HEAD_CENTER[1] - NECK[1], HEAD_CENTER[2] - NECK[2]);
    skull.scale.setScalar(HEAD_SCALE);
    this.head.add(skull);
    this.torso.add(this.head);
    const ear = pair('ear');
    this.ears = [ear.r, ear.l];
    skull.add(ear.r, ear.l);
    this.pauldron = pair('pauldron');
    for (const [m, s] of [[this.pauldron.r, 1], [this.pauldron.l, -1]] as const) {
      m.position.set(s * SHOULDER[0], SHOULDER[1] - WAIST[1], SHOULDER[2]);
      this.torso.add(m);
    }

    // 推進器
    this.mainNozzle = pair('nozzle');
    this.sidePod = pair('pod');
    this.mainFlames = [new Flame(0.17, 0.36), new Flame(0.17, 0.36)];
    this.podFlames = [0, 1].map(() => [new Flame(0.085, 0.22), new Flame(0.085, 0.22)]);
    [this.mainNozzle.r, this.mainNozzle.l].forEach((n, i) => {
      n.position.set((i ? -1 : 1) * MAIN_NOZZLE[0], MAIN_NOZZLE[1] - WAIST[1], MAIN_NOZZLE[2]);
      n.add(this.mainFlames[i].mesh);
      this.torso.add(n);
      this.nozzles.main.push(this.marker(n, 0.42));
    });
    [this.sidePod.r, this.sidePod.l].forEach((n, i) => {
      n.position.set((i ? -1 : 1) * SIDE_POD[0], SIDE_POD[1] - WAIST[1], SIDE_POD[2]);
      this.podFlames[i].forEach((f, j) => { f.mesh.position.y = j ? -0.088 : 0.088; n.add(f.mesh); });
      this.torso.add(n);
      this.nozzles.side.push(this.marker(n, 0.25));
    });

    // 腕と銃
    this.upper = pair('upper');
    this.fore = pair('fore');
    this.leftHand = mesh('handL');
    this.rightHand = mesh('handR');
    this.rightHand.position.set(...GRIP);
    this.gunRig.add(this.rightHand);
    this.frame.add(this.upper.r, this.upper.l, this.fore.r, this.fore.l, this.leftHand);
    this.guns = { machinegun: mesh('machinegun', this.gunMat), beam: mesh('beam', this.gunMat), missile: mesh('missile', this.gunMat) };
    for (const w of WEAPON_ORDER) this.frame.add(this.guns[w]);

    // 脚部（両方を常に保持し、切り替えは表示だけで即時に行う）
    const lm = this.legMat;
    this.pelvis = { biped: mesh('pelvisB', lm), quadruped: mesh('pelvisQ', lm) };
    this.legGroup.biped.add(this.pelvis.biped);
    this.legGroup.quadruped.add(this.pelvis.quadruped);
    const bt = pair('thighB', lm), bs = pair('shinB', lm), bm = pair('metaB', lm), bf = pair('footB', lm);
    for (const k of ['r', 'l'] as const) {
      this.bipedLegs.push({ thigh: bt[k], shin: bs[k], meta: bm[k], foot: bf[k] });
      this.legGroup.biped.add(bt[k], bs[k], bm[k], bf[k]);
    }
    for (let i = 0; i < 4; i++) {
      const leg: QuadLeg = { thigh: mesh('thighQ', lm), shin: mesh('shinQ', lm), foot: mesh('footQ', lm) };
      this.quadLegs.push(leg);
      this.legGroup.quadruped.add(leg.thigh, leg.shin, leg.foot);
    }

    this.garageState = this.createIdleState();
    this.bakePoses = this.capturePoses();
    const detail = this.wantedDetail, work = buildParts(detail, this.bakePoses, IDENTITY);
    let step = work.next();
    while (!step.done) step = work.next();
    this.sets[detail] = step.value;
    this.useDetail(detail);
    this.setLegs('biped');
    for (const l of ['biped', 'quadruped'] as const) this.footPoints[l] = this.gaits[l].feet.map((f) => f.pos);
    shareThrusters(ctx, this.thrusters);
  }

  // ───────── 詳細度 ─────────

  private get wantedDetail(): Detail { return this.ctx.quality.level === 'low' ? 'lite' : 'full'; }

  private useDetail(d: Detail): void {
    const set = this.sets[d];
    if (!set || this.detail === d) return;
    this.detail = d;
    for (const { key, mesh } of this.slots) mesh.geometry = set.get(key)!;
  }

  /**
   * 画質の段階に合う形状へ替える。未作成の一式は1描画に1部品ずつ作り、揃ってから差し替えるので描画は止まらない。
   * 格納庫では、戦闘中の画質変更に備えてもう一方も用意しておく。
   */
  private followQuality(idle: boolean): void {
    const want = this.wantedDetail;
    if (this.detail !== want) this.useDetail(want);
    const missing: Detail | null = !this.sets[want] ? want : idle && !this.sets.full ? 'full' : idle && !this.sets.lite ? 'lite' : null;
    if (!missing) return;
    if (this.work?.detail !== missing) this.work = { detail: missing, steps: buildParts(missing, this.bakePoses, IDENTITY), wait: 0 };
    if (missing !== want && ++this.work.wait % IDLE_STEP_FRAMES) return;
    const step = this.work.steps.next();
    if (!step.done) return;
    this.sets[missing] = step.value;
    this.work = null;
    if (missing === want) this.useDetail(want);
  }

  setLegs(l: LegsId): void {
    this.legs = l;
    this.legGroup.biped.visible = l === 'biped';
    this.legGroup.quadruped.visible = l === 'quadruped';
    this.reset();
  }

  /** 格納庫での脚部入れ替え演出を始める（モデル自体は即座に切り替わる） */
  playLegSwap(): void { this.legSwap = 1; }
  /** 入れ替え演出の残り 1→0 */
  get legSwapProgress(): number { return this.legSwap; }

  reset(): void {
    this.started = false;
    this.velLag.set(0, 0, 0);
    this.leanF.reset(); this.leanS.reset(); this.crouch.reset(0.05); this.kick.reset(); this.earF.reset();
    this.pelvisYaw = this.slope = this.air = this.fall = this.glide = this.qbGlow = this.flash = 0;
    this.breath = this.clock = this.legSwap = 0;
    this.beamCharge = 1;
    this.held = 'machinegun';
    this.slot = { machinegun: 0, beam: -1, missile: 1 };
    this.switchT = 1;
    this.stowing = null;
    this.armL.set(-1.24, 2.1, -0.24);
    for (const f of [...this.mainFlames, ...this.podFlames.flat()]) f.reset();
    this.mainNozzle.r.quaternion.setFromUnitVectors(AXIS_Z, t0.set(0, -0.62, 0.8).normalize());
    this.mainNozzle.l.quaternion.copy(this.mainNozzle.r.quaternion);
    this.sidePod.r.quaternion.setFromAxisAngle(AXIS_Y, 0.18);
    this.sidePod.l.quaternion.setFromAxisAngle(AXIS_Y, -0.18);
  }

  update(p: PlayerState, pos: V3, frame: FrameInfo, events: readonly SimEvent[]): void {
    // 入れ替え演出の途中で出撃しても戦闘へ持ち込まない
    this.legSwap = 0;
    this.followQuality(false);
    this.dissolveNear(1);
    // 実時計は一時停止中も進むので、戦闘中の揺らぎには止まる時計を使う
    this.clock += frame.dt;
    this.pose(p, pos, frame.dt, this.clock, events, 0);
    this.publishThrusters();
  }

  private dissolveNear(on: 0 | 1): void { this.bodyMat.ak.uDissolve.value = this.gunMat.ak.uDissolve.value = this.legMat.ak.uDissolve.value = on; }

  /** 噴射口と足先の実位置を vfx へ渡す */
  private publishThrusters(): void {
    const { main, side } = this.thrusters, put = (t: Thruster, at: THREE.Object3D, f: Flame): void => {
      at.updateWorldMatrix(true, false);
      const e = at.matrixWorld.elements;
      t.pos.set(e[12], e[13], e[14]);
      t.dir.set(e[8], e[9], e[10]).normalize();
      t.power = f.level; t.color.copy(f.tint);
    };
    for (let i = 0; i < 2; i++) { put(main[i], this.nozzles.main[i], this.mainFlames[i]); put(side[i], this.nozzles.side[i], this.podFlames[i][0]); }
    this.thrusters.feet = this.footPoints[this.legs];
  }

  /** 格納庫の待機動作: 呼吸・見回し・ときどき足踏み */
  updateGarage(frame: FrameInfo, loadout: Loadout): void {
    if (loadout.legs !== this.legs) this.setLegs(loadout.legs);
    this.followQuality(true);
    this.dissolveNear(0);
    const s = this.garageState, t = frame.now % 16;
    const march = Math.min(1, Math.max(0, t - 8) * 1.4) * Math.min(1, Math.max(0, 13 - t) * 1.4);
    this.legSwap = Math.max(0, this.legSwap - frame.dt / LEG_SWAP_SECONDS);
    // 銃口をわずかに下げて保持
    const a = -0.16 + Math.sin(frame.now * 0.9) * 0.012;
    s.gunDir.x = 0; s.gunDir.y = Math.sin(a); s.gunDir.z = -Math.cos(a);
    s.muzzle.x = s.gunPivot.x; s.muzzle.y = s.gunPivot.y + s.gunDir.y * GUN_LENGTH; s.muzzle.z = s.gunPivot.z + s.gunDir.z * GUN_LENGTH;
    s.pitch = Math.sin(frame.now * 0.37) * 0.08;
    this.pose(s, s.pos, frame.dt, frame.now, [], this.legSwap > 0 ? 0 : march);
    // 見回し
    const look = Math.sin(frame.now * 0.45) * Math.sin(frame.now * 0.17) * 0.22 - 0.06;
    this.head.rotateY(look);
  }

  // ───────── 姿勢 ─────────

  private pose(p: PlayerState, pos: V3, dt: number, now: number, events: readonly SimEvent[], march: number): void {
    this.root.position.set(pos.x, pos.y, pos.z);
    const feetY = pos.y - HALF, gait = this.gaits[this.legs], biped = this.legs === 'biped';
    const jumped = t0.set(pos.x, feetY, pos.z).distanceTo(this.last) > 4 + dt * 120;
    if (!this.started || jumped) {
      this.started = true;
      this.last.copy(t0); this.groundY = feetY;
      for (const g of [this.gaits.biped, this.gaits.quadruped]) g.reset(pos.x, feetY, pos.z, p.yaw);
      this.velLag.set(p.vel.x, 0, p.vel.z);
      if (this.held !== p.weapon) this.swapWeapon(p.weapon, false);
    }
    const carryX = pos.x - this.last.x, carryY = feetY - this.last.y, carryZ = pos.z - this.last.z;
    this.last.set(pos.x, feetY, pos.z);

    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    // 機体座標系の速度（前・右）
    const fwd = -(p.vel.x * sy + p.vel.z * cy), side = p.vel.x * cy - p.vel.z * sy;
    const qb = p.qbImpulseRemaining > 0;
    this.handleEvents(p, events);

    // ── 傾き: 速度に応じた前傾＋加減速の慣性 ──
    this.velLag.x = damp(this.velLag.x, p.vel.x, 7, dt); this.velLag.z = damp(this.velLag.z, p.vel.z, 7, dt);
    const ax = p.vel.x - this.velLag.x, az = p.vel.z - this.velLag.z;
    const accF = -(ax * sy + az * cy), accS = ax * cy - az * sy;
    const mag = (v: number): number => Math.sign(v) * 0.54 * (1 - Math.exp(-Math.abs(v) / 30));
    const airborne = !p.grounded;
    const k = airborne && !qb ? 0.75 : 1;
    const lim = (v: number, m: number): number => Math.max(-m, Math.min(m, v));
    let targetF = mag(fwd) * k + lim(accF * 0.016, p.braking ? 0.3 : 0.22);
    let targetS = mag(side) * 0.72 * k + lim(accS * 0.014, 0.18);
    // 制動: 進行方向と逆へのけぞり、足を前へ突っ張る
    const skid = p.braking && p.grounded ? Math.min(1, speed / 9) : 0;
    if (skid) targetF = -mag(fwd) * 1.15 * skid + targetF * (1 - skid);
    const falling = airborne && !p.thrusting ? Math.max(0, Math.min(1, (-p.vel.y - 1.5) / 7)) : 0;
    targetF -= falling * 0.16;
    if (p.thrusting) targetF += 0.05;
    if (skid) targetS = -mag(side) * 0.8 * skid + targetS * (1 - skid);
    const down = p.hp <= 0;
    if (down) targetF = 0.36;
    const snap = qb ? 30 : 13;
    const lf = this.leanF.step(targetF, snap, qb ? 1 : 0.8, dt), ls = this.leanS.step(targetS, snap, qb ? 1 : 0.8, dt);

    // ── 沈み込み ──
    const gliding = p.glideEnabled && speed > 3;
    this.air = damp(this.air, airborne ? 1 : 0, airborne ? 10 : 22, dt);
    this.glide = damp(this.glide, (gliding || qb) && !airborne ? 1 : 0, 11, dt);
    let dip = 0.05 + Math.min(0.1, speed * 0.008) * (1 - this.glide) + this.glide * 0.4;
    if (skid) dip = 0.05 + 0.42 * skid;
    if (qb) dip = 0.46;
    if (airborne) dip = p.vel.y > 2 && !p.thrusting ? -0.04 : 0.04;
    if (down) dip = 0.55;
    if (gait.landed && !this.glide) this.crouch.v += (biped ? 0.22 : 0.1) * gait.landed;
    const crouch = Math.min(0.72, this.crouch.step(dip, 12, 0.55, dt));
    this.breath += dt;
    const idle = Math.max(0, 1 - speed * 0.5) * (1 - this.air);
    const swap = this.legSwap * this.legSwap * (3 - 2 * this.legSwap);
    const lift = Math.sin(this.breath * 1.7) * 0.012 * idle + swap * 0.24;
    const jolt = this.kick.step(0, 26, 0.5, dt);

    // ── 腰: 進行方向へひねる（後退は逆向きに歩く） ──
    let want = 0;
    if (biped && speed > 1.5) {
      let a = Math.atan2(-side, fwd);
      if (Math.abs(a) > 1.85) a -= Math.sign(a) * Math.PI;
      want = a * 0.62;
    }
    this.pelvisYaw = damp(this.pelvisYaw, want, 12, dt);
    const hipYaw = p.yaw + this.pelvisYaw, waistY = WAIST[1] - crouch + lift;
    const sway = speed > 0.6 && !airborne ? Math.sin(gait.phase * Math.PI * 2) * 0.035 * (1 - this.glide) * (biped ? 1 : 0.4) : Math.sin(gait.phase * Math.PI * 2) * 0.03 * march;
    // 傾けた分だけ腰を後ろへ引き、重心を足元に保つ
    const sf = Math.sin(lf) * 0.3, ss = Math.sin(ls) * 0.3;
    const wx = sy * sf - cy * ss, wz = cy * sf + sy * ss;
    t1.set(wx + cy * sway, waistY, wz - sy * sway);
    this.torso.position.copy(t1);
    q0.setFromAxisAngle(AXIS_Y, p.yaw);
    this.torso.quaternion.copy(q0).multiply(q1.setFromEuler(e0.set(-lf - jolt, 0, -ls + sway * 0.6, 'XYZ')));
    const pel = this.pelvis[this.legs];
    pel.position.copy(t1);
    pel.quaternion.setFromAxisAngle(AXIS_Y, hipYaw).multiply(q1.setFromEuler(e0.set(-(lf * Math.cos(this.pelvisYaw) + ls * Math.sin(-this.pelvisYaw)) * 0.45, 0, -(ls * Math.cos(this.pelvisYaw) - lf * Math.sin(-this.pelvisYaw)) * 0.45 - sway, 'XYZ')));

    // ── 足 ──
    if (p.grounded) {
      const travel = Math.hypot(carryX, carryZ);
      if (travel > 0.02 && dt > 0) this.slope = damp(this.slope, lim((feetY - this.groundY) / travel, 0.7), 14, dt);
      this.groundY = feetY;
    }
    if (p.grounded && !gliding && !qb && !(skid > 0.3)) {
      const g = this.gaitIn;
      g.dt = dt; g.x = pos.x; g.y = feetY; g.z = pos.z; g.vx = p.vel.x; g.vz = p.vel.z;
      g.slope = speed > 1 ? this.slope : 0; g.yaw = hipYaw; g.march = march;
      gait.walk(g);
    } else {
      gait.landed = 0;
      this.poseFreeFeet(p, pos, feetY, hipYaw, dt, qb, carryX, carryY, carryZ, now);
    }
    if (biped) this.solveBiped(pos, feetY, swap); else this.solveQuad(pos, feetY, swap);

    // ── 頭: 傾きを打ち消して視線を保ち、ピッチへ控えめに追従 ──
    this.head.quaternion.setFromEuler(e0.set(p.pitch * 0.45 + (lf + jolt) * 0.72, 0, ls * 0.7, 'YXZ'));
    if (down) this.head.rotateX(-0.5);
    // 耳: 速度で後ろへ倒れ、慣性で揺れる
    const fold = this.earF.step(Math.min(0.5, speed * 0.011) + Math.max(0, accF) * 0.012 + (down ? 0.35 : 0) - falling * 0.42, 17, 0.32, dt);
    const twitch = Math.max(0, Math.sin(now * 1.3) - 0.985) * 9 * Math.sin(now * 38) * idle;
    this.ears.forEach((e, i) => this.placeEar(e, i ? -1 : 1, fold + (i ? twitch : 0)));

    this.updateGun(p, dt);
    this.fall = damp(this.fall, falling, 10, dt);
    this.solveArms(dt, speed, gait.phase, march, now);
    this.updateThrusters(p, fwd, side, speed, dt, now, qb);

    // ── 発光 ──
    this.flash = damp(this.flash, 0, 9, dt);
    this.beamCharge = damp(this.beamCharge, 1, 9, dt);
    const weak = p.hp > 0 && p.hp < PLAYER.maxHp * 0.3 ? 0.55 + 0.45 * Math.sin(now * 23) * Math.sin(now * 7.1) : 1;
    this.bodyMat.ak.uGlow.value = down ? 0.05 : 2.2 * weak;
    const hot = this.flash;
    this.bodyMat.ak.uFlash.value.setRGB(0.9 * hot, 0.22 * hot, 0.1 * hot);
    this.legMat.ak.uGlow.value = this.bodyMat.ak.uGlow.value;
    this.legMat.ak.uFlash.value.setRGB(0.9 * hot + swap * 0.1, 0.22 * hot + swap * 1.1, 0.1 * hot + swap * 0.9);
    this.gunMat.ak.uGlow.value = 0.5 + 1.7 * this.beamCharge;
    const sw = Math.max(0, 1 - this.switchT);
    this.gunMat.ak.uFlash.value.setRGB(0.1 * sw, 1.5 * sw, 1.2 * sw);
  }

  private handleEvents(p: PlayerState, events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'land') this.crouch.v += Math.min(8.5, 1.5 + e.speed * 0.45);
      else if (e.type === 'jump') this.crouch.v -= 2.4;
      else if (e.type === 'shot') this.kick.v -= e.weapon === 'missile' ? 1.9 : 0.34;
      else if (e.type === 'beam') { this.kick.v -= 0.7; this.beamCharge = 0; }
      else if (e.type === 'playerHit') {
        this.flash = Math.min(1, 0.45 + e.damage / 60);
        // 被弾方向と逆へ上体が揺れる
        const f = -(e.from.x * Math.sin(p.yaw) + e.from.z * Math.cos(p.yaw)), s = e.from.x * Math.cos(p.yaw) - e.from.z * Math.sin(p.yaw);
        const a = Math.min(1.6, e.damage * 0.04);
        this.leanF.v -= f * a; this.leanS.v -= s * a;
      }
    }
  }

  /** 滑走・跳躍・飛行中の足の目標姿勢 */
  private poseFreeFeet(p: PlayerState, pos: V3, feetY: number, yaw: number, dt: number, qb: boolean, cx: number, cy: number, cz: number, now: number): void {
    const gait = this.gaits[this.legs], biped = this.legs === 'biped';
    const c = Math.cos(yaw), s = Math.sin(yaw), speed = Math.hypot(p.vel.x, p.vel.z);
    gait.spec.homes.forEach((h, i) => {
      let x = h.x, z = h.z, y = 0, pitch = 0;
      if (p.grounded) {
        // 滑走: 前後に開いて腰を落とす。細かな振動で路面を拾う
        if (biped) { x *= 1.24; z += i ? 0.74 : -0.5; } else { x *= 1.09; z *= 1.1; }
        y = 0.012 + Math.sin(now * 47 + i * 2.1) * 0.008;
        pitch = biped && i && qb ? 0.3 : 0;
        if (p.braking && !qb && speed > 3) {
          // 進む先へ足を突っ張って滑る
          const push = 0.5 / speed;
          x = x * 1.12 + (p.vel.x * c - p.vel.z * s) * push; z = z * (biped ? 0.6 : 1) + (p.vel.x * s + p.vel.z * c) * push;
        }
      } else if (biped) {
        const rise = Math.max(-1, Math.min(1, p.vel.y / 8)), back = Math.min(0.5, speed * 0.02);
        const fall = p.thrusting ? 0 : Math.max(0, -rise);
        x *= p.thrusting ? 0.92 : 1.05 + fall * 0.34;
        y = p.thrusting ? 0.12 + i * 0.16 : 0.2 + Math.max(0, rise) * 0.12 + i * 0.12 - fall * 0.2;
        z += (i ? 0.42 : -0.16 - fall * 0.24) + back * (1 - fall);
        pitch = p.thrusting ? 0.75 : 0.35 - fall * 0.5;
        y += Math.sin(now * 3.1 + i * 2) * 0.03;
      } else {
        const fall = Math.max(0, Math.min(1, -p.vel.y / 8));
        x *= 0.86 + fall * 0.34; z *= 0.86 + fall * 0.34;
        y = 0.16 - fall * 0.1 + Math.sin(now * 3.1 + i * 1.6) * 0.03;
        z += Math.min(0.3, speed * 0.012);
        pitch = 0.3;
      }
      gait.follow(i, pos.x + x * c + z * s, feetY + y, pos.z - x * s + z * c, yaw, pitch, qb ? 26 : p.grounded ? 13 : 10, dt, cx, cy, cz);
    });
  }

  /** 腰の部品上の点を足元座標へ */
  private fromPelvis(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const pel = this.pelvis[this.legs];
    return out.set(x - WAIST[0], y - WAIST[1], z - WAIST[2]).applyQuaternion(pel.quaternion).add(pel.position);
  }

  private solveBiped(pos: V3, feetY: number, swap: number): void {
    const gait = this.gaits.biped, pel = this.pelvis.biped;
    this.bipedLegs.forEach((leg, i) => {
      const s = i ? -1 : 1, f = gait.feet[i];
      const hip = this.fromPelvis(s * HIP_BIPED[0], HIP_BIPED[1], HIP_BIPED[2], t0);
      // 足: 爪先を支点に踵を上げる
      q1.setFromAxisAngle(AXIS_Y, f.yaw);
      q2.setFromAxisAngle(t4.set(1, 0, 0), -f.pitch);
      leg.foot.quaternion.copy(q1).multiply(q2);
      const ankle = t1.set(0, BIPED.ankle, 0.3 * Math.sign(f.pitch || 1)).applyQuaternion(q2);
      ankle.z -= 0.3 * Math.sign(f.pitch || 1);
      ankle.applyQuaternion(q1).add(t4.set(f.pos.x - pos.x, f.pos.y - feetY, f.pos.z - pos.z));
      // 可動域を超えたら足首を引き戻す
      const reach = t4.subVectors(ankle, hip), d = reach.length(), max = 2.06;
      if (d > max) ankle.addScaledVector(reach, max / d - 1);
      leg.foot.position.copy(ankle);
      // 中足: 脚が縮むほど後ろへ寝る
      front.set(0, 0, -1).applyQuaternion(pel.quaternion).lerp(t4.set(0, 0, -1).applyQuaternion(q1), 0.5).normalize();
      const bend = Math.min(1, Math.max(0, (2.02 - d) / 0.85));
      const up = t4.subVectors(hip, ankle).normalize(), a = 0.34 + bend * 0.72;
      const hock = t2.copy(front).addScaledVector(up, -front.dot(up)).normalize().multiplyScalar(-Math.sin(a)).addScaledVector(up, Math.cos(a)).multiplyScalar(BIPED.meta).add(ankle);
      pole.copy(front).addScaledVector(t3.set(s, 0, 0).applyQuaternion(pel.quaternion), 0.16);
      const knee = solveTwoBone(hip, hock, BIPED.thigh, BIPED.shin, pole, t3);
      if (swap) { const o = swap * 0.5; knee.x += s * o; hock.x += s * o * 1.3; hock.y -= swap * 0.05; }
      placeBone(leg.thigh, hip, knee, pole);
      placeBone(leg.shin, knee, hock, pole);
      placeBone(leg.meta, hock, ankle, pole);
    });
  }

  private solveQuad(pos: V3, feetY: number, swap: number): void {
    const gait = this.gaits.quadruped, pel = this.pelvis.quadruped;
    this.quadLegs.forEach((leg, i) => {
      const a = Math.PI / 4 + (i * Math.PI) / 2, f = gait.feet[i];
      const hip = this.fromPelvis(Math.cos(a) * HIP_QUAD_R, HIP_QUAD_Y, Math.sin(a) * HIP_QUAD_R, t0);
      // 脚は張り出す方向へ向ける
      const out = t2.set(f.pos.x - pos.x - hip.x, 0, f.pos.z - pos.z - hip.z);
      out.addScaledVector(t4.set(Math.cos(a), 0, Math.sin(a)).applyQuaternion(pel.quaternion), 1.2).setY(0).normalize();
      // 接地盤: 足裏を支点に傾ける
      leg.foot.quaternion.setFromAxisAngle(AXIS_Y, Math.atan2(-out.x, -out.z)).multiply(q1.setFromAxisAngle(t4.set(1, 0, 0), -f.pitch * 0.6));
      const ankle = t1.set(0, QUAD.ankle, 0).applyQuaternion(leg.foot.quaternion);
      ankle.x += f.pos.x - pos.x; ankle.y += f.pos.y - feetY; ankle.z += f.pos.z - pos.z;
      if (swap) ankle.addScaledVector(t4.set(Math.cos(a), 0.15, Math.sin(a)).applyQuaternion(pel.quaternion), swap * 0.45);
      const reach = t4.subVectors(ankle, hip), d = reach.length(), max = QUAD.thigh + QUAD.shin - 0.04;
      if (d > max) ankle.addScaledVector(reach, max / d - 1);
      pole.copy(out).setY(0.95);
      const knee = solveTwoBone(hip, ankle, QUAD.thigh, QUAD.shin, pole, t3);
      placeBone(leg.thigh, hip, knee, pole);
      placeBone(leg.shin, knee, ankle, out);
      leg.foot.position.copy(ankle);
    });
  }

  private placeEar(e: THREE.Mesh, s: 1 | -1, fold: number): void {
    const { at, facing, up } = EAR_MOUNT;
    const z = t2.set(facing[0] * s, facing[1], facing[2]).normalize(), x = t3.set(up[0] * s, up[1], up[2]).cross(z).normalize(), y = t4.crossVectors(z, x);
    e.position.set(at[0] * s, at[1], at[2]);
    e.quaternion.setFromRotationMatrix(m0.makeBasis(x, y, z)).multiply(q1.setFromAxisAngle(pole.set(1, 0, 0), -fold));
  }

  // ───────── 銃と腕 ─────────

  private swapWeapon(next: Weapon, animate: boolean): void {
    const prev = this.held;
    this.slot[prev] = this.slot[next];
    this.slot[next] = 0;
    this.held = next;
    this.switchT = animate ? 0 : 1;
    this.stowing = animate ? prev : null;
    this.stowFrom.p.copy(this.gunRig.position); this.stowFrom.q.copy(this.gunRig.quaternion);
  }

  private updateGun(p: PlayerState, dt: number): void {
    if (p.weapon !== this.held) this.swapWeapon(p.weapon, true);
    // 実値そのもの。補間表示の平行移動だけを加える
    this.gunRig.position.set(p.gunPivot.x - p.pos.x, p.gunPivot.y - p.pos.y + HALF, p.gunPivot.z - p.pos.z);
    const z = t0.set(-p.gunDir.x, -p.gunDir.y, -p.gunDir.z).normalize();
    const x = t1.crossVectors(AXIS_Y, z);
    if (x.lengthSq() < 1e-6) x.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    x.normalize();
    this.gunRig.quaternion.setFromRotationMatrix(m0.makeBasis(x, t2.crossVectors(z, x), z));

    this.switchT = Math.min(1, this.switchT + dt / SWITCH_SECONDS);
    if (this.switchT >= 1) this.stowing = null;
    for (const w of WEAPON_ORDER) {
      const g = this.guns[w], s = this.slot[w];
      if (!s) { g.position.copy(this.gunRig.position); g.quaternion.copy(this.gunRig.quaternion); continue; }
      // 背部ラック: 銃口を下、銃把を外側へ向けて懸架
      z.set(-s * 0.17, 1, -0.1).normalize();
      const y = t1.set(-s, 0, 0).addScaledVector(z, s * z.x).normalize();
      q0.setFromRotationMatrix(m0.makeBasis(t2.crossVectors(y, z), y, z));
      t3.set(s * (RACK[0] + 0.13), RACK[1] - WAIST[1] + 0.06, RACK[2] + 0.12).addScaledVector(z, RACK_GRAB);
      t3.applyQuaternion(this.torso.quaternion).add(this.torso.position);
      q0.premultiply(this.torso.quaternion);
      if (w === this.stowing) {
        const e = this.switchT * this.switchT * (3 - 2 * this.switchT), arc = Math.sin(Math.PI * e);
        g.position.lerpVectors(this.stowFrom.p, t3, e).addScaledVector(t2.set(s * 0.5, 0.25, 0).applyQuaternion(this.torso.quaternion), arc);
        g.quaternion.slerpQuaternions(this.stowFrom.q, q0, e);
      } else { g.position.copy(t3); g.quaternion.copy(q0); }
    }
  }

  private solveArms(dt: number, speed: number, phase: number, march: number, now: number): void {
    const tq = this.torso.quaternion, tp = this.torso.position;
    const shoulder = (s: number, out: THREE.Vector3): THREE.Vector3 => out.set(s * SHOULDER[0], SHOULDER[1] - WAIST[1], SHOULDER[2]).applyQuaternion(tq).add(tp);
    // 右腕: 銃把の手首位置へ
    const wristR = t1.set(GRIP[0] + GRIP_WRIST[0], GRIP[1] + GRIP_WRIST[1], GRIP[2] + GRIP_WRIST[2]).applyQuaternion(this.gunRig.quaternion).add(this.gunRig.position);
    this.arm(shoulder(1, t0), wristR, pole.set(0.75, -0.55, 0.55).applyQuaternion(tq), this.upper.r, this.fore.r, this.pauldron.r, 1);
    // 左腕: 歩行の振り・滑走時の張り出し・飛行時の開き
    const swing = Math.sin(phase * Math.PI * 2) * (Math.min(1, speed / 8) * (1 - this.glide) * (1 - this.air) * 0.34 + march * 0.12);
    const goal = t2.set(-1.22 - this.glide * 0.1 - this.air * 0.12 - this.fall * 0.3, 2.1 + this.glide * 0.12 + this.air * 0.1 + this.fall * 0.75 + Math.abs(swing) * 0.12 + Math.sin(now * 1.7) * 0.01, -0.26 + swing + this.glide * 0.42 + this.air * 0.2);
    const k = 1 - Math.exp(-dt * 14);
    this.armL.lerp(goal, dt > 0 ? k : 0);
    const wristL = t1.set(this.armL.x - WAIST[0], this.armL.y - WAIST[1], this.armL.z - WAIST[2]).applyQuaternion(tq).add(tp);
    this.arm(shoulder(-1, t0), wristL, pole.set(-0.6, -0.35, 0.8).applyQuaternion(tq), this.upper.l, this.fore.l, this.pauldron.l, -1);
    this.leftHand.position.copy(wristL);
    this.leftHand.quaternion.copy(this.fore.l.quaternion);
  }

  private arm(shoulder: THREE.Vector3, wrist: THREE.Vector3, poleDir: THREE.Vector3, upper: THREE.Mesh, fore: THREE.Mesh, pad: THREE.Mesh, s: 1 | -1): void {
    const elbow = solveTwoBone(shoulder, wrist, ARM.upper, ARM.fore, poleDir, t3);
    front.copy(poleDir).negate();
    placeBone(upper, shoulder, elbow, front);
    placeBone(fore, elbow, wrist, front);
    // 肩装甲は上腕の開きへ控えめに追従
    const open = t4.subVectors(elbow, shoulder).applyQuaternion(q1.copy(this.torso.quaternion).invert());
    pad.rotation.set(Math.max(-0.12, Math.min(0.12, -open.z * 0.25)), 0, s * Math.max(0, Math.min(0.2, (s * open.x - 0.15) * 0.5)));
  }

  // ───────── 推進器 ─────────

  private updateThrusters(p: PlayerState, fwd: number, side: number, speed: number, dt: number, now: number, qb: boolean): void {
    this.qbGlow = qb ? 1 : damp(this.qbGlow, 0, 11, dt);
    const gliding = p.glideEnabled && speed > 3 && !p.braking;
    // 機体座標での進行方向
    let df = speed > 0.5 ? fwd / speed : 1, ds = speed > 0.5 ? side / speed : 0;
    if (qb) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); df = -(p.qbDir.x * s + p.qbDir.z * c); ds = p.qbDir.x * c - p.qbDir.z * s; }

    let look: FlameLook = FLAME.glide, power = 0;
    const dir = t0.set(0, -0.62, 0.8);
    if (gliding) { power = 0.72 + Math.min(0.25, speed * 0.004); dir.set(-ds * 0.55, -0.3, Math.max(0.3, df)); }
    if (p.thrusting) { look = FLAME.fly; power = 1.0; dir.set(-ds * 0.22, -1, 0.3 + Math.max(0, df) * Math.min(0.5, speed * 0.03)); }
    const braking = p.braking && p.grounded && speed > 3 && !qb, drop = this.fall > 0.2 && !p.thrusting;
    if (this.qbGlow > 0.05) { look = FLAME.qb; power = Math.max(power, this.qbGlow * (0.55 + 0.85 * Math.max(0, df))); dir.set(-ds * 0.7, -0.18, Math.max(0.32, df)); }
    q0.setFromUnitVectors(AXIS_Z, dir.normalize());
    const k = 1 - Math.exp(-dt * (qb ? 60 : 13));
    [this.mainNozzle.r, this.mainNozzle.l].forEach((n, i) => {
      n.quaternion.slerp(q0, k);
      this.mainFlames[i].update(look, power, now + i * 0.37, dt);
    });
    // 側面推進器は噴射を QB の反対へ向け、外側を向ける側だけが点火する
    [this.sidePod.r, this.sidePod.l].forEach((n, i) => {
      const s = i ? -1 : 1, ex = -ds, ez = df, outward = ex * s;
      // 制動では進む先の斜め外側へ吹く。+Z が後方
      const yaw = this.qbGlow > 0.1 ? Math.atan2(outward > -0.25 ? ex : 0, ez) : braking ? Math.atan2(ds + s * 0.95, -df) : s * 0.18;
      q1.setFromAxisAngle(AXIS_Y, yaw);
      // 落下中は下へ小刻みに吹いて姿勢を保つ
      if (drop) q1.setFromUnitVectors(AXIS_Z, t0.set(s * 0.45, -1, 0.1).normalize());
      n.quaternion.slerp(q1, 1 - Math.exp(-dt * (qb ? 70 : braking ? 40 : 9)));
      const jet = this.qbGlow > 0.05 ? this.qbGlow * Math.min(1.4, Math.max(0, 0.55 + outward * 0.9)) : braking ? 0.7 + Math.min(0.6, speed * 0.02)
        : drop ? Math.max(0, Math.sin(now * 21 + i * 2.4)) * 0.6 * this.fall : 0;
      for (const f of this.podFlames[i]) f.update(this.qbGlow > 0.05 ? FLAME.qb : FLAME.brake, jet, now + i * 0.21, dt);
    });
  }

  // ───────── 生成補助 ─────────

  private marker(parent: THREE.Object3D, z: number): THREE.Object3D {
    const o = new THREE.Object3D();
    o.position.z = z;
    parent.add(o);
    return o;
  }

  private createIdleState(): PlayerState {
    const { x, y, z } = GUN_PIVOT_LOCAL;
    return {
      pos: { x: 0, y: HALF, z: 0 }, prev: { x: 0, y: HALF, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, hp: PLAYER.maxHp, en: 0,
      weapon: 'machinegun', ammo: { machinegun: 0, missile: 0 }, nextFire: { machinegun: 0, beam: 0, missile: 0 }, horizontalMode: 'walk', verticalMode: 'grounded',
      glideEnabled: false, glideDir: { x: 0, z: -1 }, desiredDir: { x: 0, z: 0 }, braking: false, qbCount: 0, qbLastStart: null, qbImpulseRemaining: 0, qbDir: { x: 0, z: -1 },
      lastEnSpent: null, thrusting: false, gunPivot: { x, y, z }, gunDir: { x: 0, y: 0, z: -1 }, muzzle: { x, y, z: z - GUN_LENGTH }, triggerHeld: false, sectorId: null,
    };
  }

  /** 環境遮蔽を焼き込むための、基本姿勢での部品の並び。胴体と腕は2脚の時だけ焼く */
  private capturePoses(): BakePose[] {
    const s = this.garageState, keyOf = new Map(this.slots.map(({ key, mesh }) => [mesh as THREE.Object3D, key]));
    return (['biped', 'quadruped'] as const).map((legs) => {
      this.legs = legs;
      this.started = false;
      this.pose(s, s.pos, 0, 0, [], 0);
      this.root.updateMatrixWorld(true);
      const parts: BakePose['parts'] = [], seen = new Set<PartKey>();
      const collect = (o: THREE.Object3D, bake: boolean): void => o.traverse((m) => {
        const key = keyOf.get(m);
        if (!key) return;
        parts.push({ key, matrix: m.matrixWorld.clone(), bake: bake && !seen.has(key) });
        seen.add(key);
      });
      for (const o of [this.torso, this.upper.r, this.upper.l, this.fore.r, this.fore.l, this.leftHand, this.rightHand]) collect(o, legs === 'biped');
      collect(this.legGroup[legs], true);
      return { legs, parts };
    });
  }
}
