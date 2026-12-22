import { dB } from './Mixer';
import type { SoundBank } from './SoundBank';
import type { SoundId } from './synth/catalog';

export type UiSoundKind = 'hover' | 'select' | 'confirm' | 'cancel';
const SOUND: Record<UiSoundKind, SoundId> = { hover: 'uiHover', select: 'uiSelect', confirm: 'uiConfirm', cancel: 'uiCancel' };
const GAIN: Record<UiSoundKind, number> = { hover: -27, select: -15, confirm: -10, cancel: -15 };
/** 最後の操作音からこの時間が経ったら出力を休ませる */
const IDLE_MS = 2500;

/** 操作音。一時停止中もメニューを操作できるよう、戦闘の音とは別の出力を使う */
export class UiSounds {
  private readonly volume: GainNode;
  private idleTimer = 0;

  constructor(private readonly ctx: AudioContext, private readonly bank: SoundBank) {
    this.volume = new GainNode(ctx, { gain: 1 });
    this.volume.connect(ctx.destination);
    this.restLater();
  }

  setVolume(value: number): void { this.volume.gain.value = value ** 1.6; }

  play(kind: UiSoundKind): void {
    const buffer = this.bank.pick(SOUND[kind]);
    if (!buffer) return;
    void this.ctx.resume().catch(() => undefined);
    const source = new AudioBufferSourceNode(this.ctx, { buffer }), level = new GainNode(this.ctx, { gain: dB(GAIN[kind]) });
    source.connect(level).connect(this.volume);
    source.onended = () => { source.disconnect(); level.disconnect(); };
    source.start();
    this.restLater();
  }

  private restLater(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => void this.ctx.suspend().catch(() => undefined), IDLE_MS);
  }
}
