/** 工場全体。焼き込み・造形・可視判定・動く設備をまとめ、Renderer から毎フレーム更新される。 */
import * as THREE from 'three';
import { CAMERA, PLAYER } from '../../config/params';
import type { FrameInfo, SimView, StageDef, V3, Vec3Tuple } from '../../core/types';
import type { QualitySettings } from '../context';
import { Atmosphere } from './atmosphere';
import { AtlasLayout, drawAtlas } from './atlas';
import { BakePool } from './bake/pool';
import type { ShapeResult } from './bake/shapes';
import { LAYERS, type LayerPixels } from './bake/textures';
import type { SlabResult, VolumeResult, VolumeScene } from './bake/volume';
import { BarrierSet } from './barriers';
import { BlobShadows } from './blobShadows';
import { ChunkedMesh, CullView } from './chunks';
import { fanBladeGeometry, type FanDef, type MovingDecor } from './decor';
import { worldUniforms } from './glsl';
import { KeyLight } from './lighting';
import { WorldMaterials, layerArray } from './materials';
import { MeshBuilder } from './mesh';
import { StageProbe } from './probe';
import { Visibility } from './visibility';

const LAYER_SIZE = 512;
/** 灯火の種別ごとの明るさ倍率 */
const LIGHT_GAIN = { ceiling: 1.5, warning: 0.55, furnace: 1.7, sky: 1.35, work: 1.1, sign: 0.55 } as const;

type Progress = (p: number, label: string) => void;

const VIEW_TURNS = [-0.55, -0.2, 0.2, 0.55], VIEW_STEPS = [0.3, 0.6, 0.9];

