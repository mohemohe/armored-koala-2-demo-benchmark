import * as THREE from 'three';
import type { RenderContext } from '../context';
import { after, hookMaterial } from '../vfx/materialHook';
import { TURRET_RIG } from './turretModel';

const COUNT = 6;
type Stroke = [number, number][];
/** 字形は外部フォントに頼らず、4x6 格子のステンシル体で描く。 */
const GLYPH: Record<string, Stroke[]> = {
  C: [[[4, 1.2], [4, 0], [0, 0], [0, 6], [4, 6], [4, 4.8]]],
  1: [[[0.8, 1], [2.2, 0], [2.2, 6]], [[0.8, 6], [3.6, 6]]],
  2: [[[0, 1], [0, 0], [4, 0], [4, 3], [0, 3], [0, 6], [4, 6]]],
  3: [[[0, 0], [4, 0], [4, 6], [0, 6]], [[1, 3], [4, 3]]],
  4: [[[0.4, 0], [0.4, 3.6], [4, 3.6]], [[3, 1.4], [3, 6]]],
  5: [[[4, 0], [0, 0], [0, 2.8], [4, 2.8], [4, 6], [0, 6]]],
  6: [[[4, 0], [0, 0], [0, 6], [4, 6], [4, 3], [0, 3]]],
};

function drawAtlas(): THREE.CanvasTexture {
  const w = 256, h = 144, canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h * COUNT;
  const g = canvas.getContext('2d')!;
  for (let i = 0; i < COUNT; i++) {
    g.save();
    g.translate(0, i * h);
    g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.fillStyle = '#f2a51c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#15120c';
    for (let x = -2; x < 12; x++) { // 上下の警戒縞
      for (const y of [0, h - 18]) { g.beginPath(); g.moveTo(x * 28, y + 18); g.lineTo(x * 28 + 14, y + 18); g.lineTo(x * 28 + 32, y); g.lineTo(x * 28 + 18, y); g.fill(); }
    }
    g.fillStyle = '#f2a51c'; g.fillRect(0, 18, w, h - 36);
    g.strokeStyle = '#15120c'; g.lineWidth = 15; g.lineJoin = 'miter'; g.lineCap = 'butt';
    ['C', String(i + 1)].forEach((ch, k) => {
      for (const stroke of GLYPH[ch]) {
        g.beginPath();
        stroke.forEach(([x, y], n) => { const px = 54 + k * 84 + x * 15, py = 35 + y * 12.4; if (n) g.lineTo(px, py); else g.moveTo(px, py); });
        g.stroke();
      }
    });
    g.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 制御砲台の識別看板 C1..C6（四面、内照式）。 */
export function createSigns(ctx: RenderContext, capacity: number): { mesh: THREE.InstancedMesh; cells: THREE.InstancedBufferAttribute } {
  const w = 1.12, h = 0.63, d = 0.605, y = TURRET_RIG.signY, z0 = TURRET_RIG.mastZ;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), o = k * 4;
    for (const [x, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = x * w / 2;
      pos.push(px * c + d * s, y + v * h / 2, z0 - px * s + d * c);
      nor.push(s, 0, c);
      uv.push((x + 1) / 2, (v + 1) / 2);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geo.setAttribute('cell', cells);
  const atlas = drawAtlas();
  const material = new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.7, metalness: 0 });
  material.name = 'enemy-sign';
  hookMaterial(ctx, material, 'ak2-sign', (shader) => {
    shader.vertexShader = after(shader.vertexShader, 'common', 'attribute float cell;');
    shader.vertexShader = after(shader.vertexShader, 'uv_vertex', /* glsl */`
      vec2 signUv = vec2(uv.x, (uv.y + ${COUNT - 1}.0 - cell) / ${COUNT}.0);
      vMapUv = signUv; vEmissiveMapUv = signUv;`);
  });
  const mesh = new THREE.InstancedMesh(geo, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.count = 0;
  return { mesh, cells };
}
