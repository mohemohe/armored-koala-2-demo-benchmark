import * as THREE from 'three';

/** 1部位＝1描画命令。見えている個体の行列と灯火色だけを先頭から詰めて送る。 */
export class InstancedPart {
  readonly mesh: THREE.InstancedMesh;
  private readonly lamp: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number, shadows: boolean) {
    this.lamp = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.lamp.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('lamp', this.lamp);
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = this.mesh.receiveShadow = shadows;
    this.mesh.count = 0;
  }

  begin(): void { this.n = 0; }

  push(m: THREE.Matrix4, r: number, g: number, b: number, flash: number): void {
    if (this.n >= this.capacity) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    const a = this.lamp.array, o = this.n * 4;
    a[o] = r; a[o + 1] = g; a[o + 2] = b; a[o + 3] = flash;
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, this.n * 16); im.needsUpdate = true;
    this.lamp.clearUpdateRanges(); this.lamp.addUpdateRange(0, this.n * 4); this.lamp.needsUpdate = true;
  }
}
