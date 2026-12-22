/** ワーカーと主スレッドで共用する焼き込みタスクの実行部。 */
import type { StageDef } from '../../../core/types';
import { NoiseBank } from './noise';
import { buildShapes, shapeBuffers, type ShapeResult } from './shapes';
import { generateLayer, type LayerName, type LayerPixels } from './textures';
import { VolumeBaker, type SlabResult, type VolumeResult, type VolumeScene } from './volume';

export type BakeTask =
  | { kind: 'layer'; name: LayerName; size: number }
  | { kind: 'scene'; scene: VolumeScene }
  | { kind: 'slab'; z0: number; z1: number }
  | { kind: 'finish'; slabs: SlabResult[] }
  | { kind: 'shapes'; stage: StageDef };
export type BakeResult = LayerPixels | SlabResult | VolumeResult | ShapeResult | null;

export class BakeRunner {
  private baker: VolumeBaker | null = null;

  run(t: BakeTask): { result: BakeResult; transfer: ArrayBufferLike[] } {
    switch (t.kind) {
      case 'layer': {
        const r = generateLayer(new NoiseBank(t.size), t.name);
        return { result: r, transfer: [...r.albedo, ...r.normal].map((a) => a.buffer) };
      }
      case 'scene':
        this.baker = new VolumeBaker(t.scene);
        return { result: null, transfer: [] };
      case 'slab': {
        const r = this.need().slab(t.z0, t.z1);
        return { result: r, transfer: [r.rgb.buffer, r.dir.buffer, r.open.buffer] };
      }
      case 'finish': {
        const r = this.need().finish(t.slabs);
        return { result: r, transfer: [r.irradiance.buffer, r.direction.buffer, r.coarse.buffer] };
      }
      case 'shapes': {
        const r = buildShapes(t.stage);
        return { result: r, transfer: shapeBuffers(r) };
      }
    }
  }

  private need(): VolumeBaker {
    if (!this.baker) throw new Error('光ボリュームの場面が未設定です');
    return this.baker;
  }
}
