import { PLAYER } from '../config/params';
import { clamp } from '../core/math';
import type { MissionResult } from './contract';

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D';
export interface RankItem { label: string; points: number; max: number; basis: string }
export interface RankReport { rank: Rank | null; total: number; items: RankItem[] }

/** 満点になる時間と 0 点になる時間 [s] */
const TIME_BEST = 600, TIME_WORST = 1500;

/** 実績値だけから算出する評価。脱出に成功した場合のみ等級を付ける。 */
export function evaluate(r: MissionResult, totalEnemies: number): RankReport {
  const accuracy = r.shotsFired > 0 ? r.shotsHit / r.shotsFired : 0;
  const part = (label: string, ratio: number, max: number, basis: string): RankItem =>
    ({ label, points: Math.round(clamp(ratio, 0, 1) * max), max, basis });
  const items = [
    part('残存装甲', r.hp / PLAYER.maxHp, 30, `HP ${PLAYER.maxHp} で満点`),
    part('作戦時間', (TIME_WORST - r.elapsedSeconds) / (TIME_WORST - TIME_BEST), 25, `${TIME_BEST / 60} 分以内で満点`),
    part('命中率', accuracy / 0.8, 25, '80% 以上で満点'),
    part('撃破率', r.enemiesDestroyed / Math.max(1, totalEnemies), 20, `全 ${totalEnemies} 体で満点`),
  ];
  const total = items.reduce((a, i) => a + i.points, 0);
  const rank: Rank = total >= 85 ? 'S' : total >= 70 ? 'A' : total >= 55 ? 'B' : total >= 40 ? 'C' : 'D';
  return { rank: r.outcome === 'cleared' ? rank : null, total, items };
}
