import type { Weapon } from '../core/types';

/** 1シミュレーション刻みの入力。Pressed 系は押下の立ち上がりだけ true。 */
export interface TickInput {
  /** 右+ / 前+ （正規化前、-1..1） */
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  qbPressed: boolean;
  glidePressed: boolean;
  brakeHeld: boolean;
  fireHeld: boolean;
  firePressed: boolean;
  weapon: Weapon | null;
}
export const idleInput = (yaw = 0, pitch = 0): TickInput => ({
  moveX: 0, moveZ: 0, yaw, pitch, jumpHeld: false, jumpPressed: false, qbPressed: false, glidePressed: false,
  brakeHeld: false, fireHeld: false, firePressed: false, weapon: null,
});
