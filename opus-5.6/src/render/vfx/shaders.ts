import * as THREE from 'three';
import { AK_PARS, worldUniforms } from '../env/glsl';
import { PUFF_COLS, PUFF_ROWS } from './textures';

/** 全エフェクト材質で共有する uniform。値の更新は Vfx が1か所で行う。 */
export interface SharedUniforms {
  uTime: { value: number };
  /** 画面の高さ(px) / (2 tan(fov/2)) : 1m が距離1mで占める画素数 */
  uPxScale: { value: number };
  uAspect: { value: number };
  /** 光ボリュームがない場面で煙・粉塵を照らす環境光（空側）と床からの照り返し */
  uSky: { value: THREE.Color };
  uGround: { value: THREE.Color };
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uPxScale: { value: 620 },
    uAspect: { value: 16 / 9 },
    uSky: { value: new THREE.Color(0.40, 0.50, 0.53) },
    uGround: { value: new THREE.Color(0.17, 0.15, 0.13) },
  };
}

/** 事前乗算アルファ。a=0 で加算、a=1 で上書きとなり、発光と煙を同じ合成で扱える。 */
export const PREMULTIPLIED: Partial<THREE.ShaderMaterialParameters> = {
  transparent: true,
  depthWrite: false,
  depthTest: true,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  side: THREE.DoubleSide,
};

const PARTICLE_VERTEX = /* glsl */`
attribute vec4 p0; // 位置, 生成時刻
attribute vec4 p1; // 速度, 寿命
attribute vec4 p2; // 大きさ 始/終, 回転, 回転速度
attribute vec4 p3; // 始色, 不透明度
attribute vec4 p4; // 終色, 温度/最小px
attribute vec4 p5; // 抵抗, 上下加速度, 形+向き*16, 引き伸ばし
attribute vec4 p6; // 接触面
uniform float uTime, uPxScale, uAspect;
varying vec2 vP;
varying vec4 vColor;
varying float vU, vExtra, vPlane;
varying vec2 vRot;
flat varying float vShape;
flat varying float vSeed;

const vec4 HIDDEN = vec4(0.0, 0.0, 2.0, 1.0);

// 抵抗つき等加速度運動の解析解
vec3 travel(vec3 v, float k, float g, float t) {
  float f = k > 0.001 ? (1.0 - exp(-k * t)) / k : t;
  float h = k > 0.001 ? (t - f) / k : 0.5 * t * t;
  return v * f + vec3(0.0, g * h, 0.0);
}
vec3 velocityAt(vec3 v, float k, float g, float t) {
  float e = exp(-k * t);
  return v * e + vec3(0.0, k > 0.001 ? g * (1.0 - e) / k : g * t, 0.0);
}
`;

