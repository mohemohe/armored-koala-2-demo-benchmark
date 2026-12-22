import { clamp } from '../core/math';
import { DEFAULT_SETTINGS, type UserSettings } from './contract';

const KEY = 'ak2.settings.v1';
const QUALITIES: readonly UserSettings['quality'][] = ['auto', 'low', 'medium', 'high', 'ultra'];

const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;

/** 保存値を読む。保存領域が使えない・壊れている場合は既定値で続行する。 */
export function loadSettings(): UserSettings {
  const d = DEFAULT_SETTINGS;
  let raw: Partial<UserSettings> = {};
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (parsed && typeof parsed === 'object') raw = parsed;
  } catch { /* 既定値を使う */ }
  return {
    sensitivity: num(raw.sensitivity, 0.2, 3, d.sensitivity),
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : d.invertY,
    quality: raw.quality && QUALITIES.includes(raw.quality) ? raw.quality : d.quality,
    master: num(raw.master, 0, 1, d.master),
    bgm: num(raw.bgm, 0, 1, d.bgm),
    sfx: num(raw.sfx, 0, 1, d.sfx),
  };
}

/** 保存できたかを返す（私的閲覧などで失敗しても設定自体は有効）。 */
export function saveSettings(s: UserSettings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
