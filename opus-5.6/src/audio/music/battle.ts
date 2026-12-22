/**
 * 戦闘曲「SHIFT CHANGE」— 172 BPM、ホ短調。
 * 16小節の展開部6つを順に進み、2巡目は旋律の音域と打楽器を変える。
 * 編成の厚みは戦況（intensity 0..1）で決まり、曲の進行そのものは止まらない。
 */
import type { LayerLevels, Rig } from './Rig';
import { bassNote, chords, hits, ladder, melody, riff, voicing, type Chord, type Note } from './notation';

export const BATTLE_BPM = 172;
const STEPS_PER_SECTION = 256;
/** 打楽器・低音の型は2小節で1巡する */
const PATTERN = 32;

interface Groove { kick: number[]; snare: number[]; ghost: number[]; hat: number[]; open: number[]; ride: number[]; perc: number[]; slam?: number[] }
const groove = (g: Partial<Record<keyof Groove, string>>): Groove => ({
  kick: hits(g.kick ?? ''), snare: hits(g.snare ?? ''), ghost: hits(g.ghost ?? ''), hat: hits(g.hat ?? ''),
  open: hits(g.open ?? ''), ride: hits(g.ride ?? ''), perc: hits(g.perc ?? ''), slam: g.slam ? hits(g.slam) : undefined,
});

const ROLL = groove({
  kick: ' 9.........8.....9.....6...8.....', snare: '....9.......9.......9.......9...', ghost: '.......4.3.....4...3...4.3....54',
  hat: '7.4.6.4.7.4.6.4.7.4.6.4.7.4.6.43', open: '..............6...............5.', perc: '..5.....4..6......5...4..6..4...',
});
const CHOP = groove({
  kick: '9.8.......8.8...9.8.......8..7..', snare: '....9.......9.......9..5....9..5', ghost: '.......5.4.....4..4....4.5....54',
  hat: '7353735373537353735373537353735 3', open: '......6...............6.........', ride: '7...6...7...6...7...6...7...6...', perc: '...5..4....5..4....5..4..5.4.5..',
});
const LIFT = groove({
  kick: '9.....7...8.....9.....7...8..6..', snare: '....9.......9.......9.......9...', ghost: '..3....4.3....3...3....4.3..3..4',
  hat: '6.5.6.5.6.5.6.5.6.5.6.5.6.5.6.55', open: '..6...6...6...6...6...6...6...6.', ride: '8.6.7.6.8.6.7.6.8.6.7.6.8.6.7.6.', perc: '5.....5.....5...5.....5...5.....',
});
const HALF = groove({
  kick: '9...............9.....6.........', slam: '........9...............9.......', ghost: '..............3...............43',
  hat: '5...3...5...3...5...3...5...3.33', perc: '...5..4...5..4.....5..4..5..4..4',
});
const FORGE = groove({
  kick: '9..8......8.8...9..8....8.8.....', snare: '....9.......9..4....9..4....9.66', ghost: '..4....5.4....4..4.....4.4......',
  hat: '7464746474647464746474647464746 4', open: '..........7...............7.....', ride: '9.6.8.6.9.6.8.6.9.6.8.6.9.6.8.6.', perc: '6..6..6...6..6..6..6..6...6..6.6',
});
const FILL = { snare: hits('9..99..99.99999 9'), tom: hits('..7...7...8..8.8'), kick: hits('9.....9...9.....') };

interface Section {
  chords: Chord[];
  groove: Groove;
  bass: (Note | null)[];
  growl: (Note | null)[];
  arp: readonly number[];
  chug?: number[];
  power?: (Note | null)[];
  lead?: Note[];
  bell?: Note[];
  mix: LayerLevels;
  /** 指定した小節から加わる層。展開部の中にも起伏を作る */
  enter?: LayerLevels;
}

const arpeggio = (text: string): number[] => [...text].map((c) => (c === '.' ? -1 : Number(c)));

