import { makeBox } from '../core/physics';
import { v3 } from '../core/math';
import { Stage } from './stage';

/** Open verification range used by scripts; it is not part of the campaign stage. */
export function createOpenTestStage(): Stage {
  const floorY = 18.195; // player center + muzzle offset gives the required muzzle y=20.
  const boxes = [
    makeBox('test-floor', -80, -0.6, -80, 220, 0, 220, 'floor', 'TEST'),
    makeBox('test-firing-platform', -3, floorY - 0.45, -3, 3, floorY, 3, 'platform', 'TEST'),
    makeBox('test-ceiling', -80, 62, -80, 220, 62.6, 220, 'ceiling', 'TEST'),
    makeBox('test-wall-w', -80.8, floorY, -80, -80, 62, 220, 'wall', 'TEST'),
    makeBox('test-wall-e', 220, floorY, -80, 220.8, 62, 220, 'wall', 'TEST'),
    makeBox('test-wall-s', -80, floorY, -80.8, 220, 62, -80, 'wall', 'TEST'),
    makeBox('test-wall-n', -80, floorY, 220, 220, 62, 220.8, 'wall', 'TEST'),
  ];
  return {
    sectors: [{ id: 'TEST', name: '射撃試験レンジ', kind: 'test-range', center: v3(0, floorY, 0), size: v3(300, 44, 300), min: v3(-80, floorY, -80), max: v3(220, 62, 220) }],
    boxes,
    barriers: [],
    finalGate: { id: 'final-gate', label: 'test gate', controlTurretId: null, axis: 'x', open: true, box: makeBox('unused-final-gate', 999, 999, 999, 1000, 1000, 1000, 'final-gate') },
    enemySpawns: [{ id: 'test-target', kind: 'turret', sectorId: 'TEST', position: v3(0, floorY + 1.35, 40), isGateControl: false }],
    playerSpawn: v3(-0.48, floorY + 1.325, -0.62),
    escapeZone: makeBox('unused-escape', 999, 999, 999, 1000, 1000, 1000, 'escape-zone'),
    routeWaypoints: [],
    designNotes: [],
  };
}
