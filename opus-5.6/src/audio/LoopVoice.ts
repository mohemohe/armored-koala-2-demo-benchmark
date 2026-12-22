import { dB, type Mixer } from './Mixer';
import type { SoundBank } from './SoundBank';
import type { LoopId } from './synth/catalog';

/** 音量0がこの秒数続いたら音源を止め、再び必要になったときに作り直す */
const IDLE_SECONDS = 1.5;

export interface LoopTarget { gain: number; rate?: number; cutoff?: number; pan?: number }

/** 持続音1本。目標値へ滑らかに追従し、不要な間は音源を持たない。 */
export class LoopVoice {
  private readonly filter: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly panner: StereoPannerNode;
  private source: AudioBufferSourceNode | null = null;
  private quietSince = 0;
  private readonly last = new Map<AudioParam, number>();

  constructor(
    private readonly ctx: BaseAudioContext, private readonly bank: SoundBank, private readonly id: LoopId,
    mixer: Mixer, out: GainNode, private readonly baseGain: number, wet: number,
  ) {
    this.filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 18000, Q: 0.5 });
    this.level = new GainNode(ctx, { gain: 0 });
    this.panner = new StereoPannerNode(ctx);
    this.filter.connect(this.level).connect(this.panner).connect(out);
    if (wet > 0) this.panner.connect(new GainNode(ctx, { gain: wet })).connect(mixer.reverb);
  }

  set(target: LoopTarget, smooth = 0.06): void {
    const now = this.ctx.currentTime;
    if (target.gain > 0.0005) {
      this.quietSince = now;
      if (!this.source) this.startSource();
    } else if (this.source && now - this.quietSince > IDLE_SECONDS) {
      this.stopSource(now);
    }
    this.approach(this.level.gain, target.gain * dB(this.baseGain), smooth, 0.004);
    if (!this.source) return;
    this.approach(this.source.playbackRate, target.rate ?? 1, smooth, 0.004);
    this.approach(this.filter.frequency, target.cutoff ?? 18000, smooth, 40);
    this.approach(this.panner.pan, target.pan ?? 0, smooth, 0.01);
  }

  silence(): void { this.set({ gain: 0 }, 0.02); }

  private approach(param: AudioParam, value: number, smooth: number, tolerance: number): void {
    const previous = this.last.get(param);
    if (previous !== undefined && Math.abs(previous - value) < tolerance && !(value === 0 && previous !== 0)) return;
    this.last.set(param, value);
    param.setTargetAtTime(value, this.ctx.currentTime, smooth);
  }

  private startSource(): void {
    const buffer = this.bank.pick(this.id);
    if (!buffer) return;
    this.source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true });
    this.source.connect(this.filter);
    this.source.start(this.ctx.currentTime, Math.random() * buffer.duration);
  }

  private stopSource(now: number): void {
    const source = this.source!;
    source.onended = () => source.disconnect();
    source.stop(now);
    this.last.delete(source.playbackRate);
    this.source = null;
  }
}
