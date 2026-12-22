/** 命中・被弾・爆発 */
import type { Rng } from '../../core/math';
import { plateModes, SoundCanvas } from './dsp';
import { recipe } from './recipe';

/** 爆発の共通構造: 破裂 → 圧力波 → 火球の唸り → 破片 */
function explosion(r: Rng, size: number): SoundCanvas {
  const c = new SoundCanvas(1.5 + size * 2.3, 2, r), t = r.range(0.93, 1.07);
  return c
    .noise({ gain: 1.5, decay: 0.008, type: 'hp', from: 1800 })
    .noise({ gain: 1.4, decay: 0.05 + 0.05 * size, from: 9500, to: 900, sweep: 0.04, drive: 2.6, width: 0.4 })
    .tone({ gain: 1.3, attack: 0.002, decay: 0.09 + 0.17 * size, from: (165 - 45 * size) * t, to: (46 - 14 * size) * t, sweep: 0.05 + 0.05 * size, drive: 2 })
    .noise({ at: 0.012, gain: 1.05, attack: 0.02, decay: 0.15 + 0.24 * size, from: 2600 * t, to: 260 - 60 * size, sweep: 0.14 + 0.2 * size, q: 0.8, drive: 2.2, width: 0.7 })
    .noise({ at: 0.06, gain: 0.3 + 0.25 * size, attack: 0.08, decay: 0.24 + 0.45 * size, from: 480, to: 120, sweep: 0.5, q: 0.8, drive: 1.6, width: 0.9 })
    .noise({ at: 0.04, gain: 0.14, attack: 0.05, decay: 0.2 + 0.28 * size, type: 'bp', from: 4200, to: 1600, sweep: 0.4, q: 0.7, width: 1 })
    .metal({ at: 0.008, gain: 0.4, modes: plateModes(r, 260 * t, 9, 0.12 + 0.1 * size), width: 0.6 });
}

