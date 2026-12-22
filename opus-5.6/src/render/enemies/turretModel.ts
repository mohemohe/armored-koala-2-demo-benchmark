import type * as THREE from 'three';
import { ENEMY } from '../../config/params';
import { PartBuilder } from './PartBuilder';
import { AMBER, ARMOR, ARMOR_DARK, BLACK, BURNT, FRAME, GUNMETAL, LAMP, LAMP_DIM, RED, RUBBER, RUST, STEEL } from './paints';

/** 回転部の高さ（足元原点）。砲の回転軸は当たり判定の定義に一致する。 */
export const TURRET_RIG = {
  ringY: 1.5,
  gunY: ENEMY.turret.height / 2 + ENEMY.turret.muzzleUp,
  /** 制御砲台の標識柱の中心（旋回体原点・後方）と、回転灯の高さ */
  mastZ: 0.52,
  signY: 2.42,
  beaconY: 2.98,
} as const;

export interface TurretParts {
  base: THREE.BufferGeometry; body: THREE.BufferGeometry; cradle: THREE.BufferGeometry; barrels: THREE.BufferGeometry;
  controlBase: THREE.BufferGeometry; controlMast: THREE.BufferGeometry; beacon: THREE.BufferGeometry;
  wreck: THREE.BufferGeometry; controlWreck: THREE.BufferGeometry;
}

const X_AXIS: [number, number, number] = [0, 0, Math.PI / 2];
const Z_AXIS: [number, number, number] = [-Math.PI / 2, 0, 0];

