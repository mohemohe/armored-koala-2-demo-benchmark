/** 後処理の GLSL。すべて全画面三角形で描く。 */

export const FULLSCREEN_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** 明部抽出を兼ねた最初の縮小。輝度で重み付けし、小さな輝点のちらつきを抑える */
export const PREFILTER_FS = /* glsl */ `
uniform sampler2D tSource; uniform vec2 uTexel; uniform float uThreshold;
varying vec2 vUv;
vec4 tap( vec2 o ) {
  vec3 c = min( texture2D( tSource, vUv + o * uTexel ).rgb, vec3( 24.0 ) );
  float l = max( c.r, max( c.g, c.b ) ), knee = uThreshold * 0.6;
  float s = clamp( l - uThreshold + knee, 0.0, 2.0 * knee );
  c *= max( s * s / ( 4.0 * knee + 1e-4 ), l - uThreshold ) / max( l, 1e-4 );
  float w = 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
  return vec4( c * w, w );
}
void main() {
  vec4 s = tap( vec2( -1.0, -1.0 ) ) + tap( vec2( 1.0, -1.0 ) ) + tap( vec2( -1.0, 1.0 ) ) + tap( vec2( 1.0, 1.0 ) );
  gl_FragColor = vec4( s.rgb / s.a, 1.0 );
}`;

export const DOWN_FS = /* glsl */ `
uniform sampler2D tSource; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D( tSource, vUv ).rgb * 4.0;
  c += texture2D( tSource, vUv + uTexel ).rgb + texture2D( tSource, vUv - uTexel ).rgb;
  c += texture2D( tSource, vUv + vec2( uTexel.x, -uTexel.y ) ).rgb + texture2D( tSource, vUv + vec2( -uTexel.x, uTexel.y ) ).rgb;
  gl_FragColor = vec4( c / 8.0, 1.0 );
}`;

/** 粗い段を広げながら、同じ大きさの縮小画像へ重ねる */
export const UP_FS = /* glsl */ `
uniform sampler2D tSource; uniform sampler2D tBase; uniform vec2 uTexel; uniform float uSpread;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = ( texture2D( tSource, vUv + vec2( -o.x, 0.0 ) * 2.0 ).rgb + texture2D( tSource, vUv + vec2( o.x, 0.0 ) * 2.0 ).rgb + texture2D( tSource, vUv + vec2( 0.0, o.y ) * 2.0 ).rgb + texture2D( tSource, vUv + vec2( 0.0, -o.y ) * 2.0 ).rgb );
  c += 2.0 * ( texture2D( tSource, vUv + o ).rgb + texture2D( tSource, vUv - o ).rgb + texture2D( tSource, vUv + vec2( o.x, -o.y ) ).rgb + texture2D( tSource, vUv + vec2( -o.x, o.y ) ).rgb );
  gl_FragColor = vec4( texture2D( tBase, vUv ).rgb + c / 12.0 * uSpread, 1.0 );
}`;

/** 光ボリュームの中を視線に沿って積分し、灯火の周りに漂う光を得る */
export const SCATTER_FS = /* glsl */ `
precision highp sampler3D;
uniform sampler2D tDepth; uniform sampler3D akIrr; uniform vec3 akVolMin; uniform vec3 akVolInv;
uniform mat4 uInvViewProj; uniform vec3 uEye; uniform float uFrame;
varying vec2 vUv;
void main() {
  vec4 h = uInvViewProj * vec4( vUv * 2.0 - 1.0, texture2D( tDepth, vUv ).r * 2.0 - 1.0, 1.0 );
  vec3 d = h.xyz / h.w - uEye;
  float len = length( d ), reach = min( len, 72.0 );
  d /= max( len, 1e-3 );
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec3 sum = vec3( 0.0 );
  float prev = 0.0;
  for ( int i = 0; i < STEPS; i ++ ) {
    float s = ( float( i ) + jitter ) / float( STEPS ), t = reach * s * ( 0.35 + 0.65 * s );
    vec3 l = texture( akIrr, ( uEye + d * t - akVolMin ) * akVolInv ).rgb;
    // 弱い光は霧側で表現済みなので、灯火の近くだけを強調する
    float k = dot( l, vec3( 0.3, 0.59, 0.11 ) );
    sum += l * k / ( 1.0 + k * 0.5 ) * exp( - t * 0.018 ) * ( t - prev );
    prev = t;
  }
  gl_FragColor = vec4( sum, len );
}`;

