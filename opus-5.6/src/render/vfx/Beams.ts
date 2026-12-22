import * as THREE from 'three';
import type { V3 } from '../../core/types';
import { PREMULTIPLIED, type SharedUniforms } from './shaders';

const CAPACITY = 12;
const STRIDE = 8;
export const BEAM_SECONDS = 0.22;

/** ビームの射線。白熱した芯と緑青の外光が、銃口側から先に消えていく。 */
export class Beams {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly data = new Float32Array(CAPACITY * STRIDE).fill(-1e3);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
  private cursor = 0;

  constructor(shared: SharedUniforms, renderOrder: number) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('b0', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    geo.setAttribute('b1', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    geo.instanceCount = CAPACITY;
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED,
      name: 'vfx-beam',
      uniforms: { uTime: shared.uTime, uPxScale: shared.uPxScale },
      vertexShader: /* glsl */`
        attribute vec4 b0; // 始点, 発射時刻
        attribute vec4 b1; // 終点
        uniform float uTime, uPxScale;
        varying float vX, vS, vLen, vU;
        void main() {
          float t = uTime - b0.w;
          if (t < 0.0 || t > ${BEAM_SECONDS.toFixed(3)}) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 p = mix(b0.xyz, b1.xyz, position.y);
          vec3 toCam = cameraPosition - p;
          vec3 side = normalize(cross(b1.xyz - b0.xyz, toCam) + vec3(0.0, 1e-5, 0.0));
          float world = 0.46;
          float w = max(world, 8.0 * length(toCam) / uPxScale);
          p += side * position.x * w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          vX = position.x; vLen = distance(b0.xyz, b1.xyz); vS = position.y * vLen;
          vU = t / ${BEAM_SECONDS.toFixed(3)};
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime;
        varying float vX, vS, vLen, vU;
        float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          // 銃口側ほど早く薄れる
          float local = clamp(vU * mix(1.75, 1.0, smoothstep(0.0, 0.8, vS / max(vLen, 0.01))), 0.0, 1.0);
          float fade = 1.0 - local;
          float x = abs(vX);
          float n = noise(vS * 1.7 - uTime * 60.0) * 0.6 + noise(vS * 5.3 + uTime * 90.0) * 0.4;
          float core = smoothstep(0.13 * (0.3 + 0.7 * fade), 0.0, x) * fade;
          float sheath = exp(-x * x * 34.0) * fade * fade * (0.7 + 0.6 * n);
          float halo = pow(max(0.0, 1.0 - x), 2.6) * fade * fade * 0.5;
          vec3 col = vec3(1.5, 3.0, 2.6) * core + vec3(0.03, 1.25, 0.95) * sheath + vec3(0.01, 0.42, 0.34) * halo;
          col *= smoothstep(0.0, 0.25, vS);
          if (col.g < 0.003) discard;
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

  fire(from: V3, to: V3, time: number): void {
    const o = this.cursor * STRIDE, d = this.data;
    d[o] = from.x; d[o + 1] = from.y; d[o + 2] = from.z; d[o + 3] = time;
    d[o + 4] = to.x; d[o + 5] = to.y; d[o + 6] = to.z;
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.buffer.needsUpdate = true;
  }

  reset(): void { this.data.fill(-1e3); this.buffer.needsUpdate = true; }
}
