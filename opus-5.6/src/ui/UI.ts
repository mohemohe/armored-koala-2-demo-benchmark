import './base.css';
import './hud.css';
import './screens.css';
import type { FrameInfo, GameState, Loadout, SimEvent, SimView, StageDef } from '../core/types';
import type { IUI, MissionResult, UICallbacks, UserSettings } from './contract';
import { h } from './dom';
import { loadFonts } from './fonts';
import { Hud } from './hud/Hud';
import { Garage } from './screens/Garage';
import { buildHelp } from './screens/Help';
import { LoadingScreen } from './screens/Loading';
import { PauseScreen } from './screens/Pause';
import { ResultScreen } from './screens/Result';
import { SettingsPanel } from './screens/Settings';
import { loadSettings } from './settingsStore';
import { emitUiSounds } from './uiSound';

type ScreenName = 'loading' | 'garage' | 'playing' | 'paused' | 'result';
/** 戦闘から切り替わった画面が操作を受け付けるまでの最短時間と、直前の打鍵・クリックから必要な空き時間 */
const GUARD_MS = { paused: 350, result: 700 }, QUIET_MS = 400;
/** 応答がないまま待機表示を残さないための上限 */
const PENDING_LIMIT_MS = 5000;

interface Dialog { el: HTMLElement; opener: Element | null }

/** 全画面の表示を統括する。ゲーム状態は変更せず、操作は UICallbacks で通知する。 */
export class UI implements IUI {
  readonly settings: UserSettings = loadSettings();
  private readonly loading = new LoadingScreen();
  private readonly garage: Garage;
  private readonly hud: Hud;
  private readonly pause: PauseScreen;
  private readonly result: ResultScreen;
  private readonly help: HTMLElement;
  private readonly settingsDialog: HTMLElement;
  private readonly base: HTMLElement;
  private readonly lockError: HTMLElement;
  private readonly lockMessage = h('p', null);
  private readonly lockRetry: HTMLButtonElement;
  private retry: (() => void) | null = null;
  private readonly pending = h('p', { class: 'pending', role: 'status', hidden: true }, 'マウスを捕捉しています');
  private pendingTimer = 0;
  private dialog: Dialog | null = null;
  private screen: ScreenName = 'loading';
  /** 読み込み画面を閉じた後に戻る画面 */
  private stateScreen: ScreenName = 'garage';
  private loadout: Loadout;

