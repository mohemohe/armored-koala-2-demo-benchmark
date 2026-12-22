/** 静的形状用の材質群。テクスチャ配列＋頂点属性で、全ての壁・床・設備を1つのシェーダーで描く。 */
import * as THREE from 'three';
import { LAYER } from './bake/textures';
import { AK_PARS, worldUniforms } from './glsl';

const VERTEX = /* glsl */ `
attribute vec4 aTint;
attribute vec4 aMat;
varying vec3 vW;
varying vec3 vN;
varying vec2 vT;
varying vec4 vTint;
flat varying vec4 vMat;
#include <common>
#include <shadowmap_pars_vertex>
void main() {
  #ifdef USE_INSTANCING
    mat4 model = modelMatrix * instanceMatrix;
  #else
    mat4 model = modelMatrix;
  #endif
  vec4 worldPosition = model * vec4( position, 1.0 );
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vN = normalize( mat3( model ) * normal.xyz );
  vec3 transformedNormal = ( viewMatrix * vec4( vN, 0.0 ) ).xyz;
  vW = worldPosition.xyz;
  vT = uv;
  vTint = vec4( aTint.rgb * aTint.rgb, aTint.a );
  vMat = aMat;
  #include <shadowmap_vertex>
}`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
precision highp sampler2DArray;
uniform sampler2DArray akAlbedo;
uniform sampler2DArray akNormal;
uniform sampler2D akAtlas;
uniform samplerCube akEnv;
uniform float akEnvLod;
uniform float akWetness;
uniform vec3 akFocus;
varying vec3 vW;
varying vec3 vN;
varying vec2 vT;
varying vec4 vTint;
flat varying vec4 vMat;
${AK_PARS}

vec3 perturb( vec3 N, vec2 xy ) {
  vec3 p1 = dFdx( vW ), p2 = dFdy( vW );
  vec2 u1 = dFdx( vT ), u2 = dFdy( vT );
  vec3 a = cross( p2, N ), b = cross( N, p1 );
  vec3 T = a * u1.x + b * u2.x, B = a * u1.y + b * u2.y;
  float s = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-20 ) );
  return normalize( T * ( s * xy.x ) + B * ( s * xy.y ) + N * sqrt( max( 1.0 - dot( xy, xy ), 0.05 ) ) );
}
float ggx( float nh, float nl, float nv, float r ) {
  float a = r * r, a2 = a * a, d = nh * nh * ( a2 - 1.0 ) + 1.0;
  float v = 0.5 / ( nl * ( nv * ( 1.0 - a ) + a ) + nv * ( nl * ( 1.0 - a ) + a ) + 1e-4 );
  return a2 / ( PI * d * d ) * v;
}
vec3 envBrdf( vec3 f0, float r, float nv ) {
  vec4 t = r * vec4( -1.0, -0.0275, -0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, -0.04 );
  float a = min( t.x * t.x, exp2( -9.28 * nv ) ) * t.x + t.y;
  vec2 ab = vec2( -1.04, 1.04 ) * a + t.zw;
  return f0 * ab.x + ab.y;
}
// 動く発光。1=回転灯 2=ちらつき 3=溶湯 4=脈動
float pulse( float mode, vec3 p ) {
  float seed = fract( dot( floor( p * 0.25 ), vec3( 0.317, 0.713, 0.529 ) ) );
  if ( mode < 1.5 ) { float s = fract( akTime * 0.8 + seed ); return 0.18 + 1.9 * pow( 1.0 - abs( s * 2.0 - 1.0 ), 5.0 ); }
  if ( mode < 2.5 ) { float n = fract( sin( floor( akTime * 14.0 ) * 12.9898 + seed * 78.0 ) * 43758.5453 ); return n > 0.86 ? 0.15 : ( n > 0.76 ? 0.55 : 1.0 ); }
  if ( mode < 3.5 ) return 1.0;
  return 0.7 + 0.3 * sin( akTime * 2.2 + seed * 6.28 );
}

