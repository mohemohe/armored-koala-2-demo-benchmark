import type { UserSettings } from '../contract';
import { DEFAULT_SETTINGS } from '../contract';
import { h } from '../dom';
import { saveSettings } from '../settingsStore';

type NumberKey = 'sensitivity' | 'master' | 'bgm' | 'sfx';
interface SliderDef { key: NumberKey; label: string; min: number; max: number; step: number; format(v: number): string }

const percent = (v: number): string => `${Math.round(v * 100)}%`;
const SLIDERS: Record<NumberKey, SliderDef> = {
  sensitivity: { key: 'sensitivity', label: '視点感度', min: 0.2, max: 3, step: 0.05, format: (v) => `×${v.toFixed(2)}` },
  master: { key: 'master', label: '全体音量', min: 0, max: 1, step: 0.01, format: percent },
  bgm: { key: 'bgm', label: '音楽', min: 0, max: 1, step: 0.01, format: percent },
  sfx: { key: 'sfx', label: '効果音', min: 0, max: 1, step: 0.01, format: percent },
};
const QUALITY: [UserSettings['quality'], string][] = [['auto', '自動'], ['low', '低'], ['medium', '中'], ['high', '高'], ['ultra', '最高']];

/** 設定画面。変更は即時に反映・保存する。 */
export class SettingsPanel {
  readonly el: HTMLElement;
  private readonly status = h('p', { class: 'panel-note', role: 'status' }, '変更はすぐに反映され、このブラウザーに保存される');
  private readonly sync: (() => void)[] = [];

  constructor(private readonly settings: UserSettings, private readonly onChange: (s: UserSettings) => void) {
    this.el = h('div', { class: 'settings' },
      h('section', null, h('h3', null, '操作'), this.slider(SLIDERS.sensitivity), this.invert()),
      h('section', null, h('h3', null, '画質'), this.quality()),
      h('section', null, h('h3', null, '音量'), this.slider(SLIDERS.master), this.slider(SLIDERS.bgm), this.slider(SLIDERS.sfx)),
      h('footer', null, this.status, h('button', { class: 'btn', type: 'button', onclick: () => this.restore() }, '既定値に戻す')));
  }

  private commit(): void {
    const saved = saveSettings(this.settings);
    this.status.textContent = saved ? '変更はすぐに反映され、このブラウザーに保存される' : '保存領域を使えないため、設定はこのページを開いている間だけ有効';
    this.onChange({ ...this.settings });
  }

  private restore(): void {
    Object.assign(this.settings, DEFAULT_SETTINGS);
    for (const f of this.sync) f();
    this.commit();
  }

  private slider(d: SliderDef): HTMLElement {
    const out = h('output', null);
    const input = h('input', { type: 'range', min: d.min, max: d.max, step: d.step, 'aria-label': d.label });
    const show = (): void => {
      const v = this.settings[d.key];
      input.value = String(v);
      out.textContent = d.format(v);
      input.style.setProperty('--fill', `${((v - d.min) / (d.max - d.min)) * 100}%`);
    };
    input.addEventListener('input', () => { this.settings[d.key] = Number(input.value); show(); this.commit(); });
    this.sync.push(show);
    show();
    return h('label', { class: 'field' }, h('span', { class: 'field-name' }, d.label), input, out);
  }

  private invert(): HTMLElement {
    const input = h('input', { type: 'checkbox', role: 'switch' });
    const out = h('output', null);
    const show = (): void => { input.checked = this.settings.invertY; out.textContent = this.settings.invertY ? '反転' : '標準'; };
    input.addEventListener('change', () => { this.settings.invertY = input.checked; show(); this.commit(); });
    this.sync.push(show);
    show();
    return h('label', { class: 'field' }, h('span', { class: 'field-name' }, '上下の視点操作を反転'), h('span', { class: 'switch' }, input, h('i', null)), out);
  }

  private quality(): HTMLElement {
    const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': '画質' });
    for (const [id, label] of QUALITY) {
      const input = h('input', { type: 'radio', name: 'quality', value: id });
      const show = (): void => { input.checked = this.settings.quality === id; };
      input.addEventListener('change', () => { this.settings.quality = id; this.commit(); });
      this.sync.push(show);
      show();
      group.append(h('label', null, input, h('span', null, label)));
    }
    return h('div', { class: 'field field-wide' }, group);
  }
}