  constructor(private readonly root: HTMLElement, stage: StageDef, callbacks: UICallbacks, initial: { loadout: Loadout }) {
    void loadFonts();
    this.loadout = { ...initial.loadout };
    const openHelp = (): void => this.openDialog(this.help), openSettings = (): void => this.openDialog(this.settingsDialog);
    this.garage = new Garage(this.loadout, {
      onLoadoutChange: (l) => { this.loadout = { ...l }; callbacks.onLoadoutChange(l); },
      onView: (v) => callbacks.onGarageView(v),
      onSortie: () => this.enterCombat(() => callbacks.onSortie()),
      onHelp: openHelp, onSettings: openSettings,
    });
    this.hud = new Hud(stage);
    this.pause = new PauseScreen({
      onResume: () => this.enterCombat(() => callbacks.onResume()), onRestart: () => this.enterCombat(() => callbacks.onRestart()), onGarage: () => callbacks.onGarage(),
      onHelp: openHelp, onSettings: openSettings,
    });
    this.result = new ResultScreen(stage, { onRestart: () => this.enterCombat(() => callbacks.onRestart()), onGarage: () => callbacks.onGarage() });
    this.help = this.buildDialog('操作説明', 'OPERATION MANUAL', buildHelp(), 'dialog-help');
    this.settingsDialog = this.buildDialog('設定', 'SETTINGS', new SettingsPanel(this.settings, (s) => callbacks.onSettings(s)).el, 'dialog-settings');

    this.lockRetry = h('button', { class: 'btn btn-main', type: 'button', 'data-sound': 'confirm', onclick: () => { if (this.retry) this.enterCombat(this.retry); } }, 'もう一度試す');
    this.lockError = h('div', { class: 'dialog-layer', hidden: true }, h('div', { class: 'dialog dialog-error', role: 'alertdialog', 'aria-label': 'マウスを捕捉できない' },
      h('header', null, h('h2', null, 'マウスを捕捉できない'), h('span', null, 'POINTER LOCK')),
      h('div', { class: 'error-body' }, this.lockMessage,
        h('ul', null, h('li', null, 'Esc で解除した直後は、1〜2秒待ってから試す'), h('li', null, 'ブラウザーの許可表示が出ている場合は許可する'), h('li', null, 'このページのウィンドウを前面にしてからボタンを押す'))),
      h('footer', null, this.lockRetry, h('button', { class: 'btn', type: 'button', 'data-sound': 'cancel', onclick: () => this.showPointerLockError(null) }, '閉じる'))));

    this.base = h('div', { class: 'ui-base' }, this.hud.el, this.garage.el, this.pause.el, this.result.el, this.loading.el);
    root.classList.add('ak2-ui');
    root.replaceChildren(this.base, this.help, this.settingsDialog, this.lockError, this.pending);
    emitUiSounds(root);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || (!this.dialog && this.lockError.hidden)) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.dialog) this.closeDialog();
      else this.showPointerLockError(null);
    });
    // 戦闘中の連打が続いている間は、一時停止画面と結果画面の受付停止を延ばす
    const busy = (e: KeyboardEvent | MouseEvent): void => { if (this.guarded && !(e instanceof KeyboardEvent && e.repeat)) this.guard(QUIET_MS); };
    window.addEventListener('keydown', busy, true);
    window.addEventListener('mousedown', busy, true);
    this.setScreen('loading');
  }

  showLoading(progress: number, label: string): void {
    this.loading.set(progress, label);
    if (progress < 1 && this.screen !== 'loading') this.setScreen('loading');
    else if (progress >= 1 && this.screen === 'loading') this.setScreen(this.stateScreen);
  }

  setState(state: GameState, info: { loadout: Loadout; result?: MissionResult }): void {
    this.loadout = { ...info.loadout };
    this.closeDialog(false);
    this.showPointerLockError(null);
    this.setPending(false);
    if (state === 'garage') this.garage.setLoadout(info.loadout);
    if (info.result) this.result.show(info.result);
    this.stateScreen = state === 'cleared' || state === 'failed' ? 'result' : state;
    this.setScreen(this.stateScreen);
  }

  showPointerLockError(message: string | null, retry?: () => void): void {
    this.retry = retry ?? null;
    if (message === null) {
      if (this.lockError.hidden) return;
      this.lockError.hidden = true;
      this.base.inert = this.dialog !== null;
      this.focusScreen();
      return;
    }
    this.closeDialog(false);
    this.setPending(false);
    this.lockMessage.textContent = message;
    this.lockRetry.hidden = !retry;
    this.lockError.hidden = false;
    this.base.inert = true;
    this.lockRetry.focus({ preventScroll: true });
  }

  update(sim: SimView | null, frame: FrameInfo, events: readonly SimEvent[], viewport: { width: number; height: number }): void {
    if (!sim || (this.screen !== 'playing' && this.screen !== 'paused')) return;
    this.hud.update(sim, frame, events, viewport);
    if (this.screen === 'paused') this.pause.update(sim, this.loadout);
  }

  /** ポインターロックの取得は待たされることがあるため、応答があるまで待機中と示す */
  private enterCombat(request: () => void): void {
    const from = this.screen;
    request();
    if (this.screen === from && this.lockError.hidden) this.setPending(true);
  }

  private guardTimer = 0;
  private guarded = false;

  /** 一時停止画面と結果画面の受付を ms の間止める */
  private guard(ms: number): void {
    clearTimeout(this.guardTimer);
    this.guarded = ms > 0;
    this.syncInert();
    if (!this.guarded) return;
    this.guardTimer = window.setTimeout(() => { this.guard(0); if (this.lockError.hidden && !this.dialog) this.focusScreen(); }, ms);
  }

  private syncInert(): void {
    const waiting = !this.pending.hidden;
    // 待機中の部品変更や画面の移動は出撃に反映されないため受け付けない
    this.garage.el.inert = waiting;
    this.pause.el.inert = this.result.el.inert = waiting || this.guarded;
  }

  private setPending(on: boolean): void {
    clearTimeout(this.pendingTimer);
    this.pending.hidden = !on;
    this.root.toggleAttribute('data-pending', on);
    this.syncInert();
    if (on) this.pendingTimer = window.setTimeout(() => this.setPending(false), PENDING_LIMIT_MS);
  }

  private setScreen(name: ScreenName): void {
    this.screen = name;
    this.guard(name === 'paused' || name === 'result' ? GUARD_MS[name] : 0);
    this.root.dataset.screen = name;
    this.focusScreen();
  }

  /** 戦闘中に Space や Enter がボタンを押さないよう、出撃中はフォーカスを外す */
  private focusScreen(): void {
    switch (this.screen) {
      case 'garage': this.garage.focus(); break;
      case 'paused': this.pause.focus(); break;
      case 'result': this.result.focus(); break;
      default: if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
  }

  private buildDialog(title: string, titleEn: string, body: HTMLElement, cls: string): HTMLElement {
    const close = (): void => this.closeDialog();
    return h('div', { class: 'dialog-layer', hidden: true, onpointerdown: (e) => { if (e.target === e.currentTarget) close(); } },
      h('div', { class: `dialog ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 },
        h('header', null, h('h2', null, title), h('span', null, titleEn), h('button', { class: 'btn', type: 'button', 'data-sound': 'cancel', onclick: close }, '閉じる', h('kbd', null, 'Esc'))),
        h('div', { class: 'dialog-body', tabindex: 0 }, body)));
  }

  private openDialog(el: HTMLElement): void {
    this.closeDialog(false);
    this.dialog = { el, opener: document.activeElement };
    el.hidden = false;
    this.base.inert = true;
    el.querySelector<HTMLElement>('.dialog')?.focus({ preventScroll: true });
  }

  private closeDialog(restoreFocus = true): void {
    if (!this.dialog) return;
    const { el, opener } = this.dialog;
    this.dialog = null;
    el.hidden = true;
    this.base.inert = false;
    if (restoreFocus && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
  }
}
