import type { Mixer } from '../Mixer';
import type { SoundBank } from '../SoundBank';
import { drumSounds } from '../synth/drums';
import type { DrumId } from '../synth/catalog';
import { BATTLE_BPM, battleLevels, battleStep } from './battle';
import { DEFEAT, GARAGE_BPM, garageLevels, garageStep, VICTORY } from './calm';
import { Rig } from './Rig';

export type TrackId = 'garage' | 'battle' | 'cleared' | 'failed';
const DRUM_IDS = Object.keys(drumSounds) as DrumId[];
/** これより遅れた拍は鳴らさず、位置だけ進める */
const LATE_SECONDS = 0.03;

/** 曲の選択と、AudioContext の時計に対する先読み演奏 */
export class Conductor {
  private track: TrackId | null = null;
  private rig: Rig | null = null;
  private step = 0;
  private nextAt = 0;
  private intensity = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly mixer: Mixer, private readonly bank: SoundBank) {}

  /** 曲を切り替える。同じ曲が演奏中なら続ける。 */
  play(track: TrackId): void {
    if (this.track === track) return;
    this.stop(track === 'garage' ? 1.2 : 0.35);
    this.track = track;
    this.step = 0;
  }

  stop(fadeSeconds: number): void {
    this.rig?.dispose(fadeSeconds);
    this.rig = null;
    this.track = null;
    this.intensity = 0;
  }

  setIntensity(value: number): void { this.intensity = value; }

  /** horizon 秒先までの拍を予約する */
  tick(horizon: number): void {
    if (!this.track || !DRUM_IDS.every((id) => this.bank.has(id))) return;
    const now = this.ctx.currentTime;
    if (!this.rig) {
      this.nextAt = now + 0.08;
      this.rig = new Rig(this.ctx, this.bank, this.mixer, 60 / this.bpm(), now);
    }
    this.rig.setLevels(this.levels());
    while (this.nextAt < now + horizon) {
      const seconds = 15 / this.bpm();
      if (this.nextAt > now - LATE_SECONDS) this.perform(this.rig, Math.max(this.nextAt, now), seconds);
      this.step++;
      this.nextAt += seconds;
    }
  }

  /** 結果の短い曲は、演奏し終えた後に格納庫の曲へ移る */
  private jingle(): typeof VICTORY | null {
    const j = this.track === 'cleared' ? VICTORY : this.track === 'failed' ? DEFEAT : null;
    return j && this.step < j.steps ? j : null;
  }

  private bpm(): number { return this.track === 'battle' ? BATTLE_BPM : this.jingle()?.bpm ?? GARAGE_BPM; }

  private levels(): ReturnType<typeof battleLevels> {
    return this.track === 'battle' ? battleLevels(this.step, this.intensity) : this.jingle()?.levels ?? garageLevels;
  }

  private perform(rig: Rig, at: number, seconds: number): void {
    if (this.track === 'battle') return battleStep(rig, this.step, at, seconds, this.intensity);
    const jingle = this.jingle();
    if (jingle) return jingle.play(rig, this.step, at, seconds);
    garageStep(rig, this.step - (this.track === 'cleared' ? VICTORY.steps : this.track === 'failed' ? DEFEAT.steps : 0), at, seconds);
  }
}
