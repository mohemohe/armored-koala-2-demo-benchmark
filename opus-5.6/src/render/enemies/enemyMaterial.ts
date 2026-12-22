import * as THREE from 'three';
import { Rng } from '../../core/math';
import type { RenderContext } from '../context';
import { after, hookMaterial } from '../vfx/materialHook';
import { ValueNoise } from '../vfx/textures';

const SIZE = 512;

interface WornTextures {
  /** 汚れ・錆・剥げの色むら */
  map: THREE.DataTexture;
  /** R=凹凸, G=粗さ, B=金属度 */
  detail: THREE.DataTexture;
}

/** 使い込まれた装甲板の繰り返しテクスチャ（継ぎ目、リベット、擦り傷、雨垂れ、錆）。 */
function createWornTextures(anisotropy: number): WornTextures {
  const rng = new Rng(0x1ead), noise = new ValueNoise(rng);
  const N = SIZE * SIZE;
  const height = new Float32Array(N).fill(1), scratch = new Float32Array(N);

  // 板の継ぎ目とリベット
  const groove = (x0: number, y0: number, x1: number, y1: number): void => {
    const horizontal = y0 === y1, len = horizontal ? x1 - x0 : y1 - y0;
    for (let i = 0; i < len; i++) for (let w = -2; w <= 2; w++) {
      const x = ((horizontal ? x0 + i : x0 + w) + SIZE) % SIZE, y = ((horizontal ? y0 + w : y0 + i) + SIZE) % SIZE;
      const k = Math.abs(w) < 2 ? 0.25 : 0.7, o = y * SIZE + x;
      height[o] = Math.min(height[o], k);
    }
  };
  const rivet = (cx: number, cy: number): void => {
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
      const d = Math.hypot(i, j);
      if (d > 5) continue;
      const o = ((cy + j + SIZE) % SIZE) * SIZE + ((cx + i + SIZE) % SIZE);
      height[o] = d > 4 ? 0.55 : 1.25;
    }
  };
  groove(0, 96, SIZE, 96); groove(0, 330, SIZE, 330);
  groove(150, 96, 150, 330); groove(372, 96, 372, 330); groove(256, 330, 256, SIZE); groove(40, 330, 40, SIZE); groove(256, 0, 256, 96);
  for (const [x, y] of [[166, 112], [356, 112], [166, 314], [356, 314], [24, 346], [272, 346], [272, 80], [24, 80], [240, 496], [56, 496]]) rivet(x, y);
  // 擦り傷
  for (let i = 0; i < 260; i++) {
    let x = rng.next() * SIZE, y = rng.next() * SIZE;
    const a = rng.range(-0.5, 0.5) + (rng.next() < 0.3 ? Math.PI / 2 : 0), l = rng.range(8, 70), k = rng.range(0.15, 0.7);
    for (let s = 0; s < l; s++) {
      const o = (Math.floor(y + SIZE) % SIZE) * SIZE + (Math.floor(x + SIZE) % SIZE);
      scratch[o] = Math.max(scratch[o], k * (1 - s / l));
      x += Math.cos(a); y += Math.sin(a);
    }
  }

  const map = new Uint8Array(N * 4), detail = new Uint8Array(N * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const o = y * SIZE + x, u = x / SIZE, v = y / SIZE;
    const grime = noise.fbm(u * 6, v * 6, 5, 6), fine = noise.fbm(u * 40, v * 40, 3, 40);
    const drip = noise.fbm(u * 28, v * 2, 4, 28) * noise.fbm(u * 5 + 40, v * 5, 3, 5);
    const crease = 1 - Math.min(1, height[o]);
    const rust = THREE.MathUtils.smoothstep(grime * 0.7 + drip * 0.7 + crease * 0.22, 0.62, 0.86);
    const s = scratch[o] * (0.6 + fine * 0.6);
    let l = 0.80 + (grime - 0.5) * 0.42 + (fine - 0.5) * 0.18 - crease * 0.42 - THREE.MathUtils.smoothstep(drip, 0.3, 0.5) * 0.2;
    l = THREE.MathUtils.clamp(l + s * 0.4, 0.1, 1);
    map[o * 4] = 255 * THREE.MathUtils.clamp(l * (1 + rust * 0.22), 0, 1);
    map[o * 4 + 1] = 255 * THREE.MathUtils.clamp(l * (1 - rust * 0.34), 0, 1);
    map[o * 4 + 2] = 255 * THREE.MathUtils.clamp(l * (1 - rust * 0.58), 0, 1);
    map[o * 4 + 3] = 255;
    detail[o * 4] = 255 * THREE.MathUtils.clamp(height[o] * 0.62 + (fine - 0.5) * 0.12 + (grime - 0.5) * 0.1 - s * 0.1, 0, 1);
    detail[o * 4 + 1] = 255 * THREE.MathUtils.clamp(0.74 + (grime - 0.5) * 0.6 + rust * 0.3 - s * 0.3, 0.2, 1);
    detail[o * 4 + 2] = 255 * THREE.MathUtils.clamp(1 - rust * 0.8, 0, 1);
    detail[o * 4 + 3] = 255;
  }
  const finish = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: finish(map, true), detail: finish(detail, false) };
}

