import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/700.css';
import { Game } from './core/game';
import { ControlState, FcsId, GeneratorId, LegsId, Loadout, WeaponId } from './core/types';
import { DEFAULT_SEED, FCS_PARTS, GENERATORS, LEGS, SIMULATION_STEP } from './core/constants';
import { GameRenderer } from './render/renderer';
import { Hud } from './ui/hud';

class InputManager {
  keys = new Set<string>();
  fireHeld = false;
  private qEdge = false;
  private shiftEdge = false;
  private spaceEdge = false;
  private weaponEdge: WeaponId | null = null;

  constructor(private canvas: HTMLCanvasElement, private isPlayingAndLocked: () => boolean) {
    window.addEventListener('keydown', (event) => {
      if (event.repeat) {
        if (['Space', 'KeyQ', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].includes(event.code)) event.preventDefault();
        return;
      }
      if (event.code === 'Space') {
        this.spaceEdge = true;
        event.preventDefault();
      } else if (event.code === 'KeyQ') {
        this.qEdge = true;
      } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        this.shiftEdge = true;
      } else if (event.code === 'Digit1') this.weaponEdge = 'machinegun';
      else if (event.code === 'Digit2') this.weaponEdge = 'beam';
      else if (event.code === 'Digit3') this.weaponEdge = 'missile';
      if (event.code === 'ControlLeft' || event.code === 'ControlRight') event.preventDefault();
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
      if (event.code === 'Space') event.preventDefault();
    });
    document.addEventListener('mousedown', (event) => {
      if (event.button === 0 && this.isPlayingAndLocked()) this.fireHeld = true;
    });
    document.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.fireHeld = false;
    });
    window.addEventListener('blur', () => this.clearAll());
  }

  clearAll(): void {
    this.keys.clear();
    this.fireHeld = false;
    this.clearTransient();
  }

  clearTransient(): void {
    this.qEdge = false;
    this.shiftEdge = false;
    this.spaceEdge = false;
    this.weaponEdge = null;
  }

  snapshot(yaw: number, pitch: number, width: number, height: number, consumeEdges: boolean): ControlState {
    const control: ControlState = {
      forward: this.keys.has('KeyW'),
      backward: this.keys.has('KeyS'),
      left: this.keys.has('KeyA'),
      right: this.keys.has('KeyD'),
      spaceHeld: this.keys.has('Space'),
      ctrlHeld: this.keys.has('ControlLeft') || this.keys.has('ControlRight'),
      fireHeld: this.fireHeld,
      yaw,
      pitch,
      viewportWidth: width,
      viewportHeight: height,
      qPressed: consumeEdges ? this.qEdge : false,
      shiftPressed: consumeEdges ? this.shiftEdge : false,
      spacePressed: consumeEdges ? this.spaceEdge : false,
      weaponSwitch: consumeEdges ? this.weaponEdge : null,
    };
    if (consumeEdges) this.clearTransient();
    return control;
  }
}

function uint32Seed(): number {
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw !== null && /^\d+$/.test(raw)) return Number(raw) >>> 0;
  return DEFAULT_SEED;
}

function optionButton(id: string, title: string, pros: string, cons: string, values: string, selected: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = `option-card${selected ? ' selected' : ''}`;
  button.dataset.partId = id;
  button.innerHTML = `<strong></strong><div class="pros"></div><div class="cons"></div><div class="values"></div>`;
  button.querySelector('strong')!.textContent = title;
  button.querySelector('.pros')!.textContent = `長所: ${pros}`;
  button.querySelector('.cons')!.textContent = `短所: ${cons}`;
  button.querySelector('.values')!.textContent = values;
  return button;
}

const container = document.getElementById('game-container')!;
const game = new Game(uint32Seed());
const renderer = new GameRenderer(container, game.stage);
const hud = new Hud();
const canvas = renderer.renderer.domElement;

let loadout: Loadout = { fcs: 'medium', generator: 'balanced', legs: 'biped' };
game.loadout = { ...loadout };
let yaw = Math.PI / 2;
let pitch = -0.04;
let pointerLockRequested = false;

const input = new InputManager(canvas, () => game.state === 'playing' && document.pointerLockElement === canvas);

