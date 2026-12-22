import { CAMERA, DEFAULT_LOADOUT, DEFAULT_SEED, MAX_FRAME_SECONDS, SIM_DT } from '../config/params';
import type { FrameInfo, GameState, Loadout, SimEvent, StageDef } from '../core/types';
import { lerpV } from '../core/math';
import { Sim, StageRuntime, type SimOptions } from '../sim/sim';
import { Renderer } from '../render/Renderer';
import { UI } from '../ui/UI';
import { UI_SOUND_EVENT, type UiSoundKind } from '../ui/uiSound';
import type { MissionResult, UserSettings } from '../ui/contract';
import { AudioEngine } from '../audio/AudioEngine';
import { InputController } from './inputController';
import { PointerLock } from './pointerLock';
import { createSnapshot, type Snapshot } from './snapshot';

/** URL の seed（32bit符号なし整数）。不正値と未指定は既定値 */
function readSeed(): number {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw !== null && /^\d+$/.test(raw) ? Number(raw) : NaN;
  return n <= 0xffffffff ? n : DEFAULT_SEED;
}

/** 状態遷移・固定刻みループ・各モジュールの結線 */
export class Game {
  private state: GameState = 'garage';
  private loadout: Loadout = { ...DEFAULT_LOADOUT };
  private readonly seed = readSeed();
  private readonly runtime: StageRuntime;
  private sim: Sim;
  readonly renderer: Renderer;
  private readonly ui: UI;
  private readonly audio = new AudioEngine();
  private readonly input: InputController;
  private readonly lock: PointerLock;
  /** シミュレーションが到達している実時刻（秒） */
  private clock = 0;
  private alpha = 1;
  private lastFrame = 0;
  private acquiring = false;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, stage: StageDef, private readonly simOptions: SimOptions = {}) {
    this.runtime = new StageRuntime(stage);
    this.sim = this.createSim();
    this.lock = new PointerLock(canvas, () => this.pause());
    this.input = new InputController(() => this.lock.held, () => this.pause());
    this.ui = new UI(uiRoot, stage, {
      onLoadoutChange: (l) => this.changeLoadout(l),
      onGarageView: (v) => this.renderer.setGarageView(v),
      onSortie: () => void this.enterCombat(true),
      onResume: () => void this.enterCombat(false),
      onRestart: () => void this.enterCombat(true),
      onGarage: () => this.toGarage(),
      onSettings: (s) => this.applySettings(s),
    }, { loadout: this.loadout });
    this.renderer = new Renderer(canvas, stage, { quality: this.ui.settings.quality });
    this.applySettings(this.ui.settings);

    window.addEventListener('resize', this.resize);
    window.addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    uiRoot.addEventListener(UI_SOUND_EVENT, (e) => this.audio.uiClick((e as CustomEvent<UiSoundKind>).detail));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, () => this.audio.unlock());
    // 左Ctrl（ブレーキ）+ W はブラウザーのタブを閉じる操作と重なるため、その場合だけ確認を挟む
    window.addEventListener('beforeunload', (e) => { if (this.state === 'playing' && this.input.brakeKeyDown) e.preventDefault(); });
  }

  async start(): Promise<void> {
    this.resize();
    await this.renderer.init((p, label) => this.ui.showLoading(Math.min(0.99, p), label));
    this.renderer.setLoadout(this.loadout);
    this.ui.setState('garage', { loadout: this.loadout });
    this.audio.setState('garage');
    this.lastFrame = performance.now() / 1000;
    this.ui.showLoading(1, '準備完了');
    requestAnimationFrame(this.frame);
  }

  snapshot(): Snapshot { return createSnapshot(this.sim, this.state); }

  // ───────── 状態遷移 ─────────

  private createSim(): Sim {
    return new Sim(this.runtime, this.loadout, { ...this.simOptions, seed: this.seed, viewport: { width: this.width, height: this.height } });
  }

  private setState(state: GameState, result?: MissionResult): void {
    this.state = state;
    this.ui.setState(state, { loadout: this.loadout, result });
    this.audio.setState(state);
  }

  private changeLoadout(l: Loadout): void {
    if (this.state !== 'garage' || this.acquiring) return;
    this.loadout = { ...l };
    this.sim = this.createSim();
    this.renderer.setLoadout(this.loadout);
  }

  /** ポインターロックを得てから戦闘へ入る。得られなければ状態を変えずに再試行を案内する */
  private async enterCombat(fresh: boolean): Promise<void> {
    if (this.acquiring || this.state === 'playing' || (!fresh && this.state !== 'paused')) return;
    this.acquiring = true;
    this.ui.showPointerLockError(null);
    const r = await this.lock.acquire();
    this.acquiring = false;
    if (!r.ok) {
      this.ui.showPointerLockError(`${r.reason} マウスで視点を操作するために必要です。ページ内をクリックしてから再試行してください。`, () => void this.enterCombat(fresh));
      return;
    }
    if (!document.hasFocus() || document.hidden) {
      this.lock.release();
      this.ui.showPointerLockError('画面が操作対象から外れたため、開始を取りやめました。', () => void this.enterCombat(fresh));
      return;
    }
    if (fresh) this.reset();
    this.input.activate(this.sim.player.yaw, this.sim.player.pitch);
    this.clock = performance.now() / 1000;
    this.setState('playing');
  }

  private reset(): void {
    this.sim = this.createSim();
    this.renderer.reset();
    this.audio.reset();
    this.alpha = 1;
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.input.deactivate();
    this.setState('paused');
    this.lock.release();
  }

  private toGarage(): void {
    if (this.state === 'playing' || this.acquiring) return;
    this.reset();
    this.setState('garage');
  }

  private finish(): void {
    const s = this.sim, cleared = s.outcome === 'cleared';
    this.input.deactivate();
    this.setState(cleared ? 'cleared' : 'failed', {
      outcome: cleared ? 'cleared' : 'failed', reason: cleared ? 'escaped' : s.failReason ?? 'destroyed', elapsedSeconds: s.time, hp: s.player.hp,
      enemiesDestroyed: s.enemies.filter((e) => !e.alive).length, controlsDestroyed: s.objective.controlsDestroyed,
      shotsFired: s.tally.shotsFired, shotsHit: s.tally.shotsHit, damageTaken: s.tally.damageTaken, qbCount: s.player.qbCount,
      distanceMeters: s.distance, sectorsVisited: s.visitedSectors.length,
    });
    this.lock.release();
  }

  private applySettings(s: UserSettings): void {
    this.input.sensitivity = s.sensitivity;
    this.input.invertY = s.invertY;
    this.audio.setVolumes({ master: s.master, bgm: s.bgm, sfx: s.sfx });
    this.renderer?.setQuality(s.quality);
  }

  private resize = (): void => {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.sim.setViewport(this.width, this.height);
    this.renderer.resize(this.width, this.height);
  };

  // ───────── ループ ─────────

  private frame = (): void => {
    requestAnimationFrame(this.frame);
    const now = performance.now() / 1000;
    const real = Math.min(0.1, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;

    if (this.state === 'playing') {
      if (now - this.clock > MAX_FRAME_SECONDS) this.clock = now - MAX_FRAME_SECONDS;
      while (this.clock + SIM_DT <= now) {
        this.clock += SIM_DT;
        this.sim.tick(this.input.consume(this.clock));
        if (this.sim.outcome) { this.finish(); break; }
      }
      this.alpha = Math.min(1, Math.max(0, (now - this.clock) / SIM_DT));
    }

    const cam = this.sim.camera;
    const look = this.state === 'playing' ? this.input.latestLook() : cam;
    const events: SimEvent[] = this.sim.drainEvents();
    const info: FrameInfo = {
      alpha: this.alpha, dt: this.state === 'paused' ? 0 : real, now, state: this.state,
      pose: { pos: lerpV(cam.prev, cam.pos, this.alpha), yaw: look.yaw, pitch: look.pitch, fovYDeg: CAMERA.fovYDeg, aspect: this.width / this.height },
    };
    const sim = this.state === 'garage' ? null : this.sim;
    this.renderer.render(sim, info, events);
    this.ui.update(sim, info, events, { width: this.width, height: this.height });
    this.audio.update(sim, info, events);
  };
}
