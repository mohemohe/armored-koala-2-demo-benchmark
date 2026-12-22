import type { SectorTheme } from '../core/types';
import { LoopVoice } from './LoopVoice';
import type { Mixer } from './Mixer';
import type { SoundBank } from './SoundBank';
import type { OneShotId } from './soundMix';
import type { LoopId } from './synth/catalog';
import type { VoicePool } from './VoicePool';

type Bed = Extract<LoopId, `amb${string}`>;
type Accent = Extract<OneShotId, 'farClang' | 'creak' | 'drip' | 'steamBurst' | 'sparkBurst'>;

interface Scene {
  /** 持続する環境音の音量 0..1 */
  beds: Partial<Record<Bed, number>>;
  /** 散発音の出やすさ */
  accents: Partial<Record<Accent, number>>;
  /** 残響: 小さな部屋 / 大空間 */
  room: number;
  hall: number;
}

/** 環境音の基準音量 (dB) */
const BED_GAIN: Record<Bed, number> = { ambRumble: -23, ambVent: -29, ambPipes: -28, ambElectric: -33, ambFurnace: -25, ambWind: -27 };

const indoor = (beds: Scene['beds'], accents: Scene['accents'], room: number, hall: number): Scene => ({ beds, accents, room, hall });
const LARGE = { farClang: 3, creak: 2, drip: 1 } as const;

const SCENES: Record<SectorTheme | 'garage', Scene> = {
  garage: indoor({ ambRumble: 0.5, ambVent: 0.6, ambElectric: 0.6 }, { farClang: 1, drip: 0.5 }, 0.3, 0.35),
  dock: indoor({ ambRumble: 0.7, ambWind: 0.7, ambVent: 0.3 }, { farClang: 3, creak: 2, drip: 2 }, 0.25, 0.4),
  yard: indoor({ ambWind: 1, ambRumble: 0.4 }, { farClang: 2, creak: 2 }, 0.12, 0.22),
  road: indoor({ ambWind: 1, ambRumble: 0.5 }, { farClang: 2, creak: 1 }, 0.12, 0.25),
  mill: indoor({ ambRumble: 1, ambVent: 0.6, ambElectric: 0.3 }, { ...LARGE, steamBurst: 1 }, 0.25, 0.45),
  shaft: indoor({ ambRumble: 0.8, ambWind: 0.7, ambPipes: 0.3 }, { creak: 3, drip: 3, farClang: 2 }, 0.2, 0.7),
  assembly: indoor({ ambRumble: 0.7, ambVent: 0.7, ambElectric: 0.7 }, { farClang: 2, sparkBurst: 3, creak: 1 }, 0.3, 0.4),
  inspection: indoor({ ambVent: 0.9, ambElectric: 0.9, ambRumble: 0.4 }, { sparkBurst: 3, drip: 1 }, 0.5, 0.2),
  pipes: indoor({ ambPipes: 1, ambRumble: 0.6 }, { steamBurst: 4, drip: 4, creak: 1 }, 0.55, 0.25),
  power: indoor({ ambElectric: 1, ambRumble: 0.9, ambVent: 0.4 }, { sparkBurst: 4, farClang: 1 }, 0.35, 0.4),
  cooling: indoor({ ambPipes: 0.8, ambWind: 0.7, ambRumble: 0.6 }, { drip: 5, steamBurst: 2, creak: 1 }, 0.25, 0.6),
  exhaust: indoor({ ambVent: 1, ambWind: 0.8, ambRumble: 0.7 }, { creak: 2, farClang: 2, steamBurst: 1 }, 0.4, 0.45),
  underground: indoor({ ambRumble: 1, ambPipes: 0.7 }, { drip: 6, creak: 2, farClang: 1 }, 0.45, 0.45),
  mainhall: indoor({ ambRumble: 1, ambVent: 0.6, ambWind: 0.3 }, LARGE, 0.15, 0.7),
  warehouse: indoor({ ambRumble: 0.6, ambVent: 0.6, ambWind: 0.3 }, { creak: 3, farClang: 2, drip: 1 }, 0.25, 0.45),
  gate: indoor({ ambRumble: 1, ambElectric: 0.6, ambWind: 0.6 }, { farClang: 2, creak: 2 }, 0.2, 0.55),
  smelter: indoor({ ambFurnace: 1, ambRumble: 0.8 }, { steamBurst: 3, farClang: 2, sparkBurst: 1 }, 0.25, 0.5),
  corridor: indoor({ ambVent: 1, ambElectric: 0.5, ambRumble: 0.4 }, { drip: 2, sparkBurst: 2, creak: 1 }, 0.6, 0.15),
  control: indoor({ ambElectric: 1, ambVent: 0.7, ambRumble: 0.3 }, { sparkBurst: 2 }, 0.55, 0.1),
};
const ACCENT_INTERVAL = [3.5, 9] as const;

/** 区画の用途に応じた工場の気配。持続音の配合と、不規則な散発音からなる */
export class Ambience {
  private readonly beds = new Map<Bed, LoopVoice>();
  private scene: keyof typeof SCENES | null = null;
  private nextAccentAt = 0;

  constructor(private readonly ctx: BaseAudioContext, bank: SoundBank, private readonly mixer: Mixer, private readonly pool: VoicePool) {
    for (const id of Object.keys(BED_GAIN) as Bed[]) this.beds.set(id, new LoopVoice(ctx, bank, id, mixer, mixer.ambience, BED_GAIN[id], 0));
  }

  /** scene=null で環境音を消す */
  update(scene: keyof typeof SCENES | null): void {
    const now = this.ctx.currentTime, current = scene && SCENES[scene];
    if (scene !== this.scene) {
      this.scene = scene;
      this.nextAccentAt = now + 2;
      if (current) this.mixer.setSpace(current.room, current.hall);
    }
    for (const [id, loop] of this.beds) loop.set({ gain: current?.beds[id] ?? 0 }, 0.9);
    if (!current || now < this.nextAccentAt) return;
    this.nextAccentAt = now + ACCENT_INTERVAL[0] + Math.random() * (ACCENT_INTERVAL[1] - ACCENT_INTERVAL[0]);
    const list = Object.entries(current.accents) as [Accent, number][];
    let pick = Math.random() * list.reduce((sum, [, weight]) => sum + weight, 0);
    const chosen = list.find(([, weight]) => (pick -= weight) <= 0) ?? list[0];
    this.pool.play(chosen[0], { at: now, gain: 0.5 + Math.random() * 0.5, pan: (Math.random() * 2 - 1) * 0.8, cutoff: 2500 + Math.random() * 9000 });
  }

  silence(): void {
    this.scene = null;
    for (const loop of this.beds.values()) loop.silence();
  }
}