const garageScreen = document.getElementById('garage-screen')!;
const pauseScreen = document.getElementById('pause-screen')!;
const resultScreen = document.getElementById('result-screen')!;
const resultTitle = document.getElementById('result-title')!;
const resultDetail = document.getElementById('result-detail')!;
const pointerMessage = document.getElementById('pointer-lock-message')!;

function updateEffectiveStats(): void {
  const maxEn = GENERATORS[loadout.generator].maxEn;
  const regen = GENERATORS[loadout.generator].regen * LEGS[loadout.legs].regenMultiplier;
  const lock = FCS_PARTS[loadout.fcs].lockSeconds / LEGS[loadout.legs].lockMultiplier;
  const speed = LEGS[loadout.legs].speedMultiplier;
  const radius = FCS_PARTS[loadout.fcs].radiusFactor;
  document.getElementById('effective-stats')!.innerHTML = `
    <div>最大EN<br><strong>${maxEn}</strong></div>
    <div>EN回復率<br><strong>${regen.toFixed(2)} EN/秒</strong></div>
    <div>ロック所要時間<br><strong>${lock.toFixed(3)} 秒</strong></div>
    <div>水平移動速度倍率<br><strong>×${speed.toFixed(2)}</strong>（円半径 ${radius.toFixed(2)}D）</div>`;
}

function buildOptions(): void {
  const fcsBox = document.getElementById('fcs-options')!;
  const genBox = document.getElementById('generator-options')!;
  const legsBox = document.getElementById('legs-options')!;
  fcsBox.textContent = '';
  genBox.textContent = '';
  legsBox.textContent = '';
  (Object.keys(FCS_PARTS) as FcsId[]).forEach((id) => {
    const p = FCS_PARTS[id];
    const b = optionButton(id, p.label, p.pros, p.cons, `円半径${p.radiusFactor.toFixed(2)}D / 基本ロック${p.lockSeconds.toFixed(2)}秒`, loadout.fcs === id);
    b.addEventListener('click', () => { loadout.fcs = id; game.loadout = { ...loadout }; buildOptions(); });
    fcsBox.appendChild(b);
  });
  (Object.keys(GENERATORS) as GeneratorId[]).forEach((id) => {
    const p = GENERATORS[id];
    const b = optionButton(id, p.label, p.pros, p.cons, `最大EN${p.maxEn} / 回復${p.regen} EN/秒`, loadout.generator === id);
    b.addEventListener('click', () => { loadout.generator = id; game.loadout = { ...loadout }; buildOptions(); });
    genBox.appendChild(b);
  });
  (Object.keys(LEGS) as LegsId[]).forEach((id) => {
    const p = LEGS[id];
    const b = optionButton(id, p.label, p.pros, p.cons, `速度×${p.speedMultiplier} / 回復×${p.regenMultiplier} / ロック速度×${p.lockMultiplier}`, loadout.legs === id);
    b.addEventListener('click', () => { loadout.legs = id; game.loadout = { ...loadout }; buildOptions(); });
    legsBox.appendChild(b);
  });
  updateEffectiveStats();
}

function updateScreens(): void {
  garageScreen.classList.toggle('hidden', game.state !== 'garage');
  pauseScreen.classList.toggle('hidden', game.state !== 'paused');
  resultScreen.classList.toggle('hidden', game.state !== 'cleared' && game.state !== 'failed');
  hud.setVisible(game.state === 'playing' || game.state === 'paused');
  if (game.state === 'cleared' || game.state === 'failed') {
    const clear = game.state === 'cleared';
    resultTitle.textContent = clear ? '脱出成功' : '機体撃破';
    resultTitle.className = clear ? 'clear' : 'failed';
    resultDetail.textContent = clear
      ? `搬出ゲートを突破しました。経過時間 ${game.elapsedSeconds.toFixed(1)} 秒、制御砲台 ${game.openBarrierIds.size}/6。`
      : `HPが0になりました。経過時間 ${game.elapsedSeconds.toFixed(1)} 秒、制御砲台 ${game.openBarrierIds.size}/6。`;
  }
}

