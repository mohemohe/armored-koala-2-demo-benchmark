/** 隔壁と最終ゲート。開度に応じて上昇し、状態を灯火の色と記号の形で示す。 */
import * as THREE from 'three';
import type { BarrierDef, BarrierState, StageDef, Vec3Tuple } from '../../core/types';
import { barrierKey, type AtlasLayout } from './atlas';
import { Face, type FaceId } from './face';
import type { WorldMaterials } from './materials';
import { MeshBuilder, type Surface } from './mesh';
import { DARK, HAZARD, STEEL, bolts, glow, paint } from './parts';
import type { StageProbe } from './probe';
import type { Visibility } from './visibility';

const RED = 0xff3b2f, GREEN = 0x2fe0a8;

interface Unit { def: BarrierDef; group: THREE.Group; sectors: number[]; door: THREE.Group; closed: THREE.Mesh; opened: THREE.Mesh; alarm: THREE.Mesh }

export class BarrierSet {
  readonly root = new THREE.Group();
  private readonly units = new Map<string, Unit>();

  constructor(stage: StageDef, private readonly visibility: Visibility, mats: WorldMaterials, atlas: AtlasLayout, probe: StageProbe) {
    for (const d of [...stage.barriers, stage.finalGate]) {
      const u = this.build(d, d === stage.finalGate, mats, atlas, probe), near = stage.portals.find((p) => p.barrierId === d.id);
      // 扉の両側の区画のどちらかが見えるときだけ描く
      u.sectors = (near ? [near.a, near.b] : [d.sector]).map((id) => visibility.indexOf.get(id)!);
      this.units.set(d.id, u);
    }
  }

