/** 持続音。末尾と先頭を重ねて継ぎ目をなくし、周期成分は整数周期で置く。 */
import type { Rng } from '../../core/math';
import { SoundCanvas, type NoiseLayer } from './dsp';
import { recipe } from './recipe';

const FADE = 0.5;
/** 減衰しない定常雑音 */
const steady = (o: Omit<NoiseLayer, 'decay'>): NoiseLayer => ({ ...o, decay: 1e6, attack: 0.0001 });
const bed = (seconds: number, r: Rng, channels: 1 | 2 = 2): SoundCanvas => new SoundCanvas(seconds + FADE, channels, r);

export const loopSounds = {
  /** グライドのタービン音。再生速度で回転数を表す */
  glideTurbine: recipe(1, (r) => bed(2.5, r)
    .noise(steady({ gain: 0.18, type: 'bp', from: 780, q: 3, width: 0.6 }))
    .noise(steady({ gain: 0.07, type: 'bp', from: 2350, q: 5, width: 0.8 }))
    .loop(FADE)
    .partials([[98, 0.34], [99.2, 0.3], [196.8, 0.2], [295, 0.1]], 'saw')
    .partials([[784, 0.1], [791, 0.09], [1572, 0.05], [2356, 0.035]])
    .tremolo(9, 0.16, 0.25)
    .filter('lp', 3600)
    .finish()),
  /** グライドの気流。速度が上がるほど再生側が開く */
  glideAir: recipe(1, (r) => bed(3, r)
    .noise(steady({ gain: 0.6, type: 'bp', from: 620, q: 0.6, width: 0.8 }))
    .noise(steady({ gain: 0.25, type: 'bp', from: 2600, q: 0.7, width: 1 }))
    .loop(FADE)
    .tremolo(5, 0.2, 0.3)
    .finish()),
  /** 飛行推進の噴流 */
  thrust: recipe(1, (r) => bed(3, r)
    .noise(steady({ gain: 0.6, from: 260, q: 1, width: 0.5, drive: 1.6 }))
    .noise(steady({ gain: 0.45, type: 'bp', from: 680, q: 0.8, width: 0.6, drive: 1.6 }))
    .noise(steady({ gain: 0.16, type: 'bp', from: 3000, q: 0.6, width: 0.9 }))
    .grains({ dur: 3.4, gain: 0.5, rate: 130, decay: 1e6, hz: [140, 900], grain: [0.002, 0.008], width: 0.7 })
    .loop(FADE)
    .partials([[54, 0.35], [81.3, 0.2]])
    .tremolo(31, 0.22, 0.2)
    .saturate(1.4)
    .finish()),
  /** ミサイルの飛翔音 */
  missileFlight: recipe(1, (r) => bed(2, r, 1)
    .noise(steady({ gain: 0.6, type: 'bp', from: 540, q: 0.8, drive: 1.6 }))
    .noise(steady({ gain: 0.2, type: 'bp', from: 2300, q: 1.2 }))
    .grains({ dur: 2.4, gain: 0.4, rate: 90, decay: 1e6, hz: [300, 1600], grain: [0.002, 0.006] })
    .loop(FADE)
    .partials([[118, 0.2], [1180, 0.07]], 'saw')
    .tremolo(47, 0.3)
    .finish()),
  /** 施設全体の低い唸り */
  ambRumble: recipe(1, (r) => bed(9, r)
    .noise(steady({ gain: 0.5, from: 120, q: 0.8, width: 0.7 }))
    .noise(steady({ gain: 0.1, type: 'bp', from: 330, q: 1.5, width: 0.9 }))
    .loop(FADE)
    .partials([[41.2, 0.13], [41.6, 0.12], [61.8, 0.09], [82.5, 0.05]])
    .tremolo(2, 0.35, 0.3)
    .finish()),
  /** 換気扇。羽根の通過周期が聞こえる */
  ambVent: recipe(1, (r) => bed(6, r)
    .noise(steady({ gain: 0.6, type: 'bp', from: 420, q: 0.7, width: 0.7 }))
    .noise(steady({ gain: 0.13, type: 'bp', from: 1900, q: 0.8, width: 1 }))
    .loop(FADE)
    .tremolo(43, 0.4, 0.08)
    .partials([[58, 0.16], [116, 0.12], [174, 0.05]])
    .tremolo(3, 0.18, 0.4)
    .finish()),
  /** 配管を流れる蒸気と水 */
  ambPipes: recipe(1, (r) => bed(8, r)
    .noise(steady({ gain: 0.16, type: 'bp', from: 4400, q: 0.8, width: 0.8 }))
    .noise(steady({ gain: 0.26, type: 'bp', from: 260, q: 2.2, width: 0.6 }))
    .grains({ dur: 8.4, gain: 0.32, rate: 13, decay: 1e6, hz: [190, 620], grain: [0.012, 0.045], width: 0.8 })
    .loop(FADE)
    .tremolo(3, 0.3, 0.35)
    .finish()),
  /** 変圧器の電源唸り */
  ambElectric: recipe(1, (r) => bed(5, r)
    .noise(steady({ gain: 0.12, type: 'bp', from: 3100, q: 1.4, width: 0.7 }))
    .loop(FADE)
    .tremolo(500, 0.8)
    .partials([[50, 0.3], [100, 0.5], [100.4, 0.2], [200, 0.2], [300, 0.16], [400, 0.06], [500, 0.05], [700, 0.03]])
    .tremolo(4, 0.15, 0.25)
    .finish()),
  /** 炉の燃焼 */
  ambFurnace: recipe(1, (r) => bed(7, r)
    .noise(steady({ gain: 0.5, from: 210, q: 0.9, width: 0.7, drive: 1.4 }))
    .noise(steady({ gain: 0.17, type: 'bp', from: 850, q: 0.8, width: 0.9 }))
    .grains({ dur: 7.4, gain: 0.3, rate: 11, decay: 1e6, hz: [500, 2800], grain: [0.002, 0.012], width: 0.9 })
    .loop(FADE)
    .tremolo(11, 0.3, 0.2)
    .finish()),
  /** 屋外の風 */
  ambWind: recipe(1, (r) => {
    const c = bed(11, r);
    for (const [hz, period, phase] of [[320, 11.5, 0], [540, 5.75, 0.3], [880, 3.83, 0.6]]) c
      .noise({ ...steady({ gain: 0.4, type: 'bp', from: hz, q: 1.6, width: 0.7 }), mod: (t) => 0.55 + 0.45 * Math.sin(2 * Math.PI * (t / period + phase)) });
    return c.noise(steady({ gain: 0.22, from: 150, width: 0.6 })).loop(FADE).finish();
  }),
};
