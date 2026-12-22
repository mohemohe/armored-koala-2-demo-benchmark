import type * as THREE from 'three';
import { ENEMY } from '../../config/params';
import { PartBuilder } from './PartBuilder';
import { ARMOR, ARMOR_DARK, BLACK, BURNT, FRAME, GUNMETAL, LAMP, LAMP_DIM, RED, RUBBER, RUST, STEEL, WHITE } from './paints';

/** 関節位置（足元原点、前方 -Z）。銃の回転軸と銃口は当たり判定の定義に一致する。 */
export const GUARD_RIG = {
  hipY: 1.42, hipX: 0.34, thigh: 0.72, shin: 0.80, ankle: 0.17,
  waistY: 1.55, neckY: 2.62,
  gunY: ENEMY.guard.height / 2 + ENEMY.guard.muzzleUp,
} as const;

export interface GuardParts {
  pelvis: THREE.BufferGeometry; thigh: THREE.BufferGeometry; shin: THREE.BufferGeometry; foot: THREE.BufferGeometry;
  torso: THREE.BufferGeometry; head: THREE.BufferGeometry; gun: THREE.BufferGeometry; wreck: THREE.BufferGeometry;
}

const X_AXIS: [number, number, number] = [0, 0, Math.PI / 2];
const Z_AXIS: [number, number, number] = [-Math.PI / 2, 0, 0];