const SECTIONS: readonly Section[] = [
  { // 始動: 低音と打点だけで緊張を置く
    chords: chords('Em7 Em7 Cmaj7 D Em7 Em7 Am7 Bm7'), groove: ROLL,
    bass: riff('0-----0.0-....c-0-----0.0---a-7-'), growl: riff('0-..0-..0-0-..c-0-..0-..0-0-a-7-'),
    arp: arpeggio('0.2.1.3.2.4.3.2.'), chug: hits('8..7..7.8..7..7.8..7..7.8..7.77.'),
    mix: { drums: 1, perc: 1, sub: 1, growl: 0.75, arp: 0.85, pad: 0.9, riff: 0.7, bell: 0.5 },
    enter: { growl: 4, riff: 8 },
    bell: melody('-:32 | -:32 | E5:8 G5:8 B5:16 | -:32 | -:32 | -:32 | E5:8 D5:8 C5:16 | B4:16 D5:16'),
  },
  { // 圧延: 主題
    chords: chords('Em F Em D Em F G B'), groove: CHOP,
    bass: riff('0-0.0-..0-0.c-a-0-0.0-..7-5-7-a-'), growl: riff('0-0.0-c-0-0.c-a-0-0.0-c-7-5-7-a-'),
    arp: arpeggio('0213243121324354'), chug: hits('9.77.8.77.77.8.79.77.8.77.......'), power: riff('..........................0-----'),
    mix: { drums: 1, perc: 0.8, sub: 1, growl: 1, arp: 0.6, pad: 0.6, riff: 1, lead: 1 },
    lead: melody(`E4:3 E4:3 B4:6 A4:4 | G4:4 F#4:2 G4:2 E4:8 | C5:6 A4:2 F4:4 A4:4 | C5:3 B4:3 A4:2 G4:8
      B4:6 E5:6 D5:4 | B4:8 -:4 G4:2 A4:2 | A4:6 F#4:6 D4:4 | A4:12 B4:4
      E5:3 D5:3 B4:6 G4:4 | A4:4 B4:4 E4:8 | F5:6 E5:2 C5:8 | A4:4 C5:4 F5:8
      G5:6 F#5:2 D5:4 B4:4 | D5:8 G5:8 | F#5:8 D#5:8 | B4:12 -:4`),
  },
  { // 搬送: 長音の旋律と分散和音で視界が開く
    chords: chords('Cadd9 D Em7 G Cadd9 D Bsus4 B'), groove: LIFT,
    bass: riff('0-------0---7---0-------c---7---'), growl: riff('0---..0-....7-..0---..0-....c-7-'),
    arp: arpeggio('0123456543214321'), power: riff('0---------------0-------------..'),
    mix: { drums: 0.92, perc: 0.7, sub: 1, growl: 0.6, arp: 1, pad: 1, riff: 0.6, lead: 0.95 },
    enter: { growl: 8, riff: 8 },
    lead: melody(`E5:12 G5:4 | F#5:6 E5:2 D5:8 | F#5:12 A5:4 | G5:6 F#5:2 E5:8 | G5:8 B5:8 | A5:4 G5:4 F#5:8 | D5:16 | B4:8 D5:8
      E5:6 F#5:2 G5:8 | C6:8 B5:8 | A5:12 F#5:4 | D5:8 A5:8 | B5:16 | A5:8 F#5:8 | D#5:16 | F#5:12 -:4`),
  },
  { // 停電: 半分の拍。鐘が主題の断片を鳴らす
    chords: chords('Am7 Em7 F Em7 Am7 C Fmaj7 B7'), groove: HALF,
    bass: riff('0-------------------------------'), growl: riff('0-------....7---0-------....c-a-'),
    arp: arpeggio('0...2...4...3...'), power: riff('0-------------..................'),
    mix: { drums: 1, perc: 1, sub: 1, growl: 0.7, arp: 0.9, pad: 1, riff: 0.8, bell: 1 },
    enter: { arp: 4, growl: 8, riff: 8 },
    bell: melody(`E5:6 E5:6 B5:20 | A5:8 G5:8 F#5:8 E5:8 | C6:16 A5:16 | G5:8 F#5:8 E5:16
      E5:6 E5:6 B5:20 | C6:12 B5:4 G5:16 | A5:16 E5:16 | D#5:16 F#5:16`),
  },
  { // 炉心: 最高潮
    chords: chords('Em G F C Em Bb C B'), groove: FORGE,
    bass: riff('0-00c-0.0-00a-0.0-00c-0.7-7.a-c-'), growl: riff('0-00c-0-0-00a-0-0-00c-0-7-7-a-c-'),
    arp: arpeggio('0421042153125312'), chug: hits('....7788....77.8....7788..8.8.88'), power: riff('0---....0---....0---............'),
    mix: { drums: 1, perc: 0.8, sub: 1, growl: 1, arp: 0.75, pad: 0.8, riff: 1, lead: 1 },
    lead: melody(`E5:3 G5:3 B5:6 A5:2 G5:2 | B5:4 A5:2 G5:2 E5:8 | D5:3 G5:3 B5:6 A5:2 B5:2 | D6:8 B5:8
      C6:3 A5:3 F5:6 G5:2 A5:2 | C6:6 B5:2 A5:8 | G5:12 E5:4 | C5:4 E5:4 G5:8
      E5:3 G5:3 B5:6 A5:2 G5:2 | E6:8 D6:4 B5:4 | D6:3 Bb5:3 F5:6 D5:4 | F5:8 Bb5:8
      C6:6 B5:2 G5:4 E5:4 | G5:8 C6:8 | B5:12 A5:4 | F#5:8 D#5:8`),
  },
  { // 脱出: 全音上へ転調
    chords: chords('F#m D A E F#m D C#m B'), groove: LIFT,
    bass: riff('0---0-7-c---7-0-0---0-7-c-a-7-5-'), growl: riff('0-..0-7-c-..7-0-0-..0-7-c-a-7-5-'),
    arp: arpeggio('0246135024613546'), chug: hits('..........7.7.88........77.77.7.'), power: riff('0-------........0-------........'),
    mix: { drums: 1, perc: 0.8, sub: 1, growl: 0.85, arp: 0.95, pad: 0.9, riff: 0.9, lead: 1 },
    lead: melody(`C#5:6 F#5:6 A5:4 | G#5:6 F#5:2 C#5:8 | A5:6 F#5:6 D5:4 | F#5:8 A5:8 | E5:6 A5:6 C#6:4 | B5:6 A5:2 E5:8 | G#5:12 F#5:4 | E5:8 B4:8
      C#6:6 A5:6 F#5:4 | G#5:4 A5:4 C#6:8 | D6:12 C#6:4 | A5:8 F#5:8 | G#5:6 E5:6 C#5:4 | E5:8 G#5:8 | F#5:16 | D#5:8 B4:8`),
  },
];