/** coarse=true で遠景用の簡易形状を作る。 */
export function buildTurret(coarse: boolean): TurretParts {
  const base = new PartBuilder(coarse)
    .use(ARMOR_DARK).cyl(1.42, 1.36, 0.16, 8, { at: [0, 0.08, 0], rot: [0, Math.PI / 8, 0] }, 0.05)
    .use(STEEL).bolts(1.18, 0.16, 8, 0.055, 0.06, Math.PI / 8)
    .use(ARMOR).lathe([[1.22, 0.16], [1.16, 0.5], [1.0, 0.64], [0.96, 1.14], [1.08, 1.24], [1.12, 1.26], [1.12, 1.4], [0, 1.4]], 12)
    .use(RED).lathe([[1.0, 0.7], [1.012, 0.71], [1.006, 0.83], [0.99, 0.84]], 12)
    .use(STEEL).lathe([[1.0, 1.38], [1.06, 1.4], [1.06, 1.47], [1.02, 1.48], [0.6, 1.48]], 32)
    .use(GUNMETAL).bolts(1.1, 1.4, 20, 0.03, 0.045);
  // 四方の控え壁と床へのボルト
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    base.use(ARMOR).plate([[0.8, 0.12], [1.38, 0.12], [1.38, 0.32], [1.2, 0.66], [1.12, 1.16], [0.8, 1.16]], 0.26, 0.025, { rot: [0, -a, 0] })
      .use(STEEL).rod([c * 1.26 - s * 0.24, 0.2, s * 1.26 + c * 0.24], [c * 1.04 - s * 0.24, 1.2, s * 1.04 + c * 0.24], 0.032);
  }
  base.use(RUBBER).hose([[0.6, 1.3, 0.86], [0.74, 0.95, 0.98], [0.7, 0.45, 1.12], [0.72, 0.14, 1.16]], 0.05, 10)
    .hose([[-0.5, 1.3, 0.92], [-0.6, 0.85, 1.02], [-0.68, 0.4, 1.12], [-0.56, 0.14, 1.24]], 0.04, 10);

  const body = new PartBuilder(coarse)
    .use(FRAME).cyl(1.04, 1.0, 0.14, 28, { at: [0, 0.05, 0] })
    // 砲架を挟む左右の頬板
    .both((b, s) => b
      .use(ARMOR).plate([[-1.02, 0.08], [0.74, 0.08], [0.98, 0.42], [0.86, 1.02], [0.42, 1.5], [-0.52, 1.56], [-1.0, 1.2]], 0.24, 0.045, { at: [s * 0.56, 0, 0], rot: [0, Math.PI / 2, 0] })
      .use(RED).box(0.26, 0.12, 0.72, 0.02, { at: [s * 0.565, 0.3, -0.24] })
      // 砲耳
      .use(GUNMETAL).cyl(0.24, 0.24, 0.1, 18, { at: [s * 0.72, TURRET_RIG.gunY - TURRET_RIG.ringY, 0], rot: X_AXIS })
      .use(STEEL).cyl(0.12, 0.12, 0.13, 14, { at: [s * 0.73, TURRET_RIG.gunY - TURRET_RIG.ringY, 0], rot: X_AXIS })
      // 弾倉と給弾路
      .use(ARMOR_DARK).cyl(0.36, 0.36, 0.36, 18, { at: [s * 0.9, 0.52, 0.5], rot: X_AXIS }, 0.05)
      .use(GUNMETAL).cyl(0.2, 0.2, 0.4, 14, { at: [s * 0.9, 0.52, 0.5], rot: X_AXIS })
      .use(LAMP_DIM).box(0.03, 0.05, 0.4, 0.01, { at: [s * 0.695, 1.28, -0.12] }))
    // 砲の下と左右を守る傾斜防盾
    .use(ARMOR).box(1.36, 0.5, 0.14, 0.04, { at: [0, 0.32, -0.98], rot: [-0.42, 0, 0] }, (p) => { if (p.y > 0) p.x *= 0.9; })
    .use(RED).box(1.0, 0.07, 0.15, 0.012, { at: [0, 0.42, -0.95], rot: [-0.42, 0, 0] })
    .both((b, s) => b.use(ARMOR_DARK).box(0.16, 0.92, 0.56, 0.04, { at: [s * 0.8, 0.86, -0.62], rot: [0, -s * 0.32, -s * 0.1] }, (p) => { if (p.y > 0) p.z *= 0.6; })
      .use(LAMP_DIM).box(0.03, 0.3, 0.03, 0.008, { at: [s * 0.86, 0.9, -0.92], rot: [0, -s * 0.32, -s * 0.1] }))
    // 後部機関室
    .use(ARMOR_DARK).box(0.92, 0.94, 0.56, 0.07, { at: [0, 0.62, 0.86] }, (p) => { if (p.y > 0 && p.z > 0) { p.z *= 0.5; p.x *= 0.9; } })
    .use(BLACK).box(0.6, 0.42, 0.05, 0.01, { at: [0, 0.5, 1.13] });
  for (let i = 0; i < 5; i++) body.use(STEEL).box(0.62, 0.028, 0.08, 0.008, { at: [0, 0.34 + i * 0.08, 1.14] });
  body.use(ARMOR).box(0.98, 0.14, 0.9, 0.04, { at: [0, 1.52, 0.3], rot: [-0.08, 0, 0] }, (p) => { if (p.z < 0) p.x *= 0.82; })
    // 照準器: 左上の三連レンズ
    .use(GUNMETAL).cyl(0.11, 0.09, 0.16, 12, { at: [-0.46, 1.64, -0.1] })
    .use(ARMOR_DARK).box(0.44, 0.3, 0.5, 0.05, { at: [-0.46, 1.84, -0.12] }, (p) => { if (p.z > 0) { p.x *= 0.75; p.y *= 0.8; } })
    .use(BLACK).box(0.38, 0.22, 0.04, 0.01, { at: [-0.46, 1.84, -0.37] })
    .use(STEEL).lathe([[0.075, 0], [0.1, 0], [0.1, 0.05], [0.082, 0.05]], 16, { at: [-0.52, 1.85, -0.38], rot: Z_AXIS })
    .use(LAMP).lathe([[0.082, 0.02], [0.05, 0.048], [0, 0.06]], 16, { at: [-0.52, 1.85, -0.38], rot: Z_AXIS })
    .lathe([[0.036, 0.0], [0.03, 0.03], [0, 0.036]], 10, { at: [-0.35, 1.9, -0.385], rot: Z_AXIS })
    .lathe([[0.036, 0.0], [0.03, 0.03], [0, 0.036]], 10, { at: [-0.35, 1.79, -0.385], rot: Z_AXIS });

  const cradle = new PartBuilder(coarse)
    .use(ARMOR).box(0.82, 0.66, 0.72, 0.1, { at: [0, 0, -0.4] }, (p) => { if (p.z < 0) { p.y *= 0.72; p.x *= 0.86; } })
    .use(ARMOR_DARK).box(0.66, 0.5, 0.7, 0.06, { at: [0, 0, 0.2] })
    .use(RED).box(0.5, 0.05, 0.5, 0.015, { at: [0, 0.32, -0.3], rot: [-0.12, 0, 0] })
    .both((b, s) => b
      .use(GUNMETAL).cyl(0.17, 0.19, 0.5, 18, { at: [s * 0.2, 0, -0.96], rot: Z_AXIS })
      .use(STEEL).rod([s * 0.2, 0.2, -0.7], [s * 0.2, 0.2, -1.12], 0.035))
    .build();

  // 連装砲身。砲口装置は中央で一体になり、弾は回転軸の延長（中心）から出る
  const tip = -ENEMY.turret.muzzleForward;
  const barrels = new PartBuilder(coarse)
    .both((b, s) => b
      .use(STEEL).cyl(0.09, 0.105, 0.95, 14, { at: [s * 0.2, 0, -1.45], rot: Z_AXIS })
      .use(GUNMETAL).cyl(0.14, 0.14, 0.16, 14, { at: [s * 0.2, 0, -1.3], rot: Z_AXIS })
      .use(LAMP).lathe([[0.1, -0.02], [0.142, -0.02], [0.142, 0.02], [0.1, 0.02]], 12, { at: [s * 0.2, 0, -1.48], rot: Z_AXIS })
      .lathe([[0.1, -0.02], [0.136, -0.02], [0.136, 0.02], [0.1, 0.02]], 12, { at: [s * 0.2, 0, -1.6], rot: Z_AXIS })
      .lathe([[0.1, -0.02], [0.13, -0.02], [0.13, 0.02], [0.1, 0.02]], 12, { at: [s * 0.2, 0, -1.72], rot: Z_AXIS })
      .cyl(0.066, 0.066, 0.02, 14, { at: [s * 0.2, 0, tip + 0.03], rot: Z_AXIS }, 0.004)
      .use(BLACK).box(0.03, 0.16, 0.05, 0.008, { at: [s * 0.36, 0, tip + 0.14] }))
    .use(GUNMETAL).box(0.72, 0.28, 0.2, 0.05, { at: [0, 0, tip + 0.15] })
    .both((b, s) => b.use(STEEL).lathe([[0.068, 0], [0.1, 0], [0.1, 0.06], [0.07, 0.06], [0.066, 0.0]], 16, { at: [s * 0.2, 0, tip + 0.06], rot: Z_AXIS }))
    .build();

  // 制御砲台の台座: 警戒色の環、琥珀の縦灯、背面の制御盤
  const controlBase = new PartBuilder(coarse);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    controlBase.use(i % 2 ? AMBER : BLACK).box(0.39, 0.24, 0.06, 0.015, { at: [Math.sin(a) * 1.2, 0.36, Math.cos(a) * 1.2], rot: [-0.17, a, 0] });
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    controlBase.use(AMBER).box(0.3, 0.24, 0.1, 0.02, { at: [Math.sin(a) * 1.36, 0.24, Math.cos(a) * 1.36], rot: [0, a, 0] })
      .use(LAMP).box(0.09, 0.42, 0.05, 0.015, { at: [Math.sin(a) * 1.185, 0.9, Math.cos(a) * 1.185], rot: [-0.16, a, 0] });
  }
  controlBase.use(ARMOR_DARK).box(0.94, 1.2, 0.36, 0.045, { at: [0, 0.76, 1.2] }, (p) => { if (p.y > 0 && p.z > 0) p.z *= 0.35; })
    .use(AMBER).box(0.98, 0.07, 0.38, 0.015, { at: [0, 0.2, 1.2] })
    .use(BLACK).box(0.42, 0.3, 0.03, 0.01, { at: [-0.18, 0.98, 1.36], rot: [-0.14, 0, 0] })
    .use(LAMP_DIM).box(0.36, 0.05, 0.02, 0.004, { at: [-0.18, 1.05, 1.372], rot: [-0.14, 0, 0] })
    .box(0.24, 0.03, 0.02, 0.004, { at: [-0.24, 0.97, 1.38], rot: [-0.14, 0, 0] })
    .box(0.3, 0.03, 0.02, 0.004, { at: [-0.21, 0.91, 1.385], rot: [-0.14, 0, 0] });
  for (let i = 0; i < 6; i++) {
    controlBase.use(i % 3 === 0 ? LAMP : STEEL).cyl(0.026, 0.026, 0.03, 8, { at: [0.2 + (i % 3) * 0.09, 1.04 - Math.floor(i / 3) * 0.11, 1.37], rot: Z_AXIS }, 0.006);
  }
  controlBase.use(RUBBER).hose([[-0.3, 0.3, 1.38], [-0.34, 0.12, 1.44], [-0.5, 0.05, 1.42]], 0.045, 8)
    .hose([[0.3, 0.34, 1.38], [0.36, 0.14, 1.44], [0.55, 0.05, 1.38]], 0.045, 8);

  // 標識柱（識別番号の看板は別材質、回転灯の反射鏡は別部位）
  const R = TURRET_RIG;
  const controlMast = new PartBuilder(coarse)
    .use(AMBER).both((b, s) => b.box(0.255, 0.1, 0.5, 0.015, { at: [s * 0.565, 1.38, 0.32] }))
    .use(FRAME).box(0.4, 0.14, 0.4, 0.03, { at: [0, 1.64, R.mastZ] })
    .use(GUNMETAL).cyl(0.11, 0.09, 0.5, 14, { at: [0, 1.86, R.mastZ] })
    .use(FRAME).box(1.2, 0.68, 1.2, 0.04, { at: [0, R.signY, R.mastZ] })
    .use(AMBER).box(1.26, 0.06, 1.26, 0.018, { at: [0, R.signY + 0.35, R.mastZ] }).box(1.26, 0.06, 1.26, 0.018, { at: [0, R.signY - 0.35, R.mastZ] })
    .use(GUNMETAL).cyl(0.27, 0.23, 0.08, 20, { at: [0, R.beaconY - 0.16, R.mastZ] })
    .cyl(0.17, 0.25, 0.07, 20, { at: [0, R.beaconY + 0.21, R.mastZ] });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, x = Math.sin(a) * 0.24, z = R.mastZ + Math.cos(a) * 0.24;
    controlMast.use(STEEL).rod([x, R.beaconY - 0.14, z], [x * 0.96, R.beaconY + 0.19, R.mastZ + Math.cos(a) * 0.23], 0.014, 6);
  }

  const beacon = new PartBuilder(coarse)
    .use(LAMP).cyl(0.075, 0.075, 0.24, 12, {}, 0.02)
    .use(STEEL).lathe([[0.17, -0.13], [0.17, 0.13]], 12, { scale: [1, 1, 0.45], at: [0, 0, 0.09] })
    .use(LAMP).box(0.2, 0.2, 0.02, 0.005, { at: [0, 0, -0.1] })
    .build();

  const wreckCore = (b: PartBuilder): PartBuilder => {
    b.use(BURNT).cyl(1.42, 1.36, 0.16, 8, { at: [0, 0.08, 0], rot: [0, Math.PI / 8, 0] }, 0.05)
      .use(RUST).lathe([[1.06, 0.16], [0.98, 0.36], [0.8, 0.44], [0.62, 0.34], [0, 0.3]], 20);
    // 内側から裂けた台座の花弁
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + 0.3, h = 0.22 + ((i * 37) % 10) * 0.018;
      b.use(BURNT).box(0.46, h, 0.07, 0.015, { at: [Math.sin(a) * 0.86, 0.4 + h * 0.3, Math.cos(a) * 0.86], rot: [0.55 + (i % 3) * 0.2, a, 0.15 - (i % 2) * 0.3] }, (p) => { if (p.y > 0) p.x *= 0.45; });
    }
    return b.use(BURNT).box(0.9, 0.32, 0.7, 0.06, { at: [0.12, 0.42, 0.2], rot: [0.26, 0.6, -0.2] })
      .plate([[-0.7, 0], [0.6, 0], [0.7, 0.4], [0.2, 0.8], [-0.6, 0.7]], 0.2, 0.04, { at: [-0.78, 0.28, 0.4], rot: [1.45, 0.4, 0.1] })
      .use(GUNMETAL).rod([-0.3, 0.52, -0.3], [-0.72, 0.18, -1.16], 0.085, 12)
      .rod([0.12, 0.5, -0.34], [-0.36, 0.2, -1.3], 0.085, 12)
      .use(RUBBER).hose([[0.2, 0.55, 0.3], [0.5, 0.68, 0.0], [0.9, 0.4, -0.3], [1.15, 0.17, -0.55]], 0.045, 10)
      .use(LAMP_DIM).box(0.5, 0.05, 0.05, 0.012, { at: [0.1, 0.5, -0.12], rot: [0, 0.5, 0] });
  };
  const wreck = wreckCore(new PartBuilder(coarse)).build();
  const controlWreck = wreckCore(new PartBuilder(coarse))
    .use(BURNT).box(0.94, 0.36, 0.5, 0.045, { at: [0.1, 0.36, 1.12], rot: [1.0, 0.1, 0.12] })
    .use(AMBER).rod([0.5, 0.6, 0.3], [1.2, 0.2, 0.7], 0.06, 10)
    .box(0.66, 0.04, 0.4, 0.01, { at: [1.02, 0.2, 0.42], rot: [0.1, 0.7, 0.35] })
    .use(BLACK).box(0.36, 0.2, 0.07, 0.015, { at: [-1.07, 0.3, 0], rot: [0.3, Math.PI / 2, 0.2] })
    .use(AMBER).box(0.36, 0.2, 0.07, 0.015, { at: [-0.98, 0.28, -0.42], rot: [-0.2, 2.0, 0.1] })
    .build();

  return {
    base: base.build(), body: body.build(), cradle, barrels,
    controlBase: controlBase.build(), controlMast: controlMast.build(), beacon, wreck, controlWreck,
  };
}
