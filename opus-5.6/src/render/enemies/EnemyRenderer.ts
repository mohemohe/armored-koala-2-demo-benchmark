import * as THREE from 'three';
import { CAMERA, ENEMY } from '../../config/params';
import { angleDelta, clamp, lerp, yawOf } from '../../core/math';
import type { EnemyState, FrameInfo, SimEvent, SimView, StageDef } from '../../core/types';
import type { RenderContext } from '../context';
import { GlowSprites } from '../vfx/GlowSprites';
import { PREMULTIPLIED } from '../vfx/shaders';
import { ControlCables } from './controlCables';
import { enemyMaterial } from './enemyMaterial';
import { buildGuard, GUARD_RIG, type GuardParts } from './guardModel';
import { InstancedPart } from './InstancedPart';
import { cycleLength, solveLeg, type LegPose } from './legRig';
import { createSigns } from './signs';
import { buildTurret, TURRET_RIG, type TurretParts } from './turretModel';

/** これより遠い敵は描かない（攻撃はシミュレーション側なので影響しない） */
const FAR = 340;
/** これより遠い個体は簡易形状に替え、影も省く（影の範囲は自機周辺のみ） */
const LOD_DISTANCE = 42;

/** 個体ごとの見た目だけの状態 */
interface Visual {
  gait: number;
  legYaw: number;
  backward: boolean;
  /** 0=未警戒 1=警戒 */
  alert: number;
  /** 0=射線なし 1=交戦 */
  engage: number;
  flash: number;
  recoil: number;
  lastHp: number;
  seed: number;
  ready: boolean;
  /** 制御砲台の番号 0..5（それ以外は -1） */
  control: number;
  beacon: number;
}


type PartSet<T> = { readonly [K in keyof T]: InstancedPart };

function instances<T extends { [K in keyof T]: THREE.BufferGeometry }>(
  geometries: T, material: THREE.Material, shadows: boolean, capacity: (part: string) => number,
): PartSet<T> {
  const out = {} as { [K in keyof T]: InstancedPart };
  for (const k of Object.keys(geometries) as (keyof T & string)[]) out[k] = new InstancedPart(geometries[k], material, capacity(k), shadows);
  return out;
}

export class EnemyRenderer {
  readonly root = new THREE.Group();
  private readonly visuals: Visual[];
  private readonly index = new Map<string, number>();
  /** [近景, 遠景] */
  private readonly guard: readonly [PartSet<GuardParts>, PartSet<GuardParts>];
  private readonly turret: readonly [PartSet<TurretParts>, PartSet<TurretParts>];
  private readonly parts: InstancedPart[];
  private readonly signs: ReturnType<typeof createSigns>;
  private readonly cones: THREE.InstancedMesh;
  private readonly shafts: THREE.InstancedMesh;
  private readonly glows: GlowSprites;
  private readonly cables: ControlCables;
  private readonly uPxScale = { value: 620 };
  private readonly ctx: RenderContext;
  private time = 0;
  private warmed = false;
  /** 描画中の個体が使う形状 0=近景 1=遠景 */
  private lod: 0 | 1 = 0;