export class Factory {
  readonly root = new THREE.Group();
  readonly materials = new WorldMaterials();
  readonly key = new KeyLight();
  readonly visibility: Visibility;
  readonly probe: StageProbe;
  /** 全区画を囲む直方体 */
  readonly bounds = new THREE.Box3();
  private readonly chunks: ChunkedMesh[] = [];
  private readonly view = new CullView();
  private barriers: BarrierSet | null = null;
  private atmosphere: Atmosphere | null = null;
  private readonly blobs: BlobShadows;
  private moving: MovingDecor = { fans: [], emitters: [] };
  private fans: THREE.InstancedMesh | null = null;
  private readonly albedoUniform: THREE.IUniform;
  private coarse: { data: Float32Array; dims: [number, number, number]; min: Vec3Tuple; cell: number } | null = null;
  private readonly tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), vp: new THREE.Matrix4() };
  private readonly spin = new THREE.Vector3(0, 0, 1);

  constructor(private readonly stage: StageDef) {
    this.visibility = new Visibility(stage);
    this.probe = new StageProbe(stage);
    for (const s of stage.sectors) for (const b of s.bounds) this.bounds.expandByPoint(new THREE.Vector3(...b.min)).expandByPoint(new THREE.Vector3(...b.max));
    this.blobs = new BlobShadows(this.probe.world);
    this.albedoUniform = this.materials.uniforms.akAlbedo;
    this.root.add(this.key.light, this.key.light.target, this.blobs.mesh);
  }

  /** 素材・照明・形状をワーカーで並行して作り、届いたものから GPU 用の資源へまとめる */
  async build(renderer: THREE.WebGLRenderer, anisotropy: number, onProgress: Progress): Promise<void> {
    const pool = new BakePool(), { stage, materials } = this;
    let done = 0;
    const scene = this.volumeScene(), step = 8, nz = scene.dims[2], total = LAYERS.length + Math.ceil(nz / step) + 3;
    const count = <T>(p: Promise<T>, label: string): Promise<T> => p.then((r) => { onProgress(++done / total, label); return r; });
    try {
      pool.setScene(scene);
      // 後の工程が控えている仕事ほど先に出す: 形状 → 照明 → 素材
      const shapes = count(pool.run<ShapeResult>({ kind: 'shapes', stage }, 3), '工場区画を構築中');
      const slabs = Promise.all(Array.from({ length: Math.ceil(nz / step) }, (_, i) => count(pool.run<SlabResult>({ kind: 'slab', z0: i * step, z1: Math.min(nz, (i + 1) * step) }, 2), '照明と遮蔽を計算中')));
      const volume = slabs.then((s) => count(pool.run<VolumeResult>({ kind: 'finish', slabs: s }, 4), '照明と遮蔽を計算中'));
      const layers = Promise.all(LAYERS.map((name) => count(pool.run<LayerPixels>({ kind: 'layer', name, size: LAYER_SIZE }), '鋼材と床の素材を生成中')));
      const layout = new AtlasLayout(stage.decor, [...stage.barriers, stage.finalGate]);
      await Promise.all([
        // 画像は届き次第 GPU へ送り、転送と縮小画像の生成を残りの計算と並行させる
        count(drawAtlas(layout, stage.decor, anisotropy), '標識を描画中').then((t) => { materials.uniforms.akAtlas.value = t; renderer.initTexture(t); }),
        shapes.then((r) => this.assemble(r, layout)),
        volume.then((v) => { this.applyVolume(scene, v); renderer.initTexture(worldUniforms.akIrr.value!); renderer.initTexture(worldUniforms.akDir.value!); }),
        layers.then((l) => { this.applyLayers(l, anisotropy); renderer.initTexture(materials.uniforms.akAlbedo.value as THREE.Texture); renderer.initTexture(materials.uniforms.akNormal.value as THREE.Texture); }),
      ]);
    } finally { pool.dispose(); }
  }

  // ───────── 焼き込み ─────────

  private applyLayers(layers: readonly LayerPixels[], anisotropy: number): void {
    this.materials.uniforms.akAlbedo.value = layerArray(LAYER_SIZE, layers.map((l) => ({ layer: l.layer, mips: l.albedo })), true, anisotropy);
    this.materials.uniforms.akNormal.value = layerArray(LAYER_SIZE, layers.map((l) => ({ layer: l.layer, mips: l.normal })), false, anisotropy);
  }

  private volumeScene(): VolumeScene {
    const lo = this.bounds.min.toArray(), hi = this.bounds.max.toArray(), min = lo.map((v) => v - 2.5) as Vec3Tuple, size = hi.map((v, k) => v + 2.5 - min[k]);
    // 総セル数を抑えつつ、壁厚(2m)より細かい格子にする
    const cell = Math.max(1.5, Math.cbrt((size[0] * size[1] * size[2]) / 3.4e6));
    const c = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    return {
      min, cell, dims: size.map((v) => Math.ceil(v / cell / 2) * 2) as Vec3Tuple,
      solids: this.stage.solids.filter((s) => s.look !== 'glass' && s.look !== 'floorGrate').map((s) => ({ shape: s.shape, min: s.min, max: s.max, rampDir: s.rampDir })),
      lights: this.stage.lights.map((l) => {
        // 単色光だけでは材質の色が死ぬので、わずかに白を混ぜる
        c.setHex(l.color).lerp(white, l.kind === 'warning' ? 0.04 : l.kind === 'furnace' ? 0.15 : 0.34);
        const k = l.intensity * LIGHT_GAIN[l.kind];
        return { kind: l.kind, pos: l.pos, r: c.r * k, g: c.g * k, b: c.b * k, range: l.range };
      }),
      ambient: [0.15, 0.21, 0.225],
      rooms: this.stage.sectors.flatMap((s) => s.bounds),
    };
  }

  private applyVolume(scene: VolumeScene, v: VolumeResult): void {
    const make = (data: Uint32Array | Uint8Array, format: THREE.PixelFormat, type: THREE.TextureDataType): THREE.Data3DTexture => {
      const t = new THREE.Data3DTexture(data as unknown as Uint8Array<ArrayBuffer>, ...scene.dims);
      t.format = format; t.type = type; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 4; t.needsUpdate = true;
      return t;
    };
    worldUniforms.akIrr.value = make(v.irradiance, THREE.RGBFormat, THREE.UnsignedInt5999Type);
    worldUniforms.akDir.value = make(v.direction, THREE.RGBAFormat, THREE.UnsignedByteType);
    worldUniforms.akVolMin.value.set(...scene.min);
    worldUniforms.akVolInv.value.set(1 / (scene.dims[0] * scene.cell), 1 / (scene.dims[1] * scene.cell), 1 / (scene.dims[2] * scene.cell));
    worldUniforms.akVolBias.value = scene.cell * 0.72;
    this.coarse = { data: v.coarse, dims: v.coarseDims, min: scene.min, cell: scene.cell * 2 };
  }

  /** 視界の明るさ（露出順応用）。視線方向へ数本の光線を伸ばし、途中の間接照度を幾何平均する */
  ambientInView(eye: V3, yaw: number, pitch: number): number {
    let sum = Math.log(this.ambientAt(eye.x, eye.y, eye.z)), n = 1;
    const cp = Math.cos(pitch), dy = Math.sin(pitch);
    for (const turn of VIEW_TURNS) {
      const dx = -Math.sin(yaw + turn) * cp, dz = -Math.cos(yaw + turn) * cp, hit = this.probe.world.raycast(eye.x, eye.y, eye.z, dx, dy, dz, 34), reach = hit ? hit.t : 34;
      for (const k of VIEW_STEPS) { const t = reach * k; sum += Math.log(this.ambientAt(eye.x + dx * t, eye.y + dy * t, eye.z + dz * t)); n++; }
    }
    return Math.exp(sum / n);
  }

  private ambientAt(x: number, y: number, z: number): number {
    const c = this.coarse;
    if (!c) return 0.5;
    const i = Math.floor((x - c.min[0]) / c.cell), j = Math.floor((y - c.min[1]) / c.cell), k = Math.floor((z - c.min[2]) / c.cell);
    if (i < 0 || j < 0 || k < 0 || i >= c.dims[0] || j >= c.dims[1] || k >= c.dims[2]) return 0.5;
    const v = c.data[(k * c.dims[1] + j) * c.dims[0] + i];
    return v < 0 ? 0.1 : Math.max(0.02, v);
  }

  // ───────── 造形 ─────────

  /** 届いた形状をシーンへ組み込む */
  private assemble(r: ShapeResult, layout: AtlasLayout): void {
    const { stage, materials: m, root } = this;
    // 不透明 → 貼り込み → 硝子の順。硝子だけは奥から重ねる
    this.chunks.push(new ChunkedMesh(r.solid, m.solid, -0.5), new ChunkedMesh(r.fixture, m.fixture, 0), new ChunkedMesh(r.decal, m.decal, 2), new ChunkedMesh(r.glass, m.glass, 3, true));
    root.add(...this.chunks, this.shadowProxy(r));
    this.moving = r.moving;
    this.barriers = new BarrierSet(stage, this.visibility, m, layout, this.probe);
    root.add(this.barriers.root);
    this.buildFans();
    this.atmosphere = new Atmosphere(stage.lights, r.moving.emitters, this.albedoUniform);
    this.atmosphere.addSkyWindow(r.exitWindow);
    root.add(this.atmosphere.root);
  }

  /** 影の描画だけに使う簡易形状。衝突形状をそのまま面にし、天井と窓は除いてある */
  private shadowProxy({ shadow }: ShapeResult): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(shadow.positions, 3)); g.setIndex(new THREE.BufferAttribute(shadow.index, 1));
    const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    o.castShadow = true; o.frustumCulled = false; o.layers.set(1); o.matrixAutoUpdate = false;
    return o;
  }

  private buildFans(): void {
    if (!this.moving.fans.length) return;
    const b = new MeshBuilder(); fanBladeGeometry(b);
    const m = new THREE.InstancedMesh(b.toGeometry()!, this.materials.prop, this.moving.fans.length);
    m.frustumCulled = false; m.receiveShadow = true; this.fans = m; this.root.add(m);
  }

  // ───────── 毎フレーム ─────────

  setQuality(q: QualitySettings, renderer: THREE.WebGLRenderer): void {
    this.key.configure(q.shadows, q.shadowMapSize);
    this.materials.setLow(q.level === 'low');
    this.atmosphere?.setDensity(q.particles);
    this.materials.setFiltering(renderer, q.anisotropy, q.level === 'low');
  }

  update(sim: SimView | null, frame: FrameInfo, camera: THREE.PerspectiveCamera, targetHeight: number): void {
    const { tmp, visibility } = this, eye = camera.position;
    worldUniforms.akTime.value = (worldUniforms.akTime.value + frame.dt) % 3600;
    tmp.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    visibility.update(eye, tmp.vp, sim ? sim.barriers : []);
    this.view.set(camera, tmp.vp, targetHeight);
    for (const c of this.chunks) c.cull(this.view, visibility);
    this.barriers?.update(sim ? sim.barriers : [], sim ? sim.finalGate : null);
    // 空が見えるのは最終ゲートの先だけ。常に描くと、形状の継ぎ目の1画素未満の隙間から明るく漏れてちらつく
    if (this.atmosphere) this.atmosphere.sky.visible = (sim?.finalGate.openness ?? 0) > 0 && visibility.visible[visibility.indexOf.get(this.stage.finalGate.sector)!] === 1;
    const focus = this.materials.uniforms.akFocus.value as THREE.Vector3;
    if (sim) { const { pos, prev } = sim.player, a = frame.alpha; focus.set(prev.x + (pos.x - prev.x) * a, prev.y + (pos.y - prev.y) * a, prev.z + (pos.z - prev.z) * a); } else focus.copy(eye);
    this.updateFans(eye);
    // 影の範囲: 自機の足元から視線の先へ少し寄せる
    const p = sim?.player.pos, ax = p?.x ?? eye.x, ay = p ? p.y - PLAYER.height / 2 : eye.y - CAMERA.pivotHeight, az = p?.z ?? eye.z, fx = -Math.sin(frame.pose.yaw), fz = -Math.cos(frame.pose.yaw);
    const room = this.roomAt(ax, ay + 1, az);
    this.key.follow(ax + fx * 13, ay, az + fz * 13, room.floor, room.ceiling);
    this.blobs.update(sim, frame, this.key.light.castShadow);
  }

  private lastRoom = { floor: 0, ceiling: 20 };
  private roomAt(x: number, y: number, z: number): { floor: number; ceiling: number } {
    for (const s of this.stage.sectors) for (const b of s.bounds) {
      if (x > b.min[0] && x < b.max[0] && y > b.min[1] && y < b.max[1] + 1 && z > b.min[2] && z < b.max[2]) { this.lastRoom.floor = b.min[1]; this.lastRoom.ceiling = b.max[1]; return this.lastRoom; }
    }
    return this.lastRoom;
  }

  private updateFans(eye: THREE.Vector3): void {
    const m = this.fans;
    if (!m) return;
    const { tmp } = this, t = worldUniforms.akTime.value;
    let n = 0;
    for (const f of this.moving.fans) {
      const i = this.visibility.indexOf.get(f.sector);
      if ((i !== undefined && !this.visibility.visible[i]) || Math.hypot(f.pos[0] - eye.x, f.pos[2] - eye.z) > 120) continue;
      tmp.p.set(...f.pos); tmp.s.setScalar(f.radius); FAN_BASIS[f.axis](tmp.q);
      tmp.m.compose(tmp.p, tmp.q, tmp.s); this.spinMatrix(tmp.m, t * f.speed + f.pos[0]); m.setMatrixAt(n++, tmp.m);
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
  }

  private readonly rot = new THREE.Matrix4();
  private spinMatrix(m: THREE.Matrix4, a: number): void { m.multiply(this.rot.makeRotationAxis(this.spin, a)); }

  reset(): void { this.barriers?.reset(); this.blobs.reset(); }
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const FAN_BASIS: Record<FanDef['axis'], (q: THREE.Quaternion) => void> = {
  0: (q) => { q.setFromAxisAngle(Y, Math.PI / 2); }, 1: (q) => { q.setFromAxisAngle(X, Math.PI / 2); }, 2: (q) => { q.identity(); },
};
