import { PLAYER } from '../../config/params';
import type { StageDef } from '../../core/types';
import type { MissionResult } from '../contract';
import { formatTime, h } from '../dom';
import { crest } from '../emblem';
import { evaluate } from '../rank';

const HEAD: Record<MissionResult['reason'], { title: string; en: string; text: string }> = {
  escaped: { title: '脱出成功', en: 'MISSION COMPLETE', text: '最終搬出ゲートを通過し、廃工場から脱出した。' },
  destroyed: { title: '作戦失敗', en: 'MISSION FAILED', text: '機体の装甲が尽き、行動不能になった。' },
  fell: { title: '作戦失敗', en: 'MISSION FAILED', text: '施設の外へ落下し、復帰できなくなった。' },
};

/** クリア・失敗の結果票。 */
export class ResultScreen {
  readonly el = h('main', { class: 'screen result' });
  private primary: HTMLButtonElement | null = null;

  constructor(private readonly stage: StageDef, private readonly on: { onRestart(): void; onGarage(): void }) {}

  show(r: MissionResult): void {
    const { stage } = this, head = HEAD[r.reason], total = stage.enemies.length;
    const report = evaluate(r, total);
    const cleared = r.outcome === 'cleared';
    const rows: [string, string, string][] = [
      ['作戦時間', formatTime(r.elapsedSeconds), ''],
      ['残存HP', String(Math.ceil(Math.max(0, r.hp))), `/ ${PLAYER.maxHp}`],
      ['敵撃破', String(r.enemiesDestroyed), `/ ${total} 体`],
      ['制御砲台', String(r.controlsDestroyed), `/ ${stage.barriers.length} 基`],
      ['発射数', String(r.shotsFired), '発'],
      ['命中数', String(r.shotsHit), r.shotsFired > 0 ? `発（${((r.shotsHit / r.shotsFired) * 100).toFixed(1)}%）` : '発'],
      ['被ダメージ', String(Math.round(r.damageTaken)), 'HP'],
      ['QB使用', String(r.qbCount), '回'],
      ['移動距離', Math.round(r.distanceMeters).toLocaleString('ja-JP'), 'm'],
      ['到達区画', String(r.sectorsVisited), `/ ${stage.sectors.length}`],
    ];
    this.primary = h('button', { class: 'btn btn-main', type: 'button', 'data-sound': 'confirm', onclick: () => this.on.onRestart() }, '同じ構成で再出撃');
    this.el.dataset.outcome = r.outcome;
    this.el.replaceChildren(h('div', { class: 'sheet' },
      h('header', null, h('span', { class: 'sheet-crest', html: crest() }), h('div', null, h('h1', null, head.title), h('span', { class: 'sheet-en' }, head.en), h('p', null, head.text)),
        h('div', { class: 'stamp', 'data-rank': report.rank ?? '-' }, h('span', null, '評価'), h('b', null, report.rank ?? '—'), h('span', null, report.rank ? `${report.total} 点` : '任務未達'))),
      h('dl', { class: 'record' }, ...rows.map(([name, value, unit]) => h('div', null, h('dt', null, name), h('dd', null, h('b', null, value), h('span', null, unit))))),
      cleared
        ? h('div', { class: 'breakdown' }, h('h2', null, '評価の内訳'), ...report.items.map((i) => h('div', null,
          h('span', { class: 'bd-name' }, i.label), h('span', { class: 'gauge gauge-thin' }, h('i', { class: 'gauge-fill', style: `transform:scaleX(${i.points / i.max})` })),
          h('b', null, `${i.points}`), h('span', { class: 'bd-max' }, `/ ${i.max}`), h('span', { class: 'bd-basis' }, i.basis))))
        : h('p', { class: 'result-hint' }, '評価は脱出に成功したときに付く。区画の遮蔽物を使い、射撃予告の方向を確かめてから動くと被弾を減らせる。'),
      h('footer', null, this.primary, h('button', { class: 'btn', type: 'button', onclick: () => this.on.onGarage() }, '格納庫へ戻る'))));
  }

  focus(): void { this.primary?.focus({ preventScroll: true }); }
}
