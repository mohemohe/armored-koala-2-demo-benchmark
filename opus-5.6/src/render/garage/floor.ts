/** 格納庫の床。塗装標示の付いたコンクリートに、粗さに応じてぼけた平面反射を重ねる。 */
import * as THREE from 'three';
import type { RenderContext } from '../context';
import { mechTextures } from '../mech/materials';

export const FLOOR_Y = -0.35;
const UP = new THREE.Vector3(0, 1, 0);
/** 標示を描く中央区画の一辺(m) */
const MARK_SIZE = 18;

function markings(): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!, k = S / MARK_SIZE;
  g.translate(S / 2, S / 2); g.scale(k, k);
  const YEL = '#d99a2e', WHITE = '#aeb6b4', TEAL = '#2fa892';
  // 旋回台を囲む警告帯
  g.save();
  g.beginPath(); g.arc(0, 0, 3.75, 0, 7); g.arc(0, 0, 3.2, 0, 7, true); g.clip();
  g.fillStyle = YEL; g.fillRect(-4, -4, 8, 8);
  g.fillStyle = '#17191a';
  for (let i = 0; i < 40; i++) { g.save(); g.rotate((i / 40) * Math.PI * 2); g.beginPath(); g.moveTo(3, 0); g.lineTo(4, 0.42); g.lineTo(4, 0.72); g.lineTo(3, 0.27); g.fill(); g.restore(); }
  g.restore();
  g.strokeStyle = WHITE; g.lineWidth = 0.07;
  g.beginPath(); g.arc(0, 0, 4.1, 0.3, Math.PI - 0.3); g.stroke();
  g.beginPath(); g.arc(0, 0, 4.1, Math.PI + 0.3, -0.3); g.stroke();
  // 搬入路
  g.fillStyle = YEL;
  for (const x of [-3.2, 3.2]) { g.fillRect(x - 0.07, 4.4, 0.14, 4.6); g.fillRect(x - 0.07, -9, 0.14, 4.6); }
  g.strokeStyle = TEAL; g.lineWidth = 0.12;
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) { g.beginPath(); g.moveTo(-0.8, s * (5 + i * 0.9)); g.lineTo(0, s * (5.7 + i * 0.9)); g.lineTo(0.8, s * (5 + i * 0.9)); g.stroke(); }
  // 区画番号
  g.fillStyle = WHITE; g.font = '700 1.7px "Saira Condensed","Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [x, a] of [[-6.2, Math.PI / 2], [6.2, -Math.PI / 2]]) { g.save(); g.translate(x, 0); g.rotate(a); g.fillText('BAY 02', 0, 0); g.restore(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 8;
  return t;
}

