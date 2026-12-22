/** 区画と開口のつながりから、カメラに見え得る区画と、その区画が画面のどの範囲に見え得るかを求める。迷った場合は必ず描く側に倒す。 */
import * as THREE from 'three';
import type { BarrierState, SectorDef, StageDef, Vec3Tuple } from '../../core/types';

interface Portal { a: number; b: number; min: Vec3Tuple; max: Vec3Tuple; barrier: string | null }
interface Rect { x0: number; y0: number; x1: number; y1: number }

const FULL: Rect = { x0: -1, y0: -1, x1: 1, y1: 1 };
/** 境界付近では隣の区画も「いる」とみなす余裕(m) */
const INSIDE_MARGIN = 0.6;
const MAX_DEPTH = 7;

export class Visibility {
  /** 区画添字ごとの可視フラグ（毎フレーム更新） */
  readonly visible: Uint8Array;
  /** 区画ごとの、開口越しに見え得る画面範囲 [x0,y0,x1,y1]（正規化座標。複数の開口は外接矩形でまとめる） */
  readonly windows: Float32Array;
  readonly indexOf = new Map<string, number>();
  private readonly portals: Portal[];
  private readonly bySector: number[][];
  private readonly corner = new THREE.Vector4();
  private readonly closed = new Set<string>();

  constructor(private readonly stage: StageDef) {
    stage.sectors.forEach((s, i) => this.indexOf.set(s.id, i));
    this.visible = new Uint8Array(stage.sectors.length);
    this.windows = new Float32Array(stage.sectors.length * 4);
    this.portals = stage.portals.map((p) => ({ a: this.indexOf.get(p.a)!, b: this.indexOf.get(p.b)!, min: p.min, max: p.max, barrier: p.barrierId ?? null }));
    this.bySector = stage.sectors.map((_, i) => this.portals.flatMap((p, k) => (p.a === i || p.b === i ? [k] : [])));
  }

  update(eye: THREE.Vector3, viewProjection: THREE.Matrix4, barriers: readonly BarrierState[]): void {
    this.closed.clear();
    for (const b of barriers) if (b.openness <= 0.001) this.closed.add(b.id);
    this.visible.fill(0);
    let found = false;
    this.stage.sectors.forEach((s, i) => { if (contains(s, eye, INSIDE_MARGIN)) { found = true; this.visit(i, FULL, -1, 0, viewProjection, eye); } });
    // 連絡路の中では、その両側の区画を起点にする
    this.portals.forEach((p, k) => {
      if (!inBox(p.min, p.max, eye, 2.2)) return;
      found = true;
      this.visit(p.a, FULL, k, 0, viewProjection, eye); this.visit(p.b, FULL, k, 0, viewProjection, eye);
    });
    if (found) return;
    // 区画の外（壁の中など）に出た場合は、最も近い区画の中にいるものとして扱う
    let near = 0, best = Infinity;
    this.stage.sectors.forEach((s, i) => { const d = distance(s, eye); if (d < best) { best = d; near = i; } });
    this.stage.sectors.forEach((s, i) => { if (i === near || distance(s, eye) < best + 3) this.visit(i, FULL, -1, 0, viewProjection, eye); });
  }

  private visit(i: number, win: Rect, from: number, depth: number, vp: THREE.Matrix4, eye: THREE.Vector3): void {
    const w = this.windows, k0 = i * 4;
    if (this.visible[i]) { w[k0] = Math.min(w[k0], win.x0); w[k0 + 1] = Math.min(w[k0 + 1], win.y0); w[k0 + 2] = Math.max(w[k0 + 2], win.x1); w[k0 + 3] = Math.max(w[k0 + 3], win.y1); }
    else { this.visible[i] = 1; w[k0] = win.x0; w[k0 + 1] = win.y0; w[k0 + 2] = win.x1; w[k0 + 3] = win.y1; }
    if (depth >= MAX_DEPTH) return;
    for (const k of this.bySector[i]) {
      if (k === from) continue;
      const p = this.portals[k];
      if (p.barrier && this.closed.has(p.barrier)) continue;
      const next = this.clip(p, win, vp, eye);
      if (next) this.visit(p.a === i ? p.b : p.a, next, k, depth + 1, vp, eye);
    }
  }

  /** 開口の画面上の外接矩形と現在の窓の共通部分。カメラに掛かる開口は窓をそのまま通す */
  private clip(p: Portal, win: Rect, vp: THREE.Matrix4, eye: THREE.Vector3): Rect | null {
    if (inBox(p.min, p.max, eye, 2.2)) return win;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, front = 0;
    for (let c = 0; c < 8; c++) {
      const v = this.corner.set(c & 1 ? p.max[0] : p.min[0], c & 2 ? p.max[1] : p.min[1], c & 4 ? p.max[2] : p.min[2], 1).applyMatrix4(vp);
      if (v.w > 0.05) { front++; x0 = Math.min(x0, v.x / v.w); x1 = Math.max(x1, v.x / v.w); y0 = Math.min(y0, v.y / v.w); y1 = Math.max(y1, v.y / v.w); }
    }
    if (front === 0) return null;
    if (front < 8) return win;
    const pad = 0.02;
    const r = { x0: Math.max(win.x0, x0 - pad), y0: Math.max(win.y0, y0 - pad), x1: Math.min(win.x1, x1 + pad), y1: Math.min(win.y1, y1 + pad) };
    return r.x0 < r.x1 && r.y0 < r.y1 ? r : null;
  }
}

const inBox = (min: Vec3Tuple, max: Vec3Tuple, p: THREE.Vector3, m: number): boolean =>
  p.x > min[0] - m && p.x < max[0] + m && p.y > min[1] - m && p.y < max[1] + m && p.z > min[2] - m && p.z < max[2] + m;
const contains = (s: SectorDef, p: THREE.Vector3, m: number): boolean => s.bounds.some((b) => inBox(b.min, b.max, p, m));
const distance = (s: SectorDef, p: THREE.Vector3): number => Math.min(...s.bounds.map((b) => Math.hypot(gap(p.x, b.min[0], b.max[0]), gap(p.y, b.min[1], b.max[1]), gap(p.z, b.min[2], b.max[2]))));
const gap = (v: number, lo: number, hi: number): number => Math.max(0, lo - v, v - hi);
