/** SolidLook → 造形関数の対応表。 */
import type { SolidDef, StageDef } from '../../core/types';
import * as M from './looksMachines';
import * as S from './looksStructure';
import type { MeshBuilder } from './mesh';
import { CHECKER, Part } from './parts';
import type { StageProbe } from './probe';
import { THEMES, type Theme } from './theme';

type Look = (p: Part) => void;
const LOOKS: Record<SolidDef['look'], Look> = {
  floor: (p) => S.floor(p, p.t.floor),
  floorGrate: (p) => S.floor(p, { layer: 'grate', tint: 0x9fabaa, uvScale: 1.3 }),
  floorPlate: (p) => S.floor(p, { layer: 'checker', tint: 0x9aa3a0, wet: 0.34, uvScale: 1.6 }),
  ceiling: S.ceiling,
  wall: (p) => S.wall(p, 'wall'),
  wallPanel: (p) => S.wall(p, 'wallPanel'),
  wallBrick: (p) => S.wall(p, 'wallBrick'),
  pillar: S.pillar, beam: S.beam, catwalk: S.catwalk,
  platform: (p) => S.platform(p, p.h > 2.4 && p.w * p.d > 160 ? { ...p.t.floor, wet: 0.3 } : CHECKER),
  ramp: S.ramp, barrierFrame: S.barrierFrame, lowWall: S.lowWall, pedestal: S.pedestal, glass: S.glassWall, pool: S.pool,
  container: M.container, crate: M.crate, machine: M.machine, press: M.press, rollStand: M.rollStand, furnace: M.furnace,
  conveyor: M.conveyor, rack: M.rack, tank: (p) => M.tank(p, false), silo: (p) => M.tank(p, true), turbine: M.turbine,
  coolingTower: M.coolingTower, pipeBox: M.pipeBox, console: M.consoleDesk, debris: M.debris, vehicle: M.vehicle,
  generator: M.generator, robotArm: M.robotArm,
};

export class SolidBuilder {
  private readonly themes: Map<string, Theme>;
  constructor(stage: StageDef, private readonly probe: StageProbe) {
    this.themes = new Map(stage.sectors.map((s) => [s.id, THEMES[s.theme]]));
  }

  build(s: SolidDef, index: number, solid: MeshBuilder, glass: MeshBuilder): void {
    const seen = this.probe.faces(s, index);
    if (!seen.includes(true)) return;
    LOOKS[s.look](new Part(solid, glass, s, this.themes.get(s.sector) ?? THEMES.corridor, seen, index));
  }
}
