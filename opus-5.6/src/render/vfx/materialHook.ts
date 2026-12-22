import type * as THREE from 'three';
import type { RenderContext } from '../context';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * 材質へ独自のシェーダー変更を加えたうえで、共通照明（ctx.patchMaterial）も適用する。
 * 独自変更は元の #include を残して先に挿し込むため、共通側の置換と干渉しない。
 */
export function hookMaterial<T extends THREE.Material>(ctx: RenderContext, material: T, key: string, edit: (shader: Shader) => void): T {
  ctx.patchMaterial(material);
  const sharedHook = material.onBeforeCompile;
  const sharedKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    edit(shader);
    sharedHook.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${key}|${sharedKey}`;
  return material;
}

/** include 行の直後へ GLSL を挿し込む。 */
export function after(source: string, chunk: string, code: string): string {
  const token = `#include <${chunk}>`;
  if (!source.includes(token)) throw new Error(`シェーダーに ${token} がありません`);
  return source.replace(token, `${token}\n${code}`);
}
