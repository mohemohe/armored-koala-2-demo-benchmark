import { PLAYER, QB, WEAPONS, WEAPON_ORDER, effectiveStats, type EffectiveStats } from '../../config/params';
import { DEG, angleDelta, clamp, yawOf } from '../../core/math';
import type { FrameInfo, HorizontalMode, SimEvent, SimView, StageDef, VerticalMode, Weapon } from '../../core/types';
import { Digits, Live, formatTime, h, trimNumber } from '../dom';
import { icons } from '../emblem';
import { nextGoal, waypoint } from '../objective';
import { Overlay } from './Overlay';

const HORIZONTAL: [HorizontalMode, string][] = [['walk', '通常'], ['glide', 'グライド'], ['quickboost', 'QB噴射']];
const VERTICAL: [VerticalMode, string][] = [['grounded', '接地'], ['rising', '上昇'], ['flying', '飛行'], ['falling', '落下']];

const LOW_HP = 0.3;
const DENY_SECONDS = 1.2, NOTICE_SECONDS = 4.5, BANNER_SECONDS = 3;
/** 同じ区画へ戻ったときに区画名の演出を繰り返さない時間 */
const BANNER_REPEAT_SECONDS = 45;

interface Notice { el: HTMLElement; until: number }
interface WeaponRow { root: Live; ammo: Live; note: Live; wait: Live }

/** 遅れて追従するゲージ（減少分を残像として見せる）。 */
class TrailGauge {
  readonly fill = new Live(h('i', { class: 'gauge-fill' }));
  readonly trail = new Live(h('i', { class: 'gauge-trail' }));
  private last = 1;
  private shown = 1;
  private hold = 0;
  constructor(private readonly delay: number, private readonly rate: number) {}
  reset(): void { this.last = this.shown = 1; this.hold = 0; }
  set(ratio: number, dt: number): void {
    // 減少が続く間は残像を保持し、止まってから縮める
    if (ratio < this.last) this.hold = this.delay;
    this.last = ratio;
    if (ratio >= this.shown) this.shown = ratio;
    else if (this.hold > 0) this.hold -= dt;
    else this.shown = Math.max(ratio, this.shown - this.rate * dt);
    this.fill.scaleX(ratio);
    this.trail.scaleX(this.shown);
  }
}

/** 出撃中の計器盤。表示値は全て SimView と params.ts の実値から求める。 */
export class Hud {
  readonly el: HTMLElement;
  private readonly overlay = new Overlay();
  private readonly root: Live;
  private time = 0;
  private lastSimTime = 0;
  private width = 0;
  private height = 0;
  private stats: EffectiveStats | null = null;
  private statsKey = '';

  // 区画
  private readonly sectorName = new Live(h('b', { class: 'sector-name' }));
  private readonly sectorEn = new Live(h('span', { class: 'sector-en' }));
  private readonly sectorIndex = new Digits(2);
  private readonly clock = new Digits(5, 'clock');
  private sectorId: string | null = null;
  private readonly banner: Live;
  private readonly bannerNo = new Live(h('span', { class: 'banner-no' }));
  private readonly bannerName = new Live(h('b', null));
  private readonly bannerEn = new Live(h('span', { class: 'banner-en' }));
  private bannerUntil = 0;
  private readonly bannerShown = new Map<string, number>();

  // 目標
  private readonly objective: Live;
  private readonly controlCells: Live[] = [];
  private readonly controlCount = new Live(h('b', { class: 'control-count' }));
  private readonly guideTitle = new Live(h('span', { class: 'guide-title' }));
  private readonly guideGoal = new Live(h('b', { class: 'guide-goal' }));
  private readonly guideLabel = new Live(h('b', { class: 'guide-label' }));
  private readonly guideArrow = new Live(h('span', { class: 'guide-arrow', html: icons.arrow }));
  private readonly guideDistance = new Live(h('span', { class: 'guide-distance' }));
  private readonly guideLevel = new Live(h('span', { class: 'guide-level' }));
  private readonly noticeList = h('div', { class: 'hud-notices', role: 'status' });
  private readonly notices: Notice[] = [];

