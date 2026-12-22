import { PLAYER } from '../config/params';
import { clamp } from '../core/math';
import type { SimEvent, SimView } from '../core/types';

const THREAT_RANGE = 130;

/** 戦闘の激しさ 0..1。楽曲の層の厚みに使う */
export class CombatIntensity {
  private value = 0;
  /** 被弾・射撃・撃破の余熱 */
  private heat = 0;

  reset(): void { this.value = 0; this.heat = 0; }

  update(sim: SimView, dt: number, events: readonly SimEvent[]): number {
    for (const e of events) {
      if (e.type === 'playerHit') this.heat += e.damage / 90;
      else if (e.type === 'shot' || e.type === 'beam') this.heat += 0.03;
      else if (e.type === 'enemyDestroyed') this.heat += e.kind === 'turret' ? 0.35 : 0.2;
    }
    this.heat = Math.min(1, this.heat) * Math.exp(-dt / 5);
    const p = sim.player;
    let threat = 0;
    for (const e of sim.enemies) {
      if (!e.alive || !e.alert) continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.y - p.pos.y, e.pos.z - p.pos.z);
      if (d < THREAT_RANGE) threat += (e.los ? 1 : 0.45) * (e.kind === 'turret' ? 1.3 : 1) * (1 - 0.5 * (d / THREAT_RANGE));
    }
    const pressure = 1 - Math.exp(-threat / 1.5), speed = clamp(Math.hypot(p.vel.x, p.vel.z) / 40, 0, 1), danger = 1 - clamp(p.hp / PLAYER.maxHp, 0, 1);
    let target = 0.68 * pressure + 0.32 * this.heat + 0.12 * speed + 0.22 * danger * (pressure > 0.1 ? 1 : 0.3);
    if (sim.objective.gateOpen) target = Math.max(target, 0.7);
    target = clamp(target, 0, 1);
    this.value += (target - this.value) * (1 - Math.exp(-dt / (target > this.value ? 0.9 : 5)));
    return this.value;
  }
}
