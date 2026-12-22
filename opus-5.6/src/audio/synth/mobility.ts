/** 自機の移動・機構音 */
import type { Rng } from '../../core/math';
import { plateModes, SoundCanvas } from './dsp';
import { recipe } from './recipe';

/** 油圧・サーボの短い唸り */
const servo = (c: SoundCanvas, r: Rng, at: number, dur: number, from: number, to: number, gain: number): SoundCanvas => c
  .tone({ at, dur, gain, attack: dur * 0.3, hold: dur * 0.3, decay: dur * 0.18, shape: 'saw', from, to, sweep: dur * 0.5, fm: { ratio: 2.01, index: 0.35, decay: dur }, spread: 0.003 })
  .noise({ at, dur, gain: gain * 0.35, attack: dur * 0.35, hold: dur * 0.2, decay: dur * 0.2, type: 'bp', from: 2400 * r.range(0.9, 1.1), q: 2.5, width: 0.5 });

export const mobilitySounds = {
  /** クイックブースト: 弁の開放 → 点火の衝撃 → 0.15秒の全力噴射 → 慣性減速中の減衰 */
  qb: recipe(4, (r) => {
    const t = r.range(0.96, 1.04);
    return new SoundCanvas(1.55, 2, r)
      .metal({ gain: 0.6, modes: plateModes(r, 1300, 5, 0.01) })
      .noise({ at: 0.01, gain: 1.9, decay: 0.014, type: 'hp', from: 1500, width: 0.3 })
      .noise({ at: 0.01, gain: 1.3, decay: 0.03, from: 7000, to: 900, sweep: 0.02, drive: 2 })
      .tone({ at: 0.01, gain: 1.45, attack: 0.002, hold: 0.02, decay: 0.09, from: 200 * t, to: 44 * t, sweep: 0.045, drive: 2 })
      .noise({ at: 0.012, gain: 0.8, attack: 0.012, hold: 0.11, decay: 0.07, from: 8200 * t, to: 1700, sweep: 0.07, q: 0.9, drive: 2.4, width: 0.6 })
      .noise({ at: 0.012, gain: 0.62, attack: 0.02, hold: 0.11, decay: 0.09, type: 'bp', from: 300, to: 620 * t, sweep: 0.08, q: 1.2, drive: 2, width: 0.4 })
      .noise({ at: 0.14, gain: 0.5, attack: 0.03, decay: 0.2, type: 'bp', from: 2600 * t, to: 560, sweep: 0.24, q: 0.8, drive: 1.4, width: 0.95 })
      .noise({ at: 0.13, gain: 0.32, attack: 0.03, decay: 0.24, from: 520, to: 150, sweep: 0.25, drive: 1.5, width: 0.7 })
      .tone({ at: 0.02, gain: 0.34, attack: 0.03, hold: 0.1, decay: 0.2, shape: 'saw', from: 1750 * t, to: 520 * t, sweep: 0.2, spread: 0.012 })
      .grains({ at: 0.03, dur: 0.6, gain: 0.4, rate: 110, decay: 0.18, hz: [300, 2200], grain: [0.002, 0.007], width: 0.9 })
      .saturate(1.35)
      .punch(1.1, 85, 0.01)
      .finish();
  }),
  glideOn: recipe(2, (r) => new SoundCanvas(0.8, 2, r)
    .noise({ gain: 0.7, attack: 0.05, decay: 0.15, type: 'bp', from: 420, to: 1900, sweep: 0.1, q: 1.1, drive: 1.6, width: 0.7 })
    .tone({ gain: 0.45, attack: 0.08, hold: 0.06, decay: 0.12, shape: 'saw', from: 180, to: 640, sweep: 0.14, spread: 0.008 })
    .tone({ gain: 0.8, attack: 0.006, decay: 0.09, from: 120, to: 52, sweep: 0.05 })
    .metal({ gain: 0.25, modes: plateModes(r, 1100, 4, 0.014) })
    .finish()),
  glideOff: recipe(2, (r) => new SoundCanvas(0.8, 2, r)
    .noise({ gain: 0.7, attack: 0.012, decay: 0.14, type: 'bp', from: 1700, to: 320, sweep: 0.13, q: 1, drive: 1.3, width: 0.7 })
    .tone({ gain: 0.45, attack: 0.01, decay: 0.16, shape: 'saw', from: 600, to: 120, sweep: 0.16, spread: 0.008 })
    .metal({ at: 0.09, gain: 0.35, modes: plateModes(r, 640, 5, 0.03), width: 0.4 })
    .finish()),
  /** 飛行推進の点火 */
  thrustOn: recipe(2, (r) => new SoundCanvas(0.7, 2, r)
    .tone({ gain: 0.95, attack: 0.003, decay: 0.08, from: 140, to: 50, sweep: 0.05, drive: 1.6 })
    .noise({ gain: 0.9, attack: 0.02, decay: 0.14, type: 'bp', from: 300, to: 1100, sweep: 0.07, q: 0.8, drive: 2, width: 0.5 })
    .noise({ gain: 0.4, attack: 0.02, decay: 0.12, type: 'hp', from: 3200, width: 0.8 })
    .saturate(1.4)
    .finish()),
  jump: recipe(3, (r) => servo(new SoundCanvas(0.75, 2, r)
    .tone({ gain: 1, attack: 0.002, decay: 0.05, from: 155, to: 56, sweep: 0.03, drive: 1.6 })
    .metal({ gain: 0.7, modes: plateModes(r, 340, 7, 0.05), width: 0.3 })
    .noise({ gain: 0.45, attack: 0.008, decay: 0.1, type: 'bp', from: 3600, to: 1100, sweep: 0.1, q: 0.8, width: 0.8 }), r, 0.02, 0.28, 210, 560, 0.3)
    .finish()),
  landLight: recipe(3, (r) => servo(new SoundCanvas(0.8, 2, r)
    .tone({ gain: 1.1, attack: 0.001, decay: 0.06, from: 150, to: 50, sweep: 0.025, drive: 1.8 })
    .noise({ gain: 0.95, decay: 0.03, from: 3000, to: 480, sweep: 0.02, drive: 1.8 })
    .metal({ gain: 0.85, modes: plateModes(r, 290, 8, 0.055), width: 0.4 })
    .metal({ at: 0.055, gain: 0.25, modes: plateModes(r, 760, 5, 0.03), width: 0.6 }), r, 0.05, 0.25, 420, 170, 0.18)
    .saturate(1.3)
    .punch(0.45, 90)
    .finish()),
  /** 高速落下からの着地。床の鳴りと砕片、緩衝器の排気まで含む */
  landHeavy: recipe(3, (r) => servo(new SoundCanvas(1.5, 2, r)
    .tone({ gain: 1.4, attack: 0.001, decay: 0.12, from: 140, to: 38, sweep: 0.04, drive: 2 })
    .noise({ gain: 1.2, decay: 0.055, from: 4600, to: 420, sweep: 0.03, drive: 2.2, width: 0.3 })
    .metal({ gain: 1.1, modes: plateModes(r, 170, 10, 0.16), width: 0.5 })
    .metal({ at: 0.07, gain: 0.35, modes: plateModes(r, 560, 6, 0.06), width: 0.7 })
    .noise({ at: 0.14, gain: 0.3, attack: 0.03, decay: 0.17, type: 'bp', from: 3000, to: 4800, sweep: 0.2, q: 0.8, width: 0.8 })
    .grains({ at: 0.06, dur: 0.8, gain: 0.3, rate: 40, decay: 0.28, hz: [900, 4200], grain: [0.004, 0.02], width: 1 }), r, 0.08, 0.4, 380, 120, 0.2)
    .saturate(1.6)
    .punch(0.8, 75)
    .finish()),
  /** 2脚の踏み込み: 重い一撃と踵の返り */
  stepBiped: recipe(6, (r) => servo(new SoundCanvas(0.5, 2, r)
    .tone({ gain: 1.0, attack: 0.0015, decay: 0.045, from: 140 * r.range(0.92, 1.08), to: 52, sweep: 0.022, drive: 1.7 })
    .noise({ gain: 0.75, decay: 0.022, from: 2500, to: 420, sweep: 0.016, drive: 1.6 })
    .metal({ gain: 0.7, modes: plateModes(r, 310, 7, 0.035), width: 0.3 })
    .metal({ at: r.range(0.05, 0.065), gain: 0.36, modes: plateModes(r, 880, 5, 0.018), width: 0.4 }), r, 0.08, 0.2, 260, 430, 0.1)
    .finish()),
  /** 4脚の足運び: 軽めの接地が対角で2つ続く */
  stepQuad: recipe(6, (r) => {
    const gap = r.range(0.062, 0.08), t = r.range(0.94, 1.08);
    return servo(new SoundCanvas(0.42, 2, r)
      .tone({ gain: 0.8, attack: 0.001, decay: 0.028, from: 200 * t, to: 72, sweep: 0.015, drive: 1.6, pan: -0.3 })
      .noise({ gain: 0.6, decay: 0.014, from: 3200, to: 700, sweep: 0.01, drive: 1.5, pan: -0.3 })
      .metal({ gain: 0.7, modes: plateModes(r, 620 * t, 6, 0.024), pan: -0.35 })
      .tone({ at: gap, gain: 0.65, attack: 0.001, decay: 0.028, from: 180 * t, to: 66, sweep: 0.015, drive: 1.6, pan: 0.3 })
      .noise({ at: gap, gain: 0.5, decay: 0.014, from: 2800, to: 600, sweep: 0.01, drive: 1.5, pan: 0.3 })
      .metal({ at: gap, gain: 0.62, modes: plateModes(r, 540 * t, 6, 0.026), pan: 0.35 }), r, 0.05, 0.14, 520, 760, 0.07)
      .finish();
  }),
  /** 足場・グレーチングの上で重なる鉄骨の鳴り */
  stepMetal: recipe(4, (r) => new SoundCanvas(0.8, 2, r)
    .metal({ gain: 0.7, modes: plateModes(r, r.range(230, 290), 11, 0.16, 0.86), width: 0.5, attack: 0.001 })
    .grains({ at: 0.01, dur: 0.18, gain: 0.2, rate: 60, decay: 0.07, hz: [900, 3200], grain: [0.008, 0.03], width: 0.6 })
    .finish()),
  /** 武器切り替え: 機関砲=遊底、ビーム=蓄電器、ミサイル=発射筒の閉鎖 */
  switchGun: recipe(1, (r) => new SoundCanvas(0.5, 2, r)
    .metal({ gain: 0.8, modes: plateModes(r, 820, 7, 0.022), pan: 0.25 })
    .noise({ gain: 0.5, decay: 0.01, type: 'bp', from: 2600, q: 1.2, pan: 0.25 })
    .noise({ at: 0.06, gain: 0.2, attack: 0.03, decay: 0.03, type: 'bp', from: 1500, to: 3400, sweep: 0.05, q: 2, pan: 0.25 })
    .metal({ at: 0.15, gain: 1, modes: plateModes(r, 560, 8, 0.03), pan: 0.25 })
    .tone({ at: 0.15, gain: 0.8, attack: 0.001, decay: 0.03, from: 240, to: 90, sweep: 0.012, pan: 0.2 })
    .finish()),
  switchBeam: recipe(1, (r) => new SoundCanvas(0.65, 2, r)
    .metal({ gain: 0.6, modes: plateModes(r, 1500, 5, 0.014), pan: 0.25 })
    .tone({ at: 0.03, gain: 0.55, attack: 0.16, hold: 0.06, decay: 0.07, shape: 'saw', from: 260, to: 1650, sweep: 0.13, spread: 0.01, pan: 0.2 })
    .tone({ at: 0.03, gain: 0.5, attack: 0.18, hold: 0.06, decay: 0.09, from: 520, to: 3300, sweep: 0.13, pan: 0.2 })
    .metal({ at: 0.27, gain: 0.5, modes: [[2350, 0.09, 1], [3525, 0.07, 0.5], [4700, 0.05, 0.3]], pan: 0.25, attack: 0.002 })
    .filter('lp', 7500)
    .finish()),
  switchMissile: recipe(1, (r) => new SoundCanvas(0.6, 2, r)
    .metal({ gain: 0.7, modes: plateModes(r, 380, 8, 0.035), pan: 0.25 })
    .noise({ at: 0.03, gain: 0.35, attack: 0.05, decay: 0.06, type: 'bp', from: 2800, to: 900, sweep: 0.08, q: 1, width: 0.4, pan: 0.2 })
    .metal({ at: 0.2, gain: 0.9, modes: plateModes(r, 270, 9, 0.05), pan: 0.25 })
    .tone({ at: 0.2, gain: 1, attack: 0.001, decay: 0.045, from: 170, to: 62, sweep: 0.018, drive: 1.4, pan: 0.2 })
    .finish()),
};
