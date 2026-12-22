import { Live, h } from '../dom';
import { crest, logo, paw } from '../emblem';

const STEPS = 12;

/** 読み込み画面。進捗を足跡の列で示す。 */
export class LoadingScreen {
  readonly el: HTMLElement;
  private readonly label = new Live(h('span', { class: 'loading-label' }, '起動準備'));
  private readonly percent = new Live(h('b', null, '0'));
  private readonly bar: HTMLElement;
  private readonly prints: Live[] = [];

  constructor() {
    const track = h('div', { class: 'loading-track' });
    for (let i = 0; i < STEPS; i++) {
      const p = new Live(h('span', { html: paw() }));
      this.prints.push(p);
      track.append(p.el);
    }
    this.bar = h('div', { class: 'loading-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': '読み込み' }, track,
      h('div', { class: 'loading-foot' }, this.label.el, h('span', { class: 'loading-percent' }, this.percent.el, '%')));
    this.el = h('main', { class: 'screen loading' }, h('div', { class: 'loading-head', html: crest() + logo() }), this.bar);
  }

  set(progress: number, label: string): void {
    const p = Math.min(1, Math.max(0, progress));
    this.label.text(label);
    this.percent.text(String(Math.floor(p * 100)));
    this.bar.setAttribute('aria-valuenow', String(Math.floor(p * 100)));
    this.prints.forEach((x, i) => x.data('on', p * STEPS >= i + 1 ? '1' : p * STEPS > i ? 'now' : ''));
  }
}