  private readonly mRoot = new THREE.Matrix4();
  private readonly mA = new THREE.Matrix4();
  private readonly mB = new THREE.Matrix4();
  private readonly mR = new THREE.Matrix4();
  private readonly leg: LegPose = { thigh: 0, kneeY: 0, kneeZ: 0, shin: 0, ankleY: 0, ankleZ: 0, foot: 0 };
  private readonly view = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, rx: 0, rz: 0, ux: 0, uy: 0, uz: 0, sinV: 0, cosV: 0, sinH: 0, cosH: 0 };

  constructor(ctx: RenderContext, stage: StageDef) {
    this.ctx = ctx;
    this.root.name = 'enemies';
    const guards = Math.max(1, stage.enemies.filter((e) => e.kind === 'guard').length);
    const turrets = Math.max(1, stage.enemies.length - guards);
    const controls = stage.enemies.filter((e) => e.barrierId !== undefined);
    this.visuals = stage.enemies.map((e, i) => {
      this.index.set(e.id, i);
      const label = /^C(\d)$/i.exec(e.id), order = controls.indexOf(e);
      return {
        gait: (i * 0.37) % 1, legYaw: e.yaw, backward: false, alert: 0, engage: 0, flash: 0, recoil: 0, lastHp: Infinity,
        seed: (i * 0.618) % 1, ready: false, control: order < 0 ? -1 : label ? Number(label[1]) - 1 : order, beacon: i * 1.7,
      };
    });

    const material = enemyMaterial(ctx);
    const nc = Math.max(1, controls.length);
    const guardSet = (coarse: boolean): PartSet<GuardParts> => instances(buildGuard(coarse), material, !coarse && ctx.quality.shadows,
      (k) => (k === 'thigh' || k === 'shin' || k === 'foot' ? guards * 2 : guards));
    const turretSet = (coarse: boolean): PartSet<TurretParts> => instances(buildTurret(coarse), material, !coarse && ctx.quality.shadows,
      (k) => (k === 'beacon' || k.startsWith('control') ? nc : turrets));
    this.guard = [guardSet(false), guardSet(true)];
    this.turret = [turretSet(false), turretSet(true)];
    this.parts = [...this.guard, ...this.turret].flatMap((set) => Object.values(set));
    for (const p of this.parts) this.root.add(p.mesh);

    this.signs = createSigns(ctx, nc);
    this.root.add(this.signs.mesh);
    this.cones = createBeaconCones(nc * 2);
    this.shafts = createBeaconShafts(nc, this.uPxScale);
    this.root.add(this.cones, this.shafts);
    this.cables = new ControlCables(ctx, stage, controls);
    this.root.add(this.cables.root);
    this.glows = new GlowSprites(stage.enemies.length * 5 + 8, { uPxScale: this.uPxScale }, 12);
    this.root.add(this.glows.mesh);
  }

  reset(): void {
    this.time = 0;
    this.visuals.forEach((v, i) => {
      v.ready = v.backward = false; v.alert = v.engage = v.flash = v.recoil = 0; v.lastHp = Infinity;
      v.gait = (i * 0.37) % 1; v.beacon = i * 1.7;
    });
    this.cables.reset();
  }

  update(sim: SimView, frame: FrameInfo, events: readonly SimEvent[]): void {
    const dt = frame.dt;
    this.time += dt;
    this.uPxScale.value = this.ctx.targetHeight / 2 / Math.tan((frame.pose.fovYDeg * Math.PI) / 360);
    this.setView(frame);
    for (const e of events) {
      if (e.type !== 'enemyShot') continue;
      const i = this.index.get(e.enemyId);
      if (i !== undefined) this.visuals[i].recoil = 1;
    }
    for (const p of this.parts) p.begin();
    if (!this.warmed) {
      // 影用シェーダーは最初に影を落とす時に作られる。交戦中の引っ掛かりを避け、大きさ0の1体で初回に済ませる
      this.warmed = true;
      this.guard[0].pelvis.push(this.mA.makeScale(0, 0, 0), 0, 0, 0, 0);
    }
    this.glows.begin();
    let signs = 0, cones = 0, shafts = 0;

    for (const e of sim.enemies) {
      const v = this.visuals[e.index];
      if (!v) continue; // ステージ定義にない試験標的は対象外
      this.advance(e, v, dt);
      const x = lerp(e.prev.x, e.pos.x, frame.alpha), y = lerp(e.prev.y, e.pos.y, frame.alpha), z = lerp(e.prev.z, e.pos.z, frame.alpha);
      if (v.control >= 0) this.cables.setLive(v.control, e.alive ? 1 : 0);
      if (!this.visible(x, y, z, e.isControl ? 5 : 3)) continue;
      const floor = y - ENEMY[e.kind].height / 2, c = this.view;
      this.lod = Math.hypot(x - c.x, y - c.y, z - c.z) > LOD_DISTANCE ? 1 : 0;
      if (!e.alive) { this.drawWreck(e, v, sim.time, x, floor, z); continue; }
      if (e.kind === 'guard') this.drawGuard(e, v, x, floor, z);
      else {
        this.drawTurret(e, v, x, floor, z);
        if (v.control >= 0) {
          // 看板と回転灯の光錐
          this.signs.cells.setX(signs, v.control);
          this.signs.mesh.setMatrixAt(signs++, this.mA);
          this.mB.makeTranslation(0, TURRET_RIG.beaconY, TURRET_RIG.mastZ).premultiply(this.mA).multiply(this.mR.makeRotationY(v.beacon));
          this.cones.setMatrixAt(cones++, this.mB);
          this.cones.setMatrixAt(cones++, this.mB.multiply(this.mR.makeRotationY(Math.PI)));
          this.mB.makeTranslation(0, TURRET_RIG.beaconY, TURRET_RIG.mastZ).premultiply(this.mA);
          this.shafts.setMatrixAt(shafts++, this.mB);
        }
      }
    }

    for (const p of this.parts) p.end();
    this.glows.end();
    this.signs.mesh.count = signs;
    this.cones.count = cones;
    this.shafts.count = shafts;
    if (signs) { this.signs.mesh.instanceMatrix.needsUpdate = true; this.signs.cells.needsUpdate = true; this.cones.instanceMatrix.needsUpdate = true; this.shafts.instanceMatrix.needsUpdate = true; }
    this.cables.update(dt);
  }

  /** 見た目の状態を進める。dt=0（一時停止）では何も変わらない。 */
  private advance(e: EnemyState, v: Visual, dt: number): void {
    if (!v.ready) { v.ready = true; v.legYaw = e.aimYaw; v.lastHp = e.hp; v.alert = e.alert ? 1 : 0; }
    if (e.hp < v.lastHp) v.flash = 0.85;
    v.lastHp = e.hp;
    v.flash = Math.max(0, v.flash - dt / 0.12);
    v.recoil = Math.max(0, v.recoil - dt / (e.kind === 'guard' ? 0.09 : 0.2));
    v.alert = approach(v.alert, e.alert ? 1 : 0, dt / 0.22);
    v.engage = approach(v.engage, e.los && e.alert ? 1 : 0, dt / 0.15);
    v.beacon += dt * lerp(3.2, 6.5, v.alert);
    if (e.kind !== 'guard') return;

    // 脚は実際の移動方向へ向け、後退中は歩行を逆回しにする
    const speed = Math.hypot(e.vel.x, e.vel.z);
    let want = e.aimYaw;
    if (speed > 0.4) {
      want = yawOf(e.vel);
      const off = Math.abs(angleDelta(e.aimYaw, want));
      if (off > 1.95) v.backward = true; else if (off < 1.45) v.backward = false;
      if (v.backward) want += Math.PI;
    }
    const d = angleDelta(v.legYaw, want);
    v.legYaw += clamp(d, -9 * dt, 9 * dt);
    v.gait += (v.backward ? -1 : 1) * (speed * dt) / cycleLength(speed);
  }

  private drawGuard(e: EnemyState, v: Visual, x: number, floor: number, z: number): void {
    const R = GUARD_RIG, G = this.guard[this.lod];
    const speed = Math.hypot(e.vel.x, e.vel.z), walk = Math.min(1, speed / 1.5);
    const crouch = lerp(0, 0.09, v.alert) + walk * 0.03;
    const bob = -Math.abs(Math.sin(v.gait * Math.PI * 2)) * 0.03 * walk;
    const breathe = Math.sin(this.time * 1.6 + v.seed * 40) * 0.008 * (1 - walk);
    const drop = -crouch + bob + breathe;

    // 灯火: 未警戒=暗く緩い脈動 / 警戒=点滅 / 交戦=強い常時点灯。予告中は明滅が速まる
    const idle = 0.28 + 0.14 * Math.sin(this.time * 1.4 + v.seed * 30);
    const search = Math.sin(this.time * 11 + v.seed * 9) > 0 ? 1.5 : 0.35;
    const warn = e.telegraph > 0 ? (Math.sin(e.telegraph * 26) > 0 ? 6.5 : 2.6) : 0;
    const eye = Math.max(warn, lerp(idle, lerp(search, 2.8, v.engage), v.alert));

    // 腰と脚
    this.mRoot.makeRotationY(v.legYaw).setPosition(x, floor, z);
    this.mA.makeTranslation(0, R.hipY + drop, 0).premultiply(this.mRoot);
    G.pelvis.push(this.mA, eye, eye * 0.1, eye * 0.05, v.flash);
    for (let s = -1; s <= 1; s += 2) {
      solveLeg(this.leg, v.gait + (s > 0 ? 0.5 : 0), speed, R.hipY + drop, R.thigh, R.shin, R.ankle, s * 0.1);
      const L = this.leg, hx = s * R.hipX;
      this.mB.makeRotationX(L.thigh).setPosition(hx, R.hipY + drop, 0).premultiply(this.mRoot);
      G.thigh.push(this.mB, eye, 0, 0, v.flash);
      this.mB.makeRotationX(L.shin).setPosition(hx, R.hipY + drop + L.kneeY, L.kneeZ).premultiply(this.mRoot);
      G.shin.push(this.mB, eye, 0, 0, v.flash);
      this.mB.makeRotationX(L.foot).setPosition(hx, R.hipY + drop + L.ankleY, L.ankleZ).premultiply(this.mRoot);
      G.foot.push(this.mB, eye, 0, 0, v.flash);
    }

    // 胴体は aimYaw。進行方向へわずかに傾く
    const fwd = -(e.vel.x * Math.sin(e.aimYaw) + e.vel.z * Math.cos(e.aimYaw)) / 8;
    const side = (e.vel.x * Math.cos(e.aimYaw) - e.vel.z * Math.sin(e.aimYaw)) / 8;
    this.mRoot.makeRotationY(e.aimYaw).setPosition(x, floor, z);
    this.mA.makeRotationX(-fwd * 0.09 - v.alert * 0.05).multiply(this.mR.makeRotationZ(-side * 0.08)).setPosition(0, R.waistY + drop, 0).premultiply(this.mRoot);
    G.torso.push(this.mA, eye, eye * lerp(0.35, 0.09, v.engage), eye * 0.04, v.flash);

    // 頭: 未警戒は左右を見回し、警戒後は照準へ正対
    const scan = Math.sin(this.time * 0.7 + v.seed * 20) * 0.85 * (1 - v.alert);
    const headPitch = lerp(-0.08, e.aimPitch, v.alert);
    this.mB.makeRotationY(scan).multiply(this.mR.makeRotationX(headPitch)).setPosition(0, R.neckY - R.waistY, 0).premultiply(this.mA);
    G.head.push(this.mB, eye, eye * 0.09, eye * 0.045, v.flash);
    const he = this.mB.elements;
    // 単眼の光芒は正面から見たときだけ強い
    const ex = he[12] + he[4] * 0.235 - he[8] * 0.3, ey = he[13] + he[5] * 0.235 - he[9] * 0.3, ez = he[14] + he[6] * 0.235 - he[10] * 0.3;
    const facing = this.facing(ex, ey, ez, -he[8], -he[9], -he[10]);
    if (facing > 0.02) {
      const k = eye * facing * 0.62;
      this.glows.add(ex, ey, ez, 0.34 + 0.14 * v.alert, k, k * 0.13, k * 0.06, 2.5 + 4.5 * v.alert);
    }

    // 銃と腕: 未警戒は銃を下げ、警戒で構える
    const pitch = lerp(-0.72, e.aimPitch, smooth(v.alert));
    const kick = v.recoil * v.recoil * 0.07;
    this.mA.makeRotationX(pitch).setPosition(0, R.gunY, 0).premultiply(this.mRoot);
    this.mA.multiply(this.mR.makeTranslation(0, 0, kick));
    const c = e.telegraph, glow = c > 0 ? 1.2 + c * c * 9 : v.recoil * 5;
    G.gun.push(this.mA, glow, glow * 0.16, glow * 0.07, v.flash);
    if (glow > 0) this.muzzleGlow(ENEMY.guard.muzzleForward, c, v.recoil, 0.34);
  }

  private drawTurret(e: EnemyState, v: Visual, x: number, floor: number, z: number): void {
    const R = TURRET_RIG, T = this.turret[this.lod], control = v.control >= 0;
    const idle = 0.35 + 0.18 * Math.sin(this.time * 1.2 + v.seed * 30);
    const search = Math.sin(this.time * 9 + v.seed * 9) > 0 ? 1.7 : 0.4;
    const warn = e.telegraph > 0 ? (Math.sin(e.telegraph * 40) > 0 ? 7 : 2.6) : 0;
    const eye = Math.max(warn, lerp(idle, lerp(search, 3, v.engage), v.alert));

    this.mRoot.makeRotationY(e.yaw).setPosition(x, floor, z);
    T.base.push(this.mRoot, eye, eye * 0.1, eye * 0.05, v.flash);
    const amber = 1.3 + 0.7 * Math.sin(this.time * 4);
    if (control) T.controlBase.push(this.mRoot, amber, amber * 0.5, amber * 0.07, v.flash);

    // 旋回体と砲。未警戒は砲を下げてゆっくり首を振る
    const sweep = Math.sin(this.time * 0.45 + v.seed * 20) * 0.7 * (1 - smooth(v.alert));
    this.mA.makeRotationY(e.aimYaw + sweep).setPosition(x, floor + R.ringY, z);
    T.body.push(this.mA, eye, eye * 0.09, eye * 0.045, v.flash);
    const pitch = lerp(-0.22, e.aimPitch, smooth(v.alert));
    this.mB.makeRotationX(pitch).setPosition(0, R.gunY - R.ringY, 0).premultiply(this.mA);
    T.cradle.push(this.mB, eye, eye * 0.1, eye * 0.05, v.flash);
    const c = e.telegraph, glow = c > 0 ? 0.8 + c * c * 10 : v.recoil * 5;

    const be = this.mA.elements;
    const lx = -0.5, ly = 1.85, lz = -0.46;
    const ex = be[12] + be[0] * lx + be[4] * ly + be[8] * lz, ey = be[13] + ly, ez = be[14] + be[2] * lx + be[6] * ly + be[10] * lz;
    const facing = this.facing(ex, ey, ez, -be[8], -be[9], -be[10]);
    if (facing > 0.02) {
      const k = eye * facing * 0.6;
      this.glows.add(ex, ey, ez, 0.55, k, k * 0.13, k * 0.06, 2.5 + 5.5 * v.alert);
    }
    if (control) {
      T.controlMast.push(this.mA, amber, amber * 0.5, amber * 0.07, v.flash);
      this.drawBeacon(v, x, z);
    }

    // 砲身だけが駐退する
    const saved = this.mRoot.copy(this.mB);
    saved.multiply(this.mR.makeTranslation(0, 0, v.recoil * v.recoil * 0.34));
    T.barrels.push(saved, glow, glow * 0.15, glow * 0.06, v.flash);
    if (glow > 0) { this.mRoot.copy(this.mB); this.muzzleGlowFrom(this.mRoot, ENEMY.turret.muzzleForward, c, v.recoil, 0.62); }
  }

  private drawBeacon(v: Visual, x: number, z: number): void {
    const R = TURRET_RIG, a = this.mA.elements;
    this.mR.makeRotationY(v.beacon).setPosition(0, R.beaconY, R.mastZ).premultiply(this.mA);
    this.turret[this.lod].beacon.push(this.mR, 4.2, 1.9, 0.22, v.flash);
    const bx = x + a[8] * R.mastZ, by = a[13] + R.beaconY, bz = z + a[10] * R.mastZ;
    const m = this.mR.elements;
    const sweep = Math.pow(Math.max(0, Math.abs(this.facing(bx, by, bz, -m[8], -m[9], -m[10]))), 5);
    const k = 0.45 + sweep * 1.5;
    this.glows.add(bx, by, bz, 0.95 + sweep * 0.9, k * 1.3, k * 0.62, k * 0.08, 9 + 17 * sweep);
  }

  /** 直前に mA へ置いた銃の砲口に、予告の蓄光を描く。 */
  private muzzleGlow(forward: number, charge: number, recoil: number, size: number): void {
    this.muzzleGlowFrom(this.mA, forward, charge, recoil, size);
  }

  private muzzleGlowFrom(m: THREE.Matrix4, forward: number, charge: number, recoil: number, size: number): void {
    const e = m.elements;
    const x = e[12] - e[8] * forward, y = e[13] - e[9] * forward, z = e[14] - e[10] * forward;
    const k = charge > 0 ? 1.1 + charge * charge * 5 : recoil * 1.5;
    this.glows.add(x, y, z, size * (0.5 + 1.1 * charge), k, k * 0.14, k * 0.07, 5 + 26 * size * charge);
    // 予告: 遠くからも気づけるよう、撃つ直前に向けて開く淡い光輪を重ねる
    if (charge > 0) this.glows.add(x, y, z, size * (1.2 + 3 * charge), 0.5 * charge, 0.05 * charge, 0.03 * charge, 74 * size * charge);
  }

  /** 残骸。爆発の勢いで一度浮いてから落ち、残り火が消えていく。 */
  private drawWreck(e: EnemyState, v: Visual, now: number, x: number, floor: number, z: number): void {
    const t = Math.max(0, now - (e.destroyedAt ?? 0));
    const lift = Math.max(0, 0.9 * t * 4 - 9 * t * t);
    const ember = Math.exp(-t * 0.45) * (2.2 + 0.8 * Math.sin(this.time * 9 + v.seed * 50));
    this.mRoot.makeRotationY(e.aimYaw + v.seed * 0.8 - 0.4).setPosition(x, floor + lift, z);
    const T = this.turret[this.lod], part = e.kind === 'guard' ? this.guard[this.lod].wreck : v.control >= 0 ? T.controlWreck : T.wreck;
    part.push(this.mRoot, ember, ember * 0.28, ember * 0.05, Math.exp(-t * 2.4) * 0.55);
  }

  /** 方向 d がカメラを向いている度合い（負は背を向けている） */
  private facing(x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
    const c = this.view, vx = c.x - x, vy = c.y - y, vz = c.z - z;
    return (vx * dx + vy * dy + vz * dz) / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1);
  }

  private setView(frame: FrameInfo): void {
    const { pos, yaw, pitch, fovYDeg, aspect } = frame.pose, c = this.view;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    c.x = pos.x; c.y = pos.y; c.z = pos.z;
    c.fx = -sy * cp; c.fy = sp; c.fz = -cy * cp;
    c.rx = cy; c.rz = -sy;
    c.ux = sy * sp; c.uy = cp; c.uz = cy * sp;
    const v = (Math.max(fovYDeg, CAMERA.fovYDeg) * Math.PI) / 360, h = Math.atan(Math.tan(v) * aspect);
    c.sinV = Math.sin(v); c.cosV = Math.cos(v); c.sinH = Math.sin(h); c.cosH = Math.cos(h);
  }

  /** 視錐台と球の判定 */
  private visible(x: number, y: number, z: number, r: number): boolean {
    const c = this.view, dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const depth = dx * c.fx + dy * c.fy + dz * c.fz;
    if (depth < -r || depth > FAR) return false;
    const sx = Math.abs(dx * c.rx + dz * c.rz), up = Math.abs(dx * c.ux + dy * c.uy + dz * c.uz);
    return sx * c.cosH - depth * c.sinH < r && up * c.cosV - depth * c.sinV < r;
  }
}

