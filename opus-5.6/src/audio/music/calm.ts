/** 格納庫の曲と、出撃結果の短い曲 */
import type { LayerLevels, Rig } from './Rig';
import { bassNote, chords, hits, ladder, melody, voicing } from './notation';

export const GARAGE_BPM = 78;
const PHRASE = 128;
const GARAGE = [
  { chords: chords('Em7 Cmaj7 G D'), bell: melody('E5:6 E5:6 B5:20 | -:16 G5:8 E5:8 | D5:12 B4:20 | -:16 F#5:16') },
  { chords: chords('Am7 Em7 Fmaj7 Bsus4'), bell: melody('C6:12 B5:4 G5:16 | -:8 B4:8 E5:16 | A5:12 G5:4 E5:16 | F#5:16 -:16') },
  { chords: chords('Cadd9 D Bm7 Em7'), bell: melody('G5:6 G5:6 D6:20 | -:8 A5:8 F#5:16 | B5:12 A5:4 F#5:16 | G5:8 F#5:8 E5:16') },
  { chords: chords('Am7 Cmaj7 Em7 Em7'), bell: melody('E5:16 C5:16 | -:16 B4:16 | E5:6 E5:6 B5:20 | -:32') },
] as const;
const GARAGE_PERC = hits('4.......3..2....4.....2.3.......');
const GARAGE_HEART = hits('8.............5.8...............');

export const garageLevels: LayerLevels = { pad: 0.95, sub: 0.6, bell: 1.15, arp: 0.4, perc: 0.6, drums: 0.4 };

export function garageStep(rig: Rig, step: number, at: number, seconds: number): void {
  const phrase = Math.floor(step / PHRASE), part = GARAGE[phrase % GARAGE.length], local = step % PHRASE, p = local % 32;
  const harmony = part.chords[Math.floor(local / 32)];
  if (p === 0) {
    rig.pad.chord(at, voicing(harmony, 52), 1, 0.12);
    rig.sub.note(at, bassNote(harmony), seconds * 28, 0.9);
  }
  for (const n of part.bell) if (n.step === local) rig.hit('bell', 'bell', at, { velocity: 0.75, rate: 2 ** ((n.midi - 64) / 12), pan: Math.sin(step) * 0.35 });
  // 2巡目から静かな分散和音と鼓動が加わる
  if (phrase >= 2 && local % 4 === 2) rig.arp.note(at, ladder(harmony, 64, [0, 2, 4, 3, 5, 2, 1, 3][(local >> 2) % 8]), seconds * 1.4, 0.7, 0.45);
  if (phrase >= 1) rig.hit('drums', 'kick', at, { velocity: GARAGE_HEART[p] * 0.7, rate: 0.85 });
  rig.hit('perc', p % 5 === 0 ? 'pipeHit' : 'ratchet', at, { velocity: GARAGE_PERC[p] * (0.7 + Math.random() * 0.3), pan: Math.sin(step * 1.7) * 0.7, rate: 0.8 });
}

/** 結果画面: 短い曲を演奏し終えたら、格納庫の曲へ静かにつながる */
interface Jingle { bpm: number; steps: number; levels: LayerLevels; play(rig: Rig, step: number, at: number, seconds: number): void }

const VICTORY_LEAD = melody('E5:4 G5:4 C6:8 | D6:6 C6:2 A5:4 F#5:4 | G#5:4 B5:4 E6:24');
const VICTORY_CHORDS = chords('C D E E');
const DEFEAT_LEAD = melody('B4:8 Bb4:8 | A4:8 F4:8 | E4:28');
const DEFEAT_CHORDS = chords('Em Fmaj7 Em');
const guitarRate = (midi: number): number => 2 ** ((midi - 28) / 12);

export const VICTORY: Jingle = {
  bpm: 132, steps: 80,
  levels: { drums: 1.25, sub: 1.2, growl: 0.6, pad: 1.4, riff: 1.35, lead: 1.6, arp: 1.3, bell: 1.3 },
  play(rig, step, at, seconds) {
    const bar = Math.floor(step / 16), beat = step % 16, harmony = VICTORY_CHORDS[Math.min(bar, 3)], root = bassNote(harmony);
    if (beat === 0 && bar < 3) {
      rig.pad.chord(at, voicing(harmony, 55), 1.2, 0.02);
      rig.sub.note(at, root, seconds * (bar === 2 ? 40 : 15), 1);
      rig.growl.note(at, root, seconds * (bar === 2 ? 24 : 12), 0.8, 1);
      rig.hit('riff', 'powerChord', at, { velocity: 0.9, rate: guitarRate(root), choke: seconds * (bar === 2 ? 40 : 15) });
      rig.hit('drums', 'crash', at, { velocity: bar === 2 ? 0.7 : 0.4 });
    }
    if (bar < 2 && beat % 4 === 0) rig.hit('drums', 'kick', at, { velocity: 1 });
    if (bar < 2 && beat % 8 === 4) rig.hit('drums', 'snare', at, { velocity: 0.8 });
    if (bar === 1 && beat >= 10) rig.hit('drums', 'snare', at, { velocity: 0.4 + (beat - 10) * 0.1 });
    if (bar === 2 && beat === 0) { rig.hit('drums', 'kick', at, { velocity: 1 }); rig.hit('drums', 'slam', at, { velocity: 1 }); }
    if (step < 56) rig.arp.note(at, ladder(harmony, 64, beat % 8), seconds * 0.8, 0.8, 1.1);
    for (const n of VICTORY_LEAD) if (n.step === step) {
      rig.lead.note(at, n.midi, n.length * seconds * 0.95, 1, 1.2);
      rig.hit('bell', 'bell', at, { velocity: 0.7, rate: 2 ** ((n.midi - 64) / 12) });
    }
    if (step === 72) rig.pad.release(at);
  },
};

export const DEFEAT: Jingle = {
  bpm: 84, steps: 72,
  levels: { drums: 1.2, sub: 1.1, growl: 0.95, pad: 1.4, riff: 1, lead: 1.25, bell: 1.1 },
  play(rig, step, at, seconds) {
    const bar = Math.floor(step / 16), harmony = DEFEAT_CHORDS[Math.min(bar, 2)], root = bassNote(harmony);
    if (step === 0) rig.hit('drums', 'subDrop', at, { velocity: 1 });
    if (step % 16 === 0 && bar < 3) {
      rig.pad.chord(at, voicing(harmony, 50), 1.1, 0.25);
      rig.sub.note(at, root, seconds * (bar === 2 ? 28 : 15), 1);
      rig.growl.note(at, root, seconds * 10, 0.8, 0.5);
      rig.hit('drums', 'slam', at, { velocity: 1 - bar * 0.12, rate: 0.72 });
    }
    if (step === 32) rig.hit('riff', 'powerChord', at, { velocity: 0.8, choke: 2.6 });
    for (const n of DEFEAT_LEAD) if (n.step === step) {
      rig.lead.note(at, n.midi, n.length * seconds * 0.95, 0.9, 0.55);
      rig.hit('bell', 'bell', at, { velocity: 0.6, rate: 2 ** ((n.midi - 76) / 12) });
    }
    if (step === 60) rig.pad.release(at);
  },
};
