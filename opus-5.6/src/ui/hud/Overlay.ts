import { ENEMY, LOCK } from '../../config/params';
import { DEG, angleDelta, clamp, lerp, projectToScreen, yawOf } from '../../core/math';
import type { EnemyState, FrameInfo, SimEvent, SimView, V3, ViewPose, Weapon } from '../../core/types';
import { waypoint } from '../objective';

/** 照準・ロック・方位の表示色。形と文字でも必ず区別し、色だけに頼らない。 */
const INK = '#ece9dc', PATINA = '#6fdcc8', AIM = '#ffa04d', THREAT = '#ff5a44', CONTROL = '#ffc247', SHADE = 'rgba(6,10,11,.72)';

const JP = '"M PLUS 1p", sans-serif';
const NUM = '"Saira Condensed", "M PLUS 1p", sans-serif';

interface Damage { yaw: number; at: number; power: number }
interface Hit { pos: V3; at: number; kill: boolean; control: boolean }

const DAMAGE_SECONDS = 1.3;
const HIT_SECONDS = 0.22, KILL_SECONDS = 1.1;
/** 視界内でもこの距離を超える敵には記号を付けない */
const MARK_RANGE = 130;
/** FCS注記の引出線の向きと幅 */
const CALLOUT_ANGLE = -38 * DEG, CALLOUT_WIDTH = 132;

/** 対象の種別名。制御砲台は隔壁を開く標的なので区別して呼ぶ。 */
export const enemyLabel = (e: EnemyState): string => (e.isControl ? '制御砲台' : ENEMY[e.kind].label);

/**
 * 視界中央の計器（FCS円・照準・標識・脅威方位・簡易レーダー）を1枚の canvas に描く。
 * 座標は中央原点・右+・下+ の CSS ピクセル。
 */
export class Overlay {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  /** 1rem を 16 とした寸法単位 */
  private u = 1;
  private readonly damages: Damage[] = [];
  private readonly hits: Hit[] = [];
  private readonly at: V3 = { x: 0, y: 0, z: 0 };
  private callout = { x: 0, y: 0 };

  constructor() {
    this.canvas.className = 'hud-canvas';
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('2D canvas を初期化できません');
    this.g = g;
  }

  reset(): void {
    this.damages.length = 0;
    this.hits.length = 0;
  }

