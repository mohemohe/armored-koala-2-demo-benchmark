import * as THREE from 'three';
import { PREMULTIPLIED, type SharedUniforms } from './shaders';
import { PUFF_COLS, PUFF_ROWS } from './textures';

const CAPACITY = 192;
const STRIDE = 12;
const LIFE = 26;

export const DecalKind = { Hole: 0, Melt: 1, Scorch: 2 } as const;

/** 弾痕・溶融痕・焦げ跡。古い順に上書きし、時間でも薄れて消える。 */
export class Decals {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly data = new Float32Array(CAPACITY * STRIDE).fill(-1e3);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
  private cursor = 0;
  private used = 0;

  constructor(shared: SharedUniforms, atlas: THREE.Texture, renderOrder: number) {
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < 3; i++) geo.setAttribute(`d${i}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      ...PREMULTIPLIED,
      name: 'vfx-decal',
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      uniforms: { uTime: shared.uTime, uSky: shared.uSky, uAtlas: { value: atlas } },
      vertexShader: /* glsl */`
        attribute vec4 d0; // 位置, 生成時刻
        attribute vec4 d1; // 法線, 半径
        attribute vec4 d2; // 種類, 回転, アトラス番号
        uniform float uTime;
        varying vec2 vP, vUv; varying float vAge, vKind;
        void main() {
          vAge = uTime - d0.w; vKind = d2.x;
          if (vAge < 0.0 || vAge > ${LIFE}.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 n = d1.xyz;
          vec3 a = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1.0, 0.0, 0.0)) : cross(n, vec3(0.0, 1.0, 0.0)));
          vec3 b = cross(n, a);
          float c = cos(d2.y), s = sin(d2.y);
          vec2 q = position.xy;
          vec3 p = d0.xyz + n * 0.015 + ((a * c + b * s) * q.x + (b * c - a * s) * q.y) * d1.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          vP = q;
          vec2 cr = vec2(mod(d2.z, ${PUFF_COLS}.0), floor(d2.z / ${PUFF_COLS}.0));
          vUv = (cr + 0.5 + q * 0.42) / vec2(${PUFF_COLS}.0, ${PUFF_ROWS}.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uAtlas;
        uniform vec3 uSky;
        varying vec2 vP, vUv; varying float vAge, vKind;
        void main() {
          // 焦げは大きく描くので、輪郭の立たない粗い段階を使う
          vec4 t = texture2D(uAtlas, vUv, vKind > 1.5 ? 3.5 : 0.5);
          float r = length(vP) + (t.g - 0.5) * 0.28;
          float a = 0.0; vec3 col = vec3(0.0), em = vec3(0.0);
          if (vKind < 0.5) {
            float pit = 1.0 - smoothstep(0.20, 0.34, r);
            float chip = smoothstep(0.30, 0.40, r) * (1.0 - smoothstep(0.44, 0.62, r));
            float soot = (1.0 - smoothstep(0.35, 0.95, r)) * 0.45;
            a = max(pit * 0.95, max(chip * 0.55, soot));
            col = uSky * 0.55 * chip * (0.6 + t.b * 0.8);
            em = vec3(1.0, 0.32, 0.06) * pit * 2.4 * exp(-vAge * 5.0);
          } else if (vKind < 1.5) {
            float pool = 1.0 - smoothstep(0.16, 0.42, r);
            float rim = 1.0 - smoothstep(0.4, 0.95, r);
            a = max(pool * 0.9, rim * 0.6);
            float hot = exp(-vAge * 2.6);
            em = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.78, 0.42), hot) * pool * hot * 4.5
               + vec3(0.05, 0.9, 0.7) * rim * exp(-vAge * 14.0) * 1.4;
          } else {
            float body = (1.0 - smoothstep(0.2, 0.9, length(vP) + (t.g - 0.5) * 0.55)) * (1.0 - smoothstep(0.7, 1.0, length(vP)));
            a = body * 0.8;
            em = vec3(1.0, 0.2, 0.03) * body * body * pow(1.0 - t.g, 2.0) * 1.6 * exp(-vAge * 2.6);
          }
          float fade = 1.0 - smoothstep(${LIFE - 4}.0, ${LIFE}.0, vAge);
          a *= fade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(col * a + em * fade, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.matrixAutoUpdate = false;
  }

  add(kind: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number, time: number): void {
    const o = this.cursor * STRIDE, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = time;
    d[o + 4] = nx; d[o + 5] = ny; d[o + 6] = nz; d[o + 7] = radius;
    d[o + 8] = kind; d[o + 9] = Math.random() * 6.283; d[o + 10] = Math.floor(Math.random() * PUFF_COLS * PUFF_ROWS);
    this.used = Math.max(this.used, this.cursor + 1);
    this.cursor = (this.cursor + 1) % CAPACITY;
    this.mesh.geometry.instanceCount = this.used;
    this.buffer.needsUpdate = true;
  }

  reset(): void { this.cursor = this.used = 0; this.mesh.geometry.instanceCount = 0; }
}
