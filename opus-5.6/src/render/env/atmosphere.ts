/** 空気感: 灯火の光輪、蒸気、火花、塵、光筋、夜明けの空。いずれも頂点シェーダーだけで動く。 */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { LightDef } from '../../core/types';
import { LAYER } from './bake/textures';
import type { EmitterDef } from './decor';
import { AK_PARS, worldUniforms } from './glsl';

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);

function instanced(attrs: Record<string, [Float32Array, number]>, count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, n));
  g.instanceCount = count;
  return g;
}

/** 粒子を多い順に間引けるよう、放出源をまたいで順番を混ぜた一覧 */
function scatter(emitters: readonly EmitterDef[], per: (e: EmitterDef) => number, r: Rng): { e: EmitterDef; s: number }[] {
  const list = emitters.flatMap((e) => Array.from({ length: per(e) }, () => ({ e, s: r.next() })));
  return list.sort((a, b) => a.s - b.s);
}

const HALO_VS = /* glsl */ `
attribute vec4 aPos; attribute vec4 aColor;
uniform float akTime;
varying vec2 vQ; varying vec3 vC;
void main() {
  vec4 mv = viewMatrix * vec4( aPos.xyz, 1.0 );
  float d = length( mv.xyz );
  float s = aPos.w * ( 1.0 + d * 0.012 );
  float blink = 1.0;
  if ( aColor.w > 0.5 ) { float q = fract( akTime * 0.8 + fract( dot( floor( aPos.xyz * 0.25 ), vec3( 0.317, 0.713, 0.529 ) ) ) ); blink = 0.15 + 1.6 * pow( 1.0 - abs( q * 2.0 - 1.0 ), 5.0 ); }
  vQ = position.xy;
  vC = aColor.rgb * blink * smoothstep( 1.0, 5.0, d ) * ( 1.0 - smoothstep( 110.0, 190.0, d ) );
  // 灯具へ埋もれないようカメラ側へ寄せる
  mv.xyz -= normalize( mv.xyz ) * min( 0.7, d * 0.3 );
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
}`;
const HALO_FS = /* glsl */ `
varying vec2 vQ; varying vec3 vC;
void main() {
  float r = length( vQ ); if ( r > 1.0 ) discard;
  float a = pow( 1.0 - r, 2.6 );
  gl_FragColor = vec4( vC * a, 0.0 );
}`;

