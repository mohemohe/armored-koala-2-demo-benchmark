import * as THREE from 'three';
import { PREMULTIPLIED, type SharedUniforms } from './shaders';

const STRIDE = 8;

/** 毎フレーム位置を詰め直す発光体の光芒（単眼、蓄光、回転灯、弾頭、噴射口）。 */
export class GlowSprites {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private n = 0;

  constructor(private readonly capacity: number, shared: Pick<SharedUniforms, 'uPxScale'>, renderOrder: number) {
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('g0', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    geo.setAttribute('g1', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED,
      name: 'vfx-glow',
      uniforms: { uPxScale: shared.uPxScale },
      vertexShader: /* glsl */`
        attribute vec4 g0; // 位置, 半径
        attribute vec4 g1; // 色, 最小px
        uniform float uPxScale;
        varying vec2 vP; varying vec3 vC;
        void main() {
          vec4 mv = viewMatrix * vec4(g0.xyz, 1.0);
          float depth = max(0.1, -mv.z);
          float size = max(g0.w, g1.w * depth / uPxScale);
          // 本体に埋もれないよう手前へ寄せる（見かけの大きさは変えない）
          float pull = 1.0 - min(0.3, min(0.9, g0.w * 0.8) / depth);
          mv.xy += position.xy * size;
          mv.xyz *= pull;
          gl_Position = projectionMatrix * mv;
          vP = position.xy;
          vC = g1.rgb * smoothstep(0.3, 1.6, depth);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vP; varying vec3 vC;
        void main() {
          float r = length(vP), g = max(0.0, 1.0 - r);
          float k = g * g * g * 0.55 + exp(-r * r * 38.0) * 1.1;
          k += exp(-abs(vP.y) * 34.0) * g * g * 0.28;
          if (k < 0.003) discard;
          gl_FragColor = vec4(vC * k, 0.0);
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

  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number, minPx = 0): void {
    if (this.n >= this.capacity) return;
    const o = this.n++ * STRIDE, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size;
    d[o + 4] = r; d[o + 5] = g; d[o + 6] = b; d[o + 7] = minPx;
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    if (this.n === 0) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * STRIDE);
    this.buffer.needsUpdate = true;
  }
}
