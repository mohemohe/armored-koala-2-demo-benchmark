/** 自機と敵の発射音 */
import { plateModes, SoundCanvas } from './dsp';
import { recipe } from './recipe';

export const weaponSounds = {
  /** 重機関砲。0.1秒間隔で重なっても1発ごとの輪郭が残るよう、胴鳴りを短く切る */
  mgShot: recipe(8, (r) => {
    const tune = r.range(0.94, 1.06);
    return new SoundCanvas(0.36, 2, r)
      .noise({ gain: 1.3, decay: 0.004, type: 'hp', from: 2600, q: 0.8 })
      .noise({ gain: 1.0, decay: 0.021, from: 8200 * tune, to: 700, sweep: 0.016, q: 0.9, drive: 2.2, width: 0.25 })
      .noise({ at: 0.002, gain: 0.8, decay: 0.026, type: 'bp', from: 560 * tune, q: 1.8, drive: 2 })
      .noise({ at: 0.002, gain: 0.5, decay: 0.022, type: 'bp', from: 1500 * tune, q: 2 })
      .tone({ gain: 1.05, attack: 0.0008, decay: 0.027, from: 280 * tune, to: 66 * tune, sweep: 0.013, drive: 2 })
      .metal({ at: r.range(0.036, 0.046), gain: 0.2, modes: plateModes(r, 1850, 5, 0.01), width: 0.5 })
      .metal({ at: r.range(0.064, 0.074), gain: 0.14, modes: plateModes(r, 1250, 4, 0.012), width: 0.5 })
      .noise({ at: 0.012, gain: 0.06, attack: 0.01, decay: 0.07, from: 900, to: 300, sweep: 0.06, width: 0.9 })
      .saturate(1.5)
      .punch(1.0, 130 * tune)
      .finish();
  }),
  /** 連射の終わりに残る残響と、排莢・冷却の機械音 */
  mgTail: recipe(3, (r) => new SoundCanvas(1.5, 2, r)
    .noise({ gain: 0.8, attack: 0.012, decay: 0.13, from: 1800, to: 380, sweep: 0.12, width: 0.8, drive: 1.4 })
    .noise({ at: 0.11, gain: 0.35, attack: 0.02, decay: 0.24, from: 900, to: 260, sweep: 0.25, width: 1 })
    .metal({ at: 0.05, gain: 0.5, modes: plateModes(r, 980, 6, 0.03), width: 0.4 })
    .metal({ at: 0.13, gain: 0.34, modes: plateModes(r, 720, 5, 0.045), width: 0.4 })
    .grains({ at: 0.2, dur: 0.6, gain: 0.16, rate: 15, decay: 0.3, hz: [2600, 5200], grain: [0.015, 0.05], width: 0.8 })
    .finish()),
  /** 高出力ビーム。絶縁破壊の破裂 → 下降する放電 → 低い反動 */
  beamShot: recipe(4, (r) => {
    const tune = r.range(0.96, 1.04);
    return new SoundCanvas(0.75, 2, r)
      .noise({ gain: 1.3, decay: 0.006, type: 'hp', from: 3000 })
      .tone({ gain: 1.0, attack: 0.001, decay: 0.09, from: 3100 * tune, to: 230 * tune, sweep: 0.042, fm: { ratio: 1.414, index: 2.6, decay: 0.05 }, spread: 0.004, drive: 1.5 })
      .tone({ at: 0.004, gain: 0.6, attack: 0.003, hold: 0.03, decay: 0.08, shape: 'saw', from: 880 * tune, to: 146 * tune, sweep: 0.05, spread: 0.009, drive: 1.4 })
      .tone({ gain: 0.95, attack: 0.001, decay: 0.06, from: 190, to: 52, sweep: 0.03, drive: 1.5 })
      .noise({ at: 0.006, gain: 0.55, attack: 0.004, decay: 0.09, type: 'bp', from: 6800, to: 1500, sweep: 0.1, q: 1.2, width: 0.9, mod: (t) => 0.6 + 0.4 * Math.sign(Math.sin(t * 2 * Math.PI * 118)) })
      .grains({ at: 0.05, dur: 0.4, gain: 0.2, rate: 70, decay: 0.13, hz: [2200, 8200], grain: [0.002, 0.009], width: 0.9 })
      .saturate(1.3)
      .punch(0.6, 160)
      .finish();
  }),
  /** 発射筒の圧出 → 点火 → 噴流 */
  missileLaunch: recipe(3, (r) => new SoundCanvas(1.7, 2, r)
    .metal({ gain: 0.8, modes: plateModes(r, 240, 7, 0.05) })
    .tone({ gain: 1.2, attack: 0.002, decay: 0.08, from: 160, to: 48, sweep: 0.04, drive: 1.6 })
    .noise({ gain: 0.9, decay: 0.025, from: 3200, to: 600, sweep: 0.03, drive: 1.5 })
    .noise({ at: 0.06, gain: 1.0, attack: 0.05, hold: 0.1, decay: 0.26, type: 'bp', from: 380, to: 1300, sweep: 0.14, q: 0.8, drive: 1.8, width: 0.55 })
    .noise({ at: 0.06, gain: 0.6, attack: 0.04, hold: 0.1, decay: 0.3, from: 520, to: 190, sweep: 0.4, q: 0.8, drive: 1.6, width: 0.4 })
    .noise({ at: 0.07, gain: 0.32, attack: 0.03, decay: 0.24, type: 'bp', from: 3200, to: 5600, sweep: 0.3, q: 0.8, width: 0.9 })
    .grains({ at: 0.08, dur: 1, gain: 0.45, rate: 80, decay: 0.32, hz: [260, 1500], grain: [0.002, 0.006], width: 0.7 })
    .saturate(1.4)
    .finish()),
  /** 警備ロボットの細く鋭いパルス弾。自機の機関砲と帯域を分ける */
  guardShot: recipe(5, (r) => {
    const tune = r.range(0.94, 1.06);
    return new SoundCanvas(0.34, 1, r)
      .noise({ gain: 1, decay: 0.004, type: 'hp', from: 2200 })
      .tone({ gain: 0.9, attack: 0.0008, decay: 0.036, shape: 'square', from: 1750 * tune, to: 330 * tune, sweep: 0.018, drive: 1.2 })
      .noise({ gain: 0.8, decay: 0.03, type: 'bp', from: 3000 * tune, to: 1000, sweep: 0.03, q: 1.1, drive: 1.5 })
      .tone({ gain: 0.6, attack: 0.001, decay: 0.03, from: 260, to: 110, sweep: 0.02 })
      .noise({ at: 0.02, gain: 0.1, attack: 0.01, decay: 0.06, from: 1500, to: 600 })
      .saturate(1.3)
      .finish();
  }),
  /** 固定砲台の砲撃。長い砲身の鳴りと駐退音を伴う */
  turretShot: recipe(4, (r) => {
    const tune = r.range(0.95, 1.05);
    return new SoundCanvas(0.95, 1, r)
      .noise({ gain: 1.4, decay: 0.006, type: 'hp', from: 1500 })
      .noise({ gain: 1.3, decay: 0.07, from: 5600, to: 420, sweep: 0.035, drive: 2.2 })
      .noise({ at: 0.004, gain: 0.8, decay: 0.08, type: 'bp', from: 420 * tune, q: 1.5, drive: 1.8 })
      .tone({ gain: 1.2, attack: 0.001, decay: 0.09, from: 220 * tune, to: 46 * tune, sweep: 0.032, drive: 1.8 })
      .metal({ at: 0.012, gain: 0.4, modes: plateModes(r, 430 * tune, 7, 0.12), attack: 0.002 })
      .metal({ at: 0.17, gain: 0.45, modes: plateModes(r, 720, 6, 0.035) })
      .noise({ at: 0.03, gain: 0.2, attack: 0.02, decay: 0.17, from: 900, to: 240, sweep: 0.15 })
      .saturate(1.6)
      .punch(0.8, 90 * tune)
      .finish();
  }),
  /** 警備ロボットの射撃予告（0.15秒）: 短い2音の上昇 */
  guardCharge: recipe(2, (r, v) => new SoundCanvas(0.2, 1, r)
    .tone({ gain: 0.7, attack: 0.004, hold: 0.035, decay: 0.012, shape: 'square', from: 1480 + v * 70, dur: 0.07 })
    .tone({ at: 0.07, gain: 1, attack: 0.004, hold: 0.045, decay: 0.014, shape: 'square', from: 2220 + v * 100, dur: 0.09 })
    .filter('lp', 5200)
    .finish()),
  /** 固定砲台の射撃予告（0.35秒）: 蓄電の唸りがせり上がる */
  turretCharge: recipe(2, (r, v) => new SoundCanvas(0.4, 1, r)
    .metal({ gain: 0.25, modes: plateModes(r, 900, 4, 0.012) })
    .tone({ gain: 1, attack: 0.28, hold: 0.06, decay: 0.01, shape: 'saw', from: 210, to: 1500 + v * 60, sweep: 0.24, dur: 0.37, mod: (t) => 0.7 + 0.3 * Math.sin(2 * Math.PI * 34 * t) })
    .tone({ gain: 0.6, attack: 0.3, hold: 0.04, decay: 0.01, from: 420, to: 3000, sweep: 0.24, dur: 0.37 })
    .noise({ gain: 0.25, attack: 0.3, hold: 0.04, decay: 0.01, type: 'bp', from: 1200, to: 5200, sweep: 0.2, q: 3, dur: 0.37 })
    .filter('lp', 7000)
    .finish()),
  /** 敵弾が至近を抜ける風切り音 */
  flyby: recipe(5, (r) => {
    const top = r.range(2600, 4200);
    return new SoundCanvas(0.34, 1, r)
      .noise({ gain: 1, attack: 0.05, decay: 0.05, type: 'bp', from: top, to: top * 0.28, sweep: 0.06, q: 5 })
      .tone({ gain: 0.32, attack: 0.05, decay: 0.045, shape: 'saw', from: top * 0.5, to: top * 0.17, sweep: 0.05 })
      .noise({ at: 0.045, gain: 0.7, decay: 0.012, type: 'hp', from: 3200 })
      .filter('lp', 9000)
      .finish();
  }),
};
