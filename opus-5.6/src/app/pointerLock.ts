/** ポインターロックの取得と喪失通知。取得結果を必ず成否で返す。 */
export class PointerLock {
  private releasedAt = -Infinity;
  /** 取得の応答待ち、または取得済みとして呼び出し側へ返した状態 */
  private wanted = false;

  constructor(private readonly target: HTMLElement, private readonly onLost: () => void) {
    document.addEventListener('pointerlockchange', () => {
      if (this.held) {
        // 失敗と案内した後に遅れて成立した捕捉は、操作できない状態を残さないよう直ちに解く
        if (!this.wanted) document.exitPointerLock();
        return;
      }
      this.wanted = false;
      this.releasedAt = performance.now();
      this.onLost();
    });
  }

  get held(): boolean { return document.pointerLockElement === this.target; }

  release(): void { if (document.pointerLockElement) document.exitPointerLock(); }

  /** ユーザー操作の処理中に呼ぶこと。失敗時は理由を返す */
  async acquire(): Promise<{ ok: true } | { ok: false; reason: string }> {
    this.wanted = true;
    const r = await this.request();
    this.wanted = r.ok;
    return r;
  }

  private async request(): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (this.held) return { ok: true };
    if (!this.target.requestPointerLock) return { ok: false, reason: 'このブラウザーはポインターロックに対応していません。' };
    let r = await this.attempt();
    if (r !== null) {
      // Esc で解除した直後はブラウザーが再取得を拒否するため、猶予が明けてから一度だけやり直す
      const wait = 1500 - (performance.now() - this.releasedAt);
      if (wait > 0) { await new Promise((f) => setTimeout(f, wait)); r = await this.attempt(); }
    }
    return r === null ? { ok: true } : { ok: false, reason: r };
  }

  private attempt(): Promise<string | null> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v: string | null): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        document.removeEventListener('pointerlockchange', check);
        document.removeEventListener('pointerlockerror', fail);
        resolve(v);
      };
      const check = (): void => { if (this.held) finish(null); };
      const fail = (): void => finish('ブラウザーがポインターロックを拒否しました。');
      const timer = setTimeout(() => finish(this.held ? null : 'ポインターロックの応答がありません。'), 2000);
      document.addEventListener('pointerlockchange', check);
      document.addEventListener('pointerlockerror', fail);
      try {
        const p = this.target.requestPointerLock() as unknown as Promise<void> | undefined;
        p?.then(check, (e: unknown) => finish(`ポインターロックを取得できませんでした（${e instanceof Error ? e.message : String(e)}）`));
      } catch (e) { finish(`ポインターロックを取得できませんでした（${e instanceof Error ? e.message : String(e)}）`); }
    });
  }
}
