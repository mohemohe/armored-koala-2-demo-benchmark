import * as THREE from 'three';

/** 描画モジュール間の契約。Renderer が生成し、機体・敵・エフェクトへ渡す。 */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  level: QualityLevel;
  /** devicePixelRatio に掛ける描画解像度倍率 */
  renderScale: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  /** 粒子数の倍率 0..1 */
  particles: number;
  /** 同時に使う動的点光源の上限（エフェクト用） */
  dynamicLights: number;
  anisotropy: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', renderScale: 0.6, shadows: false, shadowMapSize: 512, bloom: true, particles: 0.4, dynamicLights: 0, anisotropy: 2 },
  medium: { level: 'medium', renderScale: 0.85, shadows: true, shadowMapSize: 1024, bloom: true, particles: 0.7, dynamicLights: 2, anisotropy: 4 },
  high: { level: 'high', renderScale: 1, shadows: true, shadowMapSize: 2048, bloom: true, particles: 1, dynamicLights: 4, anisotropy: 8 },
  ultra: { level: 'ultra', renderScale: 1.25, shadows: true, shadowMapSize: 4096, bloom: true, particles: 1, dynamicLights: 4, anisotropy: 16 },
};

export interface RenderContext {
  renderer: THREE.WebGLRenderer;
  /** 現在の画質。自動調整で実行中に値が書き換わる（オブジェクト自体は同じ）ので、毎回ここから読むこと */
  readonly quality: QualitySettings;
  /**
   * シーンを描いている画像の高さ(px)。内部解像度倍率を含み、画面の画素数とは異なる。
   * 点や線の画面上の太さを求めるときは getDrawingBufferSize ではなくこの値を毎フレーム読むこと。
   */
  targetHeight: number;
  /** 反射用環境マップ（PMREM）。未設定なら null */
  envMap: THREE.Texture | null;
  /**
   * 工場内の焼き込み照明（光ボリューム）と霧を材質へ組み込む。
   * 機体・敵・エフェクトの不透明材質は、生成時に必ずこの関数を通すこと。
   * 引数の材質をそのまま（onBeforeCompile を設定して）返す。
   */
  patchMaterial<T extends THREE.Material>(material: T): T;
}

/** 単体開発・試験用の最小コンテキスト（patchMaterial は素通し）。 */
export function createBasicContext(renderer: THREE.WebGLRenderer, level: QualityLevel = 'high'): RenderContext {
  return { renderer, quality: { ...QUALITY[level] }, targetHeight: renderer.getDrawingBufferSize(new THREE.Vector2()).y, envMap: null, patchMaterial: (m) => m };
}

export type GarageView = 'overview' | 'head' | 'legs' | 'weapon' | 'back';
