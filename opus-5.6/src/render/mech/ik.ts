/** 関節の幾何計算。毎フレームの確保を避けるため作業用ベクトルを使い回す。 */
import * as THREE from 'three';

const u = new THREE.Vector3(), w = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
const m = new THREE.Matrix4();

/** 2ボーンIK。a→c を長さ la, lb で結ぶ関節位置を out へ。pole は関節が向かう方向 */
export function solveTwoBone(a: THREE.Vector3, c: THREE.Vector3, la: number, lb: number, pole: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  u.subVectors(c, a);
  const d = Math.min(Math.max(u.length(), Math.abs(la - lb) + 1e-3), la + lb - 1e-3);
  u.normalize();
  const along = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - along * along));
  w.copy(pole).addScaledVector(u, -pole.dot(u));
  if (w.lengthSq() < 1e-8) w.set(0, 1, 0).addScaledVector(u, -u.y);
  return out.copy(a).addScaledVector(u, along).addScaledVector(w.normalize(), h);
}

/** 骨（-Y 方向へ伸びる部品）を from→to に置く。正面(-Z)が front に最も近くなる向き */
export function placeBone(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, front: THREE.Vector3): void {
  y.subVectors(from, to).normalize();
  z.copy(front).negate().addScaledVector(y, front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  x.crossVectors(y, z);
  o.position.copy(from);
  o.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
}

/** 指数減衰で目標へ近づける（フレームレート非依存） */
export const damp = (cur: number, target: number, rate: number, dt: number): number => target + (cur - target) * Math.exp(-rate * dt);

/** 減衰ばね。大きい dt でも発散しないよう分割して積分する */
export class Spring {
  v = 0;
  constructor(public x = 0) {}
  step(target: number, omega: number, zeta: number, dt: number): number {
    const n = Math.max(1, Math.ceil(dt * omega * 4)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (omega * omega * (target - this.x) - 2 * zeta * omega * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  reset(value = 0): void { this.x = value; this.v = 0; }
}
