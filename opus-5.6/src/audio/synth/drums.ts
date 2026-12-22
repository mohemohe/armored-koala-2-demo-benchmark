/** 楽曲用の打楽器・歪みギター・効果 */
import type { Rng } from '../../core/math';
import { plateModes, SoundCanvas, SR, Svf } from './dsp';
import { recipe } from './recipe';

/** 弦の撥弦モデル（Karplus-Strong）を歪ませ、箱鳴りのフィルターを通した低音ギター */
function guitar(r: Rng, seconds: number, midiNotes: readonly number[], damping: number, muted: boolean): SoundCanvas {
  const c = new SoundCanvas(seconds, 2, r);
  c.channels.forEach((out, ch) => {
    for (const note of midiNotes) {
      // 減衰フィルターの遅れ（damping 標本）を差し引いて音程を合わせる
      const period = SR / (440 * 2 ** ((note + (ch === 0 ? -0.05 : 0.05) - 69) / 12)) - damping;
      const size = Math.floor(period), frac = period - size, line = new Float32Array(size + 1);
      const pick = new Svf();
      pick.tune(muted ? 1700 : 3400, 0.7);
      for (let i = 0; i <= size; i++) { pick.step(r.next() * 2 - 1); line[i] = pick.lp; }
      let pos = 0, last = 0;
      for (let i = 0; i < out.length; i++) {
        const a = line[pos], b = line[(pos + 1) % (size + 1)], x = a + (b - a) * (1 - frac);
        const y = (x * (1 - damping) + last * damping) * (muted ? 0.988 : 0.9988);
        last = x;
        line[pos] = y;
        pos = (pos + 1) % (size + 1);
        out[i] += x;
      }
    }
    const pre = new Svf(), low = new Svf(), body = new Svf(), cab = new Svf(), cab2 = new Svf();
    pre.tune(90, 0.7); body.tune(620, 0.8); low.tune(105, 1.1); cab.tune(3600, 0.8); cab2.tune(4600, 0.7);
    for (let i = 0; i < out.length; i++) {
      pre.step(out[i]);
      body.step(pre.hp);
      let v = Math.tanh((pre.hp + body.bp * 0.9) * 7);
      v = Math.tanh(v * 2.2 + 0.12);
      cab.step(v); cab2.step(cab.lp); low.step(cab2.lp);
      const t = i / SR, release = muted ? 0.05 : 0.35;
      const gate = Math.min(1, (seconds - t) / release) * Math.exp(-t / (muted ? 0.075 : 1.6));
      out[i] = (cab2.lp * 0.75 + low.lp * 0.55) * gate;
    }
  });
  return c.filter('hp', 62);
}

const E1 = 28;

