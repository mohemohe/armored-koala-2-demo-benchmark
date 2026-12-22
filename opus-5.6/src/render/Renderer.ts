/** 描画の統括。工場・機体・敵・エフェクト・格納庫を束ね、品質管理と後処理を行う。 */
import * as THREE from 'three';
import { CAMERA } from '../config/params';
import type { FrameInfo, Loadout, SimEvent, SimView, StageDef, V3, ViewPose } from '../core/types';
import { QUALITY, type GarageView, type QualityLevel, type RenderContext } from './context';
import { EnemyRenderer } from './enemies/EnemyRenderer';
import { Factory } from './env/Factory';
import { worldUniforms } from './env/glsl';
import { bakeEnvironmentMap } from './env/lighting';
import { patchMaterial } from './env/patch';
import { GarageScene } from './garage/GarageScene';
import { MechModel } from './mech/MechModel';
import { AutoQuality, isSoftwareRenderer } from './post/AutoQuality';
import { PostPipeline } from './post/PostPipeline';
import { Vfx } from './vfx/Vfx';

const MAX_PIXEL_RATIO = 2;
/** 格納庫の固定露出 */
const GARAGE_EXPOSURE = 0.72;

interface Modules { mech: MechModel; garage: GarageScene; enemies: EnemyRenderer; vfx: Vfx }

