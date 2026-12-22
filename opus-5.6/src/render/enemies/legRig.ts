/** 逆関節2節脚の歩容。行きは接地して実速度で後ろへ流れ、帰りは持ち上げて前へ振る。 */
export interface LegPose { thigh: number; kneeY: number; kneeZ: number; shin: number; ankleY: number; ankleZ: number; foot: number }

export const cycleLength = (speed: number): number => 1.35 + 0.24 * speed;

/**
 * phase: 0..1 の歩行周期、speed: 水平速さ、hipY: 股関節の高さ（床から）。
 * 結果は股関節原点・前方 -Z。角度は X 軸回転。
 */
export function solveLeg(out: LegPose, phase: number, speed: number, hipY: number, l1: number, l2: number, ankle: number, rest: number): void {
  const w = Math.min(1, speed / 1.5);
  const stance = 0.62 - 0.018 * speed;
  const stride = stance * cycleLength(speed) * w;
  const p = phase - Math.floor(phase);
  let z: number, lift = 0, pitch: number;
  if (p < stance) {
    const u = p / stance;
    z = (u - 0.5) * stride;
    pitch = -0.5 * w * Math.max(0, u - 0.72) / 0.28;
    lift = -pitch * 0.12;
  } else {
    const u = (p - stance) / (1 - stance), e = u * u * (3 - 2 * u);
    z = (0.5 - e) * stride;
    lift = Math.sin(Math.PI * u) * (0.16 + 0.028 * speed) * w + 0.06 * w * (1 - u);
    pitch = (-0.5 * (1 - u) + 0.28 * Math.sin(Math.PI * u)) * w;
  }
  z += rest * (1 - w * 0.7);
  const dy = ankle + lift - hipY;
  const d = Math.min(l1 + l2 - 0.01, Math.hypot(dy, z));
  const aim = Math.atan2(-z, -dy);
  const bend = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  // 膝は後ろ(+Z)へ折れる
  out.thigh = aim - bend;
  out.kneeY = -Math.cos(out.thigh) * l1;
  out.kneeZ = -Math.sin(out.thigh) * l1;
  const ay = -Math.cos(aim) * d, az = -Math.sin(aim) * d;
  out.shin = Math.atan2(-(az - out.kneeZ), -(ay - out.kneeY));
  out.ankleY = ay; out.ankleZ = az;
  out.foot = pitch;
}
