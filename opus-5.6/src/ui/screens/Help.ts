import { FCS, LEGS, PLAYER, QB, WEAPONS } from '../../config/params';
import { h, trimNumber } from '../dom';
import { icons } from '../emblem';

const key = (...k: string[]): HTMLElement => h('span', { class: 'keys' }, ...k.map((x) => h('kbd', null, x)));

const en = (v: string, free = false): HTMLElement => h('span', { class: free ? 'cost cost-free' : 'cost' }, v);

/** 単発QBの速度変化。params の実値から描く。 */
function qbChart(): string {
  const W = 336, H = 122, x0 = 34, y0 = 104, tMax = 1.05, vMax = 88;
  const x = (t: number): number => x0 + (t / tMax) * (W - x0 - 6), y = (v: number): number => y0 - (v / vMax) * (y0 - 8);
  const t1 = QB.impulseSeconds, t2 = t1 + QB.settleSeconds, g = PLAYER.glideSpeed;
  const area = `M${x(0)} ${y0}V${y(QB.speed)}H${x(t1)}L${x(t2)} ${y(g)}H${x(tMax)}V${y0}Z`;
  const tick = (t: number, s: string): string => `<path d="M${x(t)} ${y0}v4"/><text x="${x(t)}" y="${y0 + 15}" text-anchor="middle">${s}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="QBの速度変化。${QB.speed}m/sで${t1}秒噴射し、${QB.settleSeconds}秒かけて${g}m/sのグライドへ移る">
<path class="chart-area" d="${area}"/><path class="chart-line" d="M${x(0)} ${y0}V${y(QB.speed)}H${x(t1)}L${x(t2)} ${y(g)}H${x(tMax)}"/>
<g class="chart-axis"><path d="M${x0} 6V${y0}H${W - 4}"/>${tick(0, '0')}${tick(t1, String(t1))}${tick(t2, trimNumber(t2))}<text x="${W - 4}" y="${y0 + 15}" text-anchor="end">秒</text>
<text x="${x0 - 5}" y="${y(QB.speed) + 4}" text-anchor="end">${QB.speed}</text><text x="${x0 - 5}" y="${y(g) + 4}" text-anchor="end">${g}</text></g>
<g class="chart-label"><text x="${x(t1 / 2)}" y="${y(QB.speed) + 17}" text-anchor="middle">噴射</text><text x="${x(0.4)}" y="${y(67)}">慣性で減速</text><text x="${x(t2) + 6}" y="${y(g) - 6}">自動グライド</text></g></svg>`;
}

const MARKS: [string, string, string][] = [
  ['<path class="mk-ink" d="M4 11V4H11M21 4H28V11M28 21V28H21M11 28H4V21"/>', '対象の現在位置', '角括弧。ロック中は太くなる'],
  ['<g class="mk-aim"><circle cx="16" cy="16" r="7"/><path d="M16 3V12M16 20V29M3 16H12M20 16H29"/></g>', '補正照準点', '実際の射出方向。合わせる必要はない'],
  ['<g class="mk-threat"><path d="M7 19L16 10L25 19M7 26L16 17L25 26"/></g>', '射撃予告', '画面外の敵が撃つ方向'],
  ['<path class="mk-hit" d="M4 20A17 17 0 0 1 28 20L23 24A11 11 0 0 0 9 24Z"/>', '被弾方向', '上が正面、下が背後'],
  ['<path class="mk-leaf" d="M16 29Q3 15 16 3Q29 15 16 29Z"/><path class="mk-vein" d="M16 29V10"/>', '次の目標', '葉の標識。距離と上下差も表示'],
  ['<path class="mk-control" d="M16 4L26.5 10V22L16 28L5.5 22V10Z"/><circle class="mk-control-dot" cx="16" cy="16" r="3.4"/>', '制御砲台', '六角の標識。破壊で隔壁が開く'],
];