/** 煙・火球・粉塵。侵食で崩れ、温度で燃え、上からの環境光で陰影がつく。 */
export function createPuffMaterial(shared: SharedUniforms, atlas: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...PREMULTIPLIED,
    name: 'vfx-puff',
    uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), ...worldUniforms, uAtlas: { value: atlas } },
    vertexShader: /* glsl */`
      ${PARTICLE_VERTEX}
      ${AK_PARS}
      uniform vec3 uSky, uGround;
      varying vec2 vUv;
      varying vec3 vUp, vSky, vGround;
      varying vec4 vFog;
      varying float vSoft;
      void main() {
        float t = uTime - p0.w;
        if (t < 0.0 || t >= p1.w) { gl_Position = HIDDEN; return; }
        float u = t / p1.w;
        vec3 wp = p0.xyz + travel(p1.xyz, p5.x, p5.y, t);
        float grow = 1.0 - pow(1.0 - u, 2.4);
        float size = mix(p2.x, p2.y, grow);
        if (dot(p6.xyz, p6.xyz) > 0.5) {
          float s = dot(p6.xyz, wp) + p6.w;
          wp += p6.xyz * max(0.0, size * 0.22 - s);
        }
        vec4 mv = viewMatrix * vec4(wp, 1.0);
        float ang = p2.z + p2.w * t;
        vec2 r = vec2(cos(ang), sin(ang));
        vec2 q = position.xy;
        vec2 corner = vec2(q.x * r.x - q.y * r.y, q.x * r.y + q.y * r.x) * size;
        mv.xy += corner;
        gl_Position = projectionMatrix * mv;

        // 視点の直前と画面中央の近景を薄くし、照準を塞がない
        float depth = -mv.z;
        float near = smoothstep(2.0, 7.5, depth);
        vec4 c = projectionMatrix * (viewMatrix * vec4(wp, 1.0));
        vec2 ndc = c.xy / max(c.w, 0.01) * vec2(uAspect, 1.0);
        float centre = mix(0.34, 1.0, smoothstep(0.08, 0.55, length(ndc)));
        float guard = mix(centre, 1.0, smoothstep(16.0, 34.0, depth));

        vP = q; vRot = r; vU = u; vExtra = p4.w; vSeed = 0.0;
        vColor = vec4(mix(p3.rgb, p4.rgb, u), p3.a * near * guard);
        vUp = vec3(viewMatrix[1].x, viewMatrix[1].y, viewMatrix[1].z);
        vec3 wc = wp + (vec4(corner, 0.0, 0.0) * viewMatrix).xyz;
        vPlane = dot(p6.xyz, p6.xyz) > 0.5 ? dot(p6.xyz, wc) + p6.w : 1e3;
        vSoft = max(0.12, size * 0.4);
        float cell = mod(p5.z, 16.0);
        vec2 cr = vec2(mod(cell, ${PUFF_COLS}.0), floor(cell / ${PUFF_COLS}.0));
        vUv = (cr + 0.5 + q * 0.5) / vec2(${PUFF_COLS}.0, ${PUFF_ROWS}.0);
        vShape = 0.0;

        // 煙は粒子の中心で工場の光ボリュームを引き、灯の下では明るく、暗がりでは沈む
        vSky = uSky; vGround = uGround; vFog = vec4(0.0);
        if (akOn > 0.5) {
          AkLight l = akSample(wp, vec3(0.0));
          vec3 floorLight = akFogColor * 0.35;
          vSky = akIrradiance(l, vec3(0.0, 1.0, 0.0)) * 1.15 + floorLight;
          vGround = akIrradiance(l, vec3(0.0, -1.0, 0.0)) * 0.8 + floorLight;
          vFog = vec4(akFogTint(l.irr), akFogAmount(depth));
        }
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas;
      varying vec4 vColor;
      varying float vU, vExtra, vPlane;
      varying vec2 vRot, vUv;
      varying vec3 vUp, vSky, vGround;
      varying vec4 vFog;
      varying float vSoft;
      vec3 fire(float h) {
        vec3 c = mix(vec3(0.6, 0.03, 0.004), vec3(1.0, 0.2, 0.018), smoothstep(0.12, 0.5, h));
        c = mix(c, vec3(1.0, 0.46, 0.09), smoothstep(0.6, 1.15, h));
        return c * min(h * 2.3, 2.7) * smoothstep(0.1, 0.36, h);
      }
      void main() {
        vec4 t = texture2D(uAtlas, vUv);
        // 時間とともに薄い部分から侵食して消える
        // 火球は縁が立ち、粉塵（温度なし）は柔らかくぼける
        float fiery = smoothstep(0.0, 0.5, vExtra) * (1.0 - 0.75 * smoothstep(0.35, 0.8, vU));
        float cut = mix(0.02, 0.86, smoothstep(0.18, 1.0, vU));
        float d = smoothstep(cut, cut + mix(0.95, 0.4, fiery), t.r * mix(0.98, 0.74 + 0.42 * t.g, fiery));
        float a = d * vColor.a * smoothstep(0.0, vSoft, vPlane) * (1.0 - smoothstep(0.86, 1.0, vU));
        if (a < 0.003) discard;
        vec2 n2 = (t.ba * 2.0 - 1.0) * mix(0.5, 1.0, fiery);
        vec3 n = vec3(n2.x * vRot.x - n2.y * vRot.y, n2.x * vRot.y + n2.y * vRot.x, 0.0);
        n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
        float up = dot(n, vUp) * 0.5 + 0.5;
        vec3 lit = mix(vGround, vSky, up * up * (0.6 + 0.4 * t.g)) * 1.25;
        // 高温部は谷間から光り、冷えると煤になる
        float heat = vExtra * pow(1.0 - vU, 1.25) * (1.55 - 1.2 * t.g) * (0.55 + 0.6 * t.r);
        vec3 em = fire(heat);
        vec3 col = mix(vColor.rgb * lit * (1.0 - smoothstep(0.2, 0.8, heat)), vFog.rgb, vFog.a * 0.8) + em * (1.0 - vFog.a * 0.45);
        gl_FragColor = vec4(col * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** 火花・閃光・衝撃波。形は断片シェーダーで解析的に描くため、拡大しても荒れない。 */
export function createSparkMaterial(shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...PREMULTIPLIED,
    name: 'vfx-spark',
    uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), ...worldUniforms },
    vertexShader: /* glsl */`
      ${PARTICLE_VERTEX}
      ${AK_PARS}
      varying float vAspectL;
      void main() {
        float t = uTime - p0.w;
        if (t < 0.0 || t >= p1.w) { gl_Position = HIDDEN; return; }
        float u = t / p1.w;
        float mode = floor(p5.z / 16.0);
        vShape = p5.z - mode * 16.0;
        vec3 wp = p0.xyz + travel(p1.xyz, p5.x, p5.y, t);
        vec3 wv = velocityAt(p1.xyz, p5.x, p5.y, t);
        float size = mix(p2.x, p2.y, 1.0 - (1.0 - u) * (1.0 - u));
        vPlane = 1e3; vAspectL = 1.0;
        vec4 mv;
        vec2 q = position.xy;
        if (mode > 1.5) {
          vec3 n = p6.xyz;
          vec3 a = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1.0, 0.0, 0.0)) : cross(n, vec3(0.0, 1.0, 0.0)));
          vec3 b = cross(n, a);
          mv = viewMatrix * vec4(wp + (a * q.x + b * q.y) * size, 1.0);
        } else {
          bool plane = dot(p6.xyz, p6.xyz) > 0.5;
          if (plane) { // 面の裏へ落ちた火花は、弱めて跳ね返す
            float s = dot(p6.xyz, wp) + p6.w;
            if (s < 0.0) { wp -= p6.xyz * s * 1.35; wv -= p6.xyz * dot(p6.xyz, wv) * 1.35; }
          }
          mv = viewMatrix * vec4(wp, 1.0);
          float px = p4.w * max(0.1, -mv.z) / uPxScale;
          size = max(size, px);
          if (mode > 0.5) {
            vec3 vv = (viewMatrix * vec4(wv, 0.0)).xyz;
            vec2 dir = vv.xy; float l = length(dir);
            dir = l > 1e-4 ? dir / l : vec2(0.0, 1.0);
            float len = size + l * p5.w * min(1.0, t / max(p5.w, 1e-3) + 0.25);
            vAspectL = len / size;
            // 先頭を現在位置に置き、後方へ伸ばす
            mv.xy += dir * (q.y * len - (len - size)) + vec2(-dir.y, dir.x) * q.x * size;
          } else {
            float ang = p2.z + p2.w * t; float c = cos(ang), s2 = sin(ang);
            mv.xy += vec2(q.x * c - q.y * s2, q.x * s2 + q.y * c) * size;
            // 発光体の球殻ぶんだけ手前へ寄せ、機体にめり込んで欠けるのを防ぐ
            mv.xyz *= 1.0 - min(0.12, size * 0.35 / max(1.0, -mv.z));
          }
        }
        gl_Position = projectionMatrix * mv;
        vP = q; vU = u; vSeed = p2.z; vExtra = 0.0; vRot = vec2(0.0);
        vColor = vec4(mix(p3.rgb, p4.rgb, u), p3.a * (mode > 1.5 ? smoothstep(3.0, 10.0, -mv.z) : smoothstep(0.4, 2.6, -mv.z)) * (1.0 - akOn * 0.7 * akFogAmount(-mv.z)));
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP;
      varying vec4 vColor;
      varying float vU, vPlane, vAspectL;
      flat varying float vShape;
      flat varying float vSeed;
      float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
      float angNoise(float a, float n, float seed) {
        float x = (a / 6.2831853 + 0.5) * n; float i = floor(x), f = fract(x);
        return mix(hash(i + seed), hash(mod(i + 1.0, n) + seed), f * f * (3.0 - 2.0 * f));
      }
      void main() {
        float r = length(vP), k = 0.0;
        float fade = 1.0 - vU;
        if (vShape < 0.5) {
          float g = max(0.0, 1.0 - r);
          k = (g * g * g * 1.15 + exp(-r * r * 26.0) * 0.9) * fade;
        } else if (vShape < 1.5) {
          // 進行方向に尾を引く火花: 先端が明るい
          float along = vP.y * 0.5 + 0.5;
          float w = 1.0 - abs(vP.x);
          float tip = smoothstep(1.0, 1.0 - 0.9 / max(1.0, vAspectL), abs(vP.y));
          k = w * w * tip * mix(0.12, 1.0, along * along) * smoothstep(0.0, 0.3, fade) * 1.4;
        } else if (vShape < 2.5) {
          float e = 1.0 - r;
          float a = atan(vP.y, vP.x);
          // 途切れと濃淡のある圧力波
          float broken = 0.25 + 1.1 * pow(angNoise(a, 9.0, vSeed * 5.0), 1.6) * (0.6 + 0.8 * angNoise(a, 41.0, vSeed));
          k = smoothstep(0.0, 0.16, e) * exp(-e * 5.0) * fade * fade * broken;
        } else if (vShape < 3.5) {
          // 発射炎を正面から見た不揃いの放射
          float a = atan(vP.y, vP.x);
          float len = 0.24 + 0.76 * pow(angNoise(a, 11.0, vSeed * 7.0), 2.2);
          k = pow(max(0.0, 1.0 - r / len), 1.6) * 1.5 + exp(-r * r * 30.0) * 1.4;
          k *= fade;
        } else {
          // 噴流: 根元が太く先へ細る（先頭が先端）
          float along = vP.y * 0.5 + 0.5;
          float w = mix(0.8, 0.12, along) * sqrt(smoothstep(0.0, 0.34, along));
          float x = abs(vP.x) / max(w, 0.02);
          k = pow(max(0.0, 1.0 - x), 2.2) * smoothstep(0.0, 0.2, along) * pow(max(0.0, 1.0 - along), 0.7) * 1.8 * fade;
        }
        k *= vColor.a;
        if (k < 0.002) discard;
        // 中心ほど白く飛ばさず、色相を保ったまま明るくする
        vec3 col = vColor.rgb * k;
        gl_FragColor = vec4(col, 0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
