/** 楽曲用のシンセサイザー。発振器は曲の間ずっと保持し、音符は自動化だけで表す。 */
import { midiToHz } from './notation';

export interface MonoPatch {
  oscillators: readonly { type: OscillatorType; detune: number; octave: number; gain: number }[];
  /** フィルターの基準周波数と、発音時に加わる開き */
  cutoff: number;
  sweep: number;
  sweepDecay: number;
  q: number;
  attack: number;
  release: number;
  glide?: number;
  drive?: number;
  vibrato?: { hz: number; cents: number };
}

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(1025), n = Math.tanh(amount);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / 512) - 1) * amount) / n;
  return curve;
}

/** 単音シンセ。低音・分散和音・主旋律に使う */
export class MonoSynth {
  private readonly oscillators: OscillatorNode[] = [];
  private readonly amp: GainNode;
  private readonly filters: BiquadFilterNode[];

  constructor(ctx: BaseAudioContext, private readonly patch: MonoPatch, out: AudioNode, startAt: number) {
    this.amp = new GainNode(ctx, { gain: 0 });
    this.filters = [0, 1].map((i) => new BiquadFilterNode(ctx, { type: 'lowpass', frequency: patch.cutoff, Q: i === 0 ? patch.q : 0.6 }));
    const mix = new GainNode(ctx, { gain: 1 });
    for (const o of patch.oscillators) {
      const osc = new OscillatorNode(ctx, { type: o.type, detune: o.detune, frequency: 55 });
      osc.connect(new GainNode(ctx, { gain: o.gain })).connect(mix);
      this.oscillators.push(osc);
    }
    if (patch.vibrato) {
      const lfo = new OscillatorNode(ctx, { frequency: patch.vibrato.hz }), depth = new GainNode(ctx, { gain: patch.vibrato.cents });
      lfo.connect(depth);
      for (const osc of this.oscillators) depth.connect(osc.detune);
      this.oscillators.push(lfo);
    }
    mix.connect(this.filters[0]).connect(this.filters[1]);
    let tail: AudioNode = this.filters[1];
    if (patch.drive) tail = tail.connect(new WaveShaperNode(ctx, { curve: driveCurve(patch.drive), oversample: '2x' }));
    tail.connect(this.amp).connect(out);
    for (const osc of this.oscillators) osc.start(startAt);
  }

  /** open はフィルターの開き具合の倍率 */
  note(at: number, midi: number, seconds: number, velocity: number, open = 1): void {
    const p = this.patch, hz = midiToHz(midi);
    p.oscillators.forEach((o, i) => {
      const f = this.oscillators[i].frequency, target = hz * 2 ** o.octave;
      if (p.glide) f.setTargetAtTime(target, at, p.glide); else f.setValueAtTime(target, at);
    });
    for (const filter of this.filters) {
      filter.frequency.setTargetAtTime(Math.min(16000, (p.cutoff + p.sweep) * open), at, 0.003);
      filter.frequency.setTargetAtTime(p.cutoff * open, at + 0.012, p.sweepDecay);
    }
    this.amp.gain.setTargetAtTime(velocity, at, p.attack);
    this.amp.gain.setTargetAtTime(0, at + Math.max(seconds, p.attack * 3), p.release);
  }

  stop(at: number): void { for (const osc of this.oscillators) osc.stop(at); }
}

const PAD_VOICES = 5;

/** 和音の持続音。各声部は次の和音へ滑らかに移る */
export class PadSynth {
  private readonly voices: { oscillators: OscillatorNode[]; level: GainNode }[] = [];
  private readonly filter: BiquadFilterNode;
  private readonly lfo: OscillatorNode;

  constructor(ctx: BaseAudioContext, out: AudioNode, cutoff: number, startAt: number) {
    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: cutoff, Q: 0.8 });
    this.lfo = new OscillatorNode(ctx, { frequency: 0.11 });
    this.lfo.connect(new GainNode(ctx, { gain: cutoff * 0.35 })).connect(this.filter.frequency);
    this.filter.connect(out);
    this.lfo.start(startAt);
    for (let i = 0; i < PAD_VOICES; i++) {
      const level = new GainNode(ctx, { gain: 0 }), pan = new StereoPannerNode(ctx, { pan: (i / (PAD_VOICES - 1) - 0.5) * 1.3 });
      const oscillators = ([['sawtooth', -8], ['sawtooth', 7], ['triangle', 0]] as const).map(([type, detune]) => {
        const osc = new OscillatorNode(ctx, { type, detune: detune * (1 + i * 0.13), frequency: 220 });
        osc.connect(level);
        osc.start(startAt);
        return osc;
      });
      level.connect(pan).connect(this.filter);
      this.voices.push({ oscillators, level });
    }
  }

  chord(at: number, notes: readonly number[], velocity: number, glide = 0.05): void {
    this.voices.forEach((v, i) => {
      const midi = notes[i];
      if (midi !== undefined) for (const osc of v.oscillators) osc.frequency.setTargetAtTime(midiToHz(midi), at, glide);
      v.level.gain.setTargetAtTime(midi === undefined ? 0 : velocity / PAD_VOICES, at, 0.25);
    });
  }

  release(at: number): void { for (const v of this.voices) v.level.gain.setTargetAtTime(0, at, 0.7); }

  stop(at: number): void {
    this.lfo.stop(at);
    for (const v of this.voices) for (const osc of v.oscillators) osc.stop(at);
  }
}