/**
 * 敵の全部位で共有する材質。
 * 頂点色 × 汚れ、頂点ごとの粗さ・金属度、稜線の剥げ、個体ごとの灯火色と被弾の白熱、
 * 暗所でも輪郭が読める縁の光を持つ。
 */
function createEnemyMaterial(ctx: RenderContext): THREE.MeshStandardMaterial {
  const tex = createWornTextures(ctx.quality.anisotropy);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 1,
    map: tex.map, roughnessMap: tex.detail, metalnessMap: tex.detail, bumpMap: tex.detail, bumpScale: 1.6,
    envMap: ctx.envMap,
  });
  material.name = 'enemy';
  return hookMaterial(ctx, material, 'ak2-enemy', (shader) => {
    shader.vertexShader = after(shader.vertexShader, 'common', /* glsl */`
      attribute vec3 surf;
      attribute vec4 lamp; // 灯火の色, 被弾の白熱
      varying vec3 vSurf;
      varying vec4 vLamp;
      varying vec3 vPartPos;`);
    shader.vertexShader = after(shader.vertexShader, 'begin_vertex', /* glsl */`
      vSurf = surf; vLamp = lamp; vPartPos = position;`);
    let f = after(shader.fragmentShader, 'common', /* glsl */`
      varying vec3 vSurf;
      varying vec4 vLamp;
      varying vec3 vPartPos;`);
    // 法線の曲率から面取り部を検出し、塗装の剥げた地金を出す
    f = after(f, 'color_fragment', /* glsl */`
      float curv = length(fwidth(vNormal)) / max(length(fwidth(vPartPos)), 1e-4);
      float wear = smoothstep(11.0, 28.0, curv) * smoothstep(0.42, 0.72, texture2D(map, vMapUv * 3.1).g) * (1.0 - vSurf.z);
      wear *= 1.0 - smoothstep(0.02, 0.07, length(fwidth(vPartPos)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.235, 0.225), wear * 0.6);`);
    f = after(f, 'roughnessmap_fragment', 'roughnessFactor = clamp(roughnessFactor * vSurf.x * (1.0 - wear * 0.2), 0.08, 1.0);');
    f = after(f, 'metalnessmap_fragment', 'metalnessFactor = mix(metalnessFactor * vSurf.y, 0.8, wear * 0.4);');
    f = after(f, 'emissivemap_fragment', /* glsl */`
      vec3 viewN = normalize(vViewPosition);
      float rim = pow(1.0 - clamp(dot(normal, viewN), 0.0, 1.0), 3.2);
      // 遠いほど縁を強め、霞の中でも輪郭を残す。警戒中は灯火の赤が縁に回る
      float away = smoothstep(14.0, 70.0, length(vViewPosition));
      totalEmissiveRadiance += (vec3(0.09, 0.145, 0.165) * (1.0 + 1.6 * away) + vLamp.rgb * (0.02 + 0.13 * away)) * rim * (0.45 + 0.55 * clamp(normal.y + 0.4, 0.0, 1.0));
      totalEmissiveRadiance += vLamp.rgb * vSurf.z;
      diffuseColor.rgb *= 1.0 - vSurf.z;
      float hot = vLamp.w * (0.35 + 0.65 * pow(clamp(dot(normal, viewN), 0.0, 1.0), 0.6));
      totalEmissiveRadiance += mix(vec3(0.9, 0.2, 0.04), vec3(1.0, 0.86, 0.66), smoothstep(0.35, 0.95, vLamp.w)) * hot * (0.55 + 0.6 * texture2D(map, vMapUv).g);`);
    shader.fragmentShader = f;
  });
}

const cache = new WeakMap<RenderContext, THREE.MeshStandardMaterial>();

/** 敵本体・残骸・破片で同じ材質（＝同じシェーダー）を使い回す。 */
export function enemyMaterial(ctx: RenderContext): THREE.MeshStandardMaterial {
  let m = cache.get(ctx);
  if (!m) cache.set(ctx, (m = createEnemyMaterial(ctx)));
  return m;
}
