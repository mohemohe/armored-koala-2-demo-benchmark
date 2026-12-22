import { CAMERA } from '../config/params';
import type { Weapon } from '../core/types';
import { clamp, DEG } from '../core/math';
import type { TickInput } from '../sim/input';

type Queued =
  | { t: number; k: 'key'; code: string; down: boolean }
  | { t: number; k: 'look'; dx: number; dy: number }
  | { t: number; k: 'fire'; down: boolean };

const WEAPON_KEYS: Record<string, Weapon> = { Digit1: 'machinegun', Digit2: 'beam', Digit3: 'missile', Numpad1: 'machinegun', Numpad2: 'beam', Numpad3: 'missile' };
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', ...Object.keys(WEAPON_KEYS)]);

/**
 * キーボード・マウス入力。イベントを発生時刻つきで溜め、該当するシミュレーション刻みへ渡すので、
 * 描画が遅いときでも押下時間や連打の間隔が保たれる。
 */
export class InputController {
  yaw = 0;
  pitch = 0;
  sensitivity = 1;
  invertY = false;
  private active = false;
  private queue: Queued[] = [];
  /** 物理的に押されているキー（一時停止中も追跡し、復帰時の押しっぱなしを新規押下にしない） */
  private readonly physical = new Set<string>();
  private readonly held = new Set<string>();
  /** 画面のボタンを押すキーのうち、戦闘の受付外で新しく押されたもの */
  private readonly menuKeys = new Set<string>();
  private fire = false;

  constructor(private readonly isCaptured: () => boolean, private readonly onEscape: () => void) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseButton);
    window.addEventListener('mouseup', this.onMouseButton);
    window.addEventListener('blur', () => this.physical.clear());
  }

  get brakeKeyDown(): boolean { return this.physical.has('ControlLeft'); }

  /** 戦闘入力の受付を始める。押されたままのキーは、離して押し直すまで無効 */
  activate(yaw: number, pitch: number): void { this.clear(); this.menuKeys.clear(); this.yaw = yaw; this.pitch = pitch; this.active = true; }
  deactivate(): void { this.active = false; this.clear(); }

  private clear(): void { this.queue.length = 0; this.held.clear(); this.fire = false; }

  /** 戦闘中から押し続けたキーの反復や解放で、結果画面・一時停止画面のボタンが押されないようにする */
  private guardMenu(e: KeyboardEvent): void {
    if (this.active || (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter')) return;
    if (e.type === 'keydown' && !e.repeat && !this.physical.has(e.code)) this.menuKeys.add(e.code);
    else if (!this.menuKeys.has(e.code)) e.preventDefault();
    if (e.type === 'keyup') this.menuKeys.delete(e.code);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.guardMenu(e);
    if (e.code === 'Escape') { if (this.active) { e.preventDefault(); this.onEscape(); } return; }
    // Q の隣の Tab でフォーカスがページの外へ出ると、戦闘が止まってしまう
    if (this.active && e.code === 'Tab') e.preventDefault();
    if (!GAME_KEYS.has(e.code)) return;
    if (this.active) e.preventDefault();
    const fresh = !e.repeat && !this.physical.has(e.code);
    this.physical.add(e.code);
    if (this.active && fresh) this.queue.push({ t: e.timeStamp / 1000, k: 'key', code: e.code, down: true });
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.guardMenu(e);
    if (!GAME_KEYS.has(e.code)) return;
    this.physical.delete(e.code);
    if (!this.active) return;
    e.preventDefault();
    this.queue.push({ t: e.timeStamp / 1000, k: 'key', code: e.code, down: false });
  };
  private onMouseMove = (e: MouseEvent): void => {
    if (!this.active || !this.isCaptured() || (e.movementX === 0 && e.movementY === 0)) return;
    this.queue.push({ t: e.timeStamp / 1000, k: 'look', dx: e.movementX, dy: e.movementY });
  };
  private onMouseButton = (e: MouseEvent): void => {
    if (!this.active || !this.isCaptured() || e.button !== 0) return;
    this.queue.push({ t: e.timeStamp / 1000, k: 'fire', down: e.type === 'mousedown' });
  };

  private look(yaw: number, pitch: number, dx: number, dy: number): { yaw: number; pitch: number } {
    const k = CAMERA.sensitivity * this.sensitivity;
    return { yaw: yaw - dx * k, pitch: clamp(pitch - dy * k * (this.invertY ? -1 : 1), CAMERA.pitchMinDeg * DEG, CAMERA.pitchMaxDeg * DEG) };
  }

  /** 時刻 until（秒）までのイベントを反映した、次の1刻み分の入力 */
  consume(until: number): TickInput {
    let jump = false, qb = false, glide = false, fire = false, weapon: Weapon | null = null, n = 0;
    for (; n < this.queue.length && this.queue[n].t <= until; n++) {
      const e = this.queue[n];
      if (e.k === 'look') { const l = this.look(this.yaw, this.pitch, e.dx, e.dy); this.yaw = l.yaw; this.pitch = l.pitch; } else if (e.k === 'fire') { this.fire = e.down; if (e.down) fire = true; } else if (e.down) {
        this.held.add(e.code);
        if (e.code === 'Space') jump = true;
        else if (e.code === 'KeyQ') qb = true;
        else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') glide = !glide;
        else if (WEAPON_KEYS[e.code]) weapon = WEAPON_KEYS[e.code];
      } else this.held.delete(e.code);
    }
    if (n) this.queue.splice(0, n);
    const h = this.held;
    return {
      moveX: (h.has('KeyD') ? 1 : 0) - (h.has('KeyA') ? 1 : 0), moveZ: (h.has('KeyW') ? 1 : 0) - (h.has('KeyS') ? 1 : 0),
      yaw: this.yaw, pitch: this.pitch, jumpHeld: h.has('Space'), jumpPressed: jump, qbPressed: qb, glidePressed: glide,
      brakeHeld: h.has('ControlLeft'), fireHeld: this.fire, firePressed: fire, weapon,
    };
  }

  /** まだ刻みに渡していない視点操作も含めた、描画用の最新の視点 */
  latestLook(): { yaw: number; pitch: number } {
    let l = { yaw: this.yaw, pitch: this.pitch };
    for (const e of this.queue) if (e.k === 'look') l = this.look(l.yaw, l.pitch, e.dx, e.dy);
    return l;
  }
}