export const impactSounds = {
  /** 壁・床・設備への着弾。硬い打撃と欠片。一部は跳弾の尾を引く */
  hitStage: recipe(7, (r, v) => {
    const c = new SoundCanvas(0.5, 1, r)
      .noise({ gain: 1.1, decay: 0.005, type: 'hp', from: 2400 })
      .noise({ gain: 0.9, decay: 0.022, from: 4600, to: 800, sweep: 0.02, drive: 1.8 })
      .tone({ gain: 0.6, attack: 0.001, decay: 0.025, from: 320, to: 110, sweep: 0.012 })
      .metal({ gain: 0.6, modes: plateModes(r, r.range(520, 1300), 6, r.range(0.03, 0.09)) })
      .grains({ at: 0.03, dur: 0.3, gain: 0.3, rate: 45, decay: 0.12, hz: [1400, 6000], grain: [0.003, 0.014] });
    if (v % 3 === 2) c.tone({ at: 0.012, gain: 0.45, attack: 0.012, decay: 0.1, from: r.range(2600, 3600), to: r.range(1200, 1600), sweep: 0.13, fm: { ratio: 0.07, index: 0.9, decay: 0.3 } });
    return c.finish();
  }),
  /** 敵装甲への命中。命中の手応えになる太い金属音 */
  hitArmor: recipe(7, (r) => {
    const t = r.range(0.92, 1.1);
    return new SoundCanvas(0.42, 1, r)
      .noise({ gain: 1.2, decay: 0.004, type: 'hp', from: 3000 })
      .noise({ gain: 0.9, decay: 0.018, type: 'bp', from: 1900 * t, q: 1.1, drive: 2.2 })
      .tone({ gain: 0.9, attack: 0.0008, decay: 0.03, from: 420 * t, to: 150 * t, sweep: 0.012, drive: 1.5 })
      .metal({ gain: 0.85, modes: [[610 * t, 0.05, 0.8], [1130 * t, 0.06, 1], [1790 * t, 0.045, 0.75], [2870 * t, 0.032, 0.6], [4310 * t, 0.022, 0.45], [6250 * t, 0.014, 0.3]] })
      .grains({ at: 0.015, dur: 0.16, gain: 0.2, rate: 70, decay: 0.06, hz: [3200, 9000], grain: [0.002, 0.007] })
      .saturate(1.4)
      .finish();
  }),
  /** ビームの着弾。溶断の焼ける音 */
  hitBeam: recipe(4, (r) => new SoundCanvas(0.6, 1, r)
    .noise({ gain: 1.2, decay: 0.006, type: 'hp', from: 2000 })
    .tone({ gain: 0.7, attack: 0.001, decay: 0.035, from: 420, to: 105, sweep: 0.02, drive: 1.8 })
    .tone({ gain: 0.4, attack: 0.002, decay: 0.07, shape: 'saw', from: 1900 * r.range(0.9, 1.1), to: 340, sweep: 0.05 })
    .noise({ gain: 0.6, attack: 0.004, decay: 0.11, type: 'bp', from: 5200, to: 2000, sweep: 0.15, q: 1, mod: (t) => 0.65 + 0.35 * Math.sin(2 * Math.PI * 97 * t) })
    .grains({ at: 0.02, dur: 0.4, gain: 0.22, rate: 85, decay: 0.14, hz: [2400, 9000], grain: [0.002, 0.008] })
    .saturate(1.3)
    .finish()),
  explosionSmall: recipe(4, (r) => explosion(r, 0)
    .grains({ at: 0.12, dur: 0.9, gain: 0.3, rate: 34, decay: 0.35, hz: [700, 4200], grain: [0.006, 0.03], width: 0.9 })
    .saturate(1.8)
    .punch(0.7, 95)
    .finish()),
  explosionLarge: recipe(3, (r) => explosion(r, 1)
    .noise({ at: r.range(0.13, 0.19), gain: 0.9, attack: 0.004, decay: 0.12, from: 4600, to: 520, sweep: 0.05, drive: 2.4, width: 0.8 })
    .tone({ at: 0.15, gain: 0.6, attack: 0.004, decay: 0.2, from: 96, to: 36, sweep: 0.07, drive: 1.6 })
    .grains({ at: 0.25, dur: 2.2, gain: 0.34, rate: 30, decay: 0.75, hz: [420, 3600], grain: [0.008, 0.05], width: 1 })
    .echo([[0.21, 0.3, -0.7], [0.34, 0.24, 0.7], [0.52, 0.16, -0.3]], 900)
    .saturate(1.9)
    .punch(0.7, 70)
    .finish()),
  /** 制御砲台の機能停止: 放電しながら電源が落ちる */
  controlDown: recipe(1, (r) => new SoundCanvas(2.4, 2, r)
    .tone({ gain: 0.8, attack: 0.01, hold: 0.1, decay: 0.5, shape: 'saw', from: 720, to: 38, sweep: 0.42, spread: 0.008, drive: 1.6 })
    .tone({ gain: 0.5, attack: 0.01, decay: 0.6, from: 1440, to: 60, sweep: 0.4, fm: { ratio: 0.5, index: 1.6, decay: 0.7 } })
    .noise({ gain: 0.6, attack: 0.004, decay: 0.5, type: 'bp', from: 3800, to: 900, sweep: 0.5, q: 1.4, width: 1, mod: (t) => (Math.sin(2 * Math.PI * 50 * t) * Math.sin(2 * Math.PI * 7.3 * t) > 0.12 ? 1 : 0.08) })
    .grains({ at: 0.05, dur: 1.6, gain: 0.35, rate: 48, decay: 0.6, hz: [1800, 9000], grain: [0.002, 0.012], width: 1 })
    .metal({ at: 1.1, gain: 0.5, modes: plateModes(r, 190, 6, 0.16) })
    .filter('lp', 9000)
    .finish()),
  /** 被弾。機体内部から聞く装甲の打撃 */
  hurtLight: recipe(4, (r) => {
    const t = r.range(0.94, 1.06);
    return new SoundCanvas(0.6, 2, r)
      .noise({ gain: 1.2, decay: 0.018, from: 5600, to: 1000, sweep: 0.012, drive: 2.2 })
      .noise({ gain: 0.6, decay: 0.04, type: 'bp', from: 480 * t, q: 1.4, drive: 1.8 })
      .tone({ gain: 1.05, attack: 0.001, decay: 0.045, from: 210 * t, to: 64 * t, sweep: 0.02, drive: 1.8 })
      .metal({ gain: 1, modes: plateModes(r, 330 * t, 8, 0.075), width: 0.5 })
      .noise({ at: 0.02, gain: 0.35, attack: 0.004, decay: 0.05, type: 'bp', from: 2600, q: 2, width: 0.6, mod: (s) => (Math.sin(2 * Math.PI * 61 * s) > 0 ? 1 : 0.1) })
      .saturate(1.6)
      .punch(0.7, 120 * t)
      .finish();
  }),
  hurtHeavy: recipe(3, (r) => {
    const t = r.range(0.94, 1.06);
    return new SoundCanvas(1.15, 2, r)
      .noise({ gain: 1.4, decay: 0.045, from: 7000, to: 800, sweep: 0.025, drive: 2.6, width: 0.3 })
      .tone({ gain: 1.2, attack: 0.001, decay: 0.11, from: 170 * t, to: 42 * t, sweep: 0.035, drive: 2 })
      .metal({ gain: 1.1, modes: plateModes(r, 210 * t, 10, 0.17), width: 0.6 })
      .metal({ at: 0.09, gain: 0.55, modes: plateModes(r, 480, 7, 0.08), width: 0.8 })
      .noise({ at: 0.03, gain: 0.3, attack: 0.01, decay: 0.2, from: 1000, to: 220, width: 0.8, drive: 1.5 })
      .grains({ at: 0.05, dur: 0.6, gain: 0.35, rate: 40, decay: 0.2, hz: [1500, 7000], grain: [0.003, 0.015], width: 1 })
      .saturate(1.8)
      .punch(0.8, 85 * t)
      .finish();
  }),
};
