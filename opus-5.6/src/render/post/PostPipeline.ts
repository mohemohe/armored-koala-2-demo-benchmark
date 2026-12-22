/** シーンの HDR 描画から画面出力まで。ブルーム・散乱光・階調圧縮・輪郭平滑化を行う。 */
import * as THREE from 'three';
import type { QualitySettings } from '../context';
import { worldUniforms } from '../env/glsl';
import { COMPOSITE_FS, DOWN_FS, FINAL_FS, FULLSCREEN_VS, PREFILTER_FS, SCATTER_FS, UP_FS } from './shaders';

const STEPS = { low: 7, medium: 10, high: 14, ultra: 20 } as const;
/** 水たまりの画面内反射の歩数。low は環境マップだけで済ませる */
const REFLECT_STEPS = { low: 0, medium: 14, high: 24, ultra: 36 } as const;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: FULLSCREEN_VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
}
const v2 = (): THREE.IUniform<THREE.Vector2> => ({ value: new THREE.Vector2() });
const tex = (): THREE.IUniform<THREE.Texture | null> => ({ value: null });

export class PostPipeline {
  /** シーンを描く HDR ターゲット。材質の事前コンパイル時にも使う */
  target: THREE.WebGLRenderTarget;
  private readonly ldr: THREE.WebGLRenderTarget;
  private readonly scatter: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private samples = 0;
  /** ブルームの最初の縮小率（2の冪）。low は1/4から始めて画素負荷を減らす */
  private bloomShift = 1;
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly stage = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly prefilter = pass(PREFILTER_FS, { tSource: tex(), uTexel: v2(), uThreshold: { value: 1.35 } });
  private readonly downPass = pass(DOWN_FS, { tSource: tex(), uTexel: v2() });
  private readonly upPass = pass(UP_FS, { tSource: tex(), tBase: tex(), uTexel: v2(), uSpread: { value: 0.85 } });
  private readonly scatterPass = pass(SCATTER_FS, { tDepth: tex(), akIrr: worldUniforms.akIrr, akVolMin: worldUniforms.akVolMin, akVolInv: worldUniforms.akVolInv, uInvViewProj: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } }, { STEPS: 10 });
  private readonly composite = pass(COMPOSITE_FS, { tScene: tex(), tBloom: tex(), tScatter: tex(), uScatterTexel: v2(), uExposure: { value: 1 }, uBloom: { value: 0.1 }, uScatter: { value: 0 }, uAspect: { value: 1.7 },
    tDepth: tex(), uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uUp: { value: new THREE.Vector3() }, uTime: worldUniforms.akTime });
  private readonly final = pass(FINAL_FS, { tSource: tex(), uTexel: v2(), uSharpen: { value: 0 }, uSeed: { value: 0 } });

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.target = this.sceneTarget(4, 4, 0);
    const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.scatter = new THREE.WebGLRenderTarget(4, 4, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.final); this.quad.frustumCulled = false; this.stage.add(this.quad); this.stage.matrixWorldAutoUpdate = false;
  }

  private sceneTarget(w: number, h: number, samples: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    return t;
  }

  configure(q: QualitySettings): void {
    const samples = q.level === 'high' || q.level === 'ultra' ? 4 : 0;
    if (samples !== this.samples) {
      const { width, height } = this.target;
      this.target.depthTexture?.dispose(); this.target.dispose();
      this.target = this.sceneTarget(width, height, samples); this.samples = samples;
    }
    const shift = q.level === 'low' ? 2 : 1;
    if (shift !== this.bloomShift) { this.bloomShift = shift; this.buildBloom(); }
    if (this.scatterPass.defines.STEPS !== STEPS[q.level]) { this.scatterPass.defines.STEPS = STEPS[q.level]; this.scatterPass.needsUpdate = true; }
    const steps = REFLECT_STEPS[q.level], { defines } = this.composite;
    if ((defines.REFLECT_STEPS ?? 0) !== steps) { if (steps) defines.REFLECT_STEPS = steps; else delete defines.REFLECT_STEPS; this.composite.needsUpdate = true; }
    this.composite.uniforms.uBloom.value = q.bloom ? 0.085 : 0;
  }

  /** シーンの描画解像度（画素） */
  setSize(w: number, h: number): void {
    if (this.target.width === w && this.target.height === h) return;
    this.target.setSize(w, h); this.ldr.setSize(w, h);
    this.scatter.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.buildBloom();
  }

  private buildBloom(): void {
    const { width: w, height: h } = this.target, k = this.bloomShift;
    for (const t of [...this.down, ...this.up]) t.dispose();
    this.down = []; this.up = [];
    const opt = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    for (let i = 0, a = w >> k, b = h >> k; i < 7 - k && Math.min(a, b) >= 6; i++, a >>= 1, b >>= 1) {
      this.down.push(new THREE.WebGLRenderTarget(a, b, opt)); this.up.push(new THREE.WebGLRenderTarget(a, b, opt));
    }
  }

  private blit(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.stage, this.camera);
  }

  /** target に描かれた画像を仕上げて画面へ出す。scatter=0 なら散乱光を省く */
  finish(camera: THREE.PerspectiveCamera, exposure: number, scatter: number): void {
    const { target, down, up, prefilter, downPass, upPass, composite, final } = this, w = target.width, h = target.height;
    if (scatter > 0) {
      const u = this.scatterPass.uniforms;
      u.tDepth.value = target.depthTexture; (u.uEye.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
      (u.uInvViewProj.value as THREE.Matrix4).copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      this.blit(this.scatterPass, this.scatter);
    }
    if (down.length && composite.uniforms.uBloom.value > 0) {
      prefilter.uniforms.tSource.value = target.texture; prefilter.uniforms.uTexel.value.set(0.5 * (1 << this.bloomShift) / w, 0.5 * (1 << this.bloomShift) / h); prefilter.uniforms.uThreshold.value = 1.3 / exposure;
      this.blit(prefilter, down[0]);
      for (let i = 1; i < down.length; i++) { downPass.uniforms.tSource.value = down[i - 1].texture; downPass.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); this.blit(downPass, down[i]); }
      let from = down[down.length - 1];
      for (let i = down.length - 2; i >= 0; i--) {
        upPass.uniforms.tSource.value = from.texture; upPass.uniforms.tBase.value = down[i].texture; upPass.uniforms.uTexel.value.set(0.5 / from.width, 0.5 / from.height);
        this.blit(upPass, up[i]); from = up[i];
      }
      composite.uniforms.tBloom.value = from.texture;
    }
    const c = composite.uniforms;
    c.tScene.value = target.texture; c.tScatter.value = this.scatter.texture; c.uScatterTexel.value.set(1 / this.scatter.width, 1 / this.scatter.height);
    c.uExposure.value = exposure; c.uScatter.value = scatter; c.uAspect.value = w / h;
    c.tDepth.value = target.depthTexture; c.uProj.value.copy(camera.projectionMatrix); c.uInvProj.value.copy(camera.projectionMatrixInverse); c.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    this.blit(composite, this.ldr);
    final.uniforms.tSource.value = this.ldr.texture; final.uniforms.uTexel.value.set(1 / w, 1 / h);
    final.uniforms.uSharpen.value = this.renderer.domElement.height > h * 1.05 ? 0.35 : 0.12;
    final.uniforms.uSeed.value = (final.uniforms.uSeed.value + 5.588) % 64;
    this.blit(final, null);
  }

  /** 全ての後処理シェーダーを先に用意する */
  compile(): void {
    for (const m of [this.prefilter, this.downPass, this.upPass, this.scatterPass, this.composite, this.final]) { this.quad.material = m; this.renderer.compile(this.stage, this.camera); }
  }
}
