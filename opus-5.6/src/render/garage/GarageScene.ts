/** 出撃前の整備格納庫。機体を主役にした照明・カメラワーク・脚部入れ替え演出を受け持つ。 */
import * as THREE from 'three';
import { DEFAULT_LOADOUT } from '../../config/params';
import type { FrameInfo, Loadout } from '../../core/types';
import type { GarageView, RenderContext } from '../context';
import { bakeOcclusion, mirrorGeometry, type Geo } from '../mech/kit';
import { createArmorMaterial } from '../mech/materials';
import type { MechModel } from '../mech/MechModel';
import { Atmosphere } from './atmosphere';
import { FLOOR_Y, GarageFloor } from './floor';
import { HALL, buildHangerArm, buildProps, buildShell, buildStand } from './hangar';

/** 注視点まわりの極座標カメラ。az=0 が機体正面、正で機体の右前へ回る */
interface Shot { az: number; el: number; dist: number; tx: number; ty: number; tz: number; fov: number; sway: number; period: number }
const SHOTS: Record<GarageView, Shot> = {
  overview: { az: 0.3, el: 0.05, dist: 11, tx: 0, ty: 2.3, tz: 0, fov: 37, sway: 0.62, period: 46 },
  head: { az: 0.3, el: 0.0, dist: 5.9, tx: 0, ty: 3.6, tz: -0.1, fov: 30, sway: 0.24, period: 24 },
  legs: { az: 0.62, el: 0.05, dist: 7.0, tx: 0, ty: 1.0, tz: 0, fov: 34, sway: 0.34, period: 26 },
  weapon: { az: 0.98, el: 0.1, dist: 6.2, tx: 0.8, ty: 2.62, tz: -1.0, fov: 34, sway: 0.2, period: 24 },
  back: { az: 2.94, el: 0.13, dist: 8.4, tx: 0, ty: 2.4, tz: 0.3, fov: 38, sway: 0.16, period: 28 },
};
const KEYS = ['az', 'el', 'dist', 'tx', 'ty', 'tz', 'fov', 'sway'] as const;
/** 左40%をメニュー、下20%を性能表が覆うため、投影の中心を右上へずらす割合 */
const SCREEN_SHIFT = 0.19;
const SCREEN_RISE = 0.07;
const TRANSITION_SECONDS = 1.25;
const ARM_REST = 0.42;
const KEY_POWER = 210;
const RIM_POWER = 520;

