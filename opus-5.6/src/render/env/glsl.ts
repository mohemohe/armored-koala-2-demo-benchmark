/** 工場の全材質が共有する照明・霧の GLSL と、その uniform。 */
import * as THREE from 'three';

function emptyVolume(format: THREE.PixelFormat, type: THREE.TextureDataType, data: Uint32Array | Uint8Array): THREE.Data3DTexture {
  const t = new THREE.Data3DTexture(data as unknown as Uint8Array<ArrayBuffer>, 1, 1, 1);
  t.format = format; t.type = type; t.needsUpdate = true;
  return t;
}

/** 値を共有する uniform 群。各材質へ参照のまま渡すので、ここを書き換えれば全材質へ反映される。 */
export const worldUniforms = {
  akOn: { value: 0 },
  akIrr: { value: emptyVolume(THREE.RGBFormat, THREE.UnsignedInt5999Type, new Uint32Array(1)) },
  akDir: { value: emptyVolume(THREE.RGBAFormat, THREE.UnsignedByteType, new Uint8Array([128, 128, 128, 255])) },
  akVolMin: { value: new THREE.Vector3() },
  akVolInv: { value: new THREE.Vector3(1, 1, 1) },
  /** 壁面から法線方向へ離して参照する距離(m) */
  akVolBias: { value: 1.1 },
  akFogColor: { value: new THREE.Color(0x1c3338) },
  akFogDensity: { value: 0.005 },
  akTime: { value: 0 },
  /** 灯火の色が霧へ移る量、下地の明暗を霧に残す量、陰の最低照度 */
  akFogGlow: { value: 0.01 }, akFogKeep: { value: 0.35 }, akFill: { value: new THREE.Vector3(0.175, 0.22, 0.23) },
};

/** 光ボリュームの参照・照度復元・霧。vec3 は全てワールド空間 */
export const AK_PARS = /* glsl */ `
precision highp sampler3D;
uniform float akOn;
uniform sampler3D akIrr;
uniform sampler3D akDir;
uniform vec3 akVolMin;
uniform vec3 akVolInv;
uniform float akVolBias;
uniform vec3 akFogColor;
uniform float akFogDensity;
uniform float akTime;
uniform float akFogGlow;
uniform float akFogKeep;
uniform vec3 akFill;
struct AkLight { vec3 irr; vec3 dir; float k; float ao; };
AkLight akSample( vec3 p, vec3 n ) {
  vec3 q = ( p + n * akVolBias - akVolMin ) * akVolInv;
  vec4 d = texture( akDir, q );
  vec3 v = d.xyz * 2.0 - 1.0;
  float k = length( v );
  AkLight l;
  l.irr = texture( akIrr, q ).rgb;
  l.dir = v / max( k, 1e-3 );
  l.k = min( k * 1.08, 0.97 );
  l.ao = smoothstep( 0.18, 0.78, d.a );
  return l;
}
// 1次球面調和の非線形復元（指向性 k の光を法線 n で受けた照度）
float akLobe( AkLight l, vec3 n ) {
  float q = 0.5 + 0.5 * dot( l.dir, n );
  float p = 1.0 + 2.0 * l.k;
  float a = ( 1.0 - l.k ) / ( 1.0 + l.k );
  return ( a + ( 1.0 - a ) * ( p + 1.0 ) * pow( q, p ) ) * mix( 0.55, 0.27, l.k );
}
// 末尾の定数は、灯の届かない天井裏や物陰を黒く潰さないための最低限の明るさ
vec3 akIrradiance( AkLight l, vec3 n ) { return ( l.irr * akLobe( l, n ) + akFill ) * ( 0.3 + 0.7 * l.ao ); }
float akFogAmount( float dist ) { float x = dist * akFogDensity; return 1.0 - exp( - x * ( 0.55 + x * 0.6 ) ); }
vec3 akFogTint( vec3 irr ) { return akFogColor * ( 0.6 + 0.3 * min( dot( irr, vec3( 0.3, 0.59, 0.11 ) ), 2.0 ) ) + irr * akFogGlow; }
// 霧の色を下地の明暗で揺らし、遠くの敵や足場の縁が溶け込まないようにする
vec3 akFog( vec3 c, vec3 irr, float dist ) {
  float l = dot( c, vec3( 0.3, 0.59, 0.11 ) );
  return mix( c, akFogTint( irr ) * ( 1.0 - akFogKeep + 2.0 * akFogKeep * l / ( l + 0.12 ) ), akFogAmount( dist ) );
}
`;