  // 武器
  private readonly weaponPanel: Live;
  private readonly weaponName = new Live(h('b', { class: 'weapon-name' }));
  private readonly weaponEn = new Live(h('span', { class: 'weapon-en' }));
  private readonly ammo = new Digits(3, 'ammo-now');
  private readonly ammoMax = new Live(h('span', { class: 'ammo-max' }));
  private readonly ammoNote = new Live(h('span', { class: 'ammo-note' }));
  private readonly wait = new Live(h('i', { class: 'gauge-fill' }));
  private readonly waitText = new Live(h('span', { class: 'wait-text' }));
  private readonly weaponRows = new Map<Weapon, WeaponRow>();

  // 機動と EN
  private readonly speed = new Digits(4, 'speed-now');
  private readonly speedBar = new Live(h('i', { class: 'gauge-fill' }));
  private readonly lampsH = new Map<HorizontalMode, Live>();
  private readonly lampsV = new Map<VerticalMode, Live>();
  private readonly brake = new Live(h('span', { class: 'lamp lamp-brake' }, '制動'));
  private readonly qb: Live;
  private readonly qbText = new Live(h('b', { class: 'qb-text' }));
  private readonly qbWait = new Live(h('i', { class: 'gauge-fill' }));
  private readonly energy: Live;
  private readonly en = new Digits(3, 'en-now');
  private readonly enMax = new Live(h('span', { class: 'en-max' }));
  private readonly enGauge = new TrailGauge(0.35, 0.7);
  private readonly enTicks = h('div', { class: 'en-ticks' });
  private readonly enStatus = new Live(h('b', { class: 'en-status' }));
  private readonly enDrain = new Live(h('span', { class: 'en-drain' }));
  private beamAt = -1;
  private qbAt = -1;

  // HP・拒否表示
  private readonly hpPanel: Live;
  private readonly hp = new Digits(4, 'hp-now');
  private readonly hpGauge = new TrailGauge(0.6, 0.35);
  private readonly hpStatus = new Live(h('span', { class: 'hp-status' }));
  private readonly deny: Live;
  private readonly denyText = new Live(h('b', null));
  private readonly denySub = new Live(h('span', null));
  private denyUntil = 0;

  constructor(private readonly stage: StageDef) {
    this.banner = new Live(h('div', { class: 'hud-banner' }, this.bannerNo.el, h('div', null, this.bannerName.el, this.bannerEn.el)));
    this.objective = new Live(this.buildObjective());
    this.weaponPanel = new Live(this.buildWeapon());
    this.qb = new Live(h('div', { class: 'qb' }, h('kbd', null, 'Q'), h('div', { class: 'qb-body' },
      h('span', { class: 'cap' }, `クイックブースト ${QB.enCost} EN`), this.qbText.el, h('div', { class: 'gauge gauge-thin' }, this.qbWait.el))));
    this.energy = new Live(this.buildEnergy());
    this.hpPanel = new Live(h('section', { class: 'hud-hp' },
      h('div', { class: 'hp-head' }, h('span', { class: 'hp-icon', html: icons.koala }), h('span', { class: 'cap' }, '装甲 HP'), this.hp.el, h('span', { class: 'hp-max' }, `/ ${PLAYER.maxHp}`), this.hpStatus.el),
      h('div', { class: 'gauge gauge-hp' }, this.hpGauge.trail.el, this.hpGauge.fill.el, h('div', { class: 'gauge-scale' }))));
    this.deny = new Live(h('div', { class: 'hud-deny', role: 'alert' }, this.denyText.el, this.denySub.el));
    this.el = h('div', { class: 'hud' },
      this.overlay.canvas,
      h('div', { class: 'hud-lowhp', html: '<i></i><i></i><i></i><i></i>' }),
      h('section', { class: 'hud-sector' },
        h('div', { class: 'sector-no' }, this.sectorIndex.el, h('span', null, `/${String(stage.sectors.length).padStart(2, '0')}`)),
        h('div', { class: 'sector-body' }, this.sectorName.el, this.sectorEn.el),
        h('div', { class: 'sector-clock' }, h('span', { class: 'cap' }, '経過'), this.clock.el)),
      this.objective.el, this.noticeList, this.banner.el, this.weaponPanel.el, this.energy.el, this.hpPanel.el, this.deny.el);
    this.root = new Live(this.el);
  }

