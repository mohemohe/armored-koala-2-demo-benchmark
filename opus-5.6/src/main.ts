import { buildStage } from './stage/stage';
import { Game } from './app/game';
import type { Snapshot } from './app/snapshot';

declare global { interface Window { __AK2__: { getSnapshot(): Snapshot } } }

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const game = new Game(canvas, ui, buildStage());
// 評価用の読み取り専用インターフェース（状態変更の手段は公開しない）
window.__AK2__ = Object.freeze({ getSnapshot: () => game.snapshot() });
game.start().catch((e: unknown) => {
  console.error(e);
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;inset:auto 24px 24px;color:#ffd9cf;background:#2a1210;padding:16px;white-space:pre-wrap;z-index:99';
  box.textContent = `起動に失敗しました。WebGL2 が有効か確認してください。\n${e instanceof Error ? e.message : String(e)}`;
  document.body.append(box);
});
