/** 施設の可動部と、工場に散発する環境音 */
import { plateModes, SoundCanvas } from './dsp';
import { recipe } from './recipe';

export const worldSounds = {
  /** 隔壁の開放（2.5秒）: 閂が外れ、歯車で巻き上がり、上端で止まる */
  barrierOpen: recipe(2, (r) => {
    const c = new SoundCanvas(4.2, 2, r)
      .metal({ gain: 0.9, modes: plateModes(r, 145, 12, 0.2), width: 0.4 })
      .tone({ gain: 1.2, attack: 0.002, decay: 0.12, from: 130, to: 40, sweep: 0.05, drive: 2 })
      .noise({ gain: 0.9, decay: 0.05, from: 3600, to: 420, sweep: 0.03, drive: 2, width: 0.4 })
      .noise({ at: 0.06, gain: 0.35, attack: 0.03, decay: 0.2, type: 'bp', from: 2800, to: 5000, sweep: 0.3, q: 0.8, width: 0.9 })
      .tone({ at: 0.22, dur: 2.35, gain: 0.36, attack: 0.3, hold: 1.75, decay: 0.12, shape: 'saw', from: 38, to: 62, sweep: 0.5, spread: 0.006, drive: 2 })
      .tone({ at: 0.22, dur: 2.35, gain: 0.16, attack: 0.35, hold: 1.7, decay: 0.12, shape: 'saw', from: 210, to: 372, sweep: 0.5, spread: 0.004 })
      .noise({ at: 0.2, dur: 2.4, gain: 0.34, attack: 0.25, hold: 1.8, decay: 0.12, from: 420, q: 0.8, width: 0.8, drive: 1.6 })
      .noise({ at: 0.24, dur: 2.3, gain: 0.2, attack: 0.3, hold: 1.7, decay: 0.12, type: 'bp', from: 1150, to: 1700, sweep: 1, q: 5, width: 0.6, mod: (t) => 0.55 + 0.45 * Math.sin(2 * Math.PI * 8.5 * t) });
    for (let t = 0.3; t < 2.45; t += 0.118) c.metal({ at: t + r.range(0, 0.006), gain: r.range(0.45, 0.7), modes: plateModes(r, r.range(380, 460), 6, 0.03), width: 0.5 });
    return c
      .metal({ at: 2.5, gain: 1.1, modes: plateModes(r, 118, 12, 0.3), width: 0.5 })
      .tone({ at: 2.5, gain: 1.3, attack: 0.002, decay: 0.15, from: 120, to: 38, sweep: 0.05, drive: 2.2 })
      .noise({ at: 2.5, gain: 1, decay: 0.07, from: 3000, to: 300, sweep: 0.04, drive: 2, width: 0.5 })
      .echo([[0.16, 0.24, -0.7], [0.29, 0.2, 0.7], [0.46, 0.13, -0.4]], 800)
      .saturate(1.5)
      .finish();
  }),
  /** 最終搬出ゲート: 警報2声と、隔壁より巨大な開放音 */
  gateOpen: recipe(1, (r) => {
    const c = new SoundCanvas(6.4, 2, r);
    for (let i = 0; i < 3; i++) c
      .tone({ at: i * 0.8, dur: 0.62, gain: 0.34, attack: 0.05, hold: 0.4, decay: 0.07, shape: 'saw', from: 311, to: 466, sweep: 0.22, spread: 0.007, drive: 1.6 })
      .tone({ at: i * 0.8, dur: 0.62, gain: 0.2, attack: 0.05, hold: 0.4, decay: 0.07, shape: 'square', from: 156, to: 233, sweep: 0.22, spread: 0.004 });
    c.tone({ at: 0.1, gain: 1.4, attack: 0.003, decay: 0.26, from: 115, to: 33, sweep: 0.08, drive: 2.2 })
      .metal({ at: 0.1, gain: 1, modes: plateModes(r, 88, 14, 0.42), width: 0.6 })
      .noise({ at: 0.1, gain: 1, decay: 0.09, from: 3200, to: 260, sweep: 0.05, drive: 2.2, width: 0.5 })
      .noise({ at: 0.5, dur: 3.6, gain: 0.45, attack: 0.6, hold: 2.2, decay: 0.3, from: 320, q: 0.8, width: 0.9, drive: 1.8 })
      .tone({ at: 0.5, dur: 3.6, gain: 0.45, attack: 0.6, hold: 2.2, decay: 0.3, shape: 'saw', from: 29, to: 44, sweep: 1, spread: 0.008, drive: 2 })
      .noise({ at: 0.6, dur: 3.4, gain: 0.24, attack: 0.6, hold: 2, decay: 0.3, type: 'bp', from: 700, to: 1300, sweep: 1.6, q: 6, width: 0.8, mod: (t) => 0.5 + 0.5 * Math.sin(2 * Math.PI * 5.2 * t) });
    for (let t = 0.7; t < 3.9; t += 0.19) c.metal({ at: t, gain: r.range(0.55, 0.8), modes: plateModes(r, r.range(230, 290), 7, 0.05), width: 0.6 });
    return c
      .metal({ at: 4, gain: 0.8, modes: plateModes(r, 92, 14, 0.4), width: 0.6 })
      .tone({ at: 4, gain: 1.5, attack: 0.003, decay: 0.3, from: 110, to: 32, sweep: 0.08, drive: 2.3 })
      .noise({ at: 4, gain: 1.1, decay: 0.12, from: 2600, to: 220, sweep: 0.06, drive: 2.2, width: 0.6 })
      .echo([[0.23, 0.28, -0.7], [0.41, 0.22, 0.7], [0.66, 0.15, -0.4]], 700)
      .saturate(1.6)
      .finish();
  }),
  /** 遠くの金属音。反響に溶けた打撃 */
  farClang: recipe(5, (r) => new SoundCanvas(3.6, 2, r)
    .metal({ gain: 1, attack: 0.006, width: 0.6, modes: plateModes(r, r.range(150, 420), 9, 0.5, 0.62) })
    .metal({ at: r.range(0.18, 0.5), gain: 0.4, attack: 0.008, width: 0.8, modes: plateModes(r, r.range(200, 500), 7, 0.35, 0.6) })
    .echo([[0.13, 0.5, -0.8], [0.27, 0.42, 0.8], [0.44, 0.32, -0.5], [0.69, 0.24, 0.5], [0.98, 0.15, 0]], 1300)
    .filter('lp', 1900)
    .finish()),
  /** 荷重で軋む鉄骨 */
  creak: recipe(4, (r) => {
    const base = r.range(95, 170), rate = r.range(9, 17);
    return new SoundCanvas(3.4, 2, r)
      .tone({ gain: 1, attack: 0.5, hold: 0.5, decay: 0.4, shape: 'saw', from: base, to: base * r.range(0.7, 1.35), sweep: 0.9, fm: { ratio: 0.51, index: 1.1, decay: 1.4 }, mod: (t) => Math.max(0, Math.sin(2 * Math.PI * (rate * t + 1.6 * Math.sin(2.1 * t)))) ** 3 })
      .filter('bp', base * 4.2, 1.6)
      .echo([[0.17, 0.5, -0.7], [0.33, 0.4, 0.7], [0.57, 0.25, -0.3]], 1200)
      .finish();
  }),
  /** 滴り: 水面で共鳴する気泡の上昇音 */
  drip: recipe(6, (r) => {
    const hz = r.range(780, 1900);
    return new SoundCanvas(1.2, 2, r)
      .noise({ gain: 0.25, decay: 0.002, type: 'hp', from: 3000 })
      .tone({ at: 0.004, gain: 1, attack: 0.002, decay: 0.022, from: hz, to: hz * 1.7, sweep: 0.035 })
      .tone({ at: r.range(0.06, 0.11), gain: 0.3, attack: 0.002, decay: 0.015, from: hz * 1.4, to: hz * 2.1, sweep: 0.03 })
      .echo([[0.09, 0.4, -0.7], [0.19, 0.3, 0.7], [0.33, 0.2, -0.4], [0.52, 0.12, 0.4]], 2200)
      .finish();
  }),
  /** 蒸気の漏出 */
  steamBurst: recipe(3, (r) => new SoundCanvas(2.4, 2, r)
    .noise({ gain: 1, attack: 0.05, hold: r.range(0.3, 0.8), decay: 0.28, type: 'bp', from: 5200, to: 3000, sweep: 0.6, q: 0.8, width: 0.6 })
    .noise({ gain: 0.15, attack: 0.05, hold: 0.4, decay: 0.3, from: 700, width: 0.6 })
    .finish()),
  /** 断線した配電盤の火花 */
  sparkBurst: recipe(4, (r) => new SoundCanvas(0.9, 2, r)
    .grains({ dur: 0.7, gain: 0.8, rate: 95, decay: 0.2, hz: [1800, 9500], grain: [0.001, 0.007], width: 0.5 })
    .noise({ gain: 0.6, attack: 0.002, decay: 0.09, type: 'bp', from: 4200, q: 1, mod: (t) => (Math.sin(2 * Math.PI * 100 * t) > 0.3 ? 1 : 0.05) })
    .finish()),
};
