/** 効果音の素材を生成する信号処理の部品（AudioContext に依存しない純粋な計算）。 */
import type { Rng } from '../../core/math';

/** 素材の標本化周波数。再生側の AudioContext と異なっても再生時に変換される。 */
export const SR = 48000;
export const TAU = Math.PI * 2;
export type Samples = Float32Array<ArrayBuffer>;

/** 係数の更新間隔（標本数）。掃引の滑らかさと計算量の妥協点。 */
const CONTROL_INTERVAL = 8;

/** 状態変数フィルター（TPT 型）。掃引しても発散しない。 */
export class Svf {
  lp = 0;
  bp = 0;
  hp = 0;
  private s1 = 0;
  private s2 = 0;
  private g = 0;
  private k = 1;
  private d = 1;

  tune(hz: number, q: number): void {
    this.g = Math.tan((Math.PI * Math.min(Math.max(hz, 10), SR * 0.45)) / SR);
    this.k = 1 / q;
    this.d = 1 / (1 + this.g * (this.g + this.k));
  }

  step(x: number): void {
    const v1 = this.d * (this.s1 + this.g * (x - this.s2));
    const v2 = this.s2 + this.g * v1;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.lp = v2;
    this.bp = v1 * this.k;
    this.hp = x - this.bp - v2;
  }
}