  resize(width: number, height: number, unit: number): void {
    // 高解像度画面では塗り面積を抑えるため倍率に上限を設ける
    const dpr = Math.min(window.devicePixelRatio || 1, Math.max(1, 2560 / Math.max(1, width)), 2);
    this.w = width; this.h = height; this.u = unit;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, Math.round(width * dpr) / 2, Math.round(height * dpr) / 2);
  }

  onEvent(e: SimEvent, time: number): void {
    if (e.type === 'playerHit') {
      const yaw = yawOf(e.from);
      const power = clamp(e.damage / ENEMY.turret.damage, 0.45, 1);
      const same = this.damages.find((d) => Math.abs(angleDelta(d.yaw, yaw)) < 14 * DEG);
      if (same) { same.at = time; same.yaw = yaw; same.power = Math.min(1.4, same.power + power * 0.35); }
      else { this.damages.push({ yaw, at: time, power }); if (this.damages.length > 8) this.damages.shift(); }
    } else if (e.type === 'impact' && e.target === 'enemy') {
      this.pushHit({ pos: { ...e.pos }, at: time, kill: false, control: false });
    } else if (e.type === 'enemyDestroyed') {
      this.pushHit({ pos: { ...e.pos }, at: time, kill: true, control: e.isControl });
    }
  }

  private pushHit(hit: Hit): void {
    this.hits.push(hit);
    if (this.hits.length > 16) this.hits.shift();
  }

  draw(sim: SimView, frame: FrameInfo, time: number): void {
    this.g.clearRect(-this.w / 2 - 1, -this.h / 2 - 1, this.w + 2, this.h + 2);
    const { pose } = frame;
    const target = sim.lock.targetId === null ? undefined : sim.enemies.find((e) => e.id === sim.lock.targetId);
    this.callout = this.calloutOrigin(sim.lock.radiusCssPx);
    this.drawEnemies(sim, frame, time, target);
    this.drawObjective(sim, pose);
    this.drawFcs(sim, target);
    if (target) this.drawTarget(sim, target, frame);
    this.drawHits(pose, time);
    this.drawThreats(sim, frame, time);
    this.drawRadar(sim, frame, time);
  }

  // ── 描画の基本部品 ──

  private line(color: string, width: number, path: (g: CanvasRenderingContext2D) => void, alpha = 1): void {
    const g = this.g;
    g.globalAlpha = alpha;
    g.beginPath(); path(g);
    g.strokeStyle = SHADE; g.lineWidth = width + 2.2; g.stroke();
    g.strokeStyle = color; g.lineWidth = width; g.stroke();
    g.globalAlpha = 1;
  }

  private fill(color: string, path: (g: CanvasRenderingContext2D) => void, alpha = 1): void {
    const g = this.g;
    g.globalAlpha = alpha;
    g.beginPath(); path(g); g.closePath();
    g.strokeStyle = SHADE; g.lineWidth = 2; g.stroke();
    g.fillStyle = color; g.fill();
    g.globalAlpha = 1;
  }

  private text(s: string, x: number, y: number, size: number, color: string, opt: { font?: string; weight?: number; align?: CanvasTextAlign; alpha?: number } = {}): void {
    const g = this.g;
    g.font = `${opt.weight ?? 700} ${size * this.u}px ${opt.font ?? JP}`;
    g.textAlign = opt.align ?? 'left';
    g.textBaseline = 'alphabetic';
    g.globalAlpha = opt.alpha ?? 1;
    g.lineJoin = 'round';
    g.strokeStyle = SHADE; g.lineWidth = 3; g.strokeText(s, x, y);
    g.fillStyle = color; g.fillText(s, x, y);
    g.globalAlpha = 1;
  }

  private enemyPos(e: EnemyState, alpha: number): V3 {
    this.at.x = lerp(e.prev.x, e.pos.x, alpha);
    this.at.y = lerp(e.prev.y, e.pos.y, alpha);
    this.at.z = lerp(e.prev.z, e.pos.z, alpha);
    return this.at;
  }

  /** 画面座標（下が正）へ投影する */
  private project(pose: ViewPose, p: V3): { x: number; y: number; depth: number } {
    const s = projectToScreen(pose, p, this.w, this.h);
    s.y = -s.y;
    return s;
  }

  /** 世界方位を、上=正面・右=右手・下=背後とする時計回りの角度へ変換 */
  private bearing(pose: ViewPose, worldYaw: number): number { return -angleDelta(pose.yaw, worldYaw); }

  private onScreen(p: { x: number; y: number; depth: number }, margin: number): boolean {
    return p.depth > 0 && Math.abs(p.x) < this.w / 2 - margin && Math.abs(p.y) < this.h / 2 - margin;
  }

  /** 画面外の対象を示す、計器を避けた楕円上の位置と外向きの角度 */
  private edge(pose: ViewPose, p: V3, s: { x: number; y: number; depth: number }): { x: number; y: number; angle: number } {
    let angle: number;
    if (s.depth > 0) angle = Math.atan2(s.x, -s.y);
    else angle = this.bearing(pose, yawOf({ x: p.x - pose.pos.x, z: p.z - pose.pos.z }));
    // 下半分では左右の計器板の内側へ寄せる
    const lower = clamp(-Math.cos(angle) / 0.4, 0, 1), rx = lerp(this.w * 0.31, Math.min(this.w * 0.31, this.w / 2 - 352 * this.u), lower);
    return { x: Math.sin(angle) * rx, y: -Math.cos(angle) * this.h * 0.34, angle };
  }

  // ── FCS ──

  private drawFcs(sim: SimView, target: EnemyState | undefined): void {
    const { lock, fireControl: fc, player } = sim;
    const u = this.u, r = lock.radiusCssPx, TAU = Math.PI * 2;
    const locked = lock.state === 'locked', acquiring = lock.state === 'acquiring';

    // 判定円そのもの。未取得は切れ目のある細線、取得中は進捗弧、完了は閉じた太線と内向きの爪
    if (lock.state === 'none') {
      this.line(INK, 1.1, (g) => {
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; g.moveTo(Math.cos(a + 0.16) * r, Math.sin(a + 0.16) * r); g.arc(0, 0, r, a + 0.16, a + Math.PI / 2 - 0.16); }
      }, 0.55);
    } else {
      this.line(locked ? PATINA : INK, locked ? 1.8 : 1.1, (g) => { g.arc(0, 0, r, 0, TAU); }, locked ? 0.95 : 0.5);
    }
    // 半径方向の目盛（工業計器の文字盤）
    this.line(INK, 1, (g) => {
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12, l = i % 3 === 0 ? 9 * u : 4 * u;
        g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * (r + l), Math.sin(a) * (r + l));
      }
    }, 0.5);
    if (acquiring) {
      const a = -Math.PI / 2 + TAU * lock.progress;
      this.line(PATINA, 4 * u, (g) => g.arc(0, 0, r, -Math.PI / 2, a));
      this.line(PATINA, 2, (g) => { g.moveTo(Math.cos(a) * (r - 8 * u), Math.sin(a) * (r - 8 * u)); g.lineTo(Math.cos(a) * (r + 8 * u), Math.sin(a) * (r + 8 * u)); });
    } else if (locked) {
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), n = 9 * u, b = 5.5 * u;
        this.fill(PATINA, (g) => { g.moveTo(c * (r - n), s * (r - n)); g.lineTo(c * r - s * b, s * r + c * b); g.lineTo(c * r + s * b, s * r - c * b); });
      }
    }

    // 中央照準。ロック完了後は射線が補正点へ移るため控えめにする
    const ra = locked ? 0.55 : 0.95, i0 = 5 * u, i1 = (player.weapon === 'beam' ? 17 : 12) * u;
    this.line(INK, 1.6, (g) => {
      if (player.weapon === 'missile') {
        const k = 8 * u, n = 4 * u;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(sx * k, sy * (k - n)); g.lineTo(sx * k, sy * k); g.lineTo(sx * (k - n), sy * k); }
      } else {
        g.moveTo(-i1, 0); g.lineTo(-i0, 0); g.moveTo(i0, 0); g.lineTo(i1, 0); g.moveTo(0, i0); g.lineTo(0, i1);
        if (player.weapon === 'machinegun') { g.moveTo(0, -i0); g.lineTo(0, -i1); }
      }
    }, ra);
    this.fill(INK, (g) => g.arc(0, 0, 1.6 * u, 0, TAU), ra);

    this.drawFcsCallout(lock, fc, player.weapon, target, sim, r);
  }

  /** 注記の起点。判定円が小さいときも照準のそばを空ける */
  private calloutOrigin(r: number): { x: number; y: number } {
    const anchor = Math.max(r, 128 * this.u);
    return { x: Math.cos(CALLOUT_ANGLE) * anchor + 16 * this.u, y: Math.sin(CALLOUT_ANGLE) * anchor - 12 * this.u };
  }

  /** 中央揃えの短い標識が注記の枠に重なるか */
  private underCallout(x: number, y: number): boolean {
    const u = this.u, o = this.callout;
    return x > o.x - 34 * u && x < o.x + (CALLOUT_WIDTH + 34) * u && y > o.y - 26 * u && y < o.y + 52 * u;
  }

  /** 判定円から引き出した注記。図面の引出線の書式で状態を文字にする。 */
  private drawFcsCallout(lock: SimView['lock'], fc: SimView['fireControl'], weapon: Weapon, target: EnemyState | undefined, sim: SimView, r: number): void {
    const u = this.u;
    const locked = lock.state === 'locked', acquiring = lock.state === 'acquiring';
    const x0 = Math.cos(CALLOUT_ANGLE) * r, y0 = Math.sin(CALLOUT_ANGLE) * r, { x: x1, y: y1 } = this.callout;
    const width = CALLOUT_WIDTH * u, color = locked ? PATINA : INK, alpha = lock.state === 'none' ? 0.72 : 1;
    this.g.fillStyle = 'rgba(12,18,19,.5)';
    this.g.fillRect(x1, y1 - 23 * u, width + 6 * u, (target ? 62 : 44) * u);
    this.line(color, 1.2, (g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x1 + width + 6 * u, y1); }, alpha * 0.85);
    const tx = x1 + 6 * u;

    const title = locked ? 'ロック完了' : acquiring ? '取得中' : '未取得';
    this.text(title, tx, y1 - 6 * u, 14, color, { alpha });
    if (acquiring) this.text(`${Math.floor(lock.progress * 100)}%`, x1 + width, y1 - 6 * u, 17, PATINA, { font: NUM, weight: 600, align: 'right' });
    if (locked) this.fill(PATINA, (g) => { const cx = x1 + width - 7 * u, cy = y1 - 11 * u, k = 5.5 * u; g.moveTo(cx, cy - k); g.lineTo(cx + k, cy); g.lineTo(cx, cy + k); g.lineTo(cx - k, cy); });

    const line2 = y1 + 16 * u, noteY = y1 + (target ? 33 : 15) * u;
    if (target) {
      const p = sim.player.pos, d = Math.hypot(target.pos.x - p.x, target.pos.y - p.y, target.pos.z - p.z);
      this.text(enemyLabel(target), tx, line2, 12, target.isControl ? CONTROL : INK);
      this.text(`${d.toFixed(0)} m`, x1 + width, line2, 14, INK, { font: NUM, weight: 600, align: 'right' });
    }

    let note: string, noteColor = INK;
    if (locked && fc.status === 'solved') {
      noteColor = AIM;
      note = weapon === 'beam' ? '即時命中（補正量 0）' : `${weapon === 'missile' ? '偏差補正中' : '補正中'}　到達 ${(fc.flightSeconds ?? 0).toFixed(2)} 秒`;
    } else if (locked && fc.status === 'no_solution') {
      noteColor = THREAT; note = '補正解なし　直接照準';
    } else note = weapon === 'missile' ? 'ロック完了まで発射不可' : '自由射撃（補正なし）';
    this.text(note, tx, noteY, 11, noteColor, { alpha: noteColor === INK ? 0.8 : 1 });
  }

  /** 対象の現在位置（角括弧）と、補正照準点（円＋十字）を別の形で示す */
  private drawTarget(sim: SimView, e: EnemyState, frame: FrameInfo): void {
    const u = this.u, pose = frame.pose, locked = sim.lock.state === 'locked';
    const s = this.project(pose, this.enemyPos(e, frame.alpha));
    if (s.depth <= 0) return;
    const f = (this.h / 2) / Math.tan(pose.fovYDeg * DEG / 2);
    const half = clamp((ENEMY[e.kind].height * 0.56 * f) / s.depth, 13 * u, this.h * 0.2);
    const k = half + (locked ? 0 : (1 - sim.lock.progress) * 16 * u), n = Math.max(6 * u, k * 0.34);
    this.line(locked ? PATINA : INK, locked ? 2.4 : 1.6, (g) => {
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = s.x + sx * k * 0.82, y = s.y + sy * k;
        g.moveTo(x, y - sy * n); g.lineTo(x, y); g.lineTo(x - sx * n, y);
      }
    });
    // 対象の残り装甲
    const bw = Math.max(44 * u, k * 1.64), by = s.y + k + 7 * u, ratio = clamp(e.hp / e.maxHp, 0, 1);
    this.fill('rgba(10,15,16,.8)', (g) => g.rect(s.x - bw / 2, by, bw, 4.5 * u));
    this.g.fillStyle = e.isControl ? CONTROL : INK;
    this.g.fillRect(s.x - bw / 2, by, bw * ratio, 4.5 * u);

    const fc = sim.fireControl;
    if (!locked || !fc.aimPoint || fc.targetId !== e.id) return;
    const a = this.project(pose, fc.aimPoint);
    const solved = fc.status === 'solved', q = 7.5 * u;
    if (!this.onScreen(a, 20 * u)) {
      const at = this.edge(pose, fc.aimPoint, a);
      this.pointer(at.x, at.y, at.angle, 10 * u, AIM);
      this.text('補正点', at.x, at.y + 24 * u, 11, AIM, { align: 'center' });
      return;
    }
    if (Math.hypot(a.x - s.x, a.y - s.y) > q * 1.6) {
      this.g.setLineDash([3 * u, 3 * u]);
      this.line(AIM, 1, (g) => { const l = Math.hypot(a.x - s.x, a.y - s.y), t = 1 - q / l; g.moveTo(s.x, s.y); g.lineTo(lerp(s.x, a.x, t), lerp(s.y, a.y, t)); }, 0.8);
      this.g.setLineDash([]);
    }
    this.line(AIM, 2, (g) => { g.moveTo(a.x + q, a.y); g.arc(a.x, a.y, q, 0, Math.PI * 2); });
    if (solved) {
      this.line(AIM, 1.5, (g) => {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(a.x + dx * q * 0.45, a.y + dy * q * 0.45); g.lineTo(a.x + dx * q * 1.65, a.y + dy * q * 1.65); }
      });
    } else {
      const c = q * 0.7;
      this.line(THREAT, 2.2, (g) => { g.moveTo(a.x - c, a.y - c); g.lineTo(a.x + c, a.y + c); g.moveTo(a.x + c, a.y - c); g.lineTo(a.x - c, a.y + c); });
    }
  }

  // ── 敵と目標 ──

  private drawEnemies(sim: SimView, frame: FrameInfo, time: number, target: EnemyState | undefined): void {
    const u = this.u, pose = frame.pose, f = (this.h / 2) / Math.tan(pose.fovYDeg * DEG / 2);
    for (const e of sim.enemies) {
      if (!e.alive || !e.los) continue;
      const s = this.project(pose, this.enemyPos(e, frame.alpha));
      // レーダーの下に隠れる敵は、レーダー側の印で示す
      if (s.depth > MARK_RANGE || !this.onScreen(s, 8 * u) || Math.hypot(s.x - this.w / 2 + 86 * u, s.y + this.h / 2 - 84 * u) < 96 * u) continue;
      const half = clamp((ENEMY[e.kind].height * 0.5 * f) / s.depth, 10 * u, this.h * 0.2);
      const top = s.y - half * 1.25 - (e === target ? 6 : 0) * u;
      if (e.isControl) {
        // 標識が目標欄や画面の上端にかかるときは、砲台の下側に付ける
        const limit = -this.h / 2 + (Math.abs(s.x) < 250 * u ? 122 : 24) * u, below = top - 34 * u < limit;
        const hy = below ? Math.max(s.y + half * 1.25 + 12 * u, limit + 10 * u) : top - 9 * u, ty = below ? hy + 20 * u : top - 20 * u;
        this.hexagon(s.x, hy, 6.5 * u, CONTROL);
        if (!this.underCallout(s.x, ty)) this.text('制御砲台', s.x, ty, 11.5, CONTROL, { align: 'center' });
      } else if (e.alert && e !== target && e.telegraph <= 0) {
        this.fill(THREAT, (g) => { g.moveTo(s.x, top); g.lineTo(s.x - 4 * u, top - 6 * u); g.lineTo(s.x + 4 * u, top - 6 * u); }, 0.85);
      }
      if (e.telegraph > 0) {
        // 射撃予告: 収束する菱形と感嘆符
        const k = lerp(half * 1.6 + 20 * u, half * 1.35, e.telegraph);
        this.line(THREAT, 2.4, (g) => { g.moveTo(s.x, s.y - k); g.lineTo(s.x + k, s.y); g.lineTo(s.x, s.y + k); g.lineTo(s.x - k, s.y); g.closePath(); });
        if (Math.floor(time * 16) % 2 === 0) this.text('!', e.isControl ? s.x + k + 9 * u : s.x, e.isControl ? s.y + 7 * u : s.y - k - 5 * u, 20, THREAT, { font: NUM, weight: 600, align: 'center' });
      }
    }
  }

  private drawObjective(sim: SimView, pose: ViewPose): void {
    const way = waypoint(sim);
    if (!way) return;
    const u = this.u, p = way.pos, me = sim.player.pos;
    const s = this.project(pose, p);
    const label = `${Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z).toFixed(0)} m`;
    const color = way.onTurret ? CONTROL : INK;
    // 画面内の制御砲台には六角の標識とロック注記が付くので、葉の標識は重ねない
    if (way.marked && this.onScreen(s, 8 * u)) return;
    if (this.onScreen(s, 56 * u) && s.y > -this.h / 2 + 108 * u) {
      // 照準に重なる間は薄くして、狙いの邪魔をしない
      const alpha = clamp(Math.hypot(s.x, s.y) / (90 * u), 0.35, 1);
      this.leaf(s.x, s.y, 11 * u, color, alpha);
      this.text(label, s.x, s.y + 30 * u, 14, color, { font: NUM, weight: 600, align: 'center', alpha });
    } else {
      const at = this.edge(pose, p, s);
      this.pointer(at.x + Math.sin(at.angle) * 21 * u, at.y - Math.cos(at.angle) * 21 * u, at.angle, 7 * u, color);
      this.leaf(at.x, at.y, 9 * u, color);
      // 下を指すときは矢印と重ならないよう上に距離を置く
      this.text(label, at.x, at.y + (Math.cos(at.angle) < -0.3 ? -17 : 26) * u, 14, color, { font: NUM, weight: 600, align: 'center' });
    }
  }

  private pointer(x: number, y: number, angle: number, size: number, color: string): void {
    const s = Math.sin(angle), c = -Math.cos(angle);
    this.fill(color, (g) => { g.moveTo(x + s * size, y + c * size); g.lineTo(x - c * size * 0.8 - s * size * 0.5, y + s * size * 0.8 - c * size * 0.5); g.lineTo(x + c * size * 0.8 - s * size * 0.5, y - s * size * 0.8 - c * size * 0.5); });
  }

  private hexagon(x: number, y: number, r: number, color: string): void {
    this.line(color, 2, (g) => { for (let i = 0; i <= 6; i++) { const a = i * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } });
    this.fill(color, (g) => g.arc(x, y, r * 0.32, 0, Math.PI * 2));
  }

  /** 進行目標の標識: 立てたユーカリの葉 */
  private leaf(x: number, y: number, r: number, color: string, alpha = 1): void {
    this.fill(color, (g) => { g.moveTo(x, y + r * 1.25); g.quadraticCurveTo(x - r * 1.15, y - r * 0.1, x, y - r * 1.25); g.quadraticCurveTo(x + r * 1.15, y - r * 0.1, x, y + r * 1.25); }, alpha);
    this.g.strokeStyle = '#10191a'; this.g.lineWidth = Math.max(1.2, r * 0.16);
    this.g.beginPath(); this.g.moveTo(x, y + r * 1.25); this.g.lineTo(x, y - r * 0.6); this.g.stroke();
  }

  private drawHits(pose: ViewPose, time: number): void {
    const u = this.u;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const hit = this.hits[i], age = time - hit.at, span = hit.kill ? KILL_SECONDS : HIT_SECONDS;
      if (age > span) { this.hits.splice(i, 1); continue; }
      const s = this.project(pose, hit.pos);
      if (!this.onScreen(s, 0)) continue;
      const fade = 1 - age / span;
      if (hit.kill) {
        const k = (12 + age * 14) * u, n = 7 * u;
        this.line(INK, 2, (g) => { for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(s.x + sx * k, s.y + sy * k); g.lineTo(s.x + sx * (k + n), s.y + sy * (k + n)); } }, fade);
        this.text(hit.control ? '制御砲台 撃破' : '撃破', s.x, s.y - k - 12 * u, 13, hit.control ? CONTROL : INK, { align: 'center', alpha: Math.min(1, fade * 2) });
      } else {
        const a = 5 * u, b = 11 * u;
        this.line(INK, 1.8, (g) => { for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(s.x + sx * a, s.y + sy * a); g.lineTo(s.x + sx * b, s.y + sy * b); } }, fade);
      }
    }
  }

  // ── 脅威の方位 ──

  private drawThreats(sim: SimView, frame: FrameInfo, time: number): void {
    const u = this.u, pose = frame.pose, arc = Math.min(this.w, this.h) * 0.325, ring = arc - 32 * u;
    // 画面外からの射撃予告: 方位環上の山形。予告が進むほど太くなる
    for (const e of sim.enemies) {
      if (!e.alive || e.telegraph <= 0) continue;
      const p = this.enemyPos(e, frame.alpha);
      if (this.onScreen(this.project(pose, p), 8 * u)) continue;
      const a = this.bearing(pose, yawOf({ x: p.x - pose.pos.x, z: p.z - pose.pos.z }));
      const s = Math.sin(a), c = -Math.cos(a), k = 13 * u, o = this.callout;
      // FCS の注記に重なる方位では、注記の外側まで離して描く
      let base = ring - 4 * u;
      while (base < ring * 2 && s * base > o.x - 22 * u && s * base < o.x + (CALLOUT_WIDTH + 22) * u && c * base > o.y - 44 * u && c * base < o.y + 60 * u) base += 6 * u;
      this.line(THREAT, lerp(2.5, 5.5, e.telegraph) * u, (g) => {
        for (const q of [0, 11 * u]) {
          const R = base + q;
          g.moveTo(s * R - c * k, c * R + s * k); g.lineTo(s * (R + k * 0.8), c * (R + k * 0.8)); g.lineTo(s * R + c * k, c * R - s * k);
        }
      });
    }
    // 被弾方向: 発射元の世界方位を保持し、視点の旋回に追従させる
    for (let i = this.damages.length - 1; i >= 0; i--) {
      const d = this.damages[i], age = time - d.at;
      if (age > DAMAGE_SECONDS) { this.damages.splice(i, 1); continue; }
      const a = this.bearing(pose, d.yaw) - Math.PI / 2, half = 17 * DEG, R = arc, t = 9 * u * d.power;
      const alpha = Math.min(1, (1 - age / DAMAGE_SECONDS) * 1.6);
      this.fill(THREAT, (g) => { g.arc(0, 0, R + t, a - half, a + half); g.arc(0, 0, R, a + half * 0.72, a - half * 0.72, true); }, alpha);
      this.fill(THREAT, (g) => { const c = Math.cos(a), s = Math.sin(a), k = 7 * u, q = R + t + 5 * u; g.moveTo(c * (q + k), s * (q + k)); g.lineTo(c * q - s * k, s * q + c * k); g.lineTo(c * q + s * k, s * q - c * k); }, alpha);
    }
  }

  /** 進行方向を上にした簡易レーダー。警戒中の敵だけを映す。 */
  private drawRadar(sim: SimView, frame: FrameInfo, time: number): void {
    const g = this.g, u = this.u, pose = frame.pose, R = 62 * u, TAU = Math.PI * 2;
    const cx = this.w / 2 - 24 * u - R, cy = -this.h / 2 + 22 * u + R;
    const me = sim.player.pos;
    g.fillStyle = 'rgba(12,18,19,.62)';
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
    // 視野
    const fov = Math.atan(Math.tan(pose.fovYDeg * DEG / 2) * pose.aspect);
    g.fillStyle = 'rgba(236,233,220,.09)';
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, -Math.PI / 2 - fov, -Math.PI / 2 + fov); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(236,233,220,.3)'; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R / 2, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(236,233,220,.62)'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU);
    // 外周の目盛は世界方位に固定し、旋回量が読めるようにする
    for (let i = 0; i < 24; i++) {
      const a = i * TAU / 24 + pose.yaw, l = (i % 6 === 0 ? 8 : 4) * u;
      g.moveTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); g.lineTo(cx + Math.sin(a) * (R - l), cy - Math.cos(a) * (R - l));
    }
    g.stroke();

    const place = (x: number, z: number): { x: number; y: number; a: number; far: boolean } => {
      const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz), a = this.bearing(pose, yawOf({ x: dx, z: dz }));
      const q = Math.min(1, d / LOCK.range) * (R - 5 * u);
      return { x: cx + Math.sin(a) * q, y: cy - Math.cos(a) * q, a, far: d > LOCK.range };
    };
    const way = waypoint(sim);
    if (way) {
      const p = place(way.pos.x, way.pos.z);
      if (Math.hypot(p.x - cx, p.y - cy) > 10 * u) this.leaf(p.x, p.y, 5.5 * u, way.onTurret ? CONTROL : INK);
    }

    let alerts = 0;
    for (const e of sim.enemies) {
      if (!e.alive || !e.alert) continue;
      alerts++;
      const p = place(lerp(e.prev.x, e.pos.x, frame.alpha), lerp(e.prev.z, e.pos.z, frame.alpha));
      const k = 3.4 * u, color = e.isControl ? CONTROL : THREAT, alpha = p.far ? 0.5 : 1;
      if (e.isControl) this.hexagon(p.x, p.y, k * 1.2, color);
      else if (e.kind === 'turret') this.fill(color, (c) => c.rect(p.x - k, p.y - k, k * 2, k * 2), alpha);
      else this.fill(color, (c) => c.arc(p.x, p.y, k, 0, TAU), alpha);
      const dy = e.pos.y - me.y;
      if (Math.abs(dy) > 4) { const v = dy > 0 ? -1 : 1; this.fill(INK, (c) => { c.moveTo(p.x + 7 * u, p.y + v * 4 * u); c.lineTo(p.x + 4.4 * u, p.y); c.lineTo(p.x + 9.6 * u, p.y); }, alpha); }
      if (e.telegraph > 0) this.line(THREAT, 1.6, (c) => { c.arc(p.x, p.y, lerp(12, 6, e.telegraph) * u, 0, TAU); });
    }
    this.fill(INK, (c) => { c.moveTo(cx, cy - 6 * u); c.lineTo(cx + 4.4 * u, cy + 5 * u); c.lineTo(cx, cy + 2.6 * u); c.lineTo(cx - 4.4 * u, cy + 5 * u); });
    const blink = alerts > 0 && Math.floor(time * 3) % 2 === 0;
    this.text(alerts > 0 ? `警戒中 ${alerts}` : '警戒なし', cx, cy + R + 17 * u, 12, alerts > 0 ? THREAT : INK, { align: 'center', alpha: alerts > 0 ? 1 : 0.75 });
    if (blink) this.line(THREAT, 1.5, (c) => c.arc(cx, cy, R + 3 * u, 0, TAU), 0.8);
    this.text(`${LOCK.range} m`, cx - R * 0.78, cy + R * 0.92, 11, INK, { font: NUM, weight: 500, align: 'right', alpha: 0.7 });
  }
}
