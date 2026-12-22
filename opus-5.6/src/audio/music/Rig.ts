import { dB, type Mixer } from '../Mixer';
import type { SoundBank } from '../SoundBank';
import type { DrumId } from '../synth/catalog';
import { MonoSynth, PadSynth } from './synths';

/** 楽曲の層。戦況に応じて個別に音量を動かす */
const LAYERS = ['drums', 'perc', 'sub', 'growl', 'arp', 'pad', 'riff', 'lead', 'bell'] as const;
export type Layer = (typeof LAYERS)[number];
export type LayerLevels = Partial<Record<Layer, number>>;

/** 層ごとの基準音量 (dB) */
const TRIM: Record<Layer, number> = { drums: -7, perc: -8, sub: -17, growl: -13, arp: -13, pad: -9, riff: -11, lead: -16, bell: -12 };
/** 打点に合わせて沈ませる層。リズムの推進力を出す */
const PUMPED: readonly Layer[] = ['sub', 'growl', 'arp', 'pad', 'riff'];
const DELAY_SEND: LayerLevels = { arp: 0.35, lead: 0.32, bell: 0.4, perc: 0.12 };
const REVERB_SEND: LayerLevels = { arp: 0.16, lead: 0.24, bell: 0.5, perc: 0.3, pad: 0.35, drums: 0.05, riff: 0.08 };

export interface Hit { velocity: number; pan?: number; rate?: number; /** この秒数で止める */ choke?: number }

/** 1曲分の楽器一式。曲の切り替え時は丸ごと作り直し、古い一式は解放する。 */
export class Rig {
  readonly sub: MonoSynth;
  readonly growl: MonoSynth;
  readonly arp: MonoSynth;
  readonly lead: MonoSynth;
  readonly pad: PadSynth;
  private readonly out: GainNode;
  private readonly reverb: GainNode;
  private readonly pumpGain: GainNode;
  private readonly delayTail: GainNode;
  private readonly layers = {} as Record<Layer, GainNode>;
  private levels: LayerLevels | null = null;

