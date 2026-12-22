/** UI 共通の DOM 補助。 */

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

/** 要素を生成する。on で始まる属性はイベント、html は信頼済みの自作マークアップ。 */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** 値が変わったときだけ書き換える要素の薄い包み。毎フレーム呼んでよい。 */
export class Live<T extends HTMLElement = HTMLElement> {
  private textValue: string | null = null;
  private readonly values = new Map<string, string>();
  constructor(readonly el: T) {}

  text(v: string): void {
    if (v === this.textValue) return;
    this.textValue = v;
    this.el.textContent = v;
  }
  /** data-<name> 属性。空文字は属性を外す */
  data(name: string, v: string): void {
    if (this.values.get(name) === v) return;
    this.values.set(name, v);
    if (v === '') delete this.el.dataset[name];
    else this.el.dataset[name] = v;
  }
  css(name: string, v: string): void {
    if (this.values.get(name) === v) return;
    this.values.set(name, v);
    this.el.style.setProperty(name, v);
  }
  /** 横方向の伸縮。1/400 刻みに丸めて無駄な再合成を避ける */
  scaleX(v: number): void {
    this.css('transform', `scaleX(${Math.round(Math.min(1, Math.max(0, v)) * 400) / 400})`);
  }
}

/** 桁ごとに幅を固定した数値表示（等幅数字を持たない書体で桁が揺れないようにする）。 */
export class Digits {
  readonly el: HTMLElement;
  private readonly cells: Live[] = [];
  constructor(length: number, className = '') {
    this.el = h('span', { class: `digits ${className}` });
    this.grow(length);
  }
  private grow(length: number): void {
    while (this.cells.length < length) {
      const c = new Live(h('span', null));
      this.cells.push(c);
      this.el.append(c.el);
    }
  }
  /** 右詰めで表示する。用意した桁数を超えたら桁を足す */
  set(v: string): void {
    this.grow(v.length);
    const pad = this.cells.length - v.length;
    for (let i = 0; i < this.cells.length; i++) {
      const ch = i < pad ? '' : v[i - pad];
      this.cells[i].text(ch);
      this.cells[i].data('p', ch === '.' || ch === ':' ? '1' : '');
    }
  }
}

export const formatTime = (s: number): string => {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};
/** 小数点以下の不要な 0 を落とす */
export const trimNumber = (v: number, digits = 2): string => String(Number(v.toFixed(digits)));
