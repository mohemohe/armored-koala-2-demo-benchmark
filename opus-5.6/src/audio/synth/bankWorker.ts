/** 効果音の波形計算を本体の描画と並行して行うワーカー */
import { renderSound, type SoundId } from './catalog';

interface WorkerScope {
  onmessage: ((e: MessageEvent<{ id: SoundId; variant: number }[]>) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
}
const scope = globalThis as unknown as WorkerScope;

scope.onmessage = (e) => {
  for (const { id, variant } of e.data) {
    const channels = renderSound(id, variant);
    scope.postMessage({ id, variant, channels }, channels.map((c) => c.buffer));
  }
};