  constructor(private readonly ctx: BaseAudioContext, private readonly bank: SoundBank, mixer: Mixer, beatSeconds: number, startAt: number) {
    this.out = new GainNode(ctx, { gain: 1 });
    this.out.connect(mixer.music);
    this.reverb = new GainNode(ctx, { gain: 1 });
    this.reverb.connect(mixer.musicReverb);
    this.pumpGain = new GainNode(ctx, { gain: 1 });
    this.pumpGain.connect(this.out);

    // 付点8分の左右に跳ねる遅延
    const delay = new GainNode(ctx, { gain: 1 }), left = new DelayNode(ctx, { maxDelayTime: 2, delayTime: beatSeconds * 0.75 });
    const right = new DelayNode(ctx, { maxDelayTime: 2, delayTime: beatSeconds * 0.75 }), tone = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1500, Q: 0.4 });
    this.delayTail = new GainNode(ctx, { gain: 0.42 });
    delay.connect(tone).connect(left);
    left.connect(new StereoPannerNode(ctx, { pan: -0.7 })).connect(this.out);
    left.connect(right).connect(new StereoPannerNode(ctx, { pan: 0.7 })).connect(this.out);
    right.connect(this.delayTail).connect(tone);

    for (const name of LAYERS) {
      const bus = new GainNode(ctx, { gain: 0 });
      bus.connect(PUMPED.includes(name) ? this.pumpGain : this.out);
      const toDelay = DELAY_SEND[name], toReverb = REVERB_SEND[name];
      if (toDelay) bus.connect(new GainNode(ctx, { gain: toDelay })).connect(delay);
      if (toReverb) bus.connect(new GainNode(ctx, { gain: toReverb })).connect(this.reverb);
      this.layers[name] = bus;
    }

    this.sub = new MonoSynth(ctx, {
      oscillators: [{ type: 'sine', detune: 0, octave: 0, gain: 0.9 }, { type: 'triangle', detune: 0, octave: 0, gain: 0.35 }],
      cutoff: 210, sweep: 160, sweepDecay: 0.05, q: 0.6, attack: 0.004, release: 0.028, drive: 1.6,
    }, this.layers.sub, startAt);
    // 超低域は sub に任せる
    const growlTone = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 130 });
    growlTone.connect(this.layers.growl);
    this.growl = new MonoSynth(ctx, {
      oscillators: [{ type: 'sawtooth', detune: -13, octave: 1, gain: 0.34 }, { type: 'sawtooth', detune: 12, octave: 1, gain: 0.34 }, { type: 'square', detune: 0, octave: 0, gain: 0.3 }],
      cutoff: 560, sweep: 2600, sweepDecay: 0.08, q: 4.5, attack: 0.004, release: 0.03, drive: 4,
    }, growlTone, startAt);
    this.arp = new MonoSynth(ctx, {
      oscillators: [{ type: 'sawtooth', detune: -6, octave: 0, gain: 0.4 }, { type: 'square', detune: 7, octave: 0, gain: 0.3 }],
      cutoff: 620, sweep: 3200, sweepDecay: 0.055, q: 2.6, attack: 0.002, release: 0.03,
    }, this.layers.arp, startAt);
    this.lead = new MonoSynth(ctx, {
      oscillators: [{ type: 'sawtooth', detune: -9, octave: 0, gain: 0.34 }, { type: 'sawtooth', detune: 9, octave: 0, gain: 0.34 }, { type: 'square', detune: 0, octave: -1, gain: 0.26 }],
      cutoff: 1900, sweep: 1700, sweepDecay: 0.22, q: 0.9, attack: 0.012, release: 0.07, glide: 0.018, drive: 1.5, vibrato: { hz: 5.4, cents: 9 },
    }, this.layers.lead, startAt);
    const padTone = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 190 });
    padTone.connect(this.layers.pad);
    this.pad = new PadSynth(ctx, padTone, 2300, startAt);
  }

  /** 層の音量を目標へ動かす。上げるときは速く、下げるときは余韻を残す。初回は即座に合わせる */
  setLevels(levels: LayerLevels): void {
    const now = this.ctx.currentTime, first = !this.levels, current = (this.levels ??= {});
    for (const name of LAYERS) {
      const value = levels[name] ?? 0, previous = current[name] ?? 0;
      if (Math.abs(value - previous) < 0.01) continue;
      current[name] = value;
      this.layers[name].gain.setTargetAtTime(value * dB(TRIM[name]), now, first ? 0.005 : value > previous ? 0.25 : 0.9);
    }
  }

  private audible(name: Layer): boolean { return (this.levels?.[name] ?? 0) > 0.02; }

  hit(layer: Layer, id: DrumId, at: number, { velocity, pan = 0, rate = 1, choke }: Hit): void {
    const buffer = velocity > 0 && this.audible(layer) ? this.bank.pick(id) : null;
    if (!buffer) return;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: rate }), level = new GainNode(this.ctx, { gain: velocity });
    const panner = new StereoPannerNode(this.ctx, { pan });
    source.connect(level).connect(panner).connect(this.layers[layer]);
    source.onended = () => { source.disconnect(); level.disconnect(); panner.disconnect(); };
    source.start(at);
    if (choke) {
      level.gain.setTargetAtTime(0, at + choke, 0.02);
      source.stop(at + choke + 0.12);
    }
  }

  /** キックの瞬間に伴奏を沈ませる。ドラムが聞こえない間は脈打たせない */
  pump(at: number): void {
    const depth = 0.5 * Math.min(1, this.levels?.drums ?? 0);
    if (depth < 0.02) return;
    this.pumpGain.gain.setTargetAtTime(1 - depth, at, 0.004);
    this.pumpGain.gain.setTargetAtTime(1, at + 0.045, 0.06);
  }

  /** seconds かけて消し、残響が終わったら全ノードを切り離す */
  dispose(seconds: number): void {
    const now = this.ctx.currentTime, end = now + seconds + 0.3;
    for (const node of [this.out, this.reverb]) {
      node.gain.cancelScheduledValues(now);
      node.gain.setTargetAtTime(0, now, seconds / 4);
    }
    for (const synth of [this.sub, this.growl, this.arp, this.lead, this.pad]) synth.stop(end);
    const timer = new ConstantSourceNode(this.ctx, { offset: 0 });
    timer.onended = () => { for (const node of [this.delayTail, this.pumpGain, this.out, this.reverb]) node.disconnect(); };
    timer.connect(this.out);
    timer.start(now);
    timer.stop(end);
  }
}
