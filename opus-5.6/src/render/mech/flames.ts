/** 推進炎: ノズルの +Z へ伸びる発光メッシュ。粒子や光源は vfx 側が担当する。 */
import * as THREE from 'three';

const VERT = /* glsl */`
uniform float uTime, uLen, uRad, uPower;
attribute float aCore;
varying float vT; varying float vCore; varying float vFacing; varying float vAng; varying float vAxial, vNear;
void main() {
  float t = position.z;
  float ang = atan(position.y, position.x);
  float swell = mix(1.0 + 0.55 * sin(min(t * 4.2, 1.57)) - 1.35 * t, 0.62 * (1.0 - t), aCore);
  float n = sin(ang * 3.0 + uTime * 41.0 - t * 9.0) * 0.5 + sin(ang * 5.0 - uTime * 67.0 - t * 17.0) * 0.5;
  float r = max(0.0, swell) * uRad * (1.0 + n * 0.16 * t * (1.0 - aCore));
  float flick = 0.9 + 0.1 * sin(uTime * 83.0) + 0.06 * sin(uTime * 131.0 + 1.7);
  vec3 q = vec3(cos(ang) * r, sin(ang) * r, t * uLen * flick * mix(1.0, 0.62, aCore));
  q.xy += vec2(sin(uTime * 37.0 + t * 5.0), cos(uTime * 29.0 + t * 6.0)) * uRad * 0.16 * t * t;
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vec3 nrm = normalize(normalMatrix * vec3(cos(ang), sin(ang), 0.25));
  vec3 eye = normalize(-mv.xyz);
  vFacing = abs(dot(nrm, eye));
  // 噴射の軸に沿って見ると側面は薄いが、炎の奥行きは長い。その分だけ明るくする
  vAxial = smoothstep(0.55, 0.97, abs(dot(normalize(normalMatrix * vec3(0.0, 0.0, 1.0)), eye)));
  vNear = smoothstep(1.5, 4.5, length(mv.xyz));
  vT = t; vCore = aCore; vAng = ang;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
uniform vec3 uOuter, uInner; uniform float uTime, uPower;
varying float vT; varying float vCore; varying float vFacing; varying float vAng; varying float vAxial, vNear;
void main() {
  float streak = 0.72 + 0.28 * sin(vAng * 7.0 + sin(vT * 11.0 - uTime * 60.0) * 2.0);
  float edge = max(pow(vFacing, mix(1.6, 0.9, vCore)), vAxial * mix(0.6, 0.8, vCore));
  float fall = mix(pow(1.0 - vT, 1.7), pow(1.0 - vT, 0.8), vCore);
  float diamond = 1.0 + vCore * 0.7 * pow(0.5 + 0.5 * cos(vT * 26.0), 3.0);
  vec3 c = mix(mix(uInner, uOuter, smoothstep(0.0, 0.35, vT)), uInner * 1.6, vCore) * diamond;
  float a = edge * fall * mix(streak * 0.55, 1.0, vCore) * min(uPower, 1.6) * vNear;
  gl_FragColor = vec4(c * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let shared: THREE.BufferGeometry | null = null;
function flameGeometry(): THREE.BufferGeometry {
  if (shared) return shared;
  const seg = 10, rows = 7, pos: number[] = [], core: number[] = [], idx: number[] = [];
  for (const layer of [0, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a), Math.sin(a), i / rows); core.push(layer);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) {
      const p = base + i * (seg + 1) + j, q = p + seg + 1;
      idx.push(p, p + 1, q + 1, p, q + 1, q);
    }
  }
  shared = new THREE.BufferGeometry();
  shared.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shared.setAttribute('aCore', new THREE.Float32BufferAttribute(core, 1));
  shared.setIndex(idx);
  return shared;
}

export interface FlameLook { outer: THREE.Color; inner: THREE.Color; len: number }
/** グライド=緑青、飛行=橙、QB=青白、制動=白に近い緑青 */
export const FLAME: Record<'glide' | 'fly' | 'qb' | 'brake', FlameLook> = {
  glide: { outer: new THREE.Color(0.04, 1.35, 1.0), inner: new THREE.Color(0.9, 3.6, 3.0), len: 2.0 },
  brake: { outer: new THREE.Color(0.3, 1.5, 1.35), inner: new THREE.Color(2.4, 4.0, 3.8), len: 2.6 },
  fly: { outer: new THREE.Color(2.0, 0.52, 0.06), inner: new THREE.Color(4.0, 2.2, 0.8), len: 1.75 },
  qb: { outer: new THREE.Color(0.35, 1.0, 3.0), inner: new THREE.Color(1.9, 3.2, 5.4), len: 3.2 },
};

export class Flame {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private power = 0;
  private readonly outer = new THREE.Color();
  private readonly inner = new THREE.Color();
  private len = 1;

  constructor(private readonly radius: number, z: number) {
    this.mesh = new THREE.Mesh(flameGeometry(), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uLen: { value: 1 }, uRad: { value: radius }, uPower: { value: 0 }, uOuter: { value: this.outer }, uInner: { value: this.inner } },
    }));
    this.mesh.position.z = z;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get level(): number { return this.power; }
  get tint(): THREE.Color { return this.outer; }

  /** power 0..1.6。点火は速く、消炎は少し尾を引く */
  update(look: FlameLook, power: number, time: number, dt: number): void {
    const lit = this.power > 0.02;
    this.power += (power - this.power) * (1 - Math.exp(-dt * (power > this.power ? 45 : 14)));
    const k = lit ? 1 - Math.exp(-dt * 22) : 1;
    if (power > 0.02) { this.outer.lerp(look.outer, k); this.inner.lerp(look.inner, k); this.len += (look.len - this.len) * k; }
    this.mesh.visible = this.power > 0.02;
    const u = this.mesh.material.uniforms;
    u.uTime.value = time % 1000;
    u.uPower.value = this.power;
    u.uLen.value = this.len * (0.35 + 0.65 * Math.min(this.power, 1.3)) * (this.radius / 0.17);
    u.uRad.value = this.radius * (0.8 + 0.25 * Math.min(this.power, 1.4));
  }
  reset(): void { this.power = 0; this.mesh.visible = false; }
}
