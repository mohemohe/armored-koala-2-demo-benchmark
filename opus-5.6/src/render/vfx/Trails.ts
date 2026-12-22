import * as THREE from 'three';
import { PREMULTIPLIED, type SharedUniforms } from './shaders';

const STRIDE = 20;
const SEGMENTS = 14;

export interface TrailStyle {
  /** 弾芯の色と幅(半幅 m)、弾芯の長さ(秒) */
  core: [number, number, number]; width: number; coreTime: number;
  /** 後に残る航跡の色と長さ(秒) */
  tail: [number, number, number]; tailTime: number;
  /** 弾の上下加速度。過去の位置を実弾道どおりに復元する */
  gravity: number;
  minPx: number;
}

/**
 * 実弾体の位置・速度から過去の弾道を復元して描く光跡。
 * p(a-τ) = p - vτ + gτ²/2 を頂点シェーダーで評価するため、重力弾は放物線になる。
 */
export class Trails {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private n = 0;

  constructor(private readonly capacity: number, shared: SharedUniforms, renderOrder: number) {
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    const pos = new Float32Array((SEGMENTS + 1) * 2 * 3), idx: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const v = (i / SEGMENTS) ** 1.6;
      pos.set([-1, v, 0, 1, v, 0], i * 6);
      if (i < SEGMENTS) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    for (let i = 0; i < 5; i++) geo.setAttribute(`t${i}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED,
      name: 'vfx-trail',
      uniforms: { uPxScale: shared.uPxScale },
      vertexShader: /* glsl */`
        attribute vec4 t0; // 弾の位置, 消滅からの秒
        attribute vec4 t1; // 速度, 弾の年齢
        attribute vec4 t2; // 芯の色, 半幅
        attribute vec4 t3; // 航跡の色, 航跡の長さ(秒)
        attribute vec4 t4; // 上下加速度, 芯の長さ(秒), 最小px
        uniform float uPxScale;
        varying vec3 vCore, vTail;
        varying float vX, vT, vCoreT, vTailT;
        void main() {
          float span = max(0.0, min(t3.w - t0.w, t1.w));
          float tau = position.y * span;
          vec3 g = vec3(0.0, t4.x, 0.0);
          vec3 p = t0.xyz - t1.xyz * tau + 0.5 * g * tau * tau;
          vec3 dir = t1.xyz - g * tau;
          vec3 toCam = cameraPosition - p;
          float depth = max(0.1, length(toCam));
          vec3 side = cross(dir, toCam);
          float l = length(side);
          side = l > 1e-4 ? side / l : vec3(0.0, 1.0, 0.0);
          // 後ろほど細い彗星形
          float w = max(t2.w * 3.0, t4.z * depth / uPxScale) * mix(1.0, 0.4, clamp((tau + t0.w) / t3.w, 0.0, 1.0));
          p += side * position.x * w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          vX = position.x; vT = tau + t0.w;
          vCore = t2.rgb; vTail = t3.rgb; vCoreT = t4.y; vTailT = t3.w;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCore, vTail;
        varying float vX, vT, vCoreT, vTailT;
        void main() {
          float x2 = vX * vX, edge = 1.0 - x2;
          float c = clamp(1.0 - vT / vCoreT, 0.0, 1.0);
          float t = clamp(1.0 - vT / vTailT, 0.0, 1.0);
          float head = smoothstep(0.0, vCoreT * 0.12, vT);
          vec3 col = vCore * (exp(-x2 * 14.0) * edge * pow(c, 1.4) * head)
                   + vCore * (exp(-x2 * 3.0) * edge * edge * c * c * 0.16)
                   + vTail * (exp(-x2 * 6.0) * edge * t * t);
          if (max(col.r, max(col.g, col.b)) < 0.003) discard;
          gl_FragColor = vec4(col, 0.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.matrixAutoUpdate = false;
  }

  begin(): void { this.n = 0; }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number, sinceDeath: number, s: TrailStyle): void {
    if (this.n >= this.capacity) return;
    const o = this.n++ * STRIDE, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = sinceDeath;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = age;
    d[o + 8] = s.core[0]; d[o + 9] = s.core[1]; d[o + 10] = s.core[2]; d[o + 11] = s.width;
    d[o + 12] = s.tail[0]; d[o + 13] = s.tail[1]; d[o + 14] = s.tail[2]; d[o + 15] = s.tailTime;
    d[o + 16] = s.gravity; d[o + 17] = s.coreTime; d[o + 18] = s.minPx; d[o + 19] = 0;
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    if (this.n === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * STRIDE);
    this.buffer.needsUpdate = true;
  }
}
