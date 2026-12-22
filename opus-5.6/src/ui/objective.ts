import { PLAYER } from '../config/params';
import type { GuideNode, SimView, V3 } from '../core/types';

/** 現在の経由地から先で最初に達成すべき目標（未破壊の制御砲台、なければ脱出）。 */
export function nextGoal(sim: SimView): GuideNode | undefined {
  const { guide } = sim.stage;
  for (let i = sim.objective.guideIndex; i < guide.length; i++) {
    const n = guide[i];
    if (n.kind === 'exit' || (n.kind === 'control' && sim.enemies.some((e) => e.id === n.controlId && e.alive))) return n;
  }
  return undefined;
}

/** 案内の矢印・距離・標識が指す点 */
export interface Waypoint { pos: V3; /** 目標そのもの（制御砲台）を指しているか */ onTurret: boolean; /** 射線が通っていて、敵としての標識が付く */ marked: boolean; label: string }

/**
 * 制御砲台の節点は狙える位置を示す。そこへ着く（または砲台と射線が通る）までは狙える位置へ、
 * それ以後は砲台そのものへ案内する。
 */
export function waypoint(sim: SimView): Waypoint | null {
  const node = sim.stage.guide[sim.objective.guideIndex];
  if (!node) return null;
  const pos = { x: node.pos[0], y: node.pos[1] + PLAYER.height / 2, z: node.pos[2] }, p = sim.player.pos;
  const turret = node.kind === 'control' ? sim.enemies.find((e) => e.id === node.controlId) : undefined;
  if (!turret?.alive) return { pos, onTurret: false, marked: false, label: node.label };
  if (turret.los || Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z) < 10) return { pos: turret.pos, onTurret: true, marked: turret.los, label: node.label };
  return { pos, onTurret: false, marked: false, label: `${turret.id} を狙える位置へ` };
}
