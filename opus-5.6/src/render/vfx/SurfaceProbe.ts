import type { StageDef, V3 } from '../../core/types';
import { CollisionWorld, type RayHit } from '../../sim/collision';

/** 演出専用の地形参照。静的なステージ形状だけを持ち、ゲーム進行には関与しない。 */
export class SurfaceProbe {
  private stage: StageDef | null = null;
  private world = new CollisionWorld();

  setStage(stage: StageDef): void {
    if (this.stage === stage) return;
    this.stage = stage;
    this.world = new CollisionWorld(stage.solids);
  }

  /** y 以下で最も近い床の高さ。maxDrop 以内になければ null */
  floor(x: number, y: number, z: number, maxDrop: number): number | null {
    return this.world.groundBelow(x, y, z, 0.1, maxDrop);
  }

  hit(a: V3, b: V3): RayHit | null { return this.world.segment(a, b); }

  /** 半径 r の円が全て同じ高さの床に載るか（焦げ跡が縁からはみ出さない確認） */
  flat(x: number, y: number, z: number, r: number): boolean {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.6, f = this.floor(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, 0.3);
      if (f === null || Math.abs(f - y) > 0.06) return false;
    }
    return true;
  }
}