const smooth = (x: number): number => x * x * (3 - 2 * x);
const approach = (x: number, target: number, step: number): number => (x < target ? Math.min(target, x + step) : Math.max(target, x - step));

/** 制御砲台の頭上へ立ち上る細い琥珀の標識光。高い足場の上でも、床や遠くから位置と種別が分かる（加算） */
function createBeaconShafts(capacity: number, uPxScale: { value: number }): THREE.InstancedMesh {
  const height = 7.5;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new THREE.ShaderMaterial({
    ...PREMULTIPLIED,
    name: 'enemy-beacon-shaft',
    uniforms: { uPxScale },
    vertexShader: /* glsl */`
      uniform float uPxScale;
      varying vec2 vP;
      void main() {
        vec3 p = instanceMatrix[3].xyz + vec3(0.0, position.y * ${height.toFixed(1)}, 0.0), eye = cameraPosition - p;
        vec3 side = normalize(vec3(eye.z, 0.0, -eye.x) + vec3(1e-5, 0.0, 0.0));
        p += side * position.x * max(0.34, 5.0 * length(eye) / uPxScale);
        vP = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP;
      void main() {
        float x = vP.x * vP.x, up = 1.0 - vP.y;
        float k = (exp(-x * 22.0) * 0.9 + exp(-x * 4.0) * (1.0 - x) * 0.3) * up * up;
        gl_FragColor = vec4(vec3(1.0, 0.46, 0.05) * k, 0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 11;
  mesh.count = 0;
  return mesh;
}

/** 回転灯の光が埃に浮かぶ円錐（加算） */
function createBeaconCones(capacity: number): THREE.InstancedMesh {
  const length = 3.4, seg = 20, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.12, Math.cos(a) * 0.95, Math.sin(a) * 0.62, -length);
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const material = new THREE.ShaderMaterial({
    ...PREMULTIPLIED,
    name: 'enemy-beacon-cone',
    vertexShader: /* glsl */`
      varying float vK; varying vec3 vN, vV;
      void main() {
        mat4 m = viewMatrix * instanceMatrix;
        vec4 mv = m * vec4(position, 1.0);
        vK = 1.0 - clamp(-position.z / ${length.toFixed(1)}, 0.0, 1.0);
        vN = mat3(m) * normalize(vec3(position.xy, 0.0));
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying float vK; varying vec3 vN, vV;
      void main() {
        // 円錐の縁を消し、中央だけが光って見えるようにする
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float k = vK * vK * f * 0.34;
        gl_FragColor = vec4(vec3(1.0, 0.5, 0.07) * k, 0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 11;
  mesh.count = 0;
  return mesh;
}
