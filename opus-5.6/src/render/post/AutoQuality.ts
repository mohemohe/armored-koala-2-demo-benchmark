/** 実測フレーム時間から品質段階と解像度倍率を選ぶ。頻繁に往復しないよう、上げる判断ほど慎重に行う。 */
import type { QualityLevel } from '../context';

export interface QualityStep { level: QualityLevel; scale: number }

/** 軽い順。解像度を先に下げ、足りなければ段階を下げる */
const LADDER: readonly QualityStep[] = [
  { level: 'low', scale: 0.42 }, { level: 'low', scale: 0.5 }, { level: 'low', scale: 0.6 }, { level: 'medium', scale: 0.7 }, { level: 'medium', scale: 0.85 },
  { level: 'high', scale: 0.85 }, { level: 'high', scale: 1 },
];
const SOFTWARE_START = 1;
const SLOW_MS = 21, FAST_MS = 17.4;
/** 判定に使う標本の長さ(秒)と最少枚数、段階変更後に様子を見る時間(秒)、最初に上げるまでの時間(秒) */
const WINDOW = 1.6, MIN_FRAMES = 6, SETTLE = 2.5, FIRST_RAISE = 14;
/**
 * 垂直同期があると、少し下げただけでは間隔が変わらない。GIVE_UP 段ぶん続けて下げても USEFUL の割合まで縮まなければ、
 * 描画以外が律速とみなして元へ戻し、しばらく下げない(秒)。繰り返すたびに HOLD_GROW 倍に延ばす
 */
const USEFUL = 0.93, GIVE_UP = 3, HOLD = 60, HOLD_GROW = 4;
/** これより長い間隔はタブ切り替えなどの中断とみなす(ms) */
const PAUSE_MS = 3000;

export class AutoQuality {
  private index: number;
  private readonly frames: number[] = [];
  private time = 0;
  private settle = SETTLE;
  private good = 0;
  private raiseAfter = FIRST_RAISE;
  private raised = false;
  /** 続けて下げている間の、始まりの段階とその時のフレーム時間 */
  private trial: { from: number; ms: number } | null = null;
  private hold = 0;
  private nextHold = HOLD;

  constructor(software: boolean) { this.index = software ? SOFTWARE_START : LADDER.length - 1; }

  get step(): QualityStep { return LADDER[this.index]; }

  /** 実フレーム間隔(ms)を記録し、段階が変わったら true */
  sample(ms: number): boolean {
    if (ms <= 0 || ms > PAUSE_MS) return false;
    const dt = ms / 1000;
    this.hold = Math.max(0, this.hold - dt);
    if (this.settle > 0) { this.settle -= dt; return false; }
    this.time += dt; this.frames.push(ms);
    if (this.time < WINDOW || this.frames.length < MIN_FRAMES) return false;
    const span = this.time, typical = trimmedMean(this.frames);
    this.time = 0; this.frames.length = 0;
    return this.judge(typical, span);
  }

  private judge(ms: number, span: number): boolean {
    if (ms <= SLOW_MS) this.trial = null;
    else {
      this.good = 0;
      // 上げた直後に重くなったなら、次に上げるまでの猶予を大きく延ばす
      if (this.raised) { this.raiseAfter *= 3; this.raised = false; }
      if (this.hold > 0) return false;
      const t = this.trial;
      if (!t || ms <= t.ms * USEFUL) this.trial = { from: this.index, ms };
      else if (t.from - this.index >= GIVE_UP || this.index === 0) {
        // 表示の上限や CPU 側が原因。見た目を犠牲にしない
        this.trial = null; this.hold = this.nextHold; this.nextHold *= HOLD_GROW;
        return this.move(t.from - this.index);
      }
      return this.move(ms > SLOW_MS * 1.9 ? -2 : -1);
    }
    if (ms >= FAST_MS) { this.good = 0; return false; }
    this.good += span;
    if (this.good < this.raiseAfter) return false;
    this.good = 0; this.raised = this.index < LADDER.length - 1;
    return this.move(1);
  }

  private move(d: number): boolean {
    const next = Math.max(0, Math.min(LADDER.length - 1, this.index + d));
    if (next === this.index) return false;
    this.index = next; this.settle = SETTLE;
    return true;
  }
}

/** 遅い側の15%を除いた平均。読み込みなどの単発の引っ掛かりで画質を落とさない */
function trimmedMean(a: number[]): number {
  a.sort((x, y) => x - y);
  const n = Math.max(1, Math.ceil(a.length * 0.85));
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i];
  return s / n;
}

/** 描画装置がソフトウェア実装か */
export function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}