/** 帯域制限した鋸波・矩形波の折り返し補正 */
function polyBlep(phase: number, dt: number): number {
  if (phase < dt) { const x = phase / dt; return x + x - x * x - 1; }
  if (phase > 1 - dt) { const x = (phase - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

export type Shape = 'sine' | 'tri' | 'saw' | 'square';

function oscillator(shape: Shape, phase: number, dt: number): number {
  switch (shape) {
    case 'sine': return Math.sin(TAU * phase);
    case 'tri': return 1 - 4 * Math.abs(phase - 0.5);
    case 'saw': return 2 * phase - 1 - polyBlep(phase, dt);
    case 'square': return (phase < 0.5 ? 1 : -1) + polyBlep(phase, dt) - polyBlep((phase + 0.5) % 1, dt);
  }
}

interface Envelope {
  /** 開始秒 */
  at?: number;
  /** 長さ（秒）。省略時は減衰しきるまで */
  dur?: number;
  gain: number;
  attack?: number;
  /** 最大のまま保つ秒数 */
  hold?: number;
  /** 減衰の時定数（秒） */
  decay: number;
  /** -1（左）..1（右） */
  pan?: number;
}
export interface NoiseLayer extends Envelope {
  type?: 'lp' | 'bp' | 'hp';
  /** フィルター周波数の始点→終点と、移る時定数 */
  from: number;
  to?: number;
  sweep?: number;
  q?: number;
  drive?: number;
  /** 0=中央 1=左右が完全に独立 */
  width?: number;
  /** 追加の振幅変調 */
  mod?: (t: number) => number;
}
export interface ToneLayer extends Envelope {
  shape?: Shape;
  from: number;
  to?: number;
  sweep?: number;
  drive?: number;
  /** 周波数変調: 比率・深さ・深さの減衰時定数 */
  fm?: { ratio: number; index: number; decay: number };
  /** 左右の音程差（比率）。広がりを付ける */
  spread?: number;
  mod?: (t: number) => number;
}
/** 固有振動: [周波数, 減衰時定数, 振幅] */
export type Mode = readonly [number, number, number];
export interface MetalLayer { at?: number; gain: number; modes: readonly Mode[]; /** 叩く硬さ（立ち上がり秒） */ attack?: number; pan?: number; width?: number }
export interface GrainLayer {
  at?: number;
  dur: number;
  gain: number;
  /** 1秒あたりの粒の数 */
  rate: number;
  /** 粒の密度・音量が減る時定数 */
  decay: number;
  hz: readonly [number, number];
  /** 1粒の減衰時定数の範囲 */
  grain: readonly [number, number];
  width?: number;
}

/** 層を重ねて1つの効果音を組み立てるキャンバス */
export class SoundCanvas {
  readonly channels: Samples[];
  private looped = false;

  constructor(seconds: number, channels: 1 | 2, private readonly rng: Rng) {
    this.channels = Array.from({ length: channels }, () => new Float32Array(Math.ceil(seconds * SR)));
  }

  get length(): number { return this.channels[0].length; }

  /** 帯域幅によらず雑音の実効値を揃える補正。gain がそのまま音量になる */
  private static bandGain(type: 'lp' | 'bp' | 'hp', hz: number, q: number): number {
    const band = type === 'lp' ? hz * 1.11 : type === 'bp' ? (hz * Math.PI) / (2 * q) : SR / 2 - hz;
    return 0.33 / Math.sqrt(Math.min(1, Math.max(band, 20) / (SR / 2)) / 3);
  }

  private span(o: Envelope): { start: number; count: number } {
    const start = Math.round((o.at ?? 0) * SR);
    const natural = (o.attack ?? 0) + (o.hold ?? 0) + o.decay * 8;
    return { start, count: Math.min(Math.round((o.dur ?? natural) * SR), this.length - start) };
  }

  private envelope(o: Envelope, count: number): (i: number) => number {
    const attack = Math.max(1, Math.round((o.attack ?? 0.0004) * SR)), hold = attack + Math.round((o.hold ?? 0) * SR);
    const k = Math.exp(-1 / (o.decay * SR)), fade = Math.min(480, count >> 2);
    let level = 1;
    return (i) => {
      if (i >= hold) level *= k;
      const rise = i < attack ? Math.sin((Math.PI / 2) * (i / attack)) ** 2 : 1;
      const fall = i > count - fade ? (count - i) / fade : 1;
      return o.gain * level * rise * fall;
    };
  }

  private panGains(pan = 0): [number, number] {
    if (this.channels.length === 1) return [1, 0];
    const a = ((pan + 1) * Math.PI) / 4;
    return [Math.cos(a) * Math.SQRT2, Math.sin(a) * Math.SQRT2];
  }

  noise(o: NoiseLayer): this {
    const { start, count } = this.span(o), env = this.envelope(o, count), [gl, gr] = this.panGains(o.pan);
    const type = o.type ?? 'lp', q = o.q ?? 0.7, to = o.to ?? o.from, drive = o.drive ?? 0, width = o.width ?? 0;
    const k = Math.exp(-CONTROL_INTERVAL / ((o.sweep ?? 0.05) * SR));
    const fl = new Svf(), fr = new Svf(), stereo = this.channels.length === 2 && width > 0;
    const l = this.channels[0], r = this.channels[1];
    let hz = o.from, band = 1;
    const color = (x: number): number => (drive > 0 ? Math.tanh(x * band * drive) : x * band);
    for (let i = 0; i < count; i++) {
      if (i % CONTROL_INTERVAL === 0) {
        fl.tune(hz, q);
        if (stereo) fr.tune(hz, q);
        band = SoundCanvas.bandGain(type, hz, q);
        hz = to + (hz - to) * k;
      }
      const e = env(i) * (o.mod ? o.mod(i / SR) : 1), mid = this.rng.next() * 2 - 1;
      if (stereo) {
        const a = Math.sqrt(1 - width), b = Math.sqrt(width);
        fl.step(mid * a + (this.rng.next() * 2 - 1) * b);
        fr.step(mid * a + (this.rng.next() * 2 - 1) * b);
        l[start + i] += color(fl[type]) * e * gl;
        r[start + i] += color(fr[type]) * e * gr;
      } else {
        fl.step(mid);
        const v = color(fl[type]) * e;
        l[start + i] += v * gl;
        if (r) r[start + i] += v * gr;
      }
    }
    return this;
  }

  tone(o: ToneLayer): this {
    const { start, count } = this.span(o), env = this.envelope(o, count), gains = this.panGains(o.pan);
    const shape = o.shape ?? 'sine', to = o.to ?? o.from, drive = o.drive ?? 0;
    const k = Math.exp(-1 / ((o.sweep ?? 0.05) * SR));
    const fm = o.fm, fmK = fm ? Math.exp(-1 / (fm.decay * SR)) : 1;
    const spread = this.channels.length === 2 ? o.spread ?? 0 : 0;
    const phases = [0, 0];
    let hz = o.from, index = fm?.index ?? 0, fmPhase = 0;
    for (let i = 0; i < count; i++) {
      const e = env(i) * (o.mod ? o.mod(i / SR) : 1);
      let f = hz;
      if (fm) {
        fmPhase = (fmPhase + (hz * fm.ratio) / SR) % 1;
        f += Math.sin(TAU * fmPhase) * index * hz * fm.ratio;
        index *= fmK;
      }
      for (let c = 0; c < this.channels.length; c++) {
        const dt = (f * (1 + (c === 0 ? -spread : spread))) / SR, p = (((phases[c] + dt) % 1) + 1) % 1;
        phases[c] = p;
        const v = oscillator(shape, p, Math.max(1e-6, Math.abs(dt)));
        this.channels[c][start + i] += (drive > 0 ? Math.tanh(v * drive) : v) * e * gains[c];
      }
      hz = to + (hz - to) * k;
    }
    return this;
  }

  /** 金属の固有振動の束 */
  metal(o: MetalLayer): this {
    const start = Math.round((o.at ?? 0) * SR), attack = Math.max(1, (o.attack ?? 0.0002) * SR);
    for (const [hz, decay, amp] of o.modes) {
      if (hz >= SR * 0.45) continue;
      const pan = (o.pan ?? 0) + (o.width ?? 0) * (this.rng.next() * 2 - 1), gains = this.panGains(Math.max(-1, Math.min(1, pan)));
      const count = Math.min(Math.round(decay * 7 * SR), this.length - start);
      const w = (TAU * hz) / SR, k = Math.exp(-1 / (decay * SR)), c = Math.cos(w) * k, s = Math.sin(w) * k;
      let x = o.gain * amp, y = 0;
      for (let i = 0; i < count; i++) {
        const nx = x * c - y * s;
        y = x * s + y * c;
        x = nx;
        const v = i < attack ? y * (i / attack) : y;
        for (let ch = 0; ch < this.channels.length; ch++) this.channels[ch][start + i] += v * gains[ch];
      }
    }
    return this;
  }

  /** 火花・破片・弾ける音などの粒の雲 */
  grains(o: GrainLayer): this {
    const at = o.at ?? 0;
    let t = 0;
    while (t < o.dur) {
      const fall = Math.exp(-t / o.decay);
      const hz = o.hz[0] * (o.hz[1] / o.hz[0]) ** this.rng.next();
      const tau = this.rng.range(o.grain[0], o.grain[1]);
      this.metal({
        at: at + t, gain: o.gain * fall * (0.25 + 0.75 * this.rng.next() ** 2), attack: 0.0003, width: o.width ?? 0,
        modes: [[hz, tau, 1], [hz * this.rng.range(1.31, 1.87), tau * 0.6, 0.55]],
      });
      t += -Math.log(1 - this.rng.next() * 0.999) / (o.rate * (0.15 + 0.85 * fall));
    }
    return this;
  }

  /** 空間の跳ね返り: [遅延秒, 音量, 左右] を低域に丸めて重ねる */
  echo(taps: readonly (readonly [number, number, number])[], lowpass: number): this {
    const dry = this.channels.map((c) => c.slice());
    const k = 1 - Math.exp((-TAU * lowpass) / SR);
    for (const [delay, gain, pan] of taps) {
      const d = Math.round(delay * SR), gains = this.panGains(pan);
      for (let c = 0; c < this.channels.length; c++) {
        let s = 0;
        for (let i = d; i < this.length; i++) {
          s += (dry[c][i - d] - s) * k;
          this.channels[c][i] += s * gain * gains[c];
        }
      }
    }
    return this;
  }

  /** 全体を歪ませて密度を上げる */
  saturate(drive: number): this {
    const n = 1 / Math.tanh(drive);
    for (const ch of this.channels) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * drive) * n;
    return this;
  }

  /** 飽和で丸まった頭に、打撃の輪郭を足し直す。hz は打撃の芯の高さ */
  punch(gain: number, hz: number, at = 0): this {
    return this
      .noise({ at, gain, decay: 0.0032, type: 'hp', from: 1900 })
      .tone({ at, gain: gain * 1.1, attack: 0.0005, decay: 0.011, from: hz * 5, to: hz, sweep: 0.005 });
  }

  filter(type: 'lp' | 'bp' | 'hp', hz: number, q = 0.7): this {
    for (const ch of this.channels) {
      const f = new Svf();
      f.tune(hz, q);
      // ループ化した後は末尾を先に通し、継ぎ目でフィルターの状態を連続させる
      if (this.looped) for (let i = Math.max(0, ch.length - 8192); i < ch.length; i++) f.step(ch[i]);
      for (let i = 0; i < ch.length; i++) { f.step(ch[i]); ch[i] = f[type]; }
    }
    return this;
  }

  /** 末尾 fade 秒を先頭へ等パワーで重ね、継ぎ目のないループにする */
  loop(fade: number): this {
    const n = Math.round(fade * SR), len = this.length - n;
    for (let c = 0; c < this.channels.length; c++) {
      const src = this.channels[c], out = src.slice(0, len);
      for (let i = 0; i < n; i++) {
        const a = (Math.PI / 2) * (i / n);
        out[i] = src[i] * Math.sin(a) + src[len + i] * Math.cos(a);
      }
      this.channels[c] = out;
    }
    this.looped = true;
    return this;
  }

  /** 持続する倍音 [周波数, 振幅] を、全長に整数周期で収まるよう丸めて足す（ループ化の後に使う） */
  partials(list: readonly (readonly [number, number])[], shape: Shape = 'sine'): this {
    const n = this.length;
    for (const [hz, gain] of list) for (const ch of this.channels) {
      const dt = Math.max(1, Math.round((hz * n) / SR)) / n, offset = this.rng.next();
      for (let i = 0; i < n; i++) ch[i] += oscillator(shape, (offset + i * dt) % 1, dt) * gain;
    }
    return this;
  }

  /** ループ周期に同期した音量の揺らぎ */
  tremolo(cycles: number, depth: number, spread = 0): this {
    this.channels.forEach((ch, c) => {
      for (let i = 0; i < ch.length; i++) ch[i] *= 1 - depth * (0.5 + 0.5 * Math.sin(TAU * ((cycles * i) / ch.length + c * spread)));
    });
    return this;
  }

  /** 直流を除き、最大振幅を peak に揃えて仕上げる */
  finish(peak = 0.95): Samples[] {
    let max = 1e-9;
    for (const ch of this.channels) {
      let mean = 0;
      for (let i = 0; i < ch.length; i++) mean += ch[i];
      mean /= ch.length;
      for (let i = 0; i < ch.length; i++) { ch[i] -= mean; max = Math.max(max, Math.abs(ch[i])); }
    }
    for (const ch of this.channels) for (let i = 0; i < ch.length; i++) ch[i] *= peak / max;
    return this.channels;
  }
}

/** 厚い鋼板を叩いたときの非調和な固有振動。高い成分ほど早く消える。 */
export function plateModes(rng: Rng, base: number, count: number, decay: number, brightness = 0.75): Mode[] {
  const modes: Mode[] = [];
  let ratio = 1;
  for (let i = 0; i < count; i++) {
    modes.push([base * ratio * rng.range(0.97, 1.03), decay / (1 + i * 0.45), brightness ** i * rng.range(0.6, 1)]);
    ratio += rng.range(0.45, 1.15) * (1 + i * 0.12);
  }
  return modes;
}
