import {
  FCS, GENERATORS, LEGS, PLAYER, QB, VERSION, effectiveStats,
} from '../../config/params';
import type { FcsId, GeneratorId, LegsId, Loadout } from '../../core/types';
import type { GarageView } from '../../render/context';
import { Live, h, trimNumber } from '../dom';
import { crest, logo } from '../emblem';

export interface GarageHandlers {
  onLoadoutChange(l: Loadout): void;
  onView(v: GarageView): void;
  onSortie(): void;
  onHelp(): void;
  onSettings(): void;
}

type Slot = keyof Loadout;
interface PartOption { id: string; label: string; spec: string; pros: string; cons: string }
interface SlotDef { slot: Slot; no: string; title: string; titleEn: string; options: PartOption[] }

const keys = <K extends string>(o: Record<K, unknown>): K[] => Object.keys(o) as K[];

const SLOTS: SlotDef[] = [
  {
    slot: 'fcs', no: '01', title: '射撃管制', titleEn: 'FCS',
    options: keys<FcsId>(FCS).map((id) => ({ id, ...FCS[id], spec: `半径 ${FCS[id].radius.toFixed(2)}D　${FCS[id].lockSeconds.toFixed(2)}秒` })),
  },
  {
    slot: 'generator', no: '02', title: '動力', titleEn: 'GENERATOR',
    options: keys<GeneratorId>(GENERATORS).map((id) => ({ id, ...GENERATORS[id], spec: `${GENERATORS[id].maxEn} EN　+${GENERATORS[id].regen}/秒` })),
  },
  {
    slot: 'legs', no: '03', title: '脚部', titleEn: 'LEGS',
    options: keys<LegsId>(LEGS).map((id) => ({ id, ...LEGS[id], spec: `速度 ×${LEGS[id].speed.toFixed(2)}　回復 ×${LEGS[id].regen.toFixed(2)}` })),
  },
];

const VIEWS: [GarageView, string][] = [['overview', '全体'], ['head', '頭部'], ['legs', '脚部'], ['weapon', '武器'], ['back', '背面']];

/** 実効値の一覧。better は値が大きい方がよいか小さい方がよいか。 */
interface StatDef { label: string; unit: string; digits: number; better: 1 | -1; value(l: Loadout): number; note?(l: Loadout): string }
const STATS: StatDef[] = [
  { label: '最大EN', unit: 'EN', digits: 0, better: 1, value: (l) => effectiveStats(l).maxEn, note: (l) => `QB×${Math.floor(effectiveStats(l).maxEn / QB.enCost)}` },
  { label: 'EN回復率', unit: '/秒', digits: 2, better: 1, value: (l) => effectiveStats(l).regenPerSecond },
  { label: 'ロック所要時間', unit: '秒', digits: 2, better: -1, value: (l) => effectiveStats(l).lockSeconds },
  { label: 'ロック円の半径', unit: 'D', digits: 2, better: 1, value: (l) => effectiveStats(l).lockRadius },
  { label: '歩行', unit: 'm/s', digits: 1, better: 1, value: (l) => PLAYER.walkSpeed * effectiveStats(l).horizontalSpeedMultiplier },
  { label: 'グライド', unit: 'm/s', digits: 1, better: 1, value: (l) => PLAYER.glideSpeed * effectiveStats(l).horizontalSpeedMultiplier },
  { label: '空中移動', unit: 'm/s', digits: 1, better: 1, value: (l) => PLAYER.airSpeed * effectiveStats(l).horizontalSpeedMultiplier },
  { label: 'QB初速', unit: 'm/s', digits: 1, better: 1, value: (l) => QB.speed * effectiveStats(l).horizontalSpeedMultiplier },
];

const ALL_LOADOUTS: Loadout[] = keys<FcsId>(FCS).flatMap((fcs) => keys<GeneratorId>(GENERATORS).flatMap((generator) => keys<LegsId>(LEGS).map((legs) => ({ fcs, generator, legs }))));
/** 18構成中の最大値。目盛の上限に使う */
const STAT_MAX = STATS.map((s) => Math.max(...ALL_LOADOUTS.map((l) => s.value(l))));

interface StatRow { root: Live; value: Live; delta: Live; note: Live | null; bar: Live; ghost: Live }

/** タイトルを兼ねた格納庫。機体が見える中央〜右は空けておく。 */
export class Garage {
  readonly el: HTMLElement;
  private readonly inputs = new Map<string, HTMLInputElement>();
  private readonly slotNames = new Map<Slot, Live>();
  private readonly rows: StatRow[] = [];
  private readonly compare = new Live(h('span', { class: 'stats-compare' }));
  private readonly sortie: HTMLButtonElement;
  private loadout: Loadout;
  private previous: Loadout | null = null;

  constructor(initial: Loadout, private readonly on: GarageHandlers) {
    this.loadout = { ...initial };
    this.sortie = h('button', { class: 'sortie', type: 'button', 'data-sound': 'confirm', onclick: () => on.onSortie() },
      h('span', { class: 'sortie-main' }, '出撃'), h('span', { class: 'sortie-sub' }, 'SORTIE'));
    this.el = h('main', { class: 'screen garage' },
      h('div', { class: 'bay' },
        h('header', { class: 'bay-head', html: crest() + logo() }),
        h('div', { class: 'slots' }, ...SLOTS.map((s) => this.buildSlot(s)))),
      h('div', { class: 'garage-top' },
        h('p', { class: 'brief' }, h('b', null, '任務'), '制御砲台6基を破壊し、最終搬出ゲートから廃工場を脱出する'),
        h('div', { class: 'garage-menu' },
          h('button', { class: 'btn', type: 'button', onclick: () => on.onHelp() }, '操作説明'),
          h('button', { class: 'btn', type: 'button', onclick: () => on.onSettings() }, '設定'))),
      this.buildViews(),
      h('div', { class: 'garage-foot' }, this.buildStats(), h('div', { class: 'sortie-box' }, this.sortie, h('p', { class: 'caution' }, '出撃後は構成を変更できない'))),
      h('span', { class: 'version' }, VERSION));
    this.refresh(null);
  }