const ramp = (x: number, from: number, to: number): number => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** 戦況に応じた層の厚み。静かな間も低音・和音・鉄の打点で進行を保つ */
export function battleLevels(step: number, intensity: number): LayerLevels {
  const { mix, enter } = SECTIONS[Math.floor(step / STEPS_PER_SECTION) % SECTIONS.length], x = intensity;
  const bar = Math.floor((step % STEPS_PER_SECTION) / 16);
  const scale = (name: keyof LayerLevels, amount: number): number => (bar < (enter?.[name] ?? 0) ? 0 : (mix[name] ?? 0) * amount);
  return {
    pad: scale('pad', 0.75 + 0.25 * ramp(x, 0, 0.5)),
    sub: scale('sub', 0.55 + 0.45 * ramp(x, 0.05, 0.4)),
    perc: scale('perc', 0.6 + 0.4 * ramp(x, 0, 0.4)),
    bell: scale('bell', 1 - 0.4 * ramp(x, 0.4, 0.9)),
    arp: scale('arp', 0.5 + 0.5 * ramp(x, 0.08, 0.45)),
    drums: scale('drums', 0.95 * ramp(x, 0.14, 0.4) + 0.05 * ramp(x, 0.6, 1)),
    growl: scale('growl', ramp(x, 0.25, 0.6)),
    riff: scale('riff', ramp(x, 0.42, 0.75)),
    lead: scale('lead', ramp(x, 0.36, 0.66)),
  };
}

const guitarRate = (midi: number): number => 2 ** ((midi - 28) / 12);

