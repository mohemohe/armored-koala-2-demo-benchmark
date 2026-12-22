/**
 * 開発サーバー専用の試験場（本番ビルドには含めない）。http://localhost:5173/tests/range/
 * 本編と同じ Game / Sim を、遮蔽物のない平坦なステージと等速標的（半径0.5m）で動かす。
 */
import * as THREE from 'three';
import { Game } from '../../src/app/game';
import { arena } from '../helpers';

const stage = arena({ size: 450, start: [0, 0, 0] });
const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui') as HTMLElement, stage, {
  testTargets: [
    { id: 'STATIC-60', pos: { x: 1.3, y: 5, z: -60 }, vel: { x: 0, y: 0, z: 0 }, radius: 0.5, hp: 1e6 },
    { id: 'MOVING', pos: { x: -200, y: 5, z: -200 }, vel: { x: 6, y: 0, z: 6 }, radius: 0.5, hp: 1e6 },
  ],
});
// 試験のために撃破・脱出の状態を作る入口
Object.assign(window, { __GAME__: game });
window.__AK2__ = Object.freeze({ getSnapshot: () => game.snapshot() });
void game.start().then(() => {
  // 標的の当たり判定（半径0.5m）をそのまま見えるようにする
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff5a3c }), 2);
  mesh.frustumCulled = false;
  game.renderer.scene.add(mesh);
  const m = new THREE.Matrix4();
  const follow = (): void => {
    requestAnimationFrame(follow);
    game.snapshot().enemies.forEach((e, i) => mesh.setMatrixAt(i, m.makeTranslation(...e.position)));
    mesh.instanceMatrix.needsUpdate = true;
  };
  follow();
});
