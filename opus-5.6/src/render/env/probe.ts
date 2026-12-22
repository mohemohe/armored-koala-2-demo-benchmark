/** 衝突形状への問い合わせ。隠れた面の除去、足場の縁の検出、装飾の取り付け面の判定に使う。 */
import type { SectorDef, SolidDef, StageDef } from '../../core/types';
import { CollisionWorld, type Solid } from '../../sim/collision';

export class StageProbe {
  readonly world: CollisionWorld;
  constructor(readonly stage: StageDef) { this.world = new CollisionWorld(stage.solids); }

  /** 点を含む固体（描画が透ける glass / floorGrate は除外できる） */
  at(x: number, y: number, z: number, skip = -1): Solid | null {
    let hit: Solid | null = null;
    this.world.query(x, z, x, z, (s) => {
      if (hit || s.index === skip || y <= s.minY || y >= s.maxY || x <= s.minX || x >= s.maxX || z <= s.minZ || z >= s.maxZ) return;
      if (s.shape === 1 && Math.hypot(x - s.cx, z - s.cz) >= s.r) return;
      if (s.shape === 2 && y >= CollisionWorld.rampHeight(s, x, z)) return;
      hit = s;
    });
    return hit;
  }

  /** 人の目に触れ得る範囲（区画の内側＋余裕）か */
  inside(x: number, y: number, z: number, m: number): boolean {
    return this.stage.sectors.some((s: SectorDef) => s.bounds.some((b) => x > b.min[0] - m && x < b.max[0] + m && y > b.min[1] - m && y < b.max[1] + m && z > b.min[2] - m && z < b.max[2] + m))
      || this.stage.portals.some((p) => x > p.min[0] - 3 && x < p.max[0] + 3 && y > p.min[1] - 3 && y < p.max[1] + 3 && z > p.min[2] - 3 && z < p.max[2] + 3);
  }

  /**
   * 箱の各面が見え得るか。面の直前の標本点が全て他の固体に埋まっているか、
   * 建屋の外側にしか面していなければ描かない。1点でも見えれば描く。
   */
  faces(d: SolidDef, index: number): boolean[] {
    const out: boolean[] = [];
    for (let f = 0; f < 6; f++) {
      const axis = f >> 1, hi = (f & 1) === 1, u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
      const nu = samples(d.max[u] - d.min[u]), nv = samples(d.max[v] - d.min[v]);
      let seen = false;
      for (let i = 0; i < nu && !seen; i++) for (let j = 0; j < nv && !seen; j++) {
        const p = [0, 0, 0];
        p[u] = lerp(d.min[u], d.max[u], nu === 1 ? 0.5 : 0.01 + (0.98 * i) / (nu - 1)); p[v] = lerp(d.min[v], d.max[v], nv === 1 ? 0.5 : 0.01 + (0.98 * j) / (nv - 1));
        p[axis] = hi ? d.max[axis] + 0.05 : d.min[axis] - 0.05;
        if (!this.inside(p[0], p[1], p[2], 0.3)) continue;
        const s = this.at(p[0], p[1], p[2], index);
        if (!s || s.look === 'glass' || s.shape !== 0) seen = true;
      }
      out.push(seen);
    }
    return out;
  }

  /** 面の裏にある壁の look（装飾を奥まった鏡板へ合わせるため） */
  lookBehind(x: number, y: number, z: number): string | null { return this.at(x, y, z)?.look ?? null; }
}

const samples = (len: number): number => Math.min(24, Math.max(2, Math.ceil(len / 2.5) + 1));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
