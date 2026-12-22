import { FCS, GENERATORS, LEGS, PLAYER, WEAPONS } from '../../config/params';
import type { Loadout, SimView } from '../../core/types';
import { Live, formatTime, h } from '../dom';
import { crest } from '../emblem';
import { nextGoal } from '../objective';

export interface PauseHandlers {
  onResume(): void;
  onRestart(): void;
  onGarage(): void;
  onHelp(): void;
  onSettings(): void;
}

/** 一時停止。戦況の要約と各操作への入口。 */
export class PauseScreen {
  readonly el: HTMLElement;
  private readonly resume: HTMLButtonElement;
  private readonly facts = new Map<string, Live>();

  constructor(on: PauseHandlers) {
    const item = (label: string, note: string, fn: () => void, main = false): HTMLButtonElement =>
      h('button', { class: `menu-item${main ? ' menu-main' : ''}`, type: 'button', 'data-sound': main ? 'confirm' : 'select', onclick: fn }, h('b', null, label), h('span', null, note));
    this.resume = item('再開', 'マウスを捕捉して戦闘へ戻る', () => on.onResume(), true);
    const fact = (name: string): HTMLElement => {
      const v = new Live(h('dd', null));
      this.facts.set(name, v);
      return h('div', null, h('dt', null, name), v.el);
    };
    this.el = h('main', { class: 'screen pause' },
      h('div', { class: 'pause-panel' },
        h('header', { html: `${crest()}<div><h1>一時停止</h1><span>PAUSED</span></div>` }),
        h('nav', { class: 'menu' }, this.resume,
          item('操作説明', '操作・EN・FCS・任務', () => on.onHelp()),
          item('設定', '感度・画質・音量', () => on.onSettings()),
          item('再出撃', '同じ構成で最初から', () => on.onRestart()),
          item('格納庫へ戻る', '構成を選び直す', () => on.onGarage())),
        h('p', { class: 'caution' }, '再出撃と格納庫では、この出撃の進行が失われる')),
      h('dl', { class: 'facts' }, fact('経過時間'), fact('現在の区画'), fact('次の目標'), fact('制御砲台'), fact('HP'), fact('残弾'), fact('構成')));
  }

  update(sim: SimView, l: Loadout): void {
    const { stage, objective, player } = sim;
    const set = (k: string, v: string): void => this.facts.get(k)!.text(v);
    set('経過時間', formatTime(sim.time));
    set('現在の区画', stage.sectors.find((s) => s.id === player.sectorId)?.name ?? '—');
    set('次の目標', nextGoal(sim)?.label ?? '—');
    set('制御砲台', `${objective.controlsDestroyed} / ${stage.barriers.length}`);
    set('HP', `${Math.ceil(Math.max(0, player.hp))} / ${PLAYER.maxHp}`);
    set('残弾', `${WEAPONS.machinegun.label} ${player.ammo.machinegun}　ミサイル ${player.ammo.missile}`);
    set('構成', `${FCS[l.fcs].label}　${GENERATORS[l.generator].label}　${LEGS[l.legs].label}`);
  }

  focus(): void { this.resume.focus({ preventScroll: true }); }
}