/** coarse=true で遠景用の簡易形状を作る。 */
export function buildGuard(coarse: boolean): GuardParts {
  const R = GUARD_RIG;

  const pelvis = new PartBuilder(coarse)
    .use(FRAME).box(0.42, 0.24, 0.36, 0.04)
    .cyl(0.13, 0.13, 0.86, 14, { rot: X_AXIS })
    .use(ARMOR).box(0.36, 0.32, 0.1, 0.03, { at: [0, -0.05, -0.21], rot: [-0.12, 0, 0] }, (p) => { if (p.y < 0) p.x *= 0.5; })
    .use(ARMOR_DARK).box(0.34, 0.26, 0.12, 0.03, { at: [0, -0.02, 0.21] }, (p) => { if (p.y < 0) p.x *= 0.7; })
    .use(STEEL).cyl(0.16, 0.16, 0.08, 16, { at: [0, 0.14, 0] })
    .build();

  // 逆関節の軽量脚。関節円盤・外装・油圧で構成する
  const thigh = new PartBuilder(coarse)
    .use(GUNMETAL).cyl(0.17, 0.17, 0.2, 16, { rot: X_AXIS })
    .cyl(0.12, 0.12, 0.25, 14, { at: [0, -R.thigh, 0], rot: X_AXIS })
    .use(FRAME).limb([0, -0.05, 0], [0, -R.thigh, 0], 0.13, 0.17, 0.03)
    .use(ARMOR).box(0.24, 0.46, 0.29, 0.05, { at: [0, -0.32, -0.03] }, (p) => { if (p.y < 0) { p.z *= 0.62; p.x *= 0.8; } })
    .use(RED).box(0.25, 0.06, 0.29, 0.015, { at: [0, -0.2, -0.03] })
    .use(STEEL).rod([0, -0.12, 0.17], [0, -0.62, 0.13], 0.024)
    .use(RUBBER).rod([0, -0.12, 0.17], [0, -0.38, 0.15], 0.042)
    .use(STEEL).both((b, s) => b.cyl(0.075, 0.075, 0.03, 12, { at: [s * 0.112, 0, 0], rot: X_AXIS }))
    .build();

  const shin = new PartBuilder(coarse)
    .use(FRAME).limb([0, 0, 0], [0, -R.shin, 0], 0.11, 0.14, 0.025)
    .use(ARMOR).box(0.2, 0.5, 0.2, 0.045, { at: [0, -0.36, -0.05] }, (p) => { if (p.y < 0) { p.x *= 0.72; p.z *= 0.7; } else p.z *= 1.15; })
    .use(ARMOR_DARK).box(0.18, 0.2, 0.14, 0.035, { at: [0, 0.02, -0.12], rot: [0.35, 0, 0] })
    .use(STEEL).rod([0, -0.1, 0.12], [0, -0.68, 0.05], 0.02)
    .use(GUNMETAL).cyl(0.085, 0.085, 0.2, 12, { at: [0, -R.shin, 0], rot: X_AXIS })
    .build();

  const foot = new PartBuilder(coarse)
    .use(GUNMETAL).box(0.17, 0.12, 0.26, 0.03, { at: [0, -0.04, 0] })
    .use(ARMOR_DARK).both((b, s) => b.box(0.12, 0.1, 0.34, 0.03, { at: [s * 0.085, -0.11, -0.22], rot: [-0.08, -s * 0.16, 0] }, (p) => {
      if (p.z < 0) { p.y *= 0.55; p.x *= 0.75; }
    }))
    .box(0.13, 0.09, 0.26, 0.025, { at: [0, -0.115, 0.2], rot: [0.14, 0, 0] }, (p) => { if (p.z > 0) { p.x *= 0.7; p.y *= 0.6; } })
    .use(RUBBER).box(0.26, 0.035, 0.44, 0.012, { at: [0, -0.15, -0.08] })
    .build();

  const torso = new PartBuilder(coarse)
    .use(GUNMETAL).cyl(0.25, 0.2, 0.18, 18, { at: [0, 0.02, 0] })
    .use(RUBBER).cyl(0.2, 0.24, 0.16, 16, { at: [0, 0.16, 0] })
    .use(FRAME).box(0.56, 0.24, 0.46, 0.05, { at: [0, 0.3, 0.02] }, (p) => { if (p.y < 0) { p.x *= 0.76; p.z *= 0.8; } })
    // 胸郭: 下すぼまりで、前面上部は後ろへ傾く
    .use(ARMOR).box(1.0, 0.6, 0.68, 0.06, { at: [0, 0.68, 0.03] }, (p) => {
      if (p.y < 0) { p.x *= 0.7; p.z *= 0.8; } else if (p.z < 0) p.z *= 0.7;
    })
    .use(ARMOR_DARK).box(0.5, 0.36, 0.1, 0.03, { at: [0, 0.6, -0.34], rot: [0.12, 0, 0] }, (p) => { if (p.y < 0) p.x *= 0.72; })
    // 肩装甲（赤）と識別帯、肩関節、胸の灯
    .both((b, s) => b
      .use(GUNMETAL).cyl(0.17, 0.17, 0.2, 16, { at: [s * 0.55, 0.6, 0], rot: X_AXIS })
      .use(RED).box(0.24, 0.42, 0.62, 0.055, { at: [s * 0.74, 0.79, 0.02], rot: [0, 0, -s * 0.16] }, (p) => {
        if (p.y < 0) p.z *= 0.74; else if (p.x * s > 0) p.y *= 0.62;
      })
      .use(WHITE).box(0.245, 0.05, 0.56, 0.012, { at: [s * 0.752, 0.7, 0.02], rot: [0, 0, -s * 0.16] })
      .use(LAMP_DIM).box(0.035, 0.18, 0.03, 0.008, { at: [s * 0.29, 0.72, -0.315], rot: [0.3, 0, 0] })
      .use(FRAME).rod([s * 0.2, 0.36, 0.16], [s * 0.3, 0.6, 0.3], 0.035)
      .use(GUNMETAL).cyl(0.05, 0.06, 0.26, 12, { at: [s * 0.2, 1.02, 0.52], rot: [0.35, 0, 0] })
      .use(ARMOR))
    // 首元の襟
    .use(FRAME).cyl(0.23, 0.17, 0.12, 16, { at: [0, 1.0, 0.02] })
    // 背部の動力部: 放熱板・排気・弾倉
    .use(ARMOR_DARK).box(0.62, 0.62, 0.3, 0.05, { at: [0, 0.68, 0.48] }, (p) => { if (p.y > 0 && p.z > 0) p.z *= 0.55; })
    .use(BLACK).box(0.42, 0.3, 0.05, 0.01, { at: [0, 0.62, 0.63] })
    .use(STEEL).box(0.44, 0.022, 0.07, 0.006, { at: [0, 0.53, 0.64] }).box(0.44, 0.022, 0.07, 0.006, { at: [0, 0.6, 0.64] })
    .box(0.44, 0.022, 0.07, 0.006, { at: [0, 0.67, 0.64] }).box(0.44, 0.022, 0.07, 0.006, { at: [0, 0.74, 0.64] })
    .use(LAMP_DIM).box(0.3, 0.035, 0.03, 0.008, { at: [0, 0.85, 0.6], rot: [-0.45, 0, 0] })
    // 通信アンテナ（左後方）
    .use(RUBBER).cyl(0.035, 0.03, 0.12, 8, { at: [-0.36, 1.04, 0.4] })
    .use(STEEL).rod([-0.36, 1.05, 0.4], [-0.40, 1.62, 0.5], 0.011, 6)
    .use(LAMP).box(0.035, 0.05, 0.035, 0.008, { at: [-0.401, 1.625, 0.5] })
    .build();

  const head = new PartBuilder(coarse)
    .use(GUNMETAL).cyl(0.1, 0.09, 0.14, 12, { at: [0, 0.05, 0] })
    // 上下2枚の殻で細い視察溝を挟む
    .use(ARMOR).box(0.42, 0.15, 0.5, 0.045, { at: [0, 0.33, 0.01] }, (p) => { if (p.z < 0) { p.x *= 0.78; if (p.y > 0) p.y *= 0.35; } })
    .use(ARMOR_DARK).box(0.38, 0.13, 0.46, 0.035, { at: [0, 0.15, 0.02] }, (p) => { if (p.y < 0) { p.x *= 0.72; p.z *= 0.78; } })
    .use(BLACK).box(0.34, 0.1, 0.42, 0.01, { at: [0, 0.235, 0] })
    // 単眼
    .use(STEEL).lathe([[0.075, -0.03], [0.1, -0.03], [0.108, 0.02], [0.1, 0.06], [0.075, 0.06], [0.066, 0.0]], 20, { at: [0, 0.235, -0.225], rot: Z_AXIS })
    .use(LAMP).lathe([[0.066, 0.0], [0.05, 0.028], [0.026, 0.044], [0, 0.05]], 16, { at: [0, 0.235, -0.225], rot: Z_AXIS })
    .use(GUNMETAL).cyl(0.085, 0.085, 0.46, 14, { at: [0, 0.23, 0.1], rot: X_AXIS })
    .use(RED).box(0.07, 0.07, 0.3, 0.02, { at: [0, 0.425, 0.06] }, (p) => { if (p.z < 0) p.y *= 0.3; })
    .build();

  // 銃と両腕は肩軸（銃の回転軸と同じ高さ）で一体に上下する
  const gun = new PartBuilder(coarse)
    .use(GUNMETAL).box(0.17, 0.24, 0.62, 0.03, { at: [0, 0.0, -0.62] }, (p) => { if (p.z < 0) p.y *= 0.8; })
    .use(ARMOR_DARK).box(0.19, 0.1, 0.5, 0.025, { at: [0, 0.08, -0.6] })
    .use(BLACK).box(0.12, 0.3, 0.16, 0.025, { at: [0, -0.24, -0.6], rot: [0.16, 0, 0] })
    .use(FRAME).box(0.13, 0.15, 0.3, 0.03, { at: [0, 0, -1.04] })
    .use(STEEL).cyl(0.036, 0.036, 0.44, 12, { at: [0, 0, -1.2], rot: Z_AXIS })
    // 蓄光環（射撃予告）
    .use(LAMP).lathe([[0.064, -0.018], [0.082, -0.018], [0.082, 0.018], [0.064, 0.018]], 16, { at: [0, 0, -1.225], rot: Z_AXIS })
    .lathe([[0.064, -0.012], [0.078, -0.012], [0.078, 0.012], [0.064, 0.012]], 16, { at: [0, 0, -1.29], rot: Z_AXIS })
    .use(GUNMETAL).lathe([[0.036, -0.06], [0.066, -0.05], [0.074, 0.05], [0.066, 0.06], [0.044, 0.06], [0.04, 0.0]], 14, { at: [0, 0, -1.39], rot: Z_AXIS })
    .use(LAMP).cyl(0.036, 0.036, 0.02, 12, { at: [0, 0, -1.385], rot: Z_AXIS }, 0.004)
    .use(STEEL).box(0.05, 0.06, 0.22, 0.015, { at: [0, 0.17, -0.68] })
    .use(RUBBER).hose([[0.08, -0.05, -0.42], [0.2, -0.24, -0.3], [0.3, -0.12, 0.05]], 0.026, 8)
    // 右手は引き金側、左手は前床を支える
    .both((b, s) => {
      const hand: [number, number, number] = s > 0 ? [0.1, -0.13, -0.42] : [-0.1, -0.08, -0.92];
      const elbow: [number, number, number] = s > 0 ? [0.6, -0.42, -0.1] : [-0.56, -0.4, -0.42];
      return b
        .use(FRAME).cyl(0.13, 0.13, 0.18, 14, { at: [s * 0.62, 0, 0], rot: X_AXIS })
        .limb([s * 0.62, 0, 0], elbow, 0.12, 0.13, 0.025)
        .use(GUNMETAL).cyl(0.085, 0.085, 0.17, 12, { at: elbow, rot: X_AXIS })
        .use(ARMOR).limb(elbow, hand, 0.16, 0.15, 0.04, (p) => { if (p.y > 0) { p.x *= 0.66; p.z *= 0.66; } })
        .use(FRAME).box(0.12, 0.13, 0.14, 0.03, { at: hand });
    })
    .build();

  // 残骸: うつ伏せに潰れた胴、投げ出された脚、外れた頭と銃（高さ 0.8m 以下）
  const wreck = new PartBuilder(coarse)
    .use(BURNT).box(0.96, 0.62, 0.62, 0.06, { at: [0, 0.32, -0.06], rot: [1.18, 0.35, 0.16] }, (p) => { if (p.y < 0) { p.x *= 0.68; p.z *= 0.8; } })
    .use(RUST).box(0.6, 0.6, 0.24, 0.04, { at: [0.12, 0.56, 0.1], rot: [1.22, 0.35, 0.16] })
    .use(BLACK).box(0.4, 0.3, 0.05, 0.01, { at: [0.13, 0.675, 0.12], rot: [1.22, 0.35, 0.16] })
    .use(GUNMETAL).cyl(0.2, 0.22, 0.24, 14, { at: [0.12, 0.22, 0.42], rot: [1.3, 0.35, 0.1] })
    .use(BURNT).box(0.22, 0.4, 0.58, 0.05, { at: [-0.62, 0.2, 0.02], rot: [0.1, 0.4, 1.0] })
    .use(RED).box(0.23, 0.38, 0.5, 0.05, { at: [0.64, 0.3, -0.3], rot: [0.35, 0.5, -0.75] })
    // 腰から折れ曲がった両脚
    .use(BURNT).limb([0.3, 0.2, 0.5], [0.72, 0.42, 0.78], 0.2, 0.24, 0.04)
    .use(FRAME).limb([0.72, 0.42, 0.78], [1.02, 0.08, 0.36], 0.13, 0.15, 0.03)
    .use(GUNMETAL).cyl(0.11, 0.11, 0.24, 12, { at: [0.72, 0.42, 0.78], rot: [0.4, 0.6, 1.4] })
    .use(BURNT).limb([-0.08, 0.18, 0.56], [-0.42, 0.13, 1.02], 0.22, 0.2, 0.04)
    .use(FRAME).box(0.22, 0.1, 0.4, 0.025, { at: [-0.86, 0.06, 0.72], rot: [0, 1.1, 0.1] })
    // 外れた頭と、投げ出された銃
    .use(BURNT).box(0.4, 0.26, 0.46, 0.05, { at: [-0.42, 0.14, -0.72], rot: [0.25, 2.5, 0.35] })
    .use(BLACK).cyl(0.075, 0.075, 0.05, 14, { at: [-0.55, 0.17, -0.94], rot: [1.45, 0.55, 0] })
    .use(GUNMETAL).limb([0.34, 0.1, -0.66], [0.78, 0.09, -0.92], 0.15, 0.17, 0.03)
    .rod([0.78, 0.09, -0.92], [1.02, 0.1, -1.05], 0.036)
    .use(RUBBER).hose([[-0.1, 0.5, -0.3], [-0.3, 0.42, -0.5], [-0.36, 0.2, -0.62]], 0.03, 8)
    .use(LAMP_DIM).box(0.34, 0.04, 0.05, 0.01, { at: [0.02, 0.6, -0.16], rot: [0.3, 0.35, 0.16] })
    .build();

  return { pelvis, thigh, shin, foot, torso, head, gun, wreck };
}
