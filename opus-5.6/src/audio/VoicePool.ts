import { dB, type Mixer } from './Mixer';
import type { SoundBank } from './SoundBank';
import { SOUND_MIX, type OneShotId, type SoundMix } from './soundMix';

const MAX_VOICES = 36;
/** 発音枠を奪う際に、前の音を消しきるまでの秒数 */
const STEAL_SECONDS = 0.012;
const OPEN_CUTOFF = 20000;

export interface PlayOptions {
  /** 発音時刻（AudioContext の時計） */
  at: number;
  /** 配合表の音量に掛ける倍率 */
  gain?: number;
  pan?: number;
  cutoff?: number;
  rate?: number;
  /** 配合表の残響量に掛ける倍率 */
  wet?: number;
}

/** 固定の音声経路1本。ノードは作り直さず使い回す。 */
class Voice {
  private readonly filter: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly panner: StereoPannerNode;
  private readonly send: GainNode;
  private source: AudioBufferSourceNode | null = null;
  id: OneShotId | null = null;
  startedAt = 0;
  priority = 0;

  constructor(private readonly ctx: BaseAudioContext, mixer: Mixer) {
    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN_CUTOFF, Q: 0.5 });
    this.level = new GainNode(ctx, { gain: 0 });
    this.panner = new StereoPannerNode(ctx);
    this.send = new GainNode(ctx, { gain: 0 });
    this.filter.connect(this.level).connect(this.panner).connect(mixer.sfx);
    this.panner.connect(this.send).connect(mixer.reverb);
  }

  get busy(): boolean { return this.source !== null; }

  start(id: OneShotId, buffer: AudioBuffer, mix: SoundMix, o: PlayOptions): void {
    const now = this.ctx.currentTime;
    let at = Math.max(o.at, now);
    if (this.source) {
      this.silence();
      at = Math.max(at, now + STEAL_SECONDS);
    }
    this.level.gain.setValueAtTime(dB(mix.gain) * (o.gain ?? 1), at);
    this.filter.frequency.setValueAtTime(Math.min(o.cutoff ?? OPEN_CUTOFF, this.ctx.sampleRate * 0.45), at);
    this.panner.pan.setValueAtTime(o.pan ?? 0, at);
    this.send.gain.setValueAtTime(mix.wet * (o.wet ?? 1), at);
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: (o.rate ?? 1) * (1 + mix.jitter * (Math.random() * 2 - 1)) });
    source.connect(this.filter);
    source.onended = () => {
      source.disconnect();
      if (this.source === source) { this.source = null; this.id = null; }
    };
    source.start(at);
    this.source = source;
    this.id = id;
    this.priority = mix.priority;
    this.startedAt = at;
  }

  silence(): void {
    if (!this.source) return;
    const now = this.ctx.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setTargetAtTime(0, now, STEAL_SECONDS / 5);
    this.source.stop(now + STEAL_SECONDS);
  }
}

/** 一度きりの効果音を、限られた同時発音数の中で鳴らす */
export class VoicePool {
  private readonly voices: Voice[];

  constructor(ctx: BaseAudioContext, mixer: Mixer, private readonly bank: SoundBank) {
    this.voices = Array.from({ length: MAX_VOICES }, () => new Voice(ctx, mixer));
  }

  play(id: OneShotId, options: PlayOptions): void {
    const buffer = this.bank.pick(id), voice = buffer && this.allocate(id);
    if (voice) voice.start(id, buffer, SOUND_MIX[id], options);
  }

  stopAll(): void { for (const v of this.voices) v.silence(); }

  /** 同じ音が上限なら最古を、枠が満杯なら優先度が低く古いものを置き換える */
  private allocate(id: OneShotId): Voice | null {
    const mix = SOUND_MIX[id];
    let free: Voice | null = null, oldest: Voice | null = null, weakest: Voice | null = null, same = 0;
    for (const v of this.voices) {
      if (!v.busy) { free ??= v; continue; }
      if (v.id === id) {
        same++;
        if (!oldest || v.startedAt < oldest.startedAt) oldest = v;
      }
      if (!weakest || v.priority < weakest.priority || (v.priority === weakest.priority && v.startedAt < weakest.startedAt)) weakest = v;
    }
    if (same >= mix.limit) return oldest;
    return free ?? (weakest && weakest.priority <= mix.priority ? weakest : null);
  }
}
