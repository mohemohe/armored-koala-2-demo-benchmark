import { renderSound, SOUND_IDS, VARIANTS, type SoundId } from './synth/catalog';
import { SR, type Samples } from './synth/dsp';

interface Job { id: SoundId; variant: number }

/**
 * 合成した素材の置き場。ワーカーで計算し、使えない環境では本体側で少しずつ計算する。
 * 未完成の素材を要求されたら null を返す（鳴らないだけで、止まらない）。
 */
export class SoundBank {
  private readonly buffers = new Map<SoundId, AudioBuffer[]>();
  private readonly lastPick = new Map<SoundId, number>();
  private started = false;

  /** 計算を開始する。2回目以降は何もしない。 */
  load(): void {
    if (this.started || typeof AudioBuffer === 'undefined') return;
    this.started = true;
    const pending: Job[] = SOUND_IDS.flatMap((id) => Array.from({ length: VARIANTS[id] }, (_, variant) => ({ id, variant })));
    let fallback = false;
    const useMainThread = (): void => {
      if (fallback) return;
      fallback = true;
      this.renderInSlices(pending.filter((j) => !this.buffers.get(j.id)?.[j.variant]));
    };
    try {
      const worker = new Worker(new URL('./synth/bankWorker.ts', import.meta.url), { type: 'module' });
      let remaining = pending.length;
      worker.onmessage = (e: MessageEvent<Job & { channels: Samples[] }>) => {
        this.store(e.data, e.data.channels);
        if (--remaining === 0) worker.terminate();
      };
      worker.onerror = () => { worker.terminate(); useMainThread(); };
      worker.postMessage(pending);
    } catch {
      useMainThread();
    }
  }

  has(id: SoundId): boolean { return this.buffers.has(id); }

  /** 直前と異なる変種を1つ選ぶ */
  pick(id: SoundId): AudioBuffer | null {
    const list = this.buffers.get(id)?.filter(Boolean);
    if (!list?.length) return null;
    const last = this.lastPick.get(id) ?? -1;
    let i = Math.floor(Math.random() * list.length);
    if (i === last) i = (i + 1) % list.length;
    this.lastPick.set(id, i);
    return list[i];
  }

  private store({ id, variant }: Job, channels: Samples[]): void {
    const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: SR });
    channels.forEach((c, i) => buffer.copyToChannel(c, i));
    const list = this.buffers.get(id) ?? [];
    list[variant] = buffer;
    this.buffers.set(id, list);
  }

  private renderInSlices(jobs: Job[]): void {
    const next = (): void => {
      const job = jobs.shift();
      if (!job) return;
      this.store(job, renderSound(job.id, job.variant));
      setTimeout(next, 8);
    };
    next();
  }
}