void main() {
  #ifdef AK_FADE
    // カメラと自機の間に入った配管などを網目状に抜き、自機を隠さない
    vec3 fa = vW - cameraPosition, fs = akFocus - cameraPosition;
    float ft = dot( fa, fs ) / max( dot( fs, fs ), 1e-3 );
    if ( ft < 0.9 ) {
      float seen = smoothstep( 0.9, 2.7, length( fa - fs * clamp( ft, 0.0, 1.0 ) ) );
      if ( seen < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) + 0.01 ) discard;
    }
  #endif
  vec3 Ng = normalize( vN );
  vec3 V = cameraPosition - vW;
  float dist = length( V );
  V /= max( dist, 1e-4 );
  float mode = vMat.z >= 128.0 ? vMat.z - 128.0 : 0.0;
  float alpha = 1.0;
  #ifdef AK_DECAL
    vec4 tex = texture2D( akAtlas, vT );
    alpha = tex.a;
    if ( alpha < 0.01 ) discard;
    vec3 albedo = tex.rgb * vTint.rgb;
    float rough = 0.72 * vMat.w * 0.01, metal = 0.0, mask = 1.0;
    vec3 N = Ng;
  #else
    vec4 tex, nm;
    #ifndef AK_LOW
    if ( vMat.x == ${LAYER.concreteFloor}.0 ) {
      // 打ち継ぎ目で区切られた3m角ごとに、向きと絵柄を入れ替えて繰り返しを断つ
      vec2 g = vT * 2.0, c = floor( g ), f = g - c, gx = dFdx( vT ), gy = dFdy( vT );
      vec4 h = fract( sin( vec4( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ), dot( c, vec2( 113.5, 271.9 ) ), dot( c, vec2( 246.1, 124.6 ) ) ) ) * 43758.5453 );
      vec2 s = vec2( h.x < 0.5 ? 1.0 : -1.0, h.y < 0.5 ? 1.0 : -1.0 );
      f = ( f - 0.5 ) * s + 0.5; gx *= s; gy *= s;
      bool turn = h.z < 0.5;
      if ( turn ) { f = f.yx; gx = gx.yx; gy = gy.yx; }
      vec3 uv = vec3( ( f + floor( vec2( h.w * 2.0, fract( h.w * 2.0 ) * 2.0 ) ) ) * 0.5, vMat.x );
      tex = textureGrad( akAlbedo, uv, gx, gy ); nm = textureGrad( akNormal, uv, gx, gy );
      vec2 n = ( nm.xy * 2.0 - 1.0 ); nm.xy = ( turn ? n.yx : n ) * s * 0.5 + 0.5;
      tex.rgb *= 0.9 + 0.2 * fract( h.x * 7.0 );
    } else
    #endif
    { tex = texture( akAlbedo, vec3( vT, vMat.x ) ); nm = texture( akNormal, vec3( vT, vMat.x ) ); }
    float mask = nm.a, metal = nm.b;
    vec3 albedo = tex.rgb * mix( vec3( 1.0 ), vTint.rgb, mask );
    float rough = clamp( tex.a * vMat.w * 0.01, 0.05, 1.0 );
    #ifdef AK_LOW
      vec4 macro = Ng.y > 0.7 ? textureLod( akAlbedo, vec3( vW.xz * 0.025 + vW.y * 0.021, ${LAYER.macro}.0 ), 1.0 ) : vec4( 0.42 );
    #else
      vec4 macro = textureLod( akAlbedo, vec3( vW.xz * 0.025 + vW.y * 0.021, ${LAYER.macro}.0 ), 1.0 );
    #endif
    albedo *= 0.72 + macro.g * 0.75;
    if ( vMat.x == ${LAYER.checker}.0 ) {
      // 縞鋼板は2枚分ごとに1枚の板とみなし、色の差と継ぎ目を付ける
      vec2 g = vT * 0.5, w = max( fwidth( g ), vec2( 1e-4 ) ), d = 0.5 - abs( fract( g ) - 0.5 ), l = ( 1.0 - smoothstep( vec2( 0.005 ), 0.005 + w * 1.5, d ) ) * min( vec2( 1.0 ), 0.008 / w );
      albedo *= ( 0.8 + 0.34 * fract( sin( dot( floor( g ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 ) ) * ( 1.0 - 0.7 * max( l.x, l.y ) );
    }
    // 金属床の錆は大域ノイズだけで散らし、繰り返し模様に見せない
    float rust = smoothstep( 0.5, 0.68, macro.b * 0.72 + macro.a * 0.28 ) * step( 0.7, Ng.y ) * metal * 0.7;
    albedo = mix( albedo, vec3( 0.12, 0.052, 0.024 ), rust ); rough = mix( rough, 0.85, rust ); metal *= 1.0 - rust;
    vec3 N = perturb( Ng, nm.xy * 2.0 - 1.0 );
    // 水たまり: 濡れやすい水平面の低い所へ溜まる
    float puddle = 0.0;
    if ( mode == 0.0 && vMat.z > 0.0 && Ng.y > 0.7 ) {
      float w = macro.r + ( vMat.z * 0.01 - 0.5 ) * 0.36 + akWetness;
      float damp = smoothstep( 0.17, 0.34, w );
      puddle = smoothstep( 0.27, 0.315, w - ( tex.a - 0.7 ) * 0.05 );
      albedo *= mix( 1.0, 0.62, damp ) * mix( 1.0, 0.62, puddle );
      rough = mix( mix( rough, rough * 0.55, damp ), 0.055, puddle );
      metal *= 1.0 - puddle;
      N = normalize( mix( N, Ng, puddle * 0.94 ) );
    }
  #endif

  AkLight L = akSample( vW, Ng );
  float gloss = 1.0, mirror = 0.0;
  float shadow = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow sh = directionalLightShadows[ 0 ];
    if ( receiveShadow ) shadow = getShadow( directionalShadowMap[ 0 ], sh.shadowMapSize, sh.shadowIntensity, sh.shadowBias, sh.shadowRadius, vDirectionalShadowCoord[ 0 ] );
  #endif
  float key = mix( 1.0, shadow, clamp( 0.28 + L.dir.y * 0.5, 0.0, 0.68 ) );
  float ao = vTint.a;
  vec3 E = akIrradiance( L, N ) * key * ao;
  float nv = max( dot( N, V ), 0.02 );
  vec3 f0 = mix( vec3( 0.04 ), albedo, metal );
  vec3 col = albedo * ( 1.0 - metal ) * E;

  #ifdef AK_DECAL
    // 亀裂の溝は光を返さない（gloss>1 を印に使う）
    gloss = vMat.w > 100.0 ? 0.0 : 1.0;
  #else
    // 水面は環境反射と後処理の画面内反射で見せる
    gloss = 1.0 - puddle * 0.9;
    mirror = puddle * ( 0.1 + 0.9 * pow( 1.0 - nv, 3.0 ) ) * 0.9;
  #endif
  // 主光の鏡面反射
  vec3 H = normalize( V + L.dir );
  float nl = max( dot( N, L.dir ), 0.0 );
  float fr = pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 );
  col += ( f0 + ( 1.0 - f0 ) * fr ) * ggx( max( dot( N, H ), 0.0 ), nl, nv, max( rough, 0.2 ) ) * nl * L.irr * L.k * key * ao * 2.4 * gloss;

  // 環境反射: 環境マップを周囲の明るさで調光する
  vec3 R = reflect( -V, N );
  R = normalize( mix( R, N, rough * rough * rough ) );
  vec3 amb = ( L.irr * 0.55 + akFogColor * 0.35 + akFill * 0.6 ) * ( 0.35 + 0.65 * L.ao ) * ao;
  #ifdef AK_LOW
    // 灯具列と天窓を模した式で代用し、キューブマップの参照を省く
    float lamp = smoothstep( 0.93, 1.0, sin( R.x / max( R.y, 0.08 ) * 2.6 + vW.x * 0.12 ) ) * smoothstep( 0.12, 0.4, R.y ) * smoothstep( 0.42, 0.05, rough );
    vec3 refl = ( vec3( 0.3, 0.34, 0.34 ) + vec3( 0.3, 0.32, 0.32 ) * smoothstep( -0.3, 0.8, R.y ) + vec3( 1.0, 0.9, 0.75 ) * lamp ) * amb;
  #else
    vec3 refl = textureLod( akEnv, R, akEnvLod * rough * ( 2.0 - rough ) ).rgb * amb;
  #endif
  #ifdef AK_DECAL
    refl *= gloss;
  #endif
  col += refl * envBrdf( f0, rough, nv );

  #if NUM_POINT_LIGHTS > 0
    vec3 vp = ( viewMatrix * vec4( vW, 1.0 ) ).xyz, vn = ( viewMatrix * vec4( N, 0.0 ) ).xyz;
    vec3 dyn = vec3( 0.0 );
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      { vec3 d = pointLights[ i ].position - vp; float l = length( d );
        dyn += pointLights[ i ].color * getDistanceAttenuation( l, pointLights[ i ].distance, pointLights[ i ].decay ) * max( dot( vn, d ) / max( l, 1e-3 ), 0.0 ); }
    }
    #pragma unroll_loop_end
    col += ( albedo * ( 1.0 - metal ) * RECIPROCAL_PI + f0 * ( 1.0 - rough ) * 0.35 ) * dyn;
  #endif

  // 発光
  if ( vMat.y > 0.5 ) {
    float e = vMat.y / 16.0;
    #ifndef AK_DECAL
    if ( mode > 2.5 && mode < 3.5 ) {
      float a = texture( akAlbedo, vec3( ( vW.xz + vW.y * 0.7 ) * 0.11 + vec2( akTime * 0.012, akTime * 0.019 ), ${LAYER.macro}.0 ) ).g;
      float b = texture( akAlbedo, vec3( ( vW.zx - vW.y * 0.4 ) * 0.19 - vec2( akTime * 0.021, 0.0 ), ${LAYER.macro}.0 ) ).b;
      float h = smoothstep( 0.28, 0.7, a * 0.6 + b * 0.4 );
      col = mix( vec3( 0.55, 0.05, 0.012 ), vec3( 2.1, 0.78, 0.17 ), h ) * e;
    } else
    #endif
    if ( mode > 0.5 ) col += albedo * mask * e * pulse( mode, vW ); else col += albedo * mask * e;
  }

  #ifdef AK_GLASS
    alpha = mix( 0.3, 0.92, pow( 1.0 - nv, 3.0 ) );
  #endif
  col = akFog( col, L.irr, dist );
  #if defined( AK_DECAL ) || defined( AK_GLASS )
    gl_FragColor = vec4( col, alpha );
  #else
    // 不透明面の a は「1 - 鏡面の強さ」。後処理の画面内反射が読む
    gl_FragColor = vec4( col, 1.0 - mirror * ( 1.0 - akFogAmount( dist ) ) );
  #endif
}`;

export class WorldMaterials {
  readonly uniforms: Record<string, THREE.IUniform>;
  /** 不透明の全形状 */
  readonly solid: THREE.ShaderMaterial;
  /** 当たり判定のない装飾。カメラと自機の間では透ける */
  readonly fixture: THREE.ShaderMaterial;
  /** 文字・汚れ・区画線などの貼り込み */
  readonly decal: THREE.ShaderMaterial;
  readonly glass: THREE.ShaderMaterial;
  /** 隔壁や換気扇など個別に動く物用。一括描画の材質と描画経路が違うため分けておく */
  readonly prop: THREE.ShaderMaterial;
  readonly propDecal: THREE.ShaderMaterial;

  constructor() {
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...worldUniforms,
      receiveShadow: { value: true },
      akAlbedo: { value: null }, akNormal: { value: null }, akAtlas: { value: null },
      akEnv: { value: null }, akEnvLod: { value: 5 }, akWetness: { value: 0 },
      akFocus: { value: new THREE.Vector3(0, 1e4, 0) },
    };
    const make = (defines: Record<string, string>, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms, lights: true, defines, ...extra });
    this.solid = make({});
    this.fixture = make({ AK_FADE: '' });
    const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
    this.decal = make({ AK_DECAL: '' }, flat);
    this.glass = make({ AK_GLASS: '' }, { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.prop = make({}); this.propDecal = make({ AK_DECAL: '' }, flat);
  }

  setEnvironment(cube: THREE.Texture, maxLod: number): void { this.uniforms.akEnv.value = cube; this.uniforms.akEnvLod.value = maxLod; }

  /** 転送し直さずに、縮小フィルタと異方性だけを変える。low は段の間を補間せず、読み出し回数を半分にする */
  setFiltering(renderer: THREE.WebGLRenderer, anisotropy: number, low: boolean): void {
    const gl = renderer.getContext() as WebGL2RenderingContext, ext = renderer.extensions.get('EXT_texture_filter_anisotropic') as EXT_texture_filter_anisotropic | null, max = renderer.capabilities.getMaxAnisotropy();
    for (const key of ['akAlbedo', 'akNormal', 'akAtlas'] as const) {
      const t = this.uniforms[key].value as THREE.Texture | null, handle = t && (renderer.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
      const min = low && key !== 'akAtlas' ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter, n = low ? 1 : anisotropy;
      if (!t || (t.anisotropy === n && t.minFilter === min)) continue;
      t.anisotropy = n; t.minFilter = min;
      if (!handle) continue; // 転送前なら three が転送時に反映する
      const target = key === 'akAtlas' ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY;
      renderer.state.bindTexture(target, handle);
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min === THREE.LinearMipmapNearestFilter ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      if (ext) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.max(1, Math.min(n, max)));
    }
  }

  setLow(low: boolean): void {
    for (const m of [this.solid, this.fixture, this.decal, this.glass, this.prop, this.propDecal]) {
      if (low === 'AK_LOW' in m.defines) continue;
      if (low) m.defines.AK_LOW = ''; else delete m.defines.AK_LOW;
      m.needsUpdate = true;
    }
  }
}

/** 焼き込んだ画素列を配列テクスチャへまとめる */
export function layerArray(size: number, layers: readonly { layer: number; mips: readonly Uint8Array[] }[], srgb: boolean, anisotropy: number): THREE.CompressedArrayTexture {
  const levels = layers[0].mips.map((_, i) => {
    const width = Math.max(1, size >> i), bytes = width * width * 4, data = new Uint8Array(bytes * layers.length);
    for (const l of layers) data.set(l.mips[i], l.layer * bytes);
    return { data, width, height: width };
  });
  // three で縮小画像を自前で渡せる配列テクスチャはこの型だけ。中身は無圧縮の RGBA
  const t = new THREE.CompressedArrayTexture(levels as unknown as THREE.CompressedTextureMipmap[], size, size, layers.length, THREE.RGBAFormat as unknown as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = anisotropy; t.needsUpdate = true;
  return t;
}