  private buildObjective(): HTMLElement {
    const cells = h('div', { class: 'control-cells' });
    this.stage.barriers.forEach((_, i) => {
      const cell = new Live(h('span', { class: 'control-cell' }, String(i + 1)));
      this.controlCells.push(cell);
      cells.append(cell.el);
    });
    return h('section', { class: 'hud-objective' },
      h('div', { class: 'control-row' }, h('span', { class: 'cap' }, '制御砲台'), cells, this.controlCount.el),
      h('div', { class: 'guide-row' }, this.guideArrow.el, h('div', { class: 'guide-body' }, h('div', { class: 'guide-head' }, this.guideTitle.el, this.guideGoal.el), this.guideLabel.el),
        h('div', { class: 'guide-range' }, this.guideDistance.el, this.guideLevel.el)));
  }

  private buildWeapon(): HTMLElement {
    const list = h('ol', { class: 'weapon-list' });
    WEAPON_ORDER.forEach((w, i) => {
      const ammo = new Live(h('span', { class: 'row-ammo' })), note = new Live(h('span', { class: 'row-note' })), wait = new Live(h('i', { class: 'row-wait' }));
      const root = new Live(h('li', null, h('kbd', null, String(i + 1)), h('span', { class: 'row-icon', html: icons[w] }), h('span', { class: 'row-name' }, WEAPONS[w].label), note.el, ammo.el, wait.el));
      this.weaponRows.set(w, { root, ammo, note, wait });
      list.append(root.el);
    });
    return h('section', { class: 'hud-weapon' },
      h('header', null, this.weaponName.el, this.weaponEn.el),
      h('div', { class: 'ammo' }, h('span', { class: 'cap' }, '残弾'), h('span', { class: 'ammo-inf', html: icons.infinity }), this.ammo.el, this.ammoMax.el, this.ammoNote.el),
      h('div', { class: 'wait' }, h('div', { class: 'gauge gauge-thin' }, this.wait.el), this.waitText.el),
      list);
  }

  private buildEnergy(): HTMLElement {
    const lampsH = h('div', { class: 'lamps lamps-h' }), lampsV = h('div', { class: 'lamps lamps-v' });
    for (const [mode, label] of HORIZONTAL) { const l = new Live(h('span', { class: 'lamp' }, label)); this.lampsH.set(mode, l); lampsH.append(l.el); }
    for (const [mode, label] of VERTICAL) { const l = new Live(h('span', { class: 'lamp' }, label)); this.lampsV.set(mode, l); lampsV.append(l.el); }
    lampsV.append(this.brake.el);
    return h('section', { class: 'hud-energy' },
      h('div', { class: 'motion' },
        h('div', { class: 'speed' }, h('span', { class: 'cap' }, '水平速度'), h('div', null, this.speed.el, h('span', { class: 'unit' }, 'm/s')), h('div', { class: 'gauge gauge-thin' }, this.speedBar.el)),
        this.qb.el),
      lampsH, lampsV,
      h('div', { class: 'en' },
        h('div', { class: 'en-head' }, h('span', { class: 'cap' }, 'EN'), this.en.el, this.enMax.el, h('div', { class: 'en-state' }, this.enStatus.el, this.enDrain.el)),
        h('div', { class: 'gauge gauge-en' }, this.enGauge.trail.el, this.enGauge.fill.el, this.enTicks)));
  }

  /** 出撃ごとの表示状態を消す */
  reset(): void {
    this.overlay.reset();
    this.sectorId = null;
    this.bannerShown.clear();
    this.banner.data('on', '');
    this.bannerUntil = 0;
    this.clearDeny();
    this.beamAt = this.qbAt = -1;
    this.enGauge.reset(); this.hpGauge.reset();
    this.notices.length = 0;
    this.noticeList.replaceChildren();
  }

