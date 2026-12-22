import * as THREE from 'three';

/** 粒子の向き */
export const Mode = {
  /** 常にカメラへ正対 */
  Billboard: 0,
  /** 速度方向へ引き伸ばす（火花・噴流） */
  Stretch: 1,
  /** (nx,ny,nz) を法線とする平面に貼る（衝撃波の輪） */
  Plane: 2,
} as const;

/** 発光粒子の形 */
export const Shape = { Glow: 0, Streak: 1, Ring: 2, Star: 3, Flame: 4 } as const;

/** 1粒子の生成条件。emit 側で使い回し、確保を発生させない。 */
export class ParticleSpec {
  x = 0; y = 0; z = 0;
  vx = 0; vy = 0; vz = 0;
  life = 1; delay = 0;
  size0 = 1; size1 = 1; rot = 0; spin = 0;
  r0 = 1; g0 = 1; b0 = 1; alpha = 1;
  r1 = 1; g1 = 1; b1 = 1;
  /** 煙: 初期温度。発光: 最小の画面サイズ(px) */
  extra = 0;
  /** 空気抵抗(1/s) と上下加速度(m/s^2, 上が正) */
  drag = 0; accel = 0;
  shape = 0; mode: number = Mode.Billboard;
  /** Stretch の長さ = 速さ * stretch(秒) */
  stretch = 0;
  /** 接触面 n・p + d = 0。煙は面際で薄れ、火花は面で跳ねる。Plane では向きも兼ねる */
  nx = 0; ny = 0; nz = 0; nd = 0;

  reset(): this {
    this.x = this.y = this.z = this.vx = this.vy = this.vz = 0;
    this.life = 1; this.delay = 0;
    this.size0 = this.size1 = 1; this.rot = this.spin = 0;
    this.r0 = this.g0 = this.b0 = this.alpha = this.r1 = this.g1 = this.b1 = 1;
    this.extra = this.drag = this.accel = 0;
    this.shape = 0; this.mode = Mode.Billboard; this.stretch = 0;
    this.nx = this.ny = this.nz = this.nd = 0;
    return this;
  }
  at(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  vel(x: number, y: number, z: number): this { this.vx = x; this.vy = y; this.vz = z; return this; }
  size(a: number, b: number): this { this.size0 = a; this.size1 = b; return this; }
  lasting(seconds: number): this { this.life = seconds; return this; }
  color(r: number, g: number, b: number, k = 1): this {
    this.r0 = this.r1 = r * k; this.g0 = this.g1 = g * k; this.b0 = this.b1 = b * k; return this;
  }
  colorEnd(r: number, g: number, b: number, k = 1): this { this.r1 = r * k; this.g1 = g * k; this.b1 = b * k; return this; }
  plane(nx: number, ny: number, nz: number, px: number, py: number, pz: number): this {
    this.nx = nx; this.ny = ny; this.nz = nz; this.nd = -(nx * px + ny * py + nz * pz); return this;
  }
}

const STRIDE = 28;

/** 生成時の条件だけを GPU へ送り、運動は頂点シェーダーで時刻から解析的に求める粒子群。 */
export class ParticlePool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private cursor = 0;
  private used = 0;
  private lastDeath = 0;
  private time = 0;

  constructor(readonly capacity: number, material: THREE.ShaderMaterial, renderOrder: number) {
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < 7; i++) geo.setAttribute(`p${i}`, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.matrixAutoUpdate = false;
  }

  emit(s: ParticleSpec): void {
    const i = this.cursor, o = i * STRIDE, d = this.data;
    const birth = this.time + s.delay;
    d[o] = s.x; d[o + 1] = s.y; d[o + 2] = s.z; d[o + 3] = birth;
    d[o + 4] = s.vx; d[o + 5] = s.vy; d[o + 6] = s.vz; d[o + 7] = s.life;
    d[o + 8] = s.size0; d[o + 9] = s.size1; d[o + 10] = s.rot; d[o + 11] = s.spin;
    d[o + 12] = s.r0; d[o + 13] = s.g0; d[o + 14] = s.b0; d[o + 15] = s.alpha;
    d[o + 16] = s.r1; d[o + 17] = s.g1; d[o + 18] = s.b1; d[o + 19] = s.extra;
    d[o + 20] = s.drag; d[o + 21] = s.accel; d[o + 22] = s.shape + s.mode * 16; d[o + 23] = s.stretch;
    d[o + 24] = s.nx; d[o + 25] = s.ny; d[o + 26] = s.nz; d[o + 27] = s.nd;
    this.lastDeath = Math.max(this.lastDeath, birth + s.life);
    this.cursor = (i + 1) % this.capacity;
    this.used = Math.max(this.used, i + 1);
    if (this.buffer.updateRanges.length < 96) this.buffer.addUpdateRange(o, STRIDE);
    else { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.used * STRIDE); }
    this.buffer.needsUpdate = true;
  }

  /** 全粒子の寿命が尽きたら先頭へ巻き戻し、描画数を 0 にする。 */
  tick(time: number): void {
    this.time = time;
    if (time > this.lastDeath) { this.cursor = 0; this.used = 0; }
    this.mesh.geometry.instanceCount = this.used;
  }

  /** emit 後の生存数を描画へ反映する。 */
  commit(): void { this.mesh.geometry.instanceCount = this.used; }

  reset(): void { this.cursor = this.used = 0; this.lastDeath = 0; this.mesh.geometry.instanceCount = 0; }
}
