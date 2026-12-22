import * as THREE from 'three';
import type { RenderContext } from '../context';
import { enemyMaterial } from '../enemies/enemyMaterial';
import { InstancedPart } from '../enemies/InstancedPart';
import { PartBuilder } from '../enemies/PartBuilder';
import { ARMOR_DARK, BURNT, GUNMETAL, RED, STEEL } from '../enemies/paints';
import type { SurfaceProbe } from './SurfaceProbe';

interface Body {
  live: boolean; settled: boolean;
  shape: number;
  p: { x: number; y: number; z: number };
  v: { x: number; y: number; z: number };
  q: THREE.Quaternion; axis: THREE.Vector3; spin: number;
  scale: number; age: number; life: number; heat: number; bounce: number;
}

const GRAVITY = 18;
const CHUNKS = 96;
const CASINGS = 40;

/** 破片と薬莢。床や壁で跳ね、数秒で沈むように消える。古い順に使い回す。 */
export class Debris {
  readonly root = new THREE.Group();
  private readonly parts: InstancedPart[];
  private readonly chunks: Body[] = [];
  private readonly casings: Body[] = [];
  private chunkCursor = 0;
  private casingCursor = 0;
  private readonly next = { x: 0, y: 0, z: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly dq = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scl = new THREE.Vector3();

  constructor(ctx: RenderContext) {
    const material = enemyMaterial(ctx);
    const shapes = [
      // 裂けた装甲板
      new PartBuilder().use(ARMOR_DARK).plate([[-0.32, -0.2], [0.1, -0.26], [0.34, -0.04], [0.2, 0.22], [-0.12, 0.16], [-0.3, 0.24]], 0.05, 0.012)
        .use(RED).box(0.24, 0.07, 0.055, 0.01, { at: [0.02, 0.02, 0] }).build(),
      // 骨組みの塊
      new PartBuilder().use(BURNT).box(0.3, 0.2, 0.24, 0.04, {}, (p) => { if (p.x > 0) p.y *= 0.5; })
        .use(GUNMETAL).rod([-0.1, 0, 0], [0.34, 0.12, 0.06], 0.035).build(),
      // 折れた配管・歯車
      new PartBuilder().use(STEEL).rod([-0.22, 0, 0], [0.22, 0.04, 0], 0.036, 8)
        .use(GUNMETAL).cyl(0.1, 0.1, 0.07, 10, { at: [-0.18, 0, 0], rot: [0, 0, Math.PI / 2] }).build(),
      // 薬莢
      new PartBuilder().use({ color: 0xc08a3a, rough: 0.35, metal: 0.95 }).cyl(0.032, 0.036, 0.2, 8, {}, 0.006).build(),
    ];
    this.parts = shapes.map((g, i) => new InstancedPart(g, material, i === 3 ? CASINGS : CHUNKS, false));
    for (const p of this.parts) { p.mesh.receiveShadow = ctx.quality.shadows; this.root.add(p.mesh); }
    const make = (shape: number): Body => ({
      live: false, settled: false, shape, p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, q: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0),
      spin: 0, scale: 1, age: 0, life: 1, heat: 0, bounce: 0,
    });
    for (let i = 0; i < CHUNKS; i++) this.chunks.push(make(i % 3));
    for (let i = 0; i < CASINGS; i++) this.casings.push(make(3));
  }

  private launch(b: Body, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, life: number, heat: number, spin: number): void {
    b.live = true; b.settled = false; b.age = 0; b.life = life; b.heat = heat; b.scale = scale; b.spin = spin; b.bounce = 0;
    b.p.x = x; b.p.y = y; b.p.z = z; b.v.x = vx; b.v.y = vy; b.v.z = vz;
    b.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    b.q.setFromAxisAngle(b.axis, Math.random() * 6.28);
  }

  chunk(x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number): void {
    this.launch(this.chunks[this.chunkCursor], x, y, z, vx, vy, vz, scale, 3.2 + Math.random() * 1.6, 1, 6 + Math.random() * 14);
    this.chunkCursor = (this.chunkCursor + 1) % CHUNKS;
  }

  casing(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    this.launch(this.casings[this.casingCursor], x, y, z, vx, vy, vz, 1, 1.6, 0.5, 18 + Math.random() * 14);
    this.casingCursor = (this.casingCursor + 1) % CASINGS;
  }

  update(dt: number, probe: SurfaceProbe): void {
    for (const p of this.parts) p.begin();
    this.step(this.chunks, dt, probe);
    this.step(this.casings, dt, probe);
    for (const p of this.parts) p.end();
  }

  private step(list: Body[], dt: number, probe: SurfaceProbe): void {
    for (const b of list) {
      if (!b.live) continue;
      b.age += dt;
      if (b.age >= b.life) { b.live = false; continue; }
      if (!b.settled && dt > 0) {
        b.v.y -= GRAVITY * dt;
        const n = this.next;
        n.x = b.p.x + b.v.x * dt; n.y = b.p.y + b.v.y * dt; n.z = b.p.z + b.v.z * dt;
        const h = probe.hit(b.p, n);
        if (h) {
          // 面の手前で止め、法線方向だけ反発・接線方向は摩擦で減速
          const dn = b.v.x * h.nx + b.v.y * h.ny + b.v.z * h.nz;
          b.p.x += (n.x - b.p.x) * h.t + h.nx * 0.03; b.p.y += (n.y - b.p.y) * h.t + h.ny * 0.03; b.p.z += (n.z - b.p.z) * h.t + h.nz * 0.03;
          b.v.x = (b.v.x - dn * h.nx * 1.36) * 0.62; b.v.y = (b.v.y - dn * h.ny * 1.36) * 0.8; b.v.z = (b.v.z - dn * h.nz * 1.36) * 0.62;
          b.spin *= 0.55;
          if (++b.bounce > 5 || (h.ny > 0.7 && Math.abs(b.v.y) < 1.1)) b.settled = true;
        } else { b.p.x = n.x; b.p.y = n.y; b.p.z = n.z; }
        b.q.premultiply(this.dq.setFromAxisAngle(b.axis, b.spin * dt));
      }
      const fade = Math.min(1, (b.life - b.age) / 0.5);
      this.m.compose(this.pos.set(b.p.x, b.p.y + 0.05 * b.scale, b.p.z), b.q, this.scl.setScalar(b.scale * fade));
      this.parts[b.shape].push(this.m, 0, 0, 0, b.heat * 0.42 * Math.exp(-b.age * 2.2));
    }
  }

  reset(): void { for (const b of this.chunks) b.live = false; for (const b of this.casings) b.live = false; }
}
