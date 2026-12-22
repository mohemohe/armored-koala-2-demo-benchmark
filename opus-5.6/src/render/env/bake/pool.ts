import { BakeRunner, type BakeResult, type BakeTask } from './tasks';
import type { VolumeScene } from './volume';

interface Job { task: BakeTask; priority: number; resolve(r: BakeResult): void; reject(e: Error): void }
interface Slot { worker: Worker; job: Job | null; hasScene: boolean }
interface Reply { result?: BakeResult; error?: string }

/** 焼き込み用ワーカー群。優先度の高い仕事から空いたワーカーへ渡す。ワーカーを使えない環境では主スレッドで順に実行する。 */
export class BakePool {
  private slots: Slot[] = [];
  private readonly queue: Job[] = [];
  private readonly local = new BakeRunner();
  private scene: VolumeScene | null = null;
  private localScene = false;
  private draining = false;
  private closed = false;

  constructor() {
    // 主スレッドの分を1つ残す
    const n = Math.min(7, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    try {
      for (let i = 0; i < n; i++) {
        const slot: Slot = { worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), job: null, hasScene: false };
        slot.worker.onmessage = (e: MessageEvent<Reply>) => this.settle(slot, e.data);
        slot.worker.onerror = (e) => { e.preventDefault(); this.fallback(); };
        this.slots.push(slot);
      }
    } catch { this.fallback(); }
  }

  get size(): number { return Math.max(1, this.slots.length); }

  /** slab と finish が参照する場面。必要になったワーカーへだけ送る */
  setScene(scene: VolumeScene): void { this.scene = scene; }

  run<T extends BakeResult>(task: BakeTask, priority = 0): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job: Job = { task, priority, resolve: resolve as (r: BakeResult) => void, reject };
      const at = this.queue.findIndex((j) => j.priority < priority);
      if (at < 0) this.queue.push(job); else this.queue.splice(at, 0, job);
      this.pump();
    });
  }

  private pump(): void {
    if (this.closed) return;
    if (!this.slots.length) { void this.drain(); return; }
    for (const s of this.slots) {
      if (s.job) continue;
      const job = this.queue.shift();
      if (!job) return;
      s.job = job;
      if (needsScene(job.task) && !s.hasScene && this.scene) { s.worker.postMessage({ kind: 'scene', scene: this.scene } satisfies BakeTask); s.hasScene = true; }
      s.worker.postMessage(job.task);
    }
  }

  private settle(s: Slot, r: Reply): void {
    const job = s.job;
    s.job = null;
    if (job) { if (r.error) job.reject(new Error(r.error)); else job.resolve(r.result ?? null); }
    this.pump();
  }

  /** ワーカーが使えないと分かったら、残りと途中の仕事を主スレッドへ引き継ぐ */
  private fallback(): void {
    if (this.closed) return;
    const lost = this.slots.flatMap((s) => (s.job ? [s.job] : []));
    if (this.slots.length) console.warn('[env] ワーカーを使えないため、焼き込みを主スレッドで行います');
    for (const s of this.slots) s.worker.terminate();
    this.slots = [];
    this.queue.unshift(...lost);
    void this.drain();
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    for (let job = this.queue.shift(); job; job = this.queue.shift()) {
      try {
        if (needsScene(job.task) && !this.localScene && this.scene) { this.local.run({ kind: 'scene', scene: this.scene }); this.localScene = true; }
        job.resolve(this.local.run(job.task).result);
      } catch (e) { job.reject(e as Error); }
      await new Promise((r) => setTimeout(r));
    }
    this.draining = false;
  }

  dispose(): void {
    this.closed = true;
    for (const s of this.slots) s.worker.terminate();
    this.slots = [];
  }
}

const needsScene = (t: BakeTask): boolean => t.kind === 'slab' || t.kind === 'finish';
