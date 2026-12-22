import type { FrameInfo, GameState, SimEvent, SimView } from '../core/types';
import { CombatIntensity } from './CombatIntensity';
import { GameSounds } from './GameSounds';
import { Mixer } from './Mixer';
import { Conductor, type TrackId } from './music/Conductor';
import { SoundBank } from './SoundBank';
import { UiSounds, type UiSoundKind } from './UiSounds';

const TRACK: Record<Exclude<GameState, 'paused'>, TrackId> = { garage: 'garage', playing: 'battle', cleared: 'cleared', failed: 'failed' };
/** 停止時に音を絞りきるまでの秒数 */
const PAUSE_FADE = 0.06;
/** 描画が止まっても演奏を続けるための予約周期 */
const TICK_MS = 40;

interface Graph { ctx: BaseAudioContext; mixer: Mixer; sounds: GameSounds; conductor: Conductor }

/**
 * ゲームの音全体の窓口。
 * AudioContext が使えない・許可されない環境では全ての呼び出しが無害な空振りになる。
 */
export class AudioEngine {
  private readonly bank = new SoundBank();
  private readonly intensity = new CombatIntensity();
  private graph: Graph | null = null;
  private ui: UiSounds | null = null;
  /** AudioContext を作れなかった環境では再試行しない */
  private unavailable = false;
  private warned = false;
  private state: GameState = 'garage';
  private volumes = { master: 0.8, bgm: 0.55, sfx: 0.9 };
  private suspendTimer = 0;
  private lastTickAt = 0;
  /** 予約処理の間隔の実績。描画が重いほど遠くまで予約する */
  private tickGap = 0.05;

  /** createContext は検証時に OfflineAudioContext を渡すためのもの */
  constructor(private readonly createContext: () => BaseAudioContext = () => new AudioContext({ latencyHint: 'interactive' })) {
    this.bank.load();
  }

  unlock(): void {
    this.guard(() => {
      if (!this.graph) {
        if (!this.unavailable) this.build();
      } else if (!this.halted && this.graph.ctx.state !== 'running') this.applyRunning();
    });
  }

  setVolumes(v: { master: number; bgm: number; sfx: number }): void {
    this.volumes = { ...v };
    this.guard(() => {
      this.graph?.mixer.setVolumes(this.volumes);
      this.ui?.setVolume(v.master * v.sfx);
    });
  }

  setState(state: GameState): void {
    this.state = state;
    this.guard(() => this.applyState());
  }

  update(sim: SimView | null, frame: FrameInfo, events: readonly SimEvent[]): void {
    this.guard(() => {
      const g = this.graph;
      if (!g || !this.audible(g.ctx)) return;
      if (this.state === 'garage' || !sim) g.sounds.updateGarage();
      else {
        if (this.state === 'playing') g.conductor.setIntensity(this.intensity.update(sim, frame.dt, events));
        g.sounds.update(sim, frame, events);
        if (this.state !== 'playing') g.sounds.settle();
      }
      this.tick();
    });
  }

  uiClick(kind: UiSoundKind): void {
    // ホバーはユーザー操作とみなされないため、音声の開始には使わない
    if (kind !== 'hover') this.unlock();
    this.guard(() => this.ui?.play(kind));
  }

  reset(): void {
    this.guard(() => {
      this.intensity.reset();
      this.graph?.sounds.reset();
      this.graph?.conductor.stop(0.2);
      if (this.state === 'playing') this.applyState();
    });
  }

  private get halted(): boolean { return this.state === 'paused' || document.hidden; }

  /** 再生許可を待つ間は時計が進まない。予約を溜めて解除時に一斉に鳴らさないよう、その間は何も鳴らさない */
  private audible(ctx: BaseAudioContext): boolean {
    return !this.halted && (!(ctx instanceof AudioContext) || ctx.state === 'running');
  }

  private build(): void {
    this.unavailable = true;
    const ctx = this.createContext(), mixer = new Mixer(ctx);
    mixer.setVolumes(this.volumes);
    this.graph = { ctx, mixer, sounds: new GameSounds(ctx, this.bank, mixer), conductor: new Conductor(ctx, mixer, this.bank) };
    this.unavailable = false;
    if (ctx instanceof AudioContext) {
      this.ui = new UiSounds(new AudioContext({ latencyHint: 'interactive' }), this.bank);
      this.ui.setVolume(this.volumes.master * this.volumes.sfx);
      window.setInterval(() => this.guard(() => this.tick()), TICK_MS);
      document.addEventListener('visibilitychange', () => this.guard(() => this.applyRunning()));
    }
    this.applyState();
  }

  private applyState(): void {
    if (!this.graph) return;
    if (this.state !== 'paused') this.graph.conductor.play(TRACK[this.state]);
    this.applyRunning();
  }

  /** 一時停止・非表示の間は時計ごと止め、復帰時に続きから鳴らす */
  private applyRunning(): void {
    const g = this.graph;
    if (!g) return;
    clearTimeout(this.suspendTimer);
    g.mixer.setOpen(!this.halted, PAUSE_FADE);
    if (!(g.ctx instanceof AudioContext)) return;
    const ctx = g.ctx;
    if (this.halted) this.suspendTimer = window.setTimeout(() => void ctx.suspend().catch(() => undefined), PAUSE_FADE * 1000 + 20);
    else void ctx.resume().catch(() => undefined);
  }

  private tick(): void {
    const g = this.graph;
    if (!g || !this.audible(g.ctx)) return;
    const now = g.ctx.currentTime, gap = now - this.lastTickAt;
    this.lastTickAt = now;
    this.tickGap = Math.max(gap, this.tickGap * 0.98);
    g.conductor.tick(Math.min(1, 0.15 + this.tickGap * 1.6));
  }

  /** 音の不具合でゲームを止めない。警告は最初の1回だけ出す */
  private guard(action: () => void): void {
    try {
      action();
    } catch (error) {
      if (!this.warned) console.warn('音声の処理に失敗しました:', error);
      this.warned = true;
    }
  }
}