const STEAM_VS = /* glsl */ `
attribute vec3 aMin; attribute vec3 aMax; attribute vec4 aSeed;
varying vec2 vQ; varying vec4 vS; varying vec3 vL; varying float vA;
${AK_PARS}
void main() {
  float t = fract( akTime * ( 0.1 + 0.05 * aSeed.x ) + aSeed.y );
  vec3 size = aMax - aMin;
  float wide = 0.35 + t * 0.75;
  vec3 p = vec3( mix( aMin.x, aMax.x, 0.5 + ( aSeed.z - 0.5 ) * wide ), aMin.y + size.y * pow( t, 0.8 ), mix( aMin.z, aMax.z, 0.5 + ( aSeed.w - 0.5 ) * wide ) );
  p.x += sin( akTime * 0.6 + aSeed.y * 30.0 ) * 0.4 * t;
  float s = ( 0.35 + t * 1.25 ) * max( 0.9, min( size.x, size.z ) * 0.62 );
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  float d = length( mv.xyz );
  float c = cos( aSeed.x * 6.28 + t * 1.4 ), n = sin( aSeed.x * 6.28 + t * 1.4 );
  mv.xy += mat2( c, n, -n, c ) * position.xy * s;
  vQ = position.xy; vS = aSeed;
  vL = texture( akIrr, ( p - akVolMin ) * akVolInv ).rgb * 0.5 + akFogColor * 0.7;
  vA = smoothstep( 0.0, 0.16, t ) * pow( 1.0 - t, 1.3 ) * 0.13 * smoothstep( 3.0, 11.0, d ) * ( 1.0 - akFogAmount( d ) );
  gl_Position = projectionMatrix * mv;
}`;
const STEAM_FS = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray akAlbedo;
varying vec2 vQ; varying vec4 vS; varying vec3 vL; varying float vA;
void main() {
  float r = length( vQ );
  float n = texture( akAlbedo, vec3( vQ * 0.16 + vS.xy, ${LAYER.macro}.0 ) ).g * 0.6 + texture( akAlbedo, vec3( vQ * 0.37 + vS.zw, ${LAYER.macro}.0 ) ).r * 0.4;
  float a = smoothstep( 1.0, 0.15, r + ( 0.5 - n ) * 1.1 ) * vA;
  if ( a < 0.003 ) discard;
  gl_FragColor = vec4( vL * ( 0.75 + n * 0.5 ), a );
}`;

const SPARK_VS = /* glsl */ `
attribute vec3 aMin; attribute vec3 aMax; attribute vec4 aSeed;
uniform float akTime;
varying vec2 vQ; varying float vA;
void main() {
  // 放出源ごとに間欠的な火花の束を落とす
  float src = fract( dot( aMin, vec3( 0.137, 0.531, 0.297 ) ) );
  float cyc = akTime * 0.42 + src * 7.0, k = floor( cyc ), burst = fract( sin( k * 41.7 + src * 91.0 ) * 4375.5 );
  float t = fract( cyc ) * 2.4 - aSeed.x * 0.7;
  float life = 0.55 + aSeed.y * 0.65;
  vec3 c = vec3( mix( aMin.x, aMax.x, 0.3 + 0.4 * burst ), aMax.y, mix( aMin.z, aMax.z, 0.5 ) );
  vec3 v = vec3( aSeed.z - 0.5, aSeed.w * 0.7, aSeed.x - 0.5 ) * vec3( 5.0, 3.0, 5.0 );
  vec3 p = c + v * t + vec3( 0.0, -9.0, 0.0 ) * t * t * 0.5;
  vec3 vel = v + vec3( 0.0, -9.0, 0.0 ) * t;
  p.y = max( p.y, aMin.y );
  float on = step( 0.35, burst ) * step( 0.0, t ) * step( t, life );
  vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( p - vel * 0.05, 1.0 );
  vec2 d = normalize( a.xy - b.xy + vec2( 1e-4 ) ), n = vec2( -d.y, d.x );
  vec4 mv = mix( b, a, position.x * 0.5 + 0.5 );
  mv.xy += n * position.y * 0.034;
  vQ = position.xy; vA = on * ( 1.0 - t / life );
  gl_Position = on > 0.5 ? projectionMatrix * mv : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;
const SPARK_FS = /* glsl */ `
varying vec2 vQ; varying float vA;
void main() { gl_FragColor = vec4( mix( vec3( 1.0, 0.28, 0.05 ), vec3( 1.0, 0.8, 0.45 ), vA ) * vA * 7.0 * ( 1.0 - vQ.y * vQ.y ), 0.0 ); }`;

/** カメラを囲む箱の中で循環する塵。放出源の dust は密度の底上げに使う */
const DUST_VS = /* glsl */ `
attribute vec4 aSeed;
varying vec2 vQ; varying vec3 vL;
${AK_PARS}
void main() {
  vec3 box = vec3( 26.0, 14.0, 26.0 );
  vec3 drift = vec3( sin( akTime * 0.13 + aSeed.w * 20.0 ), -0.35 + 0.3 * sin( akTime * 0.2 + aSeed.x * 9.0 ), cos( akTime * 0.11 + aSeed.y * 20.0 ) ) * 0.6 + vec3( 0.12, -0.05, 0.08 ) * akTime;
  vec3 p = cameraPosition + ( fract( aSeed.xyz + ( drift - cameraPosition ) / box ) - 0.5 ) * box;
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  float d = length( mv.xyz );
  vL = ( texture( akIrr, ( p - akVolMin ) * akVolInv ).rgb * 0.1 + akFogColor * 0.1 ) * smoothstep( 0.8, 3.0, d ) * ( 1.0 - smoothstep( 9.0, 14.0, d ) );
  mv.xy += position.xy * ( 0.007 + 0.009 * aSeed.w * aSeed.w );
  vQ = position.xy;
  gl_Position = projectionMatrix * mv;
}`;
const DUST_FS = /* glsl */ `
varying vec2 vQ; varying vec3 vL;
void main() { float a = max( 0.0, 1.0 - dot( vQ, vQ ) ); gl_FragColor = vec4( vL * a, 0.0 ); }`;

const SHAFT_VS = /* glsl */ `
attribute vec4 aShade;
varying vec4 vS; varying vec3 vW; varying vec3 vN;
void main() { vS = aShade; vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SHAFT_FS = /* glsl */ `
uniform vec3 uColor; uniform float akTime;
varying vec4 vS; varying vec3 vW; varying vec3 vN;
void main() {
  float e = vS.x * ( 1.0 - vS.x ) * 4.0;
  float facing = abs( dot( normalize( vN ), normalize( cameraPosition - vW ) ) );
  float n = 0.75 + 0.25 * sin( vW.y * 0.7 - akTime * 0.3 + vW.x * 1.3 );
  gl_FragColor = vec4( uColor * e * e * vS.y * facing * n * 0.16, 0.0 );
}`;

const SKY_VS = /* glsl */ `
varying vec3 vD;
void main() {
  #ifdef SKY_WINDOW
    vec4 w = modelMatrix * vec4( position, 1.0 ); vD = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w;
  #else
    vD = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p.xyww;
  #endif
}`;
const SKY_FS = /* glsl */ `
uniform float akTime;
varying vec3 vD;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
vec3 sky( vec3 d ) {
  // 搬出口の先 (-X) に朝焼けを置く
  float east = max( 0.0, -d.x / max( length( d.xz ), 1e-3 ) ), y = max( d.y, 0.0 );
  vec3 c = mix( vec3( 0.13, 0.25, 0.34 ), vec3( 0.03, 0.075, 0.13 ), smoothstep( 0.0, 0.7, y ) );
  c += vec3( 1.5, 0.52, 0.15 ) * pow( east, 4.0 ) * exp( -y * 9.0 ) + vec3( 0.34, 0.2, 0.16 ) * pow( east, 2.0 ) * exp( -y * 3.0 );
  vec2 q = d.xz / ( abs( d.y ) + 0.16 ) * 1.1 + akTime * 0.004;
  float cl = n( q ) * 0.55 + n( q * 2.3 ) * 0.3 + n( q * 5.1 ) * 0.15;
  c = mix( c, c * 0.5 + vec3( 0.3, 0.12, 0.07 ) * east, smoothstep( 0.46, 0.74, cl ) * 0.75 );
  float sun = max( 0.0, dot( d, normalize( vec3( -1.0, 0.055, 0.1 ) ) ) );
  return c + vec3( 1.0, 0.5, 0.2 ) * ( pow( sun, 60.0 ) * 0.7 + smoothstep( 0.9994, 0.99965, sun ) * 5.0 );
}
// 工場群の稜線。方位 a ごとの建屋の高さ
float skyline( float a, float seed ) {
  float k = a * 26.0 + seed, i = floor( k ), f = fract( k );
  float hgt = 0.02 + 0.035 * h( vec2( i, seed ) ) + 0.012 * h( vec2( floor( k * 3.0 ), seed + 3.0 ) );
  return h( vec2( i, seed + 7.0 ) ) > 0.72 && abs( f - 0.5 ) < 0.07 - 0.02 * f ? hgt + 0.075 + 0.05 * h( vec2( i, seed + 9.0 ) ) : hgt;
}
void main() {
  vec3 d = normalize( vD ), c;
  if ( d.y >= 0.0 ) {
    c = sky( d );
    float a = atan( d.z, -d.x );
    c = mix( c, sky( vec3( d.x, 0.02, d.z ) ) * 0.42 + vec3( 0.01, 0.025, 0.035 ), smoothstep( -0.0015, 0.0015, skyline( a, 11.0 ) * 1.25 - d.y ) );
    c = mix( c, vec3( 0.018, 0.03, 0.036 ), smoothstep( -0.0015, 0.0015, skyline( a * 0.8 + 1.0, 4.0 ) - d.y ) );
  } else {
    // 濡れた舗装に映る空
    vec3 m = sky( normalize( vec3( d.x, -d.y, d.z ) ) );
    vec2 g = d.xz / -d.y;
    float wet = smoothstep( 0.4, 0.62, n( g * 0.55 ) * 0.7 + n( g * 2.1 ) * 0.3 );
    c = mix( vec3( 0.045, 0.055, 0.058 ) + m * 0.12, m * 0.7, wet * exp( d.y * 5.0 ) );
  }
  gl_FragColor = vec4( c, 1.0 );
}`;

export class Atmosphere {
  readonly root = new THREE.Group();
  readonly sky: THREE.Mesh;
  private readonly scalable: { geometry: THREE.InstancedBufferGeometry; full: number }[] = [];

  constructor(lights: readonly LightDef[], emitters: readonly EmitterDef[], albedo: THREE.IUniform) {
    // 加算は a を書かない（a は画面内反射の強さに使うため）
    const add = { blending: THREE.AdditiveBlending, premultipliedAlpha: true, transparent: true, depthWrite: false };
    this.halos(lights, add);
    const r = new Rng(4711), steam = emitters.filter((e) => e.kind === 'steam'), sparks = emitters.filter((e) => e.kind === 'sparks');
    if (steam.length) this.particles(scatter(steam, (e) => (e.max[0] - e.min[0] > 6 ? 26 : 14), r), r, STEAM_VS, STEAM_FS, { transparent: true, depthWrite: false }, { ...worldUniforms, akAlbedo: albedo }, 5);
    if (sparks.length) this.particles(scatter(sparks, () => 48, r), r, SPARK_VS, SPARK_FS, add, worldUniforms, 7);
    this.dust(r, add);
    for (const e of emitters) if (e.kind === 'lightShaft') this.shaft(e, add);
    const sky = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: worldUniforms, side: THREE.BackSide, depthWrite: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), sky); this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.root.add(this.sky);
  }

  /** 壁に開いた搬出口の先に見える朝焼け。4隅は反時計回り */
  addSkyWindow(corners: readonly (readonly [number, number, number])[]): void {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: worldUniforms, defines: { SKY_WINDOW: '' }, side: THREE.DoubleSide }));
    m.geometry.computeBoundingSphere(); this.root.add(m);
  }

  private halos(lights: readonly LightDef[], add: Partial<THREE.ShaderMaterialParameters>): void {
    const use = lights.filter((l) => l.kind === 'ceiling' || l.kind === 'warning'), pos = new Float32Array(use.length * 4), col = new Float32Array(use.length * 4), c = new THREE.Color();
    use.forEach((l, i) => {
      const w = l.kind === 'warning'; c.setHex(l.color);
      pos.set([l.pos[0], l.pos[1] - (w ? 0 : 0.1), l.pos[2], w ? 1.5 : 2.3], i * 4);
      const k = (w ? 0.95 : 0.34) * Math.min(1.5, l.intensity); col.set([c.r * k, c.g * k, c.b * k, w ? 1 : 0], i * 4);
    });
    this.mesh(instanced({ aPos: [pos, 4], aColor: [col, 4] }, use.length), new THREE.ShaderMaterial({ vertexShader: HALO_VS, fragmentShader: HALO_FS, uniforms: worldUniforms, ...add }), 6);
  }

  private particles(list: { e: EmitterDef }[], r: Rng, vs: string, fs: string, opt: Partial<THREE.ShaderMaterialParameters>, uniforms: Record<string, THREE.IUniform>, order: number): void {
    const n = list.length, lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    list.forEach(({ e }, i) => { lo.set(e.min, i * 3); hi.set(e.max, i * 3); seed.set([r.next(), r.next(), r.next(), r.next()], i * 4); });
    const g = instanced({ aMin: [lo, 3], aMax: [hi, 3], aSeed: [seed, 4] }, n); this.scalable.push({ geometry: g, full: n });
    this.mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms, ...opt }), order);
  }

  private dust(r: Rng, add: Partial<THREE.ShaderMaterialParameters>): void {
    const n = 420, seed = new Float32Array(n * 4).map(() => r.next()), g = instanced({ aSeed: [seed, 4] }, n); this.scalable.push({ geometry: g, full: n });
    this.mesh(g, new THREE.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, uniforms: worldUniforms, ...add }), 7);
  }

  /** 重ねた面で光の柱を見せる。axis は光の進む軸で、その始端側ほど明るい */
  private shaft(e: EmitterDef, add: Partial<THREE.ShaderMaterialParameters>): void {
    const axis = e.axis ?? 1, [u, v] = ([0, 1, 2] as const).filter((k) => k !== axis), pos: number[] = [], nor: number[] = [], sh: number[] = [], idx: number[] = [], n = 5;
    const near = e.reverse ? e.max[axis] : e.min[axis], far = e.reverse ? e.min[axis] : e.max[axis];
    const plane = (across: 0 | 1 | 2, fixed: 0 | 1 | 2, at: number): void => {
      const k = pos.length / 3;
      for (const [q, l] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const p = [0, 0, 0], m = [0, 0, 0]; p[fixed] = at; p[across] = q ? e.max[across] : e.min[across]; p[axis] = l ? far : near; m[fixed] = 1;
        pos.push(...p); nor.push(...m); sh.push(q, l ? 0.12 : 1, 0, 0);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    };
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; plane(u, v, e.min[v] + (e.max[v] - e.min[v]) * t); plane(v, u, e.min[u] + (e.max[u] - e.min[u]) * t); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(sh, 4)); g.setIndex(idx);
    this.mesh(g, new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, uniforms: { ...worldUniforms, uColor: { value: new THREE.Color(e.color ?? 0x8fc6dc) } }, side: THREE.DoubleSide, forceSinglePass: true, ...add }), 5);
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, order: number): void {
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; this.root.add(o);
  }

  /** 粒子数の倍率 0..1 */
  setDensity(k: number): void { for (const s of this.scalable) s.geometry.instanceCount = Math.max(1, Math.round(s.full * k)); }
}
