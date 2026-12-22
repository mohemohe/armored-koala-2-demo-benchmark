/** 設備の造形で使い回す部品と、look 実装へ渡す作業情報。 */
import { Rng } from '../../core/math';
import type { SolidDef } from '../../core/types';
import { Face, type FaceId } from './face';
import type { MeshBuilder, P3, Surface } from './mesh';
import type { Theme } from './theme';

export const STEEL: Surface = { layer: 'steel' };
export const DARK: Surface = { layer: 'rubber' };
export const RUST: Surface = { layer: 'rust' };
export const HAZARD: Surface = { layer: 'hazard' };
export const CHECKER: Surface = { layer: 'checker', tint: 0x9aa3a2 };
export const VOID: Surface = { layer: 'rubber', shade: 0.45 };
export const glow = (tint: number, emissive: number, mode?: number): Surface => ({ layer: 'plain', tint, emissive, mode });
export const paint = (tint: number): Surface => ({ layer: 'paint', tint });

export class Part {
  readonly min: P3; readonly max: P3;
  readonly w: number; readonly h: number; readonly d: number;
  readonly cx: number; readonly cz: number;
  /** 長手方向 (0=x, 2=z) */
  readonly long: 0 | 2;
  readonly r: Rng;
  readonly v: number;
  /** 塗装色 */
  readonly color: number;

  constructor(readonly b: MeshBuilder, readonly glass: MeshBuilder, readonly s: SolidDef, readonly t: Theme, readonly seen: readonly boolean[], index: number) {
    this.min = s.min; this.max = s.max;
    this.w = s.max[0] - s.min[0]; this.h = s.max[1] - s.min[1]; this.d = s.max[2] - s.min[2];
    this.cx = (s.min[0] + s.max[0]) / 2; this.cz = (s.min[2] + s.max[2]) / 2;
    this.long = this.w >= this.d ? 0 : 2;
    this.r = new Rng(0x51f15e + index * 7919);
    this.v = s.variant ?? 0;
    this.color = t.machines[this.v % t.machines.length];
  }

  face(id: FaceId): Face { return new Face(this.b, this.min, this.max, id); }

  /** 見えている面だけ処理する */
  each(ids: readonly FaceId[], fn: (f: Face, id: FaceId) => void): void { for (const id of ids) if (this.seen[id]) fn(this.face(id), id); }

  /** 長手側の2側面 / 妻側の2側面 */
  get sides(): readonly [FaceId, FaceId] { return this.long === 0 ? [4, 5] : [0, 1]; }
  get ends(): readonly [FaceId, FaceId] { return this.long === 0 ? [0, 1] : [4, 5]; }
}

export const WALLS = [0, 1, 4, 5] as const;

/** 面を nx×ny に割り、枠と沈んだ鏡板を並べる */
export function panels(f: Face, u0: number, v0: number, u1: number, v1: number, nx: number, ny: number, bw: number, d: number, frame: Surface, inner: (i: number, j: number) => Surface): void {
  const w = (u1 - u0) / nx, h = (v1 - v0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f.inset(u0 + w * i, v0 + h * j, u0 + w * (i + 1), v0 + h * (j + 1), bw, d, frame, inner(i, j));
}

/** 小さな表示灯の列 */
export function lamps(f: Face, u: number, v: number, n: number, pitch: number, r: Rng, d = 0): void {
  const colors = [0x39e08a, 0xffb020, 0xff3b2f, 0x7fe0ff];
  for (let i = 0; i < n; i++) {
    const c = colors[Math.floor(r.next() * colors.length)], a = u + i * pitch;
    f.b.fine(1, () => f.block(a - 0.035, v - 0.035, a + 0.035, v + 0.035, d, d + 0.03, glow(c, r.next() < 0.7 ? 5 : 0.6, r.next() < 0.25 ? 4 : undefined)));
  }
}

/** 操作盤: 計器面と表示灯 */
export function controlBox(f: Face, u: number, v: number, w: number, h: number, d0: number, d1: number, tint: number, r: Rng): void {
  f.block(u, v, u + w, v + h, d0 + 0.03, d1, paint(tint));
  const k = 1 / Math.max(w, h), o = Math.floor(r.next() * 4) * 0.25;
  f.plate(u + 0.05, v + 0.05, u + w - 0.05, v + h - 0.05, d0 + 0.02, { layer: 'controlFace', tint }, undefined, [[o, 0], [o + w * k * 0.5, 0], [o + w * k * 0.5, h * k * 0.5], [o, h * k * 0.5]]);
  lamps(f, u + 0.14, v + h - 0.12, Math.max(1, Math.floor((w - 0.2) / 0.16)), 0.16, r, d0);
}

/** ボルト列 */
export function bolts(f: Face, u0: number, v0: number, u1: number, v1: number, n: number, d: number, s: Surface, r = 0.05): void {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1), u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
    f.b.fine(2, () => f.boss(u, v, r, d - 0.03, d, 6, s));
  }
}
