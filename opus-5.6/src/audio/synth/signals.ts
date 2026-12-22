/** 計器・警告・メニューの信号音 */
import { plateModes, SoundCanvas } from './dsp';
import { recipe } from './recipe';

export const signalSounds = {
  /** ロック取得中の断続音。進捗に応じて再生側が間隔と高さを変える */
  lockTick: recipe(1, (r) => new SoundCanvas(0.06, 1, r)
    .tone({ gain: 1, attack: 0.0015, hold: 0.018, decay: 0.006, shape: 'square', from: 1320, dur: 0.05 })
    .tone({ gain: 0.4, attack: 0.0015, hold: 0.012, decay: 0.006, from: 2640, dur: 0.05 })
    .filter('lp', 5200)
    .finish()),
  /** ロック完了: 上昇2音と、保持を示す長い和音 */
  lockDone: recipe(1, (r) => new SoundCanvas(0.6, 2, r)
    .metal({ gain: 0.4, modes: plateModes(r, 1900, 4, 0.008) })
    .tone({ gain: 0.8, attack: 0.002, hold: 0.045, decay: 0.01, shape: 'square', from: 1318.5, dur: 0.07 })
    .tone({ at: 0.07, gain: 1, attack: 0.002, hold: 0.09, decay: 0.07, shape: 'square', from: 1975.5, spread: 0.0012 })
    .tone({ at: 0.07, gain: 0.6, attack: 0.002, hold: 0.09, decay: 0.1, from: 2637, spread: 0.001 })
    .filter('lp', 6500)
    .finish()),
  lockLost: recipe(1, (r) => new SoundCanvas(0.4, 1, r)
    .tone({ gain: 0.9, attack: 0.002, hold: 0.05, decay: 0.012, shape: 'square', from: 990, dur: 0.075 })
    .tone({ at: 0.085, gain: 1, attack: 0.002, hold: 0.07, decay: 0.05, shape: 'square', from: 660, to: 590, sweep: 0.1 })
    .filter('lp', 3600)
    .finish()),
  /** 未ロックのミサイル要求: 短い拒否音3連 */
  denyLock: recipe(1, (r) => {
    const c = new SoundCanvas(0.34, 1, r);
    for (let i = 0; i < 3; i++) c.tone({ at: i * 0.085, dur: 0.065, gain: 1, attack: 0.002, hold: 0.04, decay: 0.01, shape: 'square', from: 392, fm: { ratio: 0.5, index: 0.5, decay: 1 } });
    return c.filter('lp', 2800).finish();
  }),
  /** EN不足: 電圧が落ちる下降音 */
  denyEnergy: recipe(1, (r) => new SoundCanvas(0.42, 1, r)
    .tone({ gain: 1, attack: 0.003, hold: 0.1, decay: 0.07, shape: 'saw', from: 520, to: 130, sweep: 0.13, drive: 1.6 })
    .noise({ gain: 0.2, attack: 0.003, hold: 0.06, decay: 0.05, type: 'bp', from: 1800, q: 2, mod: (t) => (Math.sin(2 * Math.PI * 43 * t) > 0 ? 1 : 0.1) })
    .filter('lp', 3400)
    .finish()),
  /** 弾切れ: 撃針の空打ちと短い警告 */
  denyAmmo: recipe(2, (r) => new SoundCanvas(0.32, 1, r)
    .metal({ gain: 1, modes: plateModes(r, 1450, 6, 0.012) })
    .metal({ at: 0.045, gain: 0.7, modes: plateModes(r, 980, 6, 0.016) })
    .tone({ at: 0.1, dur: 0.12, gain: 0.35, attack: 0.002, hold: 0.09, decay: 0.01, shape: 'square', from: 294 })
    .filter('lp', 6000)
    .finish()),
  /** QB再使用待ち: 弁が閉じたままの鈍い音 */
  denyCooldown: recipe(1, (r) => new SoundCanvas(0.22, 1, r)
    .metal({ gain: 0.8, modes: plateModes(r, 520, 6, 0.014) })
    .noise({ gain: 0.4, attack: 0.004, decay: 0.03, type: 'bp', from: 2600, to: 1200, sweep: 0.03, q: 1.2 })
    .finish()),
  /** 低HP警告（1周期分）。危険域では再生側が間隔を詰める */
  alarm: recipe(1, (r) => new SoundCanvas(0.42, 1, r)
    .tone({ dur: 0.15, gain: 1, attack: 0.004, hold: 0.12, decay: 0.01, shape: 'square', from: 932, fm: { ratio: 0.031, index: 0.6, decay: 5 } })
    .tone({ at: 0.19, dur: 0.17, gain: 1, attack: 0.004, hold: 0.13, decay: 0.012, shape: 'square', from: 698, fm: { ratio: 0.041, index: 0.6, decay: 5 } })
    .filter('lp', 3000)
    .finish()),
  /** 警備ロボットがこちらを捕捉した際の機械的な発声 */
  enemyAlert: recipe(4, (r) => {
    const t = r.range(0.88, 1.12);
    return new SoundCanvas(0.5, 1, r)
      .tone({ gain: 1, attack: 0.004, hold: 0.07, decay: 0.02, shape: 'saw', from: 480 * t, to: 760 * t, sweep: 0.05, dur: 0.13, fm: { ratio: 0.25, index: 1.4, decay: 1 }, drive: 1.6 })
      .tone({ at: 0.15, gain: 1, attack: 0.004, hold: 0.12, decay: 0.04, shape: 'saw', from: 980 * t, to: 700 * t, sweep: 0.12, fm: { ratio: 0.125, index: 2.2, decay: 1 }, drive: 1.6 })
      .filter('bp', 1500, 0.6)
      .finish();
  }),
  /** 隔壁の解錠を知らせる通知（位置によらず聞こえる） */
  unlock: recipe(1, (r) => {
    const c = new SoundCanvas(1.6, 2, r);
    [659.3, 987.8, 1318.5].forEach((hz, i) => c
      .tone({ at: i * 0.11, gain: 0.7, attack: 0.003, hold: 0.05, decay: 0.16 + i * 0.1, from: hz, fm: { ratio: 2, index: 0.5, decay: 0.12 }, spread: 0.0015 })
      .tone({ at: i * 0.11, gain: 0.16, attack: 0.003, hold: 0.04, decay: 0.06, shape: 'square', from: hz }));
    return c.echo([[0.17, 0.32, -0.6], [0.34, 0.2, 0.6], [0.51, 0.11, -0.4]], 2600).finish();
  }),
  /** 区画進入: 遠くで鳴る低い鉄骨の響き */
  sectorEnter: recipe(3, (r, v) => new SoundCanvas(3.2, 2, r)
    .tone({ gain: 1, attack: 0.03, decay: 0.6, from: [82.4, 73.4, 98][v], to: [80, 71, 95][v], sweep: 0.5, spread: 0.004, drive: 1.3 })
    .metal({ gain: 0.32, attack: 0.02, width: 0.8, modes: plateModes(r, [164.8, 146.8, 196][v], 9, 0.55, 0.7) })
    .noise({ gain: 0.14, attack: 0.25, decay: 0.45, type: 'bp', from: 320, to: 900, sweep: 0.7, q: 1.2, width: 1 })
    .echo([[0.19, 0.4, -0.8], [0.31, 0.32, 0.8], [0.47, 0.22, -0.5], [0.71, 0.14, 0.5]], 1100)
    .finish()),
  /** 機能停止: 全系統の電源が落ちる */
  powerDown: recipe(1, (r) => new SoundCanvas(3, 2, r)
    .tone({ gain: 1, attack: 0.02, hold: 0.15, decay: 0.8, shape: 'saw', from: 310, to: 24, sweep: 0.75, spread: 0.01, drive: 1.5 })
    .tone({ gain: 0.4, attack: 0.02, hold: 0.1, decay: 0.7, from: 1240, to: 60, sweep: 0.6 })
    .noise({ gain: 0.16, attack: 0.02, decay: 0.7, type: 'bp', from: 2600, to: 260, sweep: 0.7, q: 1.4, width: 1 })
    .metal({ at: 1.5, gain: 0.5, modes: plateModes(r, 150, 8, 0.25), width: 0.5 })
    .filter('lp', 4200)
    .finish()),
  uiHover: recipe(1, (r) => new SoundCanvas(0.05, 1, r)
    .tone({ gain: 1, attack: 0.001, hold: 0.004, decay: 0.006, from: 2350 })
    .noise({ gain: 0.3, decay: 0.002, type: 'hp', from: 4000 })
    .finish()),
  uiSelect: recipe(1, (r) => new SoundCanvas(0.16, 2, r)
    .metal({ gain: 0.7, modes: plateModes(r, 1650, 5, 0.008) })
    .tone({ at: 0.012, gain: 0.8, attack: 0.001, hold: 0.018, decay: 0.022, from: 1318.5, spread: 0.002 })
    .tone({ gain: 0.7, attack: 0.001, decay: 0.014, from: 260, to: 130, sweep: 0.01 })
    .finish()),
  uiConfirm: recipe(1, (r) => new SoundCanvas(0.9, 2, r)
    .metal({ gain: 0.6, modes: plateModes(r, 700, 7, 0.022) })
    .tone({ gain: 1.1, attack: 0.001, decay: 0.07, from: 170, to: 55, sweep: 0.025, drive: 1.4 })
    .tone({ at: 0.02, gain: 0.55, attack: 0.002, hold: 0.05, decay: 0.03, from: 987.8, spread: 0.002 })
    .tone({ at: 0.1, gain: 0.65, attack: 0.002, hold: 0.07, decay: 0.13, from: 1318.5, fm: { ratio: 2, index: 0.4, decay: 0.08 }, spread: 0.002 })
    .echo([[0.13, 0.2, -0.6], [0.26, 0.1, 0.6]], 2600)
    .finish()),
  uiCancel: recipe(1, (r) => new SoundCanvas(0.28, 2, r)
    .metal({ gain: 0.5, modes: plateModes(r, 900, 5, 0.012) })
    .tone({ gain: 0.8, attack: 0.001, hold: 0.03, decay: 0.012, from: 880, dur: 0.055, spread: 0.002 })
    .tone({ at: 0.06, gain: 0.8, attack: 0.001, hold: 0.04, decay: 0.03, from: 587.3, spread: 0.002 })
    .finish()),
};