  update(sim: SimView, frame: FrameInfo, events: readonly SimEvent[], viewport: { width: number; height: number }): void {
    if (viewport.width !== this.width || viewport.height !== this.height) {
      this.width = viewport.width; this.height = viewport.height;
      this.overlay.resize(this.width, this.height, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
    }
    if (sim.time < this.lastSimTime) this.reset();
    this.lastSimTime = sim.time;
    this.time += frame.dt;
    this.refreshStats(sim);
    for (const e of events) this.onEvent(e, sim);

    this.updateSector(sim);
    this.updateObjective(sim, frame);
    this.updateWeapon(sim);
    this.updateMotion(sim);
    this.updateEnergy(sim, frame.dt);
    this.updateHp(sim, frame.dt);
    this.updateTransient();
    this.overlay.draw(sim, frame, this.time);
  }

  private refreshStats(sim: SimView): void {
    const { fcs, generator, legs } = sim.loadout, key = `${fcs}/${generator}/${legs}`;
    if (key === this.statsKey && this.stats) return;
    this.statsKey = key;
    this.stats = effectiveStats(sim.loadout);
    // QB 1回分ごとの区切り
    this.enTicks.replaceChildren();
    for (let en = QB.enCost, n = 1; en <= this.stats.maxEn; en += QB.enCost, n++) {
      this.enTicks.append(h('i', { style: `left:${(en / this.stats.maxEn) * 100}%` }, h('span', null, `QB×${n}`)));
    }
  }

  private onEvent(e: SimEvent, sim: SimView): void {
    this.overlay.onEvent(e, this.time);
    switch (e.type) {
      case 'deny': this.showDeny(e.reason, sim); break;
      case 'beam': this.beamAt = this.time; this.clearDeny(); break;
      case 'qb': this.qbAt = this.time; this.clearDeny(); break;
      case 'shot': case 'weaponSwitch': this.clearDeny(); break;
      case 'barrierOpen': this.notify(`${e.name} 開放`, `制御砲台 ${sim.objective.controlsDestroyed} / ${this.stage.barriers.length} 破壊`, 'open'); break;
      case 'gateOpen': this.notify(`${sim.finalGate.name} 開放`, '脱出可能', 'gate'); break;
    }
  }

  private showDeny(reason: Extract<SimEvent, { type: 'deny' }>['reason'], sim: SimView): void {
    const en = Math.floor(sim.player.en);
    const [title, sub] = ({
      no_lock: ['ミサイル発射不可', 'ロック完了が必要'],
      no_en: ['EN不足', `ビームは 1発 ${WEAPONS.beam.enCost} EN　現在 ${en}`],
      no_ammo: ['弾切れ', `${WEAPONS[sim.player.weapon].label}　残弾 0`],
      qb_cooldown: ['QB 再使用待ち', `あと ${this.qbCooldown(sim).toFixed(1)} 秒`],
      qb_en: ['EN不足', `QBは ${QB.enCost} EN　現在 ${en}`],
    } as const)[reason];
    this.denyText.text(title);
    this.denySub.text(sub);
    this.deny.data('on', '1');
    this.denyUntil = this.time + DENY_SECONDS;
  }

  /** 拒否の理由が解消した操作が成立したら、古い警告を残さない */
  private clearDeny(): void {
    this.deny.data('on', '');
    this.denyUntil = 0;
  }

  private notify(title: string, sub: string, kind: 'open' | 'gate'): void {
    const el = h('div', { class: 'notice', 'data-kind': kind }, h('b', null, title), h('span', null, sub));
    this.noticeList.append(el);
    this.notices.push({ el, until: this.time + NOTICE_SECONDS + (kind === 'gate' ? 3 : 0) });
    while (this.notices.length > 2) this.notices.shift()!.el.remove();
  }

  private updateTransient(): void {
    if (this.denyUntil > 0 && this.time > this.denyUntil) this.clearDeny();
    if (this.bannerUntil > 0 && this.time > this.bannerUntil) { this.banner.data('on', ''); this.bannerUntil = 0; }
    while (this.notices.length && this.time > this.notices[0].until) this.notices.shift()!.el.remove();
  }

  private updateSector(sim: SimView): void {
    this.clock.set(formatTime(sim.time));
    const id = sim.player.sectorId;
    if (id === null || id === this.sectorId) return;
    this.sectorId = id;
    const i = this.stage.sectors.findIndex((s) => s.id === id), sector = this.stage.sectors[i];
    if (!sector) return;
    const no = String(i + 1).padStart(2, '0');
    this.sectorIndex.set(no);
    this.sectorName.text(sector.name);
    this.sectorEn.text(sector.nameEn);
    const last = this.bannerShown.get(id);
    if (last !== undefined && this.time - last < BANNER_REPEAT_SECONDS) return;
    this.bannerShown.set(id, this.time);
    this.bannerNo.text(no);
    this.bannerName.text(sector.name);
    this.bannerEn.text(sector.nameEn);
    this.banner.data('on', '1');
    this.bannerUntil = this.time + BANNER_SECONDS;
  }

  private updateObjective(sim: SimView, frame: FrameInfo): void {
    const { objective, player } = sim, total = this.stage.barriers.length;
    this.stage.barriers.forEach((b, i) => {
      const enemy = sim.enemies.find((e) => e.id === b.controlId), state = sim.barriers.find((x) => x.id === b.id);
      this.controlCells[i].data('state', !enemy || enemy.alive ? '' : state && state.open && state.openness < 1 ? 'opening' : 'done');
    });
    this.controlCount.text(`${objective.controlsDestroyed} / ${total}`);
    this.objective.data('gate', objective.gateOpen ? '1' : '');
    const node = this.stage.guide[objective.guideIndex], goal = nextGoal(sim), way = waypoint(sim);
    if (!node || !way) { this.guideTitle.text(''); this.guideLabel.text(''); return; }
    // 上段に攻略上の目標、下段に矢印の指す経由地。両者が同じ地点なら下段だけに出す
    this.guideTitle.text(objective.gateOpen ? '脱出可能' : '次の目標');
    this.guideGoal.text(goal && goal.label !== way.label ? goal.label : '');
    this.guideLabel.text(way.label);
    const dx = way.pos.x - player.pos.x, dy = way.pos.y - player.pos.y, dz = way.pos.z - player.pos.z;
    this.guideDistance.text(`${Math.hypot(dx, dy, dz).toFixed(0)} m`);
    const angle = -angleDelta(frame.pose.yaw, yawOf({ x: dx, z: dz })) / DEG;
    this.guideArrow.css('transform', `rotate(${Math.round(angle / 3) * 3}deg)`);
    this.guideLevel.data('dir', dy > 2.5 ? 'up' : dy < -2.5 ? 'down' : '');
    this.guideLevel.text(Math.abs(dy) > 2.5 ? `${dy > 0 ? '上' : '下'} ${Math.abs(dy).toFixed(0)} m` : '同じ高さ');
  }

  private updateWeapon(sim: SimView): void {
    const { player } = sim, w = player.weapon, def = WEAPONS[w];
    const ammoLeft = (k: Weapon): number => (k === 'beam' ? Infinity : player.ammo[k]);
    const blocked = (k: Weapon): string => {
      if (k === 'beam') return player.en < WEAPONS.beam.enCost ? 'EN不足' : '';
      if (player.ammo[k] <= 0) return '弾切れ';
      return k === 'missile' && sim.lock.state !== 'locked' ? '要ロック' : '';
    };
    this.weaponName.text(def.label);
    this.weaponEn.text(def.labelEn);
    this.weaponPanel.data('weapon', w);
    const left = ammoLeft(w), low = Number.isFinite(left) && left <= def.ammo * 0.2;
    if (w === 'beam') { this.ammoMax.text('無制限'); this.ammoNote.text(`${WEAPONS.beam.enCost} EN/発`); }
    else { this.ammo.set(String(left)); this.ammoMax.text(`/ ${def.ammo}`); this.ammoNote.text(left <= 0 ? '弾切れ' : low ? '残弾わずか' : ''); }
    this.weaponPanel.data('low', low ? '1' : '');

    const waiting = Math.max(0, player.nextFire[w] - sim.time), stop = blocked(w);
    this.wait.scaleX(1 - waiting / def.interval);
    this.waitText.text(stop || (waiting > 0 ? `次弾 ${waiting.toFixed(2)}` : '発射可'));
    this.weaponPanel.data('ready', !stop && waiting <= 0 ? '1' : '');

    for (const [k, row] of this.weaponRows) {
      const n = ammoLeft(k), note = blocked(k);
      row.root.data('active', k === w ? '1' : '');
      row.root.data('blocked', note ? '1' : '');
      row.note.text(note);
      row.ammo.text(k === 'beam' ? '無制限' : String(n));
      const wait = Math.max(0, player.nextFire[k] - sim.time);
      row.wait.data('on', wait > 0 ? '1' : '');
      row.wait.scaleX(1 - wait / WEAPONS[k].interval);
    }
  }

  private qbCooldown(sim: SimView): number {
    const at = sim.player.qbLastStart;
    return at === null ? 0 : Math.max(0, QB.cooldownSeconds - (sim.time - at));
  }

  private updateMotion(sim: SimView): void {
    const p = sim.player, v = Math.hypot(p.vel.x, p.vel.z);
    this.speed.set(v.toFixed(1));
    this.speedBar.scaleX(v / QB.speed);
    for (const [mode, lamp] of this.lampsH) lamp.data('on', mode === p.horizontalMode ? '1' : '');
    for (const [mode, lamp] of this.lampsV) lamp.data('on', mode === p.verticalMode ? '1' : '');
    this.brake.data('on', p.braking ? '1' : '');

    const cool = this.qbCooldown(sim), short = QB.enCost - p.en;
    this.qb.data('state', cool > 0 ? 'cooling' : short > 0 ? 'short' : p.braking ? 'brake' : 'ready');
    this.qbText.text(cool > 0 ? `再使用まで ${cool.toFixed(1)} 秒` : short > 0 ? `EN不足　あと ${Math.ceil(short)}` : p.braking ? '制動中は不可' : '使用可能');
    this.qbWait.scaleX(cool > 0 ? 1 - cool / QB.cooldownSeconds : clamp(p.en / QB.enCost, 0, 1));
  }

  private updateEnergy(sim: SimView, dt: number): void {
    const p = sim.player, { maxEn, regenPerSecond } = this.stats!;
    this.en.set(String(Math.floor(p.en + 1e-6)));
    this.enMax.text(`/ ${maxEn}`);
    this.enGauge.set(p.en / maxEn, dt);

    const drains: string[] = [];
    if (this.qbAt >= 0 && this.time - this.qbAt < 0.6) drains.push(`QB −${QB.enCost}`);
    if (p.thrusting) drains.push(`飛行 −${PLAYER.flyEnPerSecond}/秒`);
    if (this.beamAt >= 0 && this.time - this.beamAt < 0.3) drains.push(`ビーム −${WEAPONS.beam.enCost}`);
    this.enDrain.text(drains.join('　'));

    const since = p.lastEnSpent === null ? Infinity : sim.time - p.lastEnSpent;
    let state: string, label: string;
    if (drains.length) { state = 'drain'; label = '消費中'; }
    else if (p.en >= maxEn - 1e-6) { state = 'full'; label = '満充填'; }
    else if (!p.grounded) { state = 'air'; label = '空中 回復停止'; }
    else if (since < PLAYER.regenDelaySeconds) { state = 'wait'; label = `回復待ち ${(PLAYER.regenDelaySeconds - since).toFixed(2)}`; }
    else { state = 'regen'; label = `回復中 +${trimNumber(regenPerSecond)}/秒`; }
    this.enStatus.text(label);
    this.energy.data('en', state);
    this.energy.data('short', p.en < QB.enCost ? '1' : '');
  }

  private updateHp(sim: SimView, dt: number): void {
    const hp = Math.max(0, sim.player.hp), ratio = hp / PLAYER.maxHp;
    this.hp.set(String(Math.ceil(hp)));
    this.hpGauge.set(ratio, dt);
    const low = ratio <= LOW_HP;
    this.hpStatus.text(low ? '警告　装甲限界' : '');
    this.root.data('lowhp', low ? '1' : '');
  }
}