export class GarageFloor {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** 反射の描画を行うか（環境マップ撮影中は止める） */
  mirror = true;
  private readonly target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly uniforms = {
    uMirror: { value: this.target.texture }, uMirrorMat: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 },
    uWear: { value: null as THREE.Texture | null }, uMarks: { value: markings() },
  };
  private readonly size = new THREE.Vector2();
  private readonly plane = new THREE.Plane();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();

  constructor(ctx: RenderContext, width: number, depth: number, centerZ: number) {
    this.uniforms.uWear.value = mechTextures(ctx).wear;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('void main() {', 'uniform mat4 uMirrorMat; varying vec4 vMirror; varying vec2 vFloor;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n vec4 fw = modelMatrix * vec4(transformed, 1.0); vMirror = uMirrorMat * fw; vFloor = fw.xz;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `
        uniform sampler2D uMirror, uWear, uMarks; uniform float uMirrorOn; varying vec4 vMirror; varying vec2 vFloor;
        float fRough; vec2 fBump;
        vec3 floorColor() {
          vec4 a = texture2D(uWear, vFloor * 0.41), b = texture2D(uWear, vFloor.yx * 0.093 + 0.2), c = texture2D(uWear, vFloor * 0.031);
          vec3 col = vec3(0.13, 0.142, 0.15) * (0.72 + 0.34 * b.r + 0.22 * c.r);
          fRough = 0.34 + 0.3 * b.g + 0.12 * a.a;
          // 目地
          vec2 j = abs(fract(vFloor / 3.0 + 0.5) - 0.5) * 3.0;
          float joint = 1.0 - smoothstep(0.008, 0.022, min(j.x, j.y));
          vec2 uvm = vec2(vFloor.x, -vFloor.y) / ${MARK_SIZE.toFixed(1)} + 0.5;
          vec4 m = texture2D(uMarks, uvm) * step(0.0, uvm.x) * step(uvm.x, 1.0) * step(0.0, uvm.y) * step(uvm.y, 1.0);
          float worn = smoothstep(0.62, 0.8, a.r * 0.6 + b.r * 0.5);
          m *= 1.0 - worn * 0.85;
          col = mix(col * (1.0 - m.a) + m.rgb * 0.62, col, 0.12);
          // 油染みと水気: 反射が鋭くなる
          float wet = smoothstep(0.66, 0.86, c.g * 0.65 + b.r * 0.35);
          col *= 1.0 - wet * 0.5; fRough = mix(fRough, 0.1, wet * 0.85);
          float scuff = a.b * 0.5; col = mix(col, vec3(0.2), scuff * 0.3); fRough += scuff * 0.2;
          col *= 1.0 - joint * 0.75; fRough = mix(fRough, 0.9, joint);
          fBump = (a.ra - 0.5) * (1.0 - wet * 0.8);
          return col;
        }
        void main() {`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = floorColor();')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = fRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(fBump.x, 0.0, fBump.y, 0.0)).xyz * 0.05);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (uMirrorOn > 0.5) {
            vec2 muv = vMirror.xy / vMirror.w + fBump * 0.012;
            float lod = 0.4 + fRough * 5.2;
            vec3 r = textureLod(uMirror, muv, lod).rgb * 0.6 + textureLod(uMirror, muv, lod + 1.4).rgb * 0.4;
            float f = 0.045 + 0.955 * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 5.0);
            totalEmissiveRadiance += min(r, vec3(12.0)) * f * (1.35 - fRough);
          }`);
    };
    mat.customProgramCacheKey = () => 'ak-garage-floor';
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), mat);
    this.mesh.position.set(0, FLOOR_Y, centerZ);
    this.mesh.receiveShadow = true;
    this.mesh.onBeforeRender = (renderer, scene, camera) => this.reflect(ctx, renderer, scene, camera as THREE.PerspectiveCamera);
  }

  /** 床面で折り返した視点からの描画。影は当該フレームのものを使い回す */
  private reflect(ctx: RenderContext, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const on = this.mirror && ctx.quality.level !== 'low';
    this.uniforms.uMirrorOn.value = on ? 1 : 0;
    this.mesh.material.envMapIntensity = on ? 0.12 : 0.8;
    if (!on || camera === this.eye || !camera.isPerspectiveCamera) return;
    const { eye, target, plane, clip, q } = this;
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(64, Math.round(this.size.x * 0.5)), h = Math.max(64, Math.round(this.size.y * 0.5));
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    // 鏡像の視点行列: world = M(床面反転) * camera。行列式を保つため上下も反転する
    const e = eye.matrixWorld.copy(camera.matrixWorld).elements;
    e[1] = -e[1]; e[5] = -e[5]; e[9] = -e[9]; e[13] = 2 * FLOOR_Y - e[13];
    e[4] = -e[4]; e[5] = -e[5]; e[6] = -e[6];
    eye.matrixWorldAutoUpdate = false;
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.layers.set(0);
    const p = eye.projectionMatrix.copy(camera.projectionMatrix), pe = p.elements;
    // 上下を反転した視点に合わせ、投影の縦ずらしも反転
    pe[9] = -pe[9];
    this.uniforms.uMirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(p).multiply(eye.matrixWorldInverse);
    // 床より下を切る斜め近接面 (Lengyel)
    plane.set(UP, -FLOOR_Y - 0.002).applyMatrix4(eye.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q.set((Math.sign(clip.x) + pe[8]) / pe[0], (Math.sign(clip.y) + pe[9]) / pe[5], -1, (1 + pe[10]) / pe[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    pe[2] = clip.x; pe[6] = clip.y; pe[10] = clip.z + 1; pe[14] = clip.w;
    eye.projectionMatrixInverse.copy(p).invert();

    const prev = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    this.mesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, eye);
    renderer.setRenderTarget(prev);
    renderer.shadowMap.autoUpdate = auto;
    this.mesh.visible = true;
  }
}