export const drumSounds = {
  kick: recipe(1, (r) => new SoundCanvas(0.42, 1, r)
    .tone({ gain: 1.5, attack: 0.0008, hold: 0.012, decay: 0.085, from: 310, to: 49, sweep: 0.016, drive: 1.9 })
    .noise({ gain: 0.6, decay: 0.004, type: 'bp', from: 3300, q: 0.8 })
    .noise({ gain: 0.3, decay: 0.012, from: 900, drive: 1.5 })
    .saturate(1.5)
    .finish()),
  /** 2拍目・4拍目の主役。鋼板を叩いた芯のある胴鳴り */
  snare: recipe(3, (r) => new SoundCanvas(0.42, 2, r)
    .tone({ gain: 1.1, attack: 0.0006, decay: 0.05, from: 330, to: 192, sweep: 0.012, drive: 1.5 })
    .tone({ gain: 0.5, attack: 0.0006, decay: 0.035, from: 520, to: 335, sweep: 0.012 })
    .noise({ gain: 0.9, decay: 0.06, type: 'bp', from: 3600, to: 2400, sweep: 0.05, q: 0.6, width: 0.5, drive: 1.3 })
    .noise({ gain: 0.5, attack: 0.002, decay: 0.05, type: 'hp', from: 6200, width: 0.7 })
    .metal({ gain: 0.2, modes: plateModes(r, 760, 6, 0.045), width: 0.5 })
    .saturate(1.6)
    .finish()),
  ghost: recipe(3, (r) => new SoundCanvas(0.16, 2, r)
    .tone({ gain: 0.7, attack: 0.001, decay: 0.022, from: 270, to: 205, sweep: 0.01 })
    .noise({ gain: 0.8, attack: 0.001, decay: 0.026, type: 'bp', from: 3000, q: 0.7, width: 0.4 })
    .finish()),
  /** 半分の拍で使う、残響を焼き込んだ重い打撃 */
  slam: recipe(2, (r) => new SoundCanvas(1.9, 2, r)
    .tone({ gain: 1.4, attack: 0.001, decay: 0.12, from: 230, to: 88, sweep: 0.025, drive: 1.8 })
    .noise({ gain: 1.1, decay: 0.09, type: 'bp', from: 2400, to: 1100, sweep: 0.08, q: 0.6, width: 0.6, drive: 1.5 })
    .metal({ gain: 0.45, modes: plateModes(r, 310, 10, 0.2), width: 0.7 })
    .noise({ at: 0.02, gain: 0.2, attack: 0.02, decay: 0.34, from: 3400, to: 700, sweep: 0.4, width: 1 })
    .saturate(1.5)
    .finish()),
  hat: recipe(5, (r) => new SoundCanvas(0.09, 1, r)
    .noise({ gain: 1, decay: 0.014, type: 'hp', from: 8200, q: 0.9 })
    .metal({ gain: 0.13, modes: [[6320 * r.range(0.98, 1.02), 0.012, 1], [8940, 0.01, 0.8], [11200, 0.008, 0.6]] })
    .finish()),
  hatOpen: recipe(2, (r) => new SoundCanvas(0.42, 2, r)
    .noise({ gain: 1, attack: 0.001, decay: 0.085, type: 'hp', from: 7000, q: 0.8, width: 0.4 })
    .metal({ gain: 0.12, modes: [[5410, 0.09, 1], [7230, 0.08, 0.8], [9650, 0.06, 0.7]], width: 0.5 })
    .finish()),
  /** 鉄板の縁を刻むライド代わりの音 */
  ride: recipe(3, (r) => new SoundCanvas(0.6, 2, r)
    .metal({ gain: 0.6, modes: [[2830, 0.13, 0.5], [4170 * r.range(0.99, 1.01), 0.12, 0.8], [5990, 0.1, 0.8], [7820, 0.08, 0.7], [9870, 0.06, 0.6]], width: 0.6 })
    .noise({ gain: 0.4, decay: 0.05, type: 'hp', from: 7600, width: 0.6 })
    .finish()),
  crash: recipe(2, (r) => new SoundCanvas(2.6, 2, r)
    .noise({ gain: 1, attack: 0.002, decay: 0.5, type: 'hp', from: 4200, to: 6400, sweep: 0.5, width: 0.8 })
    .noise({ gain: 0.35, attack: 0.001, decay: 0.3, type: 'bp', from: 2600, q: 0.6, width: 0.9 })
    .metal({ gain: 0.1, modes: plateModes(r, 1900, 12, 0.6, 0.9), width: 1 })
    .finish()),
  /** 工場の打楽器: 鋼管・鉄板・鎖 */
  pipeHit: recipe(4, (r, v) => new SoundCanvas(0.7, 2, r)
    .metal({ gain: 1, modes: plateModes(r, [494, 659, 392, 740][v], 6, 0.085, 0.65), width: 0.5 })
    .noise({ gain: 0.3, decay: 0.006, type: 'bp', from: 2800, q: 1 })
    .finish()),
  plateHit: recipe(3, (r) => new SoundCanvas(0.6, 2, r)
    .metal({ gain: 1, modes: plateModes(r, 210, 11, 0.06, 0.88), width: 0.6 })
    .noise({ gain: 0.6, decay: 0.018, type: 'bp', from: 1700, q: 0.8, width: 0.4 })
    .saturate(1.3)
    .finish()),
  ratchet: recipe(3, (r) => new SoundCanvas(0.12, 1, r)
    .metal({ gain: 0.8, modes: plateModes(r, 2400, 5, 0.007) })
    .metal({ at: 0.022, gain: 0.5, modes: plateModes(r, 2900, 5, 0.006) })
    .finish()),
  tom: recipe(1, (r) => new SoundCanvas(0.55, 1, r)
    .tone({ gain: 1.2, attack: 0.001, decay: 0.11, from: 190, to: 82, sweep: 0.04, drive: 1.5 })
    .noise({ gain: 0.4, decay: 0.02, from: 1800, drive: 1.4 })
    .finish()),
  /** 展開の境目を予告する上昇音（2小節分） */
  riser: recipe(1, (r) => new SoundCanvas(2.85, 2, r)
    .noise({ dur: 2.8, gain: 1, attack: 2.7, decay: 0.03, type: 'bp', from: 500, to: 7800, sweep: 1.5, q: 1.6, width: 0.7 })
    .tone({ dur: 2.8, gain: 0.3, attack: 2.7, decay: 0.03, shape: 'saw', from: 82.4, to: 660, sweep: 1.9, spread: 0.01 })
    .finish()),
  subDrop: recipe(1, (r) => new SoundCanvas(2.4, 1, r)
    .tone({ gain: 1, attack: 0.004, hold: 0.1, decay: 0.55, from: 96, to: 30, sweep: 0.5, drive: 1.4 })
    .finish()),
  chug: recipe(4, (r) => guitar(r, 0.3, [E1, E1 + 7, E1 + 12], 0.62, true).finish()),
  powerChord: recipe(2, (r) => guitar(r, 2.9, [E1, E1 + 7, E1 + 12], 0.44, false).finish()),
  /** 冷たい鐘。格納庫と静かな展開で動機を鳴らす（基音 E4） */
  bell: recipe(1, (r) => new SoundCanvas(3.2, 2, r)
    .tone({ gain: 1, attack: 0.002, decay: 0.55, from: 329.63, fm: { ratio: 3.01, index: 0.9, decay: 0.16 }, spread: 0.0009 })
    .tone({ gain: 0.35, attack: 0.002, decay: 0.8, from: 659.9, spread: 0.0014 })
    .tone({ gain: 0.1, attack: 0.001, decay: 0.22, from: 1822, spread: 0.001 })
    .finish()),
};