  /** 構成を外部の値に合わせる */
  setLoadout(l: Loadout): void {
    this.loadout = { ...l };
    this.previous = null;
    for (const s of SLOTS) this.inputs.get(`${s.slot}/${l[s.slot]}`)!.checked = true;
    this.refresh(null);
  }
  focus(): void { this.sortie.focus({ preventScroll: true }); }

  private buildSlot(def: SlotDef): HTMLElement {
    const current = new Live(h('span', { class: 'slot-current' }));
    this.slotNames.set(def.slot, current);
    return h('fieldset', { class: 'slot' },
      h('legend', null, h('span', { class: 'slot-no' }, def.no), h('b', null, def.title), h('span', { class: 'slot-en' }, def.titleEn), current.el),
      ...def.options.map((o) => {
        const input = h('input', { type: 'radio', name: `slot-${def.slot}`, value: o.id, checked: this.loadout[def.slot] === o.id });
        this.inputs.set(`${def.slot}/${o.id}`, input);
        const candidate = (): Loadout => ({ ...this.loadout, [def.slot]: o.id }) as Loadout;
        input.addEventListener('change', () => this.select(candidate()));
        return h('label', { class: 'part', onpointerenter: () => this.refresh(candidate()), onpointerleave: () => this.refresh(null) },
          input, h('span', { class: 'part-mark' }),
          h('span', { class: 'part-body' },
            h('span', { class: 'part-head' }, h('b', null, o.label), h('span', { class: 'part-tag' }, '装着中'), h('span', { class: 'part-spec' }, o.spec)),
            h('span', { class: 'part-pro' }, o.pros), h('span', { class: 'part-con' }, o.cons)));
      }));
  }

  private buildViews(): HTMLElement {
    const box = h('div', { class: 'views', role: 'group', 'aria-label': '視点' }, h('span', { class: 'cap' }, '視点'));
    const buttons = VIEWS.map(([id, label], i) => {
      const b = h('button', { type: 'button', 'aria-pressed': i === 0 ? 'true' : 'false' }, label);
      b.addEventListener('click', () => {
        for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
        this.on.onView(id);
      });
      return b;
    });
    box.append(...buttons);
    return box;
  }

  private buildStats(): HTMLElement {
    const grid = h('dl', { class: 'stats-grid' });
    for (const s of STATS) {
      const value = new Live(h('b', null)), delta = new Live(h('span', { class: 'stat-delta' }));
      const note = s.note ? new Live(h('span', { class: 'stat-note' })) : null;
      const bar = new Live(h('i', { class: 'stat-bar' })), ghost = new Live(h('i', { class: 'stat-ghost' }));
      const root = new Live(h('div', { class: 'stat' }, h('dt', null, s.label),
        h('dd', null, value.el, h('span', { class: 'unit' }, s.unit), delta.el), h('div', { class: 'stat-track' }, ghost.el, bar.el), note && note.el));
      this.rows.push({ root, value, delta, note, bar, ghost });
      grid.append(root.el);
    }
    return h('section', { class: 'stats' }, h('header', null, h('b', null, '実効性能'), h('span', { class: 'stats-sub' }, '脚部補正 適用後　D＝画面の短辺'), this.compare.el), grid);
  }

  private select(next: Loadout): void {
    this.previous = this.loadout;
    this.loadout = next;
    this.refresh(null);
    this.on.onLoadoutChange({ ...next });
  }

  /** candidate があれば現在の構成との差、なければ直前の構成からの差を示す */
  private refresh(candidate: Loadout | null): void {
    const { loadout, previous } = this;
    const changed = candidate !== null && SLOTS.some((s) => candidate[s.slot] !== loadout[s.slot]);
    const shown = changed ? candidate : loadout, base = changed ? loadout : previous;
    for (const s of SLOTS) {
      const o = s.options.find((x) => x.id === loadout[s.slot])!;
      this.slotNames.get(s.slot)!.text(o.label);
    }
    this.compare.data('mode', changed ? 'preview' : base ? 'changed' : '');
    this.compare.text(changed ? '試算：現在の構成との差' : base ? '変更前との差' : '');
    STATS.forEach((s, i) => {
      const row = this.rows[i], v = s.value(shown), d = base ? v - s.value(base) : 0, same = Math.abs(d) < 1e-9;
      row.value.text(v.toFixed(s.digits));
      row.note?.text(s.note!(shown));
      row.bar.scaleX(v / STAT_MAX[i]);
      row.ghost.scaleX(base ? s.value(base) / STAT_MAX[i] : 0);
      row.root.data('delta', same ? '' : d * s.better > 0 ? 'better' : 'worse');
      row.delta.text(same ? '' : `${d > 0 ? '+' : '−'}${trimNumber(Math.abs(d), s.digits)} ${d * s.better > 0 ? '向上' : '低下'}`);
    });
  }
}