async function requestGamePointerLock(): Promise<boolean> {
  pointerLockRequested = true;
  try {
    const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (result && typeof result.then === 'function') await result;
    return document.pointerLockElement === canvas;
  } catch {
    return false;
  }
}

async function beginSortie(): Promise<void> {
  game.resetSortie(loadout, true);
  yaw = Math.PI / 2;
  pitch = -0.04;
  input.clearAll();
  updateScreens();
  const locked = await requestGamePointerLock();
  if (!locked && game.state === 'playing') {
    game.pause();
    input.clearAll();
    pointerMessage.textContent = 'ポインターロックを取得できませんでした。「再開する」を押して再試行してください。';
    updateScreens();
  }
}

async function resumeGame(): Promise<void> {
  input.clearAll();
  game.resume();
  updateScreens();
  const locked = await requestGamePointerLock();
  if (!locked && game.state === 'playing') {
    game.pause();
    pointerMessage.textContent = 'ポインターロックを取得できませんでした。もう一度「再開する」を押してください。';
    updateScreens();
  } else {
    pointerMessage.textContent = 'ポインターロック中のみ操作できます。';
  }
}

function returnToGarage(): void {
  game.resetSortie(loadout, false);
  game.state = 'garage';
  input.clearAll();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  updateScreens();
}

document.getElementById('sortie-button')!.addEventListener('click', () => void beginSortie());
document.getElementById('resume-button')!.addEventListener('click', () => void resumeGame());
document.getElementById('restart-button')!.addEventListener('click', () => void beginSortie());
document.getElementById('garage-button')!.addEventListener('click', returnToGarage);
document.getElementById('result-restart-button')!.addEventListener('click', () => void beginSortie());
document.getElementById('result-garage-button')!.addEventListener('click', returnToGarage);

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && game.state === 'playing') {
    game.pause();
    input.clearAll();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    pointerMessage.textContent = 'Escにより一時停止しました。';
    updateScreens();
  }
});

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && game.state === 'playing') {
    game.pause();
    input.clearAll();
    pointerMessage.textContent = 'ポインターロックが解除されたため一時停止しました。';
    updateScreens();
  }
});
document.addEventListener('pointerlockerror', () => {
  if (game.state === 'playing') {
    game.pause();
    input.clearAll();
    pointerMessage.textContent = 'ポインターロック要求が拒否されました。「再開する」で再試行してください。';
    updateScreens();
  }
});
window.addEventListener('blur', () => {
  if (game.state === 'playing') {
    game.pause();
    input.clearAll();
    updateScreens();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') {
    game.pause();
    input.clearAll();
    updateScreens();
  }
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas || game.state !== 'playing') return;
  yaw += event.movementX * 0.00215;
  pitch -= event.movementY * 0.00215;
  pitch = Math.max(-1.25, Math.min(1.25, pitch));
});

window.addEventListener('resize', () => {
  renderer.resize(window.innerWidth, window.innerHeight);
});
renderer.resize(window.innerWidth, window.innerHeight);

(window as unknown as { __AK2__: { getSnapshot: () => Record<string, unknown> } }).__AK2__ = {
  getSnapshot: () => game.getSnapshot(),
};

buildOptions();
updateScreens();

let lastTime = performance.now();
let accumulator = 0;
function frame(now: number): void {
  const realDt = Math.min(0.5, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  const width = window.innerWidth;
  const height = window.innerHeight;

  if (game.state === 'playing') {
    accumulator = Math.min(accumulator + realDt, 0.75);
    let firstStep = true;
    while (accumulator >= SIMULATION_STEP) {
      const control = input.snapshot(yaw, pitch, width, height, firstStep);
      game.step(SIMULATION_STEP, control);
      firstStep = false;
      accumulator -= SIMULATION_STEP;
      if (game.state !== 'playing') {
        accumulator = 0;
        input.clearAll();
        updateScreens();
        break;
      }
    }
  } else {
    accumulator = 0;
    input.clearTransient();
  }

  if (game.state === 'playing' || game.state === 'paused') hud.update(game, yaw, pitch, width, height);
  renderer.render(game, yaw, pitch, realDt, game.state === 'garage');
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
