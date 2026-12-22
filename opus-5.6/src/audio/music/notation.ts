/** 楽譜の表記と音高の計算 */

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY: Record<string, readonly number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], '7': [0, 4, 7, 10],
  m9: [0, 3, 7, 10, 14], add9: [0, 4, 7, 14], sus4: [0, 5, 7], dim: [0, 3, 6],
};

export interface Chord { root: number; tones: readonly number[] }

/** 和音名（例: F#m7）を根音の音名番号と構成音へ */
function chord(name: string): Chord {
  const m = /^([A-G])([#b]?)(.*)$/.exec(name);
  if (!m || !(m[3] in QUALITY)) throw new Error(`和音名を解釈できません: ${name}`);
  return { root: (PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, tones: QUALITY[m[3]] };
}
export const chords = (names: string): Chord[] => names.split(/\s+/).map(chord);

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** 低音弦の範囲（E1〜D#2）に置いた根音 */
export const bassNote = (c: Chord): number => 28 + ((c.root - 4 + 12) % 12);

/** 中音域に密集させた和音の配置 */
export function voicing(c: Chord, low: number): number[] {
  return c.tones.map((t) => low + ((((c.root + t - low) % 12) + 12) % 12)).sort((a, b) => a - b);
}

/** 構成音を low から上へ積み上げた梯子の i 番目 */
export function ladder(c: Chord, low: number, i: number): number {
  const v = voicing(c, low);
  return v[i % v.length] + 12 * Math.floor(i / v.length);
}

export interface Note { step: number; midi: number; length: number }

/** "E5:6 -:2 B4:8 | ..." → 16分音符単位の旋律。| は小節の目印で意味を持たない */
export function melody(text: string): Note[] {
  const notes: Note[] = [];
  let step = 0;
  for (const token of text.split(/[\s|]+/).filter(Boolean)) {
    const m = /^(?:([A-G])([#b]?)(\d)|-):(\d+)$/.exec(token);
    if (!m) throw new Error(`旋律を解釈できません: ${token}`);
    const length = Number(m[4]);
    if (m[1]) notes.push({ step, midi: PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12, length });
    step += length;
  }
  return notes;
}

/** 打点列: 1〜9 = 強さ、. = 休み */
export const hits = (text: string): number[] => [...text.replace(/\s/g, '')].map((c) => (c === '.' ? 0 : Number(c) / 9));

/** 低音列: 0〜9,a,b,c = 根音からの半音、- = 前の音を伸ばす、. = 休み */
export function riff(text: string): (Note | null)[] {
  const cells = [...text.replace(/\s/g, '')];
  return cells.map((c, step) => {
    if (c === '-' || c === '.') return null;
    let length = 1;
    while (cells[step + length] === '-') length++;
    return { step, midi: parseInt(c, 16), length };
  });
}
