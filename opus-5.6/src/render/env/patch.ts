/** 機体・敵・エフェクトの組み込み材質へ、工場の焼き込み照明・影・霧を差し込む。 */
import * as THREE from 'three';
import { AK_PARS, worldUniforms } from './glsl';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/** 平行光は工場内では影を得るためだけに使う。色を1にして影係数を取り出し、加算しない */
function lightsWithAkShadow(): string {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const at = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 )');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const info = 'getDirectionalLightInfo( directionalLight, directLight );';
  const tail = src.slice(at);
  if (at < 0 || !tail.includes(call) || !tail.includes(info)) throw new Error('three の照明チャンクが想定と異なります');
  return 'float akShadow = 1.0;\n' + src.slice(0, at) + tail
    .replace(info, `${info}\nif ( akOn > 0.5 ) directLight.color = vec3( 1.0 );`)
    .replace(call, `if ( akOn > 0.5 ) akShadow = min( akShadow, directLight.color.r ); else { ${call} }`);
}

const VERTEX_WORLD = /* glsl */ `
#include <project_vertex>
{
  vec4 akP = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    akP = batchingMatrix * akP;
  #endif
  #ifdef USE_INSTANCING
    akP = instanceMatrix * akP;
  #endif
  vAkWorld = ( modelMatrix * akP ).xyz;
}`;

const LIGHTING = /* glsl */ `
#include <lights_fragment_maps>
AkLight akL;
if ( akOn > 0.5 ) {
  vec3 akN = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
  akL = akSample( vAkWorld, akN );
  // 上から来る光ほど影の影響を受ける
  float akKey = mix( 1.0, akShadow, clamp( 0.28 + akL.dir.y * 0.5, 0.0, 0.68 ) );
  irradiance = PI * akIrradiance( akL, akN ) * akKey;
  // 動く物の輪郭を背景から浮かせる弱い縁明かり
  float akRim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 ) * ( 0.4 + 0.6 * saturate( akN.y * 0.5 + 0.5 ) );
  irradiance += PI * ( akL.irr * 0.24 + akFogColor * 0.6 ) * akRim;
  #ifdef RE_IndirectSpecular
    radiance *= ( akL.irr * 0.55 + akFogColor * 0.35 ) * ( 0.35 + 0.65 * akL.ao );
  #endif
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= ( akL.irr * 0.55 + akFogColor * 0.35 ) * ( 0.35 + 0.65 * akL.ao );
  #endif
  #ifdef STANDARD
    vec3 akD = normalize( ( viewMatrix * vec4( akL.dir, 0.0 ) ).xyz );
    reflectedLight.directSpecular += akL.irr * akL.k * akKey * 2.4 * saturate( dot( geometryNormal, akD ) ) * BRDF_GGX( akD, geometryViewDir, geometryNormal, material );
  #endif
}`;

const FOG = /* glsl */ `
if ( akOn > 0.5 ) {
  float akDist = distance( vAkWorld, cameraPosition );
  #ifdef AK_ADDITIVE
    outgoingLight *= 1.0 - akFogAmount( akDist );
  #else
    outgoingLight = akFog( outgoingLight, texture( akIrr, ( vAkWorld - akVolMin ) * akVolInv ).rgb, akDist );
  #endif
}
#include <opaque_fragment>`;

const patched = new WeakSet<THREE.Material>();
const lightsChunk = lightsWithAkShadow();

function edit(shader: Shader, additive: boolean): void {
  if (!shader.fragmentShader.includes('#include <opaque_fragment>') || !shader.vertexShader.includes('#include <project_vertex>')) return;
  Object.assign(shader.uniforms, worldUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAkWorld;')
    .replace('#include <project_vertex>', VERTEX_WORLD);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${additive ? '#define AK_ADDITIVE\n' : ''}varying vec3 vAkWorld;\n${AK_PARS}`)
    .replace('#include <lights_fragment_begin>', lightsChunk)
    .replace('#include <lights_fragment_maps>', LIGHTING)
    .replace('#include <opaque_fragment>', FOG);
}

export function patchMaterial<T extends THREE.Material>(material: T): T {
  if (patched.has(material)) return material;
  patched.add(material);
  const prevHook = material.onBeforeCompile, prevSource = prevHook.toString(), prevKey = material.customProgramCacheKey.bind(material);
  const additive = material.blending === THREE.AdditiveBlending;
  material.onBeforeCompile = (shader, renderer) => { prevHook.call(material, shader, renderer); edit(shader, additive); };
  material.customProgramCacheKey = () => `ak1${additive ? 'a' : ''}|${prevSource}|${prevKey()}`;
  return material;
}
