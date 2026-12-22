import { clamp } from '../core/math';

export const dB = (v: number): number => 10 ** (v / 20);

/** 同じ音量設定でも楽曲が効果音より下に収まるようにする */
const MUSIC_TRIM = dB(-4);

/** 残響の素になるインパルス応答を生成する。時間とともに高域が先に消える。 */
function createImpulse(ctx: BaseAudioContext, seconds: number, brightness: number, reflections: readonly number[]): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.round(seconds * sr), buffer = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buffer.getChannelData(c);
    let s = 0, k = 1, level = 0;
    for (let i = 0; i < n; i++) {
      // 減衰と高域の消え方は緩やかなので、係数は 32 標本ごとに更新する
      if (i % 32 === 0) {
        const t = i / n;
        k = 1 - Math.exp((-2 * Math.PI * brightness * (1 - 0.85 * Math.sqrt(t))) / sr);
        level = (0.5 / Math.sqrt(k)) * Math.exp(-6.9 * t) * Math.min(1, i / (0.018 * sr));
      }
      s += (Math.random() * 2 - 1 - s) * k;
      d[i] = s * level;
    }
    reflections.forEach((sec, j) => {
      const at = Math.round((sec + (c === 0 ? 0 : 0.0031 * ((j % 3) - 1))) * sr);
      for (let i = 0; i < 60 && at + i < n; i++) d[at + i] += (Math.random() * 2 - 1) * Math.exp(-i / 14) * 0.9 * 0.82 ** j;
    });
  }
  return buffer;
}

/** 出力直前の軟らかい頭打ち。入力 ±2 までを受け、0.97 を超えない。 */
function ceilingCurve(): Float32Array<ArrayBuffer> {
  const n = 4097, knee = 0.72, top = 0.97, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
  }
  return curve;
}

/**
 * 音の合流点。
 *   効果音 → 圧縮 ┐
 *   残響(室/ホール) ┼→ 効果音量 ┐
 *   環境音         ┘            ├→ 主音量 → 停止フェード → リミッター → 頭打ち → 出力
 *   楽曲 → 圧縮 → ダッキング → 楽曲音量 ┘
 */
export class Mixer {
  readonly sfx: GainNode;
  readonly ambience: GainNode;
  readonly music: GainNode;
  /** 効果音の残響への送り口 */
  readonly reverb: GainNode;
  /** 楽曲の残響への送り口。曲が替わっても使い回す */
  readonly musicReverb: GainNode;
  private readonly room: GainNode;
  private readonly hall: GainNode;
  private readonly sfxVolume: GainNode;
  private readonly musicVolume: GainNode;
  private readonly musicDuck: GainNode;
  private readonly master: GainNode;
  private readonly gate: GainNode;

  constructor(private readonly ctx: BaseAudioContext) {
    const gain = (value: number): GainNode => new GainNode(ctx, { gain: value });
    this.sfx = gain(1);
    this.ambience = gain(1);
    this.music = gain(1);
    this.reverb = gain(1);
    this.musicReverb = gain(0.8);
    this.room = gain(0.5);
    this.hall = gain(0.3);
    this.sfxVolume = gain(1);
    this.musicVolume = gain(1);
    this.musicDuck = gain(1);
    this.master = gain(1);
    this.gate = gain(0);

    const glue = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 6, ratio: 2.5, attack: 0.009, release: 0.12 });
    this.sfx.connect(glue).connect(this.sfxVolume);
    this.ambience.connect(this.sfxVolume);
    this.reverb.connect(this.room).connect(new ConvolverNode(ctx, { buffer: createImpulse(ctx, 0.75, 7200, [0.007, 0.013, 0.019, 0.029, 0.041]) })).connect(this.sfxVolume);
    this.reverb.connect(this.hall).connect(new ConvolverNode(ctx, { buffer: createImpulse(ctx, 2.8, 4200, [0.023, 0.041, 0.067, 0.097, 0.139]) })).connect(this.sfxVolume);

    this.musicReverb.connect(new ConvolverNode(ctx, { buffer: createImpulse(ctx, 2.2, 5200, [0.017, 0.031, 0.053]) })).connect(this.music);
    const musicGlue = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 8, ratio: 2, attack: 0.02, release: 0.16 });
    // 銃声・命中音の芯がある帯域を楽曲側で譲る
    const pocket = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1900, Q: 0.7, gain: -3 });
    this.music.connect(musicGlue).connect(pocket).connect(this.musicDuck).connect(this.musicVolume);

    const limiter = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 2, ratio: 20, attack: 0.001, release: 0.09 });
    // 入力 ±2 を波形整形の定義域 ±1 に収める
    const half = gain(0.5), ceiling = new WaveShaperNode(ctx, { curve: ceilingCurve() });
    this.sfxVolume.connect(this.master);
    this.musicVolume.connect(this.master);
    this.master.connect(this.gate).connect(limiter).connect(half).connect(ceiling).connect(ctx.destination);
  }

  setVolumes(v: { master: number; bgm: number; sfx: number }): void {
    const t = this.ctx.currentTime, curve = (x: number): number => clamp(x, 0, 1) ** 1.6;
    this.master.gain.setTargetAtTime(curve(v.master), t, 0.03);
    this.sfxVolume.gain.setTargetAtTime(curve(v.sfx), t, 0.03);
    this.musicVolume.gain.setTargetAtTime(curve(v.bgm) * MUSIC_TRIM, t, 0.03);
  }

  /** 一時停止・復帰時に波形の段差を作らないための開閉 */
  setOpen(open: boolean, seconds: number): void {
    const g = this.gate.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(open ? 1 : 0, t, seconds / 4);
  }

  /** 大きな出来事の瞬間だけ楽曲を下げる。amount は下げ幅(dB) */
  duck(amount: number, hold: number, at: number): void {
    const g = this.musicDuck.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(dB(-amount), at, 0.012);
    g.setTargetAtTime(1, at + hold, 0.22);
  }

  setSpace(room: number, hall: number): void {
    const t = this.ctx.currentTime;
    this.room.gain.setTargetAtTime(room, t, 0.5);
    this.hall.gain.setTargetAtTime(hall, t, 0.5);
  }
}