/** 操作説明。出撃前と一時停止の両方から開く。 */
export function buildHelp(): HTMLElement {
  const row = (k: HTMLElement, name: string, note: string, cost: HTMLElement | null = null): HTMLElement =>
    h('div', { class: 'key-row' }, k, h('div', null, h('b', null, name), h('span', null, note)), cost);
  const beam = WEAPONS.beam, missile = WEAPONS.missile, mg = WEAPONS.machinegun;
  const lead = (s: string): HTMLElement => h('p', { class: 'help-lead' }, s);
  const list = (...items: string[]): HTMLElement => h('ul', null, ...items.map((i) => h('li', { html: i })));

  return h('div', { class: 'help' },
    h('section', { class: 'help-keys' }, h('h3', null, '操作'),
      row(key('W', 'A', 'S', 'D'), '移動', `歩行 ${PLAYER.walkSpeed} m/s`, en('0 EN', true)),
      row(h('span', { class: 'keys mouse', html: icons.mouse }), '視点・照準', '機体は視点の向きに追従する'),
      row(key('左クリック'), '射撃', '押している間、連射する'),
      row(key('Space'), 'ジャンプ', '接地中に短く押す', en('0 EN', true)),
      row(key('Space 長押し'), '飛行', `${PLAYER.flyHoldSeconds.toFixed(1)}秒以上の長押しで上昇`, en(`${PLAYER.flyEnPerSecond} EN/秒`)),
      row(key('Q'), 'クイックブースト（QB）', `単発。${QB.cooldownSeconds.toFixed(0)}秒間隔`, en(`${QB.enCost} EN`)),
      row(key('Shift'), 'グライド 入／切', '一度押すだけで続く', en('0 EN', true)),
      row(key('左Ctrl'), 'ブレーキ', 'グライドを解除して停止'),
      row(key('1', '2', '3'), '武器切り替え', `${mg.label}／${beam.label}／ミサイル`),
      row(key('Esc'), '一時停止', 'マウスの捕捉も解除'),
      h('p', { class: 'caution' }, 'Ctrl＋W はブラウザーのタブを閉じる操作でもある。ブレーキ中は W を離すこと')),

    h('section', null, h('h3', null, '機動と EN'),
      h('figure', { html: `${qbChart()}<figcaption>QB 1回の水平速度（2脚、m/s）。4脚は ×${LEGS.quadruped.speed}</figcaption>` }),
      list(
        `<b>QBは単発・${QB.enCost} EN</b>。押し続けても1回だけで、再使用は${QB.cooldownSeconds.toFixed(0)}秒後`,
        '<b>QBの後は自動でグライド</b>に移り、キーを離しても進み続ける',
        '<b>グライドは 0 EN</b>。ENが空でも使える',
        '<b>止まるには左Ctrl</b>、または <b>Shift でグライドを解除</b>する',
        `<b>EN回復は接地中</b>、最後の消費から${PLAYER.regenDelaySeconds}秒後に始まる。グライド中も回復する。空中では回復しない`,
        `飛行は ${PLAYER.flyEnPerSecond} EN/秒、ビームは ${beam.enCost} EN/発。QBと同じENを使う`)),

    h('section', null, h('h3', null, 'FCSと射撃'),
      lead('対象をFCS領域に保てば、偏差と重力を自動補正する。中央照準を補正マーカーへ手動で合わせる必要はない。'),
      list(
        `中央の円に対象を入れ続けるとロックが進む（標準 ${FCS.medium.lockSeconds} 秒）。遮蔽や円外でやり直し`,
        `<b>${missile.label}はロック必須</b>（${missile.ammo}発）。他の2つは未ロックでも撃てるが補正はない`),
      h('div', { class: 'marks' }, ...MARKS.map(([shape, name, note]) =>
        h('div', { class: 'mark' }, h('span', { html: `<svg viewBox="0 0 32 32" aria-hidden="true">${shape}</svg>` }), h('div', null, h('b', null, name), h('span', null, note))))),
      h('h3', null, '任務'),
      h('ol', { class: 'steps' }, h('li', null, h('b', null, '制御砲台6基'), '破壊'), h('li', null, h('b', null, '隔壁'), '1基ごとに開放'), h('li', null, h('b', null, '最終ゲート'), '6基で開放'), h('li', null, h('b', null, '脱出'), '領域へ進入')),
      h('p', { class: 'help-small' }, `HP ${PLAYER.maxHp}。回復や補給はない。HPが0になるか、施設の外へ落ちると失敗`)));
}
