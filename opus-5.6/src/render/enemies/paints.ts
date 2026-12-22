import type { Paint } from './PartBuilder';

/** 敵機の塗装。黒鉄を基調に、暗い工場でも面の向きが読める明度を確保する。 */
export const ARMOR: Paint = { color: 0x56606a, rough: 0.72, metal: 0.45 };
export const ARMOR_DARK: Paint = { color: 0x3a4148, rough: 0.78, metal: 0.5 };
export const FRAME: Paint = { color: 0x1f2429, rough: 0.7, metal: 0.65 };
export const STEEL: Paint = { color: 0x858c91, rough: 0.42, metal: 0.95 };
export const GUNMETAL: Paint = { color: 0x3d4147, rough: 0.46, metal: 0.9 };
export const RUBBER: Paint = { color: 0x17191b, rough: 0.95, metal: 0.0 };
export const RED: Paint = { color: 0x94271b, rough: 0.7, metal: 0.25 };
export const WHITE: Paint = { color: 0xb9b8ae, rough: 0.75, metal: 0.1 };
export const AMBER: Paint = { color: 0xd28a14, rough: 0.68, metal: 0.15 };
export const BLACK: Paint = { color: 0x101214, rough: 0.85, metal: 0.1 };
export const LAMP: Paint = { color: 0xffffff, rough: 0.3, metal: 0, lamp: 1 };
export const LAMP_DIM: Paint = { color: 0xffffff, rough: 0.4, metal: 0, lamp: 0.45 };
export const BURNT: Paint = { color: 0x1d1b1a, rough: 0.95, metal: 0.35 };
export const RUST: Paint = { color: 0x4d2f21, rough: 0.95, metal: 0.3 };