export class GarageScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(SHOTS.overview.fov, 16 / 9, 0.1, 120);
  private readonly arms: [THREE.Mesh, THREE.Mesh];
  private readonly atmosphere: Atmosphere;
  private readonly floor: GarageFloor;
  private readonly key: THREE.SpotLight;
  private readonly rimCool: THREE.SpotLight;
  private readonly flash = new THREE.PointLight(0xffb060, 0, 9, 2);
  private readonly glow: { value: number };
  private loadout: Loadout = { ...DEFAULT_LOADOUT };
  private view: GarageView = 'overview';
  private readonly from: Shot = { ...SHOTS.overview };
  private readonly now: Shot = { ...SHOTS.overview };
  private blend = 1;
  private viewTime = 0;

  constructor(private readonly ctx: RenderContext, private readonly mech: MechModel) {
    const { scene } = this;
    scene.fog = new THREE.FogExp2(0x16262b, 0.017);
    scene.background = new THREE.Color(0x0a1316);

    const mat = createArmorMaterial(ctx, false);
    mat.envMapIntensity = 0.55;
    this.glow = mat.ak.uGlow;
    const mesh = (g: Geo | THREE.BufferGeometry, cast: boolean): THREE.Mesh => {
      const m = new THREE.Mesh('build' in g ? g.build() : g, mat);
      m.castShadow = cast; m.receiveShadow = true;
      return m;
    };
    const shell = mesh(buildShell(), false), stand = mesh(buildStand(), true), props = mesh(buildProps(), true);
    const arm = mesh(buildHangerArm(), true);
    this.arms = [arm, mesh(mirrorGeometry(arm.geometry), true)];
    this.arms.forEach((a, i) => a.position.set((i ? -1 : 1) * 2.98, 3.06, 2.35));
    const id = new THREE.Matrix4();
    bakeOcclusion([shell, stand, props].map((m) => ({ geometry: m.geometry, matrix: id })), 1.1, 0.22);
    // 小物は床反射の描画対象から外す
    props.layers.set(1);
    this.camera.layers.enable(1);
    const floor = this.floor = new GarageFloor(ctx, HALL.x * 2, HALL.z1 - HALL.z0, (HALL.z0 + HALL.z1) / 2);
    scene.add(shell, stand, props, ...this.arms, floor.mesh);

    // 主光（右前上方・暖色・影）、寒色と暖色の輪郭光、弱い天空光
    const spot = (color: number, power: number, at: THREE.Vector3Tuple, to: THREE.Vector3Tuple, angle: number): THREE.SpotLight => {
      const l = new THREE.SpotLight(color, power, 40, angle, 0.7, 1.6);
      l.position.set(...at); l.target.position.set(...to);
      scene.add(l, l.target);
      return l;
    };
    this.key = spot(0xffe2bd, KEY_POWER, [5.6, 7.6, -7.4], [0, 2.2, 0], 0.37);
    this.key.castShadow = ctx.quality.shadows;
    this.key.shadow.mapSize.setScalar(Math.min(2048, ctx.quality.shadowMapSize));
    this.key.shadow.camera.near = 3; this.key.shadow.camera.far = 26;
    this.key.shadow.bias = -0.0008; this.key.shadow.normalBias = 0.025; this.key.shadow.radius = 3;
    this.rimCool = spot(0x6fd4ff, RIM_POWER, [-5.2, 6.8, 7.6], [0, 2.8, 0], 0.5);
    spot(0xff9a4a, 260, [6.6, 3.6, 6.4], [0, 2.6, 0], 0.5);
    spot(0x8fd8e6, 46, [-7.5, 3.0, -6.5], [0, 2.0, 0], 0.6);
    scene.add(new THREE.HemisphereLight(0x8fb4bd, 0x2a2622, 0.3));
    // 奥の扉から漏れる光と、壁際の拡散光
    const back = new THREE.PointLight(0x7fc4e0, 90, 26, 1.8); back.position.set(0, 4.5, 15.5);
    const fill = new THREE.PointLight(0xffc88a, 60, 24, 1.8); fill.position.set(0, 7.4, 6.5);
    this.flash.position.set(0, 1.5, -1.6);
    scene.add(back, fill, this.flash);

    this.atmosphere = new Atmosphere();
    scene.add(this.atmosphere.root);

    scene.environment = this.captureEnvironment();
    scene.environmentIntensity = 0.5;
    scene.add(mech.root);
    this.applyCamera(0);
  }

  /** 建屋そのものと、画面に出ない面光源を写した反射環境 */
  private captureEnvironment(): THREE.Texture {
    const soft = new THREE.Group();
    const panel = (color: number, k: number, w: number, h: number, at: THREE.Vector3Tuple): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide, fog: false }));
      m.position.set(...at); m.lookAt(0, 2.4, 0);
      soft.add(m);
    };
    panel(0xffe8c8, 7, 3.4, 2.2, [5, 6.6, -5.5]);
    panel(0x8fe0ff, 4, 1.6, 5, [-6.5, 3.4, -4]);
    panel(0xffffff, 5, 5, 5, [0, 7.4, 0]);
    panel(0x7fd0ff, 5, 2, 6, [-4.5, 4, 8]);
    this.scene.add(soft);
    this.floor.mirror = false;
    const pm = new THREE.PMREMGenerator(this.ctx.renderer);
    const t = pm.fromScene(this.scene, 0.02, 0.1, 60, { position: new THREE.Vector3(0, 2.6, 0) }).texture;
    pm.dispose();
    this.floor.mirror = true;
    this.scene.remove(soft);
    soft.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    return t;
  }

  setLoadout(l: Loadout): void {
    if (l.legs !== this.loadout.legs) {
      this.mech.setLegs(l.legs);
      this.mech.playLegSwap();
      this.atmosphere.burst(l.legs === 'biped' ? 0.55 : 1.2);
    }
    this.loadout = { ...l };
  }

  setView(v: GarageView): void {
    if (v === this.view) return;
    for (const k of KEYS) this.from[k] = this.now[k];
    // 遠回りを避ける
    const d = SHOTS[v].az - this.from.az;
    if (Math.abs(d) > Math.PI) this.from.az += Math.sign(d) * Math.PI * 2;
    this.view = v;
    this.blend = 0;
    this.viewTime = 0;
  }

  enter(): void {
    this.scene.add(this.mech.root);
    this.mech.setLegs(this.loadout.legs);
    this.view = 'overview';
    Object.assign(this.now, SHOTS.overview);
    this.blend = 1;
    this.viewTime = 0;
    this.applyCamera(0);
  }

  leave(): void { this.mech.root.removeFromParent(); }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.applyCamera(0);
  }

  update(frame: FrameInfo): void {
    const { dt, now } = frame;
    this.mech.updateGarage(frame, this.loadout);
    this.applyCamera(dt);

    // 入れ替え演出: 腕が肩を掴み、溶接光と警告灯が瞬く
    const s = this.mech.legSwapProgress, hold = Math.min(1, s * 5) * Math.min(1, (1 - s) * 8);
    this.arms.forEach((a, i) => { a.position.x = (i ? -1 : 1) * (2.98 + ARM_REST * (1 - hold)); });
    this.flash.intensity = s > 0.12 ? 60 * Math.max(0, Math.sin(now * 61) * Math.sin(now * 23)) * s : 0;
    this.glow.value = 3.1 + Math.sin(now * 2.1) * 0.12;
    this.key.intensity = KEY_POWER * (1 - 0.35 * hold);
    this.rimCool.intensity = RIM_POWER * (1 + 0.4 * hold);
    this.key.castShadow = this.ctx.quality.shadows;
    this.atmosphere.update(now, dt, this.ctx.quality.particles);
  }

  private applyCamera(dt: number): void {
    const target = SHOTS[this.view], c = this.now;
    this.viewTime += dt;
    this.blend = Math.min(1, this.blend + dt / TRANSITION_SECONDS);
    const e = this.blend < 0.5 ? 4 * this.blend ** 3 : 1 - (-2 * this.blend + 2) ** 3 / 2;
    // 移動が終わるほどゆっくりした回り込みが効き始める
    const phase = (this.viewTime * Math.PI * 2) / target.period, orbit = Math.sin(phase) * target.sway;
    for (const k of KEYS) c[k] = this.from[k] + (target[k] - this.from[k]) * e;
    if (this.blend >= 1) for (const k of KEYS) c[k] = target[k];
    c.az += orbit * e;
    const el = c.el + Math.sin(phase * 0.7 + 0.6) * 0.018, cam = this.camera;
    const r = Math.cos(el) * c.dist;
    // 縦長・4:3 では引いて全身を収める
    const wide = Math.max(1, 1.62 / cam.aspect);
    cam.position.set(c.tx + Math.sin(c.az) * r * wide, Math.max(FLOOR_Y + 0.35, c.ty + Math.sin(el) * c.dist), c.tz - Math.cos(c.az) * r * wide);
    cam.lookAt(c.tx, c.ty, c.tz);
    cam.fov = c.fov;
    cam.setViewOffset(cam.aspect, 1, -SCREEN_SHIFT * cam.aspect, SCREEN_RISE, cam.aspect, 1);
  }
}
