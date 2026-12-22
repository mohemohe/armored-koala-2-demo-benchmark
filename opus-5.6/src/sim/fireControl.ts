import { CAMERA, GUN_LENGTH, LOCK, type EffectiveStats } from '../config/params';
import type { CameraState, EnemyState, FireControlView, LockView, PlayerState, SimEvent, V3 } from '../core/types';
import { addScaled, normalize, projectToScreen, sub } from '../core/math';
import type { CollisionWorld } from './collision';
import { solveAim, type AimSolution } from './ballistics';

const RANGE_EPS = 1e-6;

/**
 * FCS (Flight Control System)。
 * ロック（対象の現在位置だけで判定）と射撃解（武器ごとの偏差・重力補正）を別々に管理する。
 */
export class FireControl {
  readonly lock: LockView = { state: 'none', targetId: null, progress: 0, radiusCssPx: 0 };
  readonly view: FireControlView;
  private target: EnemyState | null = null;
  private held = 0;
  private width = 1280;
  private height = 720;

  constructor(
    private readonly world: CollisionWorld, private readonly enemies: readonly EnemyState[],
    private readonly stats: EffectiveStats, private readonly emit: (e: SimEvent) => void,
  ) {
    this.view = {
      status: 'inactive', weapon: 'machinegun', targetId: null, evaluatedAt: null, muzzle: null, targetPos: null, targetVel: null,
      dir: null, flightSeconds: null, intercept: null, aimPoint: null, residual: null,
    };
    this.setViewport(this.width, this.height);
  }

  setViewport(w: number, h: number): void {
    this.width = Math.max(1, w); this.height = Math.max(1, h);
    this.lock.radiusCssPx = this.stats.lockRadius * Math.min(this.width, this.height);
  }

  get lockedTarget(): EnemyState | null { return this.lock.state === 'locked' ? this.target : null; }
  /** 取得完了までの残り時間（取得中のみ） */
  get remaining(): number { return this.lock.state === 'acquiring' ? Math.max(0, this.stats.lockSeconds - this.held) : Infinity; }

  /** 画面中央からの距離[px]。条件を満たさなければ null */
  private centerDistance(e: EnemyState, cam: CameraState, pivot: V3): number | null {
    if (!e.alive) return null;
    const range = Math.hypot(e.pos.x - pivot.x, e.pos.y - pivot.y, e.pos.z - pivot.z);
    if (Math.abs(range - GUN_LENGTH) > LOCK.range + RANGE_EPS) return null;
    const s = projectToScreen({ pos: cam.pos, yaw: cam.yaw, pitch: cam.pitch, fovYDeg: CAMERA.fovYDeg }, e.pos, this.width, this.height);
    if (s.depth <= CAMERA.near) return null;
    const d = Math.hypot(s.x, s.y);
    return d <= this.lock.radiusCssPx ? d : null;
  }

  /** カメラと銃口の双方から対象中心が見えるか */
  private visible(e: EnemyState, cam: CameraState, p: PlayerState): boolean {
    if (!this.world.clear(cam.pos, e.pos)) return false;
    // 回転軸→対象の直線は直接照準時の銃口を通る。銃口が壁に埋まる場合もここで遮蔽になる
    if (!this.world.clear(p.gunPivot, e.pos)) return false;
    // ロック完了中は、偏差で横を向いた実際の銃口（今の回転軸＋現在の射出方向）からも確かめる
    return this.lock.state !== 'locked' || this.world.clear(addScaled(p.gunPivot, p.gunDir, GUN_LENGTH), e.pos);
  }

  /** 直前の評価から h 秒、同じ対象が条件を満たし続けたものとして更新する */
  evaluate(p: PlayerState, cam: CameraState, t: number, h: number): void {
    const cur = this.target;
    if (cur) {
      if (this.centerDistance(cur, cam, p.gunPivot) !== null && this.visible(cur, cam, p)) {
        if (this.lock.state === 'acquiring') {
          this.held += h;
          if (this.held >= this.stats.lockSeconds - 1e-9) {
            this.lock.state = 'locked'; this.lock.progress = 1;
            this.emit({ type: 'lock', phase: 'complete', targetId: cur.id, t });
          } else this.lock.progress = this.held / this.stats.lockSeconds;
        }
        return;
      }
      this.drop(t);
    }
    const cand: { e: EnemyState; d: number }[] = [];
    for (const e of this.enemies) {
      const d = this.centerDistance(e, cam, p.gunPivot);
      if (d !== null) cand.push({ e, d });
    }
    cand.sort((a, b) => a.d - b.d || (a.e.id < b.e.id ? -1 : 1));
    for (const { e } of cand) {
      if (!this.visible(e, cam, p)) continue;
      this.target = e; this.held = 0;
      this.lock.state = 'acquiring'; this.lock.targetId = e.id; this.lock.progress = 0;
      this.emit({ type: 'lock', phase: 'start', targetId: e.id, t });
      return;
    }
  }

  private drop(t: number): void {
    const id = this.target?.id;
    this.target = null; this.held = 0;
    this.lock.state = 'none'; this.lock.targetId = null; this.lock.progress = 0;
    if (id) this.emit({ type: 'lock', phase: 'lost', targetId: id, t });
  }

  /**
   * 現在の武器の射撃解を求め、銃の向き・銃口・HUD表示を同じ結果で更新する。
   * ロック完了中でなければ freeAim（中央照準点）へ向ける。
   */
  aim(p: PlayerState, freeAim: V3, t: number): AimSolution | null {
    const v = this.view, e = this.lockedTarget;
    v.weapon = p.weapon;
    if (!e) {
      const dir = normalize(sub(freeAim, p.gunPivot), p.gunDir);
      p.gunDir = dir;
      p.muzzle = addScaled(p.gunPivot, dir, GUN_LENGTH);
      v.status = 'inactive';
      v.targetId = null; v.evaluatedAt = null; v.muzzle = null; v.targetPos = null; v.targetVel = null; v.dir = null;
      v.flightSeconds = null; v.intercept = null; v.aimPoint = null; v.residual = null;
      return null;
    }
    const s = solveAim(p.weapon, p.gunPivot, e.pos, e.vel);
    p.gunDir = { ...s.dir };
    p.muzzle = { ...s.muzzle };
    v.status = s.status;
    v.targetId = e.id; v.evaluatedAt = t;
    v.muzzle = { ...s.muzzle }; v.targetPos = { ...e.pos }; v.targetVel = { ...e.vel }; v.dir = { ...s.dir };
    v.flightSeconds = s.t; v.intercept = s.intercept ? { ...s.intercept } : null; v.aimPoint = { ...s.aimPoint }; v.residual = s.residual;
    return s;
  }
}

