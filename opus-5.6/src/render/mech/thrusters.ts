/** 推進器と足の、描画上の実位置。機体が毎フレーム更新し、vfx が噴煙・残光・光源の位置に使う。 */
import * as THREE from 'three';
import type { RenderContext } from '../context';

export interface Thruster {
  /** 噴射口（ワールド）と噴射の向き（単位ベクトル） */
  readonly pos: THREE.Vector3;
  readonly dir: THREE.Vector3;
  /** 炎の強さ 0..1.6 と色 */
  power: number;
  readonly color: THREE.Color;
}
export interface ThrusterRig {
  readonly main: readonly [Thruster, Thruster];
  readonly side: readonly [Thruster, Thruster];
  /** 使用中の脚の足先（ワールド） */
  feet: readonly THREE.Vector3[];
}

const thruster = (): Thruster => ({ pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), power: 0, color: new THREE.Color() });
export const createThrusterRig = (): ThrusterRig => ({ main: [thruster(), thruster()], side: [thruster(), thruster()], feet: [] });

/** 同じ描画コンテキストの機体と vfx を結ぶ。機体のない場面（試験場など）では未登録のまま */
const rigs = new WeakMap<RenderContext, ThrusterRig>();
export const shareThrusters = (ctx: RenderContext, rig: ThrusterRig): void => { rigs.set(ctx, rig); };
export const thrustersOf = (ctx: RenderContext): ThrusterRig | undefined => rigs.get(ctx);