export function battleStep(rig: Rig, step: number, at: number, seconds: number, intensity: number): void {
  const index = Math.floor(step / STEPS_PER_SECTION), section = SECTIONS[index % SECTIONS.length], cycle = Math.floor(index / SECTIONS.length);
  const local = step % STEPS_PER_SECTION, p = local % PATTERN, bar = Math.floor(local / 16), beat = local % 16;
  const harmony = section.chords[Math.floor(local / PATTERN)], root = bassNote(harmony), g = section.groove;
  const filling = bar === 15 || (bar === 7 && beat >= 8), half = !!g.slam;

  // ドラム
  const kick = filling && !half ? FILL.kick[beat] : g.kick[p];
  if (kick) { rig.hit('drums', 'kick', at, { velocity: kick }); rig.pump(at); }
  if (filling && !half) {
    rig.hit('drums', 'snare', at, { velocity: FILL.snare[beat] * (0.55 + 0.4 * (beat / 15)) });
    rig.hit('drums', 'tom', at, { velocity: FILL.tom[beat], pan: beat / 8 - 1, rate: 1.5 - beat * 0.045 });
  } else {
    rig.hit('drums', 'snare', at, { velocity: g.snare[p] ?? 0 });
    rig.hit('drums', 'slam', at, { velocity: g.slam?.[p] ?? 0 });
  }
  const swing = step % 2 === 1 ? seconds * 0.06 : 0, human = 0.85 + Math.random() * 0.15;
  rig.hit('drums', 'ghost', at + swing, { velocity: (g.ghost[p] ?? 0) * human, pan: 0.12 });
  rig.hit('drums', 'hat', at + swing, { velocity: (g.hat[p] ?? 0) * human * 0.62, pan: -0.22 });
  rig.hit('drums', 'hatOpen', at, { velocity: (g.open[p] ?? 0) * 0.42, pan: 0.25 });
  if (intensity > 0.55) rig.hit('drums', 'ride', at, { velocity: (g.ride[p] ?? 0) * human * 0.55, pan: 0.32 });
  if (local === 0 || (local === 128 && !half)) rig.hit('drums', 'crash', at, { velocity: 0.42, pan: local ? 0.3 : -0.3 });

  // 工場の打楽器。2巡目は拍をずらして表情を変える
  const metal = g.perc[(p + (cycle % 2) * 6) % PATTERN] ?? 0;
  rig.hit('perc', (['pipeHit', 'ratchet', 'plateHit'] as const)[(p + bar) % 3], at + swing, { velocity: metal * human, pan: Math.sin(step * 2.1) * 0.6 });
  if (half && beat % 4 === 2) rig.hit('perc', 'ratchet', at, { velocity: 0.3, pan: -0.5 });

  // 低音
  const sub = section.bass[p], growl = section.growl[p];
  if (sub) rig.sub.note(at, root + sub.midi, sub.length * seconds * 0.92, 1);
  if (growl) rig.growl.note(at, root + growl.midi, growl.length * seconds * 0.85, 0.85, 0.6 + 0.6 * intensity + 0.35 * Math.sin(step * 0.39));

  // 和音・分散和音
  if (p === 0) rig.pad.chord(at, voicing(harmony, 55), 1);
  const degree = section.arp[(local + (cycle % 2) * 3) % section.arp.length];
  if (degree >= 0) rig.arp.note(at, ladder(harmony, 64, degree), seconds * 0.7, beat % 4 === 0 ? 1 : 0.72, 0.6 + 0.55 * (0.5 - 0.5 * Math.cos((local / STEPS_PER_SECTION) * 4 * Math.PI)));

  // ギター
  const chug = section.chug?.[p], power = section.power?.[p];
  if (chug) for (const side of [-1, 1]) rig.hit('riff', 'chug', at + (side > 0 ? 0.004 : 0), { velocity: chug * 0.8, pan: side * 0.55, rate: guitarRate(root) * (1 + side * 0.002) });
  if (power) rig.hit('riff', 'powerChord', at, { velocity: 0.8, rate: guitarRate(root + power.midi), choke: power.length * seconds * 0.95 });

  // 旋律
  for (const n of section.lead ?? []) if (n.step === local) {
    const up = cycle % 2 === 1 && n.midi < 72 ? 12 : 0;
    rig.lead.note(at, n.midi + up, n.length * seconds * 0.9, 0.9, 0.85 + 0.3 * intensity);
  }
  for (const n of section.bell ?? []) if (n.step === local) rig.hit('bell', 'bell', at, { velocity: 0.8, rate: 2 ** ((n.midi - 64) / 12), pan: Math.sin(step) * 0.3 });

  // 次の展開への予告
  if (local === STEPS_PER_SECTION - 32) rig.hit('drums', 'riser', at, { velocity: 0.32 });
  if (half && local === 0) rig.hit('drums', 'subDrop', at, { velocity: 0.7 });
}