/** 露出・階調圧縮・色調・周辺減光。出力の a は FXAA 用の輝度 */
export const COMPOSITE_FS = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tScatter;
uniform vec2 uScatterTexel;
uniform float uExposure; uniform float uBloom; uniform float uScatter; uniform float uAspect;
uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uInvProj; uniform vec3 uUp; uniform float uTime;
varying vec2 vUv;
vec3 viewPos( vec2 uv ) { vec4 h = uInvProj * vec4( uv * 2.0 - 1.0, texture2D( tDepth, uv ).r * 2.0 - 1.0, 1.0 ); return h.xyz / h.w; }
#ifdef REFLECT_STEPS
// 水たまりの画面内反射。水面は水平なので法線は真上に微小な波を加えたもの
vec4 reflection( vec3 p ) {
  vec2 w = sin( vec2( p.x * 5.1 + p.z * 3.7 + uTime * 0.9, p.z * 4.3 - p.x * 2.9 + uTime * 0.7 ) ) * 0.0022;
  vec3 n = normalize( uUp + vec3( w, w.x ) ), d = reflect( normalize( p ), n );
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float prev = 0.0, t = 0.0;
  for ( int i = 0; i < REFLECT_STEPS; i ++ ) {
    float s = ( float( i ) + 0.4 + jitter * 0.6 ) / float( REFLECT_STEPS );
    t = 0.15 + 46.0 * s * s;
    vec3 q = p + d * t;
    if ( q.z > -0.2 ) break;
    vec4 c = uProj * vec4( q, 1.0 ); vec2 uv = c.xy / c.w * 0.5 + 0.5;
    if ( uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 ) break;
    float gap = viewPos( uv ).z - q.z;
    if ( gap > 0.0 && gap < ( t - prev ) * 1.2 + 0.6 ) {
      float a = prev, b = t;
      for ( int k = 0; k < 5; k ++ ) {
        float m = ( a + b ) * 0.5; q = p + d * m; c = uProj * vec4( q, 1.0 ); uv = c.xy / c.w * 0.5 + 0.5;
        if ( viewPos( uv ).z > q.z ) b = m; else a = m;
      }
      // 手前の物体の裏を通っただけなら当たりとしない
      if ( abs( viewPos( uv ).z - q.z ) > 0.12 + t * 0.012 ) { prev = t; continue; }
      vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.09 ), uv ) * smoothstep( vec2( 0.0 ), vec2( 0.09 ), 1.0 - uv );
      return vec4( min( texture2D( tScene, uv ).rgb, vec3( 12.0 ) ), e.x * e.y * ( 1.0 - smoothstep( 24.0, 46.0, t ) ) );
    }
    prev = t;
  }
  return vec4( 0.0 );
}
#endif
// RRT+ODT の近似（Stephen Hill）
vec3 aces( vec3 c ) {
  c = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c;
  c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
  return clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * c, 0.0, 1.0 );
}
void main() {
  vec4 src = texture2D( tScene, vUv );
  vec3 c = min( src.rgb, vec3( 64.0 ) );
  #ifdef REFLECT_STEPS
    float mirror = 1.0 - src.a;
    if ( mirror > 0.02 && mirror < 1.0 ) { vec4 r = reflection( viewPos( vUv ) ); c = mix( c, r.rgb, r.a * mirror ); }
  #endif
  if ( uScatter > 0.0 ) {
    // 低解像度の散乱光を、奥行きの近い標本だけで補間する
    float dist = length( viewPos( vUv ) ), w = 1e-4; vec3 s = vec3( 0.0 );
    for ( int i = 0; i < 4; i ++ ) {
      vec4 v = texture2D( tScatter, vUv + uScatterTexel * vec2( i < 2 ? -0.75 : 0.75, i == 0 || i == 3 ? -0.75 : 0.75 ) );
      float k = 1.0 / ( 0.02 + abs( v.a - dist ) / dist ); s += v.rgb * k; w += k;
    }
    s /= w;
    c += mix( vec3( dot( s, vec3( 0.3, 0.59, 0.11 ) ) ), s, 0.7 ) * uScatter;
  }
  c += texture2D( tBloom, vUv ).rgb * uBloom;
  vec2 q = ( vUv - 0.5 ) * vec2( mix( 1.0, uAspect, 0.35 ), 1.0 );
  c *= uExposure * mix( 1.0, 0.74, smoothstep( 0.32, 0.92, length( q ) ) );
  c = aces( c * 1.95 );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  // 暗部は湿った青緑、明部はわずかに暖色。最暗部を持ち上げて形を残す
  c = mix( vec3( l ), c, 1.1 );
  c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.22 * smoothstep( 0.02, 0.2, l ) );
  c += vec3( -0.002, 0.0055, 0.0075 ) * ( 1.0 - smoothstep( 0.0, 0.35, l ) ) + vec3( 0.012, 0.004, -0.008 ) * smoothstep( 0.35, 0.9, l );
  c = clamp( c, 0.0, 1.0 );
  c = mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  gl_FragColor = vec4( c, dot( c, vec3( 0.299, 0.587, 0.114 ) ) );
}`;

/** 輪郭の平滑化と、縮小描画時の軽い先鋭化を兼ねた最終段 */
export const FINAL_FS = /* glsl */ `
uniform sampler2D tSource; uniform vec2 uTexel; uniform float uSharpen; uniform float uSeed;
varying vec2 vUv;
void main() {
  vec4 m = texture2D( tSource, vUv );
  float nw = texture2D( tSource, vUv + vec2( -0.5, -0.5 ) * uTexel ).a, ne = texture2D( tSource, vUv + vec2( 0.5, -0.5 ) * uTexel ).a;
  float sw = texture2D( tSource, vUv + vec2( -0.5, 0.5 ) * uTexel ).a, se = texture2D( tSource, vUv + vec2( 0.5, 0.5 ) * uTexel ).a;
  float lo = min( m.a, min( min( nw, ne ), min( sw, se ) ) ), hi = max( m.a, max( max( nw, ne ), max( sw, se ) ) );
  vec3 c = m.rgb;
  if ( hi - lo > max( 0.04, hi * 0.11 ) ) {
    vec2 d = vec2( -( ( nw + ne ) - ( sw + se ) ), ( nw + sw ) - ( ne + se ) );
    float r = max( ( nw + ne + sw + se ) * 0.03, 0.0078 );
    d = clamp( d / ( min( abs( d.x ), abs( d.y ) ) + r ), -8.0, 8.0 ) * uTexel;
    vec3 a = 0.5 * ( texture2D( tSource, vUv + d * ( 1.0 / 3.0 - 0.5 ) ).rgb + texture2D( tSource, vUv + d * ( 2.0 / 3.0 - 0.5 ) ).rgb );
    vec3 b = a * 0.5 + 0.25 * ( texture2D( tSource, vUv - d * 0.5 ).rgb + texture2D( tSource, vUv + d * 0.5 ).rgb );
    float lb = dot( b, vec3( 0.299, 0.587, 0.114 ) );
    c = lb < lo || lb > hi ? a : b;
  } else if ( uSharpen > 0.0 ) {
    vec3 n = texture2D( tSource, vUv + vec2( uTexel.x, 0.0 ) ).rgb + texture2D( tSource, vUv - vec2( uTexel.x, 0.0 ) ).rgb + texture2D( tSource, vUv + vec2( 0.0, uTexel.y ) ).rgb + texture2D( tSource, vUv - vec2( 0.0, uTexel.y ) ).rgb;
    c = clamp( c + ( c - n * 0.25 ) * uSharpen, 0.0, 1.0 );
  }
  float g = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + uSeed, vec2( 0.06711056, 0.00583715 ) ) ) );
  gl_FragColor = vec4( c + ( g - 0.5 ) / 255.0, 1.0 );
}`;
