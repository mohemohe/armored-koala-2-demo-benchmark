/** 格納庫の空気感: 光筋・漂う塵・入れ替え作業の火花。 */
import * as THREE from 'three';

const DUST = 260, SPARKS = 160;

/** 灯具から落ちる光の円錐。視線に対する厚みで濃さを変え、縁を溶かす */
function shaft(radiusTop: number, radiusBottom: number, height: number, color: number, power: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 40, 1, true);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(power) }, uTime: { value: 0 } },
    vertexShader: /* glsl */`varying vec3 vN; varying vec3 vV; varying vec2 vUv2; varying vec3 vP;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vUv2 = uv; vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec2 vUv2; varying vec3 vP;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));
        float n = 0.8 + 0.2 * sin(vP.y * 1.3 + vP.x * 2.1 + uTime * 0.23) * sin(vP.z * 1.7 - uTime * 0.17);
        float a = pow(f, 2.4) * smoothstep(0.0, 0.35, vUv2.y) * mix(0.35, 1.0, vUv2.y) * n * smoothstep(0.4, 2.5, length(vV));
        gl_FragColor = vec4(uColor * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(g, m);
}

const POINT_VERT = /* glsl */`
attribute float aSize; attribute vec4 aTint; varying vec4 vTint;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vTint = aTint; gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * projectionMatrix[1][1] * 360.0 / -mv.z, 1.0, 26.0); }`;
const POINT_FRAG = /* glsl */`
varying vec4 vTint;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, a = smoothstep(1.0, 0.1, d) * vTint.a;
  gl_FragColor = vec4(vTint.rgb * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function points(count: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  const m = new THREE.ShaderMaterial({ vertexShader: POINT_VERT, fragmentShader: POINT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

export class Atmosphere {
  readonly root = new THREE.Group();
  private readonly shafts: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  private readonly dust = points(DUST);
  private readonly sparks = points(SPARKS);
  private readonly seeds = new Float32Array(DUST * 4);
  private readonly vel = new Float32Array(SPARKS * 3);
  private readonly life = new Float32Array(SPARKS);

  constructor() {
    const put = (m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, x: number, y: number, z: number, rx = 0, rz = 0): void => {
      m.position.set(x, y, z); m.rotation.set(rx, 0, rz);
      m.renderOrder = 5;
      this.shafts.push(m); this.root.add(m);
    };
    put(shaft(1.9, 3.3, 7.7, 0xffe6c4, 0.045), 0, 3.75, 0);
    for (const x of [-5.4, 5.4]) for (const z of [7, 14]) put(shaft(0.4, 2.1, 8.2, 0xffd2a0, 0.075), x, 4.15, z);
    // 高窓からの斜光
    for (const z of [1.9, 10.4]) put(shaft(0.8, 1.8, 13, 0x7fcfe8, 0.05), -5.2, 5.2, z, 0, -0.95);
    put(shaft(0.9, 2.6, 15, 0x86d6f2, 0.06), 0, 3.4, 13.5, -1.36, 0);

    for (let i = 0; i < DUST * 4; i++) this.seeds[i] = Math.random();
    this.dust.renderOrder = 6; this.sparks.renderOrder = 7;
    this.sparks.visible = false;
    this.root.add(this.dust, this.sparks);
    this.root.traverse((o) => o.layers.set(1));
  }

  /** 腰まわりから火花を散らす */
  burst(radius: number): void {
    const p = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const site = i % 4, a = Math.PI / 4 + (site * Math.PI) / 2 + (Math.random() - 0.5) * 0.3;
      p.setXYZ(i, Math.cos(a) * radius, 1.35 + Math.random() * 0.4, Math.sin(a) * radius);
      const b = a + (Math.random() - 0.5) * 2.2, v = 1.5 + Math.random() * 4.5;
      this.vel.set([Math.cos(b) * v, Math.random() * 4.2, Math.sin(b) * v], i * 3);
      // 遅延を負の寿命で表す
      this.life[i] = -Math.random() * 0.45;
    }
    this.sparks.visible = true;
  }

  update(now: number, dt: number, density: number): void {
    for (const s of this.shafts) s.material.uniforms.uTime.value = now % 1000;
    this.updateDust(now, density);
    if (this.sparks.visible) this.updateSparks(dt);
  }

  private updateDust(now: number, density: number): void {
    const g = this.dust.geometry, p = g.getAttribute('position') as THREE.BufferAttribute, s = g.getAttribute('aSize') as THREE.BufferAttribute, t = g.getAttribute('aTint') as THREE.BufferAttribute, r = this.seeds;
    const n = Math.floor(DUST * density);
    for (let i = 0; i < n; i++) {
      const a = r[i * 4], b = r[i * 4 + 1], c = r[i * 4 + 2], d = r[i * 4 + 3];
      const y = (b * 6.5 + now * (0.03 + d * 0.05)) % 6.5;
      p.setXYZ(i, (a - 0.5) * 11 + Math.sin(now * 0.21 + d * 20) * 0.5, y, (c - 0.45) * 12 + Math.cos(now * 0.17 + a * 20) * 0.5);
      s.setX(i, 0.008 + d * 0.014);
      const k = Math.sin((y / 6.5) * Math.PI) * (0.35 + 0.65 * Math.sin(now * (0.5 + a) + d * 30) ** 2);
      t.setXYZW(i, 0.9, 0.82, 0.68, k * 0.32);
    }
    g.setDrawRange(0, n);
    p.needsUpdate = s.needsUpdate = t.needsUpdate = true;
  }

  private updateSparks(dt: number): void {
    const g = this.sparks.geometry, p = g.getAttribute('position') as THREE.BufferAttribute, s = g.getAttribute('aSize') as THREE.BufferAttribute, t = g.getAttribute('aTint') as THREE.BufferAttribute, v = this.vel;
    let alive = false;
    for (let i = 0; i < SPARKS; i++) {
      const age = (this.life[i] += dt), k = 1 - age / 0.75;
      if (k > 0) alive = true;
      if (age < 0 || k <= 0) { t.setW(i, 0); continue; }
      v[i * 3 + 1] -= 11 * dt;
      let y = p.getY(i) + v[i * 3 + 1] * dt;
      if (y < 0.01) { y = 0.01; v[i * 3 + 1] *= -0.4; v[i * 3] *= 0.6; v[i * 3 + 2] *= 0.6; }
      p.setXYZ(i, p.getX(i) + v[i * 3] * dt, y, p.getZ(i) + v[i * 3 + 2] * dt);
      s.setX(i, 0.05 * (0.4 + k * 0.6));
      t.setXYZW(i, 14, 6.5 * k + 1, 1.8 * k, k);
    }
    p.needsUpdate = s.needsUpdate = t.needsUpdate = true;
    this.sparks.visible = alive;
  }
}
