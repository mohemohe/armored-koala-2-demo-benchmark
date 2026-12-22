/** 機体と敵の足元に落とす柔らかな接地影。影マップを使わない品質でも浮いて見えないようにする。 */
import * as THREE from 'three';
import { PLAYER } from '../../config/params';
import type { FrameInfo, SimView } from '../../core/types';
import type { CollisionWorld } from '../../sim/collision';
import { worldUniforms } from './glsl';

const MAX = 24, REACH = 60;

export class BlobShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly strength: THREE.InstancedBufferAttribute;
  private readonly uniform = { value: 1 };

  constructor(private readonly world: CollisionWorld) {
    const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); g.setAttribute('aAmount', this.strength);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...worldUniforms, uGain: this.uniform }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      vertexShader: 'attribute float aAmount; varying vec2 vQ; varying float vA; void main() { vQ = position.xz; vA = aAmount; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform float uGain; varying vec2 vQ; varying float vA; void main() { float r = length( vQ ); float s = smoothstep( 1.0, 0.1, r ); gl_FragColor = vec4( vec3( 1.0 - vA * uGain * s * s * ( 3.0 - 2.0 * s ) ), 1.0 ); }',
    });
    this.mesh = new THREE.InstancedMesh(g, mat, MAX); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0;
  }

  update(sim: SimView | null, frame: FrameInfo, hasShadowMap: boolean): void {
    this.uniform.value = hasShadowMap ? 0.5 : 0.82;
    let n = 0;
    const put = (x: number, feet: number, z: number, r: number): void => {
      if (n >= MAX) return;
      const h = this.world.raycast(x, feet + 0.6, z, 0, -1, 0, 16);
      if (!h || h.ny < 0.7) return;
      const drop = Math.max(0, h.t - 0.6), k = 1 - drop / 15.4, s = r * (1 + drop * 0.06);
      this.m.makeScale(s, 1, s).setPosition(x, feet + 0.6 - h.t + 0.03, z);
      this.strength.setX(n, k * k * 0.9); this.mesh.setMatrixAt(n++, this.m);
    };
    if (sim) {
      const a = frame.alpha, p = sim.player, eye = frame.pose.pos;
      put(p.prev.x + (p.pos.x - p.prev.x) * a, p.prev.y + (p.pos.y - p.prev.y) * a - PLAYER.height / 2, p.prev.z + (p.pos.z - p.prev.z) * a, 2.6);
      for (const e of sim.enemies) {
        if (!e.alive || Math.abs(e.pos.x - eye.x) > REACH || Math.abs(e.pos.z - eye.z) > REACH) continue;
        put(e.prev.x + (e.pos.x - e.prev.x) * a, e.prev.y + (e.pos.y - e.prev.y) * a - e.halfHeight, e.prev.z + (e.pos.z - e.prev.z) * a, e.radius * 1.75);
      }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.strength.needsUpdate = true;
  }

  reset(): void { this.mesh.count = 0; }
}
