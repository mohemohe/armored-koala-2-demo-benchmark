import { CAMERA, PLAYER } from '../config/params';
import type { CameraState, PlayerState, V3 } from '../core/types';
import { clamp, forwardFrom, rightFrom, v3 } from '../core/math';
import type { CollisionWorld } from './collision';

const HH = PLAYER.height / 2;

/**
 * TPSカメラ。ロック判定に使うためシミュレーション側で決定的に計算する。
 * 右肩上の注視点を通る直線の後方に置くので、自機が画面中央の照準を遮らない。
 */
export class CameraRig {
  readonly state: CameraState = { pos: v3(), prev: v3(), yaw: 0, pitch: 0, dist: CAMERA.distance };
  /** 注視点（中央照準線の始点。自機の横で、必ず空間内にある） */
  readonly pivot: V3 = v3();
  /** 高速移動時にカメラがわずかに遅れる量 */
  private lag: V3 = v3();

  constructor(private readonly world: CollisionWorld) {}

  reset(p: PlayerState): void {
    this.lag = v3();
    this.state.dist = CAMERA.distance;
    this.update(p, 0);
    this.state.prev = { ...this.state.pos };
  }

  update(p: PlayerState, h: number): void {
    const c = this.state;
    c.yaw = p.yaw; c.pitch = p.pitch;
    if (h > 0) {
      const k = 1 - Math.exp(-h * 9);
      const sp = Math.hypot(p.vel.x, p.vel.z), m = sp > 1e-6 ? Math.min(1.5, sp * 0.019) / sp : 0;
      this.lag.x += (-p.vel.x * m - this.lag.x) * k;
      this.lag.y += (clamp(-p.vel.y * 0.03, -0.5, 0.5) - this.lag.y) * k;
      this.lag.z += (-p.vel.z * m - this.lag.z) * k;
    }
    const r = rightFrom(p.yaw), f = forwardFrom(p.yaw, p.pitch);
    // 機体上部（必ず空間内）→ 注視点
    const hx = p.pos.x, hy = p.pos.y - HH + PLAYER.height - 0.6, hz = p.pos.z;
    const tx = hx + r.x * CAMERA.shoulder + this.lag.x;
    const ty = p.pos.y - HH + CAMERA.pivotHeight + this.lag.y;
    const tz = hz + r.z * CAMERA.shoulder + this.lag.z;
    const a = this.reach(hx, hy, hz, tx - hx, ty - hy, tz - hz);
    this.pivot.x = hx + (tx - hx) * a; this.pivot.y = hy + (ty - hy) * a; this.pivot.z = hz + (tz - hz) * a;
    // 注視点 → 後方
    const b = this.reach(this.pivot.x, this.pivot.y, this.pivot.z, -f.x * CAMERA.distance, -f.y * CAMERA.distance, -f.z * CAMERA.distance);
    const free = b * CAMERA.distance;
    c.dist = free < c.dist ? free : Math.min(free, c.dist + 14 * h);
    c.pos.x = this.pivot.x - f.x * c.dist; c.pos.y = this.pivot.y - f.y * c.dist; c.pos.z = this.pivot.z - f.z * c.dist;
  }

  /** 膨張させた形状へのレイで、変位のうち進める割合を返す */
  private reach(x: number, y: number, z: number, dx: number, dy: number, dz: number): number {
    const l = Math.hypot(dx, dy, dz);
    if (l < 1e-6) return 1;
    const hit = this.world.raycast(x, y, z, dx / l, dy / l, dz / l, l, CAMERA.collisionRadius);
    return hit ? hit.t / l : 1;
  }
}