  private build(d: BarrierDef, isFinal: boolean, mats: WorldMaterials, atlas: AtlasLayout, probe: StageProbe): Unit {
    const axis: 0 | 2 = d.max[0] - d.min[0] < d.max[2] - d.min[2] ? 0 : 2;
    const ids: [FaceId, FaceId] = axis === 0 ? [0, 1] : [4, 5];
    const body = new MeshBuilder(), decal = new MeshBuilder(), tint = isFinal ? 0x5d7a74 : 0x6c777b, trim = paint(tint);
    const rim = [0, 1, 2, 3, 4, 5].map((i) => i !== ids[0] && i !== ids[1]);
    body.box(d.min, d.max, HAZARD, { faces: rim });
    for (const id of ids) {
      const f = new Face(body, d.min, d.max, id), n = Math.max(2, Math.round(f.w / 3)), rows = Math.max(2, Math.round(f.h / 2.6)), low = 0.9;
      f.plate(0, 0, f.w, low, 0, HAZARD);
      const w = f.w / n, h = (f.h - low) / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) f.inset(w * i, low + h * j, w * (i + 1), low + h * (j + 1), 0.2, 0.16, trim, { layer: j === rows - 1 ? 'louver' : 'panel', tint });
      for (let j = 1; j < rows; j++) { f.block(0, low + h * j - 0.16, f.w, low + h * j + 0.16, -0.1, 0, { layer: 'steel', shade: 0.8 }); bolts(f, 0.4, low + h * j, f.w - 0.4, low + h * j, Math.round(f.w / 0.9), -0.1, STEEL, 0.06); }
      // 中央の合わせ目と大きな記号板
      const s = Math.min(f.w * 0.42, f.h * 0.34), u = f.w / 2, v = f.h * 0.52;
      f.block(u - s * 0.62, v - s * 0.5, u + s * 0.62, v + s * 0.5, -0.16, 0, { layer: 'paint', tint: 0x2a3335 });
      const df = new Face(decal, d.min, d.max, id), r = atlas.rect(barrierKey(d));
      decal.quad(df.at(u - s * 0.56, v - s * 0.44, -0.18), df.at(u + s * 0.56, v - s * 0.44, -0.18), df.at(u + s * 0.56, v + s * 0.44, -0.18), df.at(u - s * 0.56, v + s * 0.44, -0.18), { layer: 'plain', emissive: 0.9 }, undefined, [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]]);
    }
    const door = new THREE.Group(); door.name = `barrier-${d.id}`;
    door.add(mesh(body, mats.prop, true), mesh(decal, mats.propDecal));
    const closed = new MeshBuilder(), opened = new MeshBuilder(), alarm = new MeshBuilder(), fixed = new MeshBuilder();
    for (const id of ids) this.status(d, axis, id, isFinal, probe, { closed, opened, alarm, fixed });
    const unit: Unit = { def: d, group: new THREE.Group(), sectors: [], door, closed: mesh(closed, mats.prop), opened: mesh(opened, mats.prop), alarm: mesh(alarm, mats.prop) };
    unit.group.add(door, mesh(fixed, mats.prop), unit.closed, unit.opened, unit.alarm); this.root.add(unit.group);
    return unit;
  }

  /** 開口の上に並べる状態表示器。閉鎖=赤い×と赤帯、開放=緑の上向き矢羽と緑帯 */
  private status(d: BarrierDef, axis: 0 | 2, id: FaceId, isFinal: boolean, probe: StageProbe, m: Record<'closed' | 'opened' | 'alarm' | 'fixed', MeshBuilder>): void {
    const plus = (id & 1) === 1, other = axis === 0 ? 2 : 0, y = d.max[1] + 0.35, h = isFinal ? 1.7 : 1.15, w = Math.min((d.max[other] - d.min[other]) * 0.6, isFinal ? 7 : 4.6), c = (d.min[other] + d.max[other]) / 2;
    // 部屋側から壁へ向けて測り、枠や壁の表面に取り付ける
    const from: Vec3Tuple = [0, y + h / 2, 0]; from[other] = c; from[axis] = (plus ? d.max[axis] : d.min[axis]) + (plus ? 9 : -9);
    const hit = probe.world.raycast(from[0], from[1], from[2], axis === 0 ? (plus ? -1 : 1) : 0, 0, axis === 2 ? (plus ? -1 : 1) : 0, 12);
    const surf = hit && hit.t > 0 ? from[axis] + (plus ? -hit.t : hit.t) : plus ? d.max[axis] : d.min[axis];
    const lo: Vec3Tuple = [0, y, 0], hi: Vec3Tuple = [0, y + h, 0]; lo[other] = c - w / 2; hi[other] = c + w / 2; lo[axis] = plus ? surf - 0.05 : surf - 0.3; hi[axis] = plus ? surf + 0.3 : surf + 0.05;
    m.fixed.bevelBox(lo, hi, paint(0x2e383a), 0.05); m.fixed.box(lo, hi, DARK, { faces: [false, false, true, false, false, false] });
    const f = (b: MeshBuilder): Face => new Face(b, lo, hi, id), red = glow(RED, 5), green = glow(GREEN, 4), k = h * 0.34;
    const bars = (b: MeshBuilder, s: Surface): void => { for (const q of [0, 1]) { const u = q ? w * 0.72 : w * 0.05; f(b).plate(u, h * 0.4, u + w * 0.23, h * 0.6, -0.02, s); } };
    bars(m.closed, red); bars(m.opened, green);
    stroke(m.closed, f(m.closed), w / 2 - k, h / 2 - k, w / 2 + k, h / 2 + k, k * 0.36, red); stroke(m.closed, f(m.closed), w / 2 - k, h / 2 + k, w / 2 + k, h / 2 - k, k * 0.36, red);
    for (const o of [-0.62, 0.12]) { stroke(m.opened, f(m.opened), w / 2 - k * 1.1, h / 2 + k * o, w / 2, h / 2 + k * (o + 0.85), k * 0.34, green); stroke(m.opened, f(m.opened), w / 2 + k * 1.1, h / 2 + k * o, w / 2, h / 2 + k * (o + 0.85), k * 0.34, green); }
    // 作動中だけ回る警告灯
    for (const s of [-1, 1]) { const p: Vec3Tuple = [0, y + h, 0]; p[other] = c + s * (w / 2 - 0.22); p[axis] = surf + (plus ? 0.14 : -0.14); m.fixed.tube(1, p, 0.08, 0.17, 0.17, 12, DARK); m.alarm.tube(1, [p[0], p[1] + 0.08, p[2]], 0.24, 0.13, 0.11, 12, glow(0xffb020, 8, 1), { caps: [false, true] }); }
  }

  update(states: readonly BarrierState[], final: BarrierState | null): void {
    for (const u of this.units.values()) u.group.visible = u.sectors.some((i) => this.visibility.visible[i] === 1);
    for (const s of states) this.apply(s);
    if (final) this.apply(final);
  }

  private apply(s: BarrierState): void {
    const u = this.units.get(s.id);
    if (!u) return;
    const o = s.openness;
    u.door.position.y = u.def.lift * o; // 衝突形状と同じ量
    u.closed.visible = !s.open; u.opened.visible = s.open; u.alarm.visible = s.open && o < 1;
  }

  /** 全隔壁を閉じた初期状態へ戻す */
  reset(): void { for (const u of this.units.values()) { u.door.position.y = 0; u.closed.visible = true; u.opened.visible = false; u.alarm.visible = false; } }
}

function mesh(b: MeshBuilder, m: THREE.Material, cast = false): THREE.Mesh {
  const o = new THREE.Mesh(b.toGeometry() ?? new THREE.BufferGeometry(), m); o.castShadow = cast; o.receiveShadow = true; return o;
}

/** 面上の太線（矢羽・×印の1画） */
function stroke(b: MeshBuilder, f: Face, u0: number, v0: number, u1: number, v1: number, w: number, s: Surface): void {
  const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv), nu = (-dv / l) * w / 2, nv = (du / l) * w / 2, d = -0.03;
  b.quad(f.at(u0 - nu, v0 - nv, d), f.at(u1 - nu, v1 - nv, d), f.at(u1 + nu, v1 + nv, d), f.at(u0 + nu, v0 + nv, d), s);
}