export class Renderer {
  readonly three: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA.fovYDeg, 16 / 9, CAMERA.near, CAMERA.far);
  readonly stats = { drawCalls: 0, triangles: 0, frameMs: 0 };
  private readonly factory: Factory;
  private readonly post: PostPipeline;
  private readonly ctx: RenderContext;
  private readonly auto: AutoQuality;
  private readonly software: boolean;
  private modules: Modules | null = null;
  private choice: QualityLevel | 'auto';
  private inGarage = false;
  private lost = false;
  private width = 1;
  private height = 1;
  private lastStamp = 0;
  private exposure = 1;
  /** 出撃直後は、前回の明るさを引きずらず即座に順応する */
  private adapted = false;
  private readonly playerPos: V3 = { x: 0, y: 0, z: 0 };

  constructor(canvas: HTMLCanvasElement, private readonly stage: StageDef, opts: { quality?: QualityLevel | 'auto' } = {}) {
    this.three = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.three.toneMapping = THREE.NoToneMapping;
    this.three.shadowMap.enabled = true;
    this.three.shadowMap.type = THREE.PCFShadowMap;
    this.three.info.autoReset = false;
    // 形状の隙間から覗く背景。暗い霧の色にして目立たせない
    this.three.setClearColor(0x0b1416, 1);
    this.software = isSoftwareRenderer(this.three.getContext());
    this.auto = new AutoQuality(this.software);
    this.choice = opts.quality ?? 'auto';
    const level = this.choice === 'auto' ? this.auto.step.level : this.choice;
    this.ctx = { renderer: this.three, quality: { ...QUALITY[level] }, targetHeight: 720, envMap: null, patchMaterial };
    this.post = new PostPipeline(this.three);
    this.factory = new Factory(stage);
    this.scene.add(this.factory.root);
    this.camera.rotation.order = 'YXZ';
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.refreshEnvironment(); });
    this.applyQuality();
  }

  get activeQuality(): QualityLevel { return this.ctx.quality.level; }

  /** 素材・照明の焼き込み、形状生成、シェーダーの事前コンパイル */
  async init(onProgress: (p: number, label: string) => void): Promise<void> {
    onProgress(0, '描画系を初期化中');
    this.refreshEnvironment();
    // 工場はワーカーが焼く。待つ間に主スレッドと GPU で機体・格納庫・敵を用意し、両者の時間を重ねる
    const factory = this.factory.build(this.three, this.ctx.quality.anisotropy, (p, label) => onProgress(p * 0.88, label)), modules = this.createModules();
    await Promise.all([factory, modules]);
    // 素材テクスチャは画質の設定より後に届くので、フィルタの設定をここで反映する
    this.applyQuality();
    onProgress(0.9, 'シェーダーを準備中');
    await nextTask();
    await this.precompile((await modules).garage);
    onProgress(1, '準備完了');
    setTimeout(() => this.warmOtherLevels(), 1200);
  }

  private async createModules(): Promise<Modules> {
    await nextTask();
    const mech = new MechModel(this.ctx);
    await nextTask();
    const garage = new GarageScene(this.ctx, mech);
    garage.resize(this.width / this.height);
    await nextTask();
    const enemies = new EnemyRenderer(this.ctx, this.stage);
    await nextTask();
    const vfx = new Vfx(this.ctx);
    this.modules = { mech, garage, enemies, vfx };
    this.scene.add(mech.root, enemies.root, vfx.root);
    this.applyQuality();
    // 工場の完成を待たずに、そろった材質からコンパイルを始める
    this.compile(this.scene, this.camera); this.compile(garage.scene, garage.camera); this.post.compile();
    return this.modules;
  }

  /** 実際の描画先と同じ条件でシェーダーを用意する。終わりは待たない */
  private compile(scene: THREE.Scene, camera: THREE.Camera): Promise<unknown> {
    this.three.setRenderTarget(this.post.target);
    const done = this.three.compileAsync(scene, camera);
    this.three.setRenderTarget(null);
    return done;
  }

  /** シェーダーの用意と GPU への転送を済ませ、出撃直後の引っ掛かりをなくす */
  private async precompile(garage: GarageScene): Promise<void> {
    const { three, scene, camera } = this, { bounds } = this.factory;
    worldUniforms.akOn.value = 1;
    camera.updateMatrixWorld();
    await Promise.all([this.compile(scene, camera), this.compile(garage.scene, garage.camera)]);
    // 工場全体を見下ろす視点から極小の画像へ一度描き、残る形状とテクスチャを転送する
    const c = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3()), high = Math.max(size.x, size.z), eye = new THREE.PerspectiveCamera(60, 1, 1, high * 2 + size.y), tiny = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
    eye.position.set(c.x, bounds.max.y + high, c.z); eye.lookAt(c.x, 0, c.z);
    three.setRenderTarget(tiny); three.render(scene, eye);
    three.setRenderTarget(null); tiny.dispose();
  }

  /** 自動調整で移り得る他の画質のシェーダーも格納庫にいる間に用意し、戦闘中の切り替えで止まらないようにする */
  private warmOtherLevels(): void {
    if (this.choice !== 'auto' || this.software || this.lost) return;
    const now = this.ctx.quality.level;
    for (const level of ['high', 'medium', 'low'] as const) {
      if (level === now) continue;
      this.applyQuality(level);
      void this.compile(this.scene, this.camera);
      this.post.compile();
    }
    this.applyQuality();
  }

  private refreshEnvironment(): void {
    const old = this.ctx.envMap, { texture, maxLod } = bakeEnvironmentMap(this.three, this.software ? 128 : 256);
    this.ctx.envMap = texture; this.scene.environment = texture;
    this.factory.materials.setEnvironment(texture, maxLod);
    if (!old || !this.modules) return;
    // コンテキスト復帰時: 旧い環境マップを参照している材質を差し替える
    for (const root of [this.scene, this.modules.garage.scene]) {
      if (root.environment === old) root.environment = texture;
      root.traverse((o: THREE.Object3D) => {
        const m = (o as THREE.Mesh).material;
        for (const q of Array.isArray(m) ? m : m ? [m] : []) if ((q as THREE.MeshStandardMaterial).envMap === old) (q as THREE.MeshStandardMaterial).envMap = texture;
      });
    }
  }

  setLoadout(l: Loadout): void { this.modules?.mech.setLegs(l.legs); this.modules?.garage.setLoadout(l); }

  setGarageView(v: GarageView): void { this.modules?.garage.setView(v); }

  setQuality(q: QualityLevel | 'auto'): void {
    if (q === this.choice) return;
    this.choice = q;
    this.applyQuality();
  }

  private applyQuality(override?: QualityLevel): void {
    const auto = this.choice === 'auto' && !override, level = override ?? (auto ? this.auto.step.level : (this.choice as QualityLevel));
    Object.assign(this.ctx.quality, QUALITY[level], auto ? { renderScale: this.auto.step.scale } : {});
    this.factory.setQuality(this.ctx.quality, this.three);
    this.post.configure(this.ctx.quality);
    this.updateSize();
  }

  resize(cssWidth: number, cssHeight: number): void {
    this.width = Math.max(1, cssWidth); this.height = Math.max(1, cssHeight);
    this.updateSize();
    this.modules?.garage.resize(this.width / this.height);
  }

  private updateSize(): void {
    const dpr = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1), k = dpr * this.ctx.quality.renderScale;
    // low は最終段も描画解像度で行い、拡大はブラウザーに任せて画素負荷を抑える
    this.three.setPixelRatio(this.ctx.quality.level === 'low' ? k : dpr); this.three.setSize(this.width, this.height, false);
    this.ctx.targetHeight = Math.max(8, Math.round(this.height * k));
    this.post.setSize(Math.max(8, Math.round(this.width * k)), this.ctx.targetHeight);
  }

  render(sim: SimView | null, frame: FrameInfo, events: readonly SimEvent[]): void {
    const m = this.modules;
    if (this.lost || !m) return;
    const stamp = performance.now(), interval = this.lastStamp ? stamp - this.lastStamp : 0;
    this.lastStamp = stamp;
    if (this.choice === 'auto' && !document.hidden && this.auto.sample(interval)) this.applyQuality();
    this.three.info.reset();
    if (frame.state === 'garage') this.renderGarage(m, frame); else this.renderFactory(m, sim, frame, events);
    const { render } = this.three.info;
    this.stats.drawCalls = render.calls; this.stats.triangles = render.triangles;
    this.stats.frameMs += (interval - this.stats.frameMs) * 0.08;
  }

  private renderGarage(m: Modules, frame: FrameInfo): void {
    if (!this.inGarage) { this.inGarage = true; m.garage.enter(); }
    worldUniforms.akOn.value = 0;
    m.garage.update(frame);
    this.draw(m.garage.scene, m.garage.camera, GARAGE_EXPOSURE, 0);
  }

  private renderFactory(m: Modules, sim: SimView | null, frame: FrameInfo, events: readonly SimEvent[]): void {
    if (this.inGarage) { this.inGarage = false; m.garage.leave(); this.scene.add(m.mech.root); this.adapted = false; }
    worldUniforms.akOn.value = 1;
    this.placeCamera(frame);
    this.factory.update(sim, frame, this.camera, this.ctx.targetHeight);
    if (sim) {
      const p = sim.player, a = frame.alpha, q = this.playerPos;
      q.x = p.prev.x + (p.pos.x - p.prev.x) * a; q.y = p.prev.y + (p.pos.y - p.prev.y) * a; q.z = p.prev.z + (p.pos.z - p.prev.z) * a;
      m.mech.update(p, q, frame, events);
      m.enemies.update(sim, frame, events);
      m.vfx.update(sim, frame, events, this.camera);
    }
    const wanted = this.targetExposure(frame.pose);
    this.exposure = this.adapted ? this.exposure + (wanted - this.exposure) * (1 - Math.exp(-frame.dt * 1.4)) : wanted;
    this.adapted = true;
    this.draw(this.scene, this.camera, this.exposure, 0.0003);
  }

  private placeCamera({ pose }: FrameInfo): void {
    const c = this.camera;
    c.position.set(pose.pos.x, pose.pos.y, pose.pos.z); c.rotation.set(pose.pitch, pose.yaw, 0);
    if (c.fov !== pose.fovYDeg || c.aspect !== pose.aspect) { c.fov = pose.fovYDeg; c.aspect = pose.aspect; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  /** 暗い部屋では明るく、灯の強い部屋では抑える（差は残す） */
  private targetExposure({ pos, yaw, pitch }: ViewPose): number { return Math.min(2.6, Math.max(0.74, Math.sqrt(0.62 / (this.factory.ambientInView(pos, yaw, pitch) + 0.07)))); }

  private draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, exposure: number, scatter: number): void {
    this.three.setRenderTarget(this.post.target); this.three.clear(); this.three.render(scene, camera);
    this.post.finish(camera, exposure, scatter);
  }

  /** 再出撃時に全エフェクトと可動物を初期状態へ戻す */
  reset(): void {
    this.adapted = false;
    this.factory.reset();
    const m = this.modules;
    if (!m) return;
    m.mech.reset(); m.enemies.reset(); m.vfx.reset();
  }
}

const nextTask = (): Promise<void> => new Promise((r) => setTimeout(r));
