import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/config/params';
import type { Loadout } from '../src/core/types';
import { arena, BIPED, makeSim, QUAD, run, solid } from './helpers';

const flat = (l: Loadout = BIPED) => makeSim(arena(), l);
const hv = (s: ReturnType<typeof flat>): number => Math.hypot(s.player.vel.x, s.player.vel.z);

describe('クイックブースト', () => {
  it('2脚: 1回の短い押下で0.75秒に42.6m、噴射後は自動グライド、ENは36だけ減る', () => {
    const s = flat();
    run(s, 0.15, {}, { qbPressed: true });
    expect(-s.player.pos.z).toBeCloseTo(12, 6);
    expect(s.player.en).toBe(84);
    expect(s.player.glideEnabled).toBe(true);
    expect(hv(s)).toBeCloseTo(80, 6);
    run(s, 0.6);
    expect(-s.player.pos.z).toBeCloseTo(42.6, 5);
    expect(hv(s)).toBeCloseTo(22, 6);
    expect(s.player.horizontalMode).toBe('glide');
    run(s, 2);
    expect(-s.player.pos.z).toBeCloseTo(42.6 + 44, 4);
    expect(s.player.qbCount).toBe(1);
  });
  it('4脚: 0.75秒に34.08m', () => {
    const s = flat(QUAD);
    run(s, 0.75, {}, { qbPressed: true });
    expect(-s.player.pos.z).toBeCloseTo(34.08, 5);
  });
  it('EN35.9では不成立で待ち時間も変化せず、EN36ちょうどで1回成立し、EN0でも慣性とグライドが続く', () => {
    const a = flat();
    a.player.en = 35.9; a.player.lastEnSpent = 0; // 回復を止めておく
    run(a, 1 / 120, {}, { qbPressed: true });
    expect(a.player.qbCount).toBe(0);
    expect(a.player.en).toBe(35.9);
    expect(a.player.qbLastStart).toBeNull();
    expect(a.player.lastEnSpent).toBe(0);
    const b = flat();
    b.player.en = 36; b.player.lastEnSpent = 0;
    run(b, 0.7, {}, { qbPressed: true });
    expect(b.player.qbCount).toBe(1);
    expect(b.player.en).toBe(0);
    expect(hv(b)).toBeGreaterThan(22);
    expect(b.player.horizontalMode).toBe('glide');
  });
  it('再使用は1.00秒後から。早すぎる押下は予約されない', () => {
    const s = flat();
    run(s, 0.5, {}, { qbPressed: true });
    run(s, 0.49, {}, { qbPressed: true });
    expect(s.player.qbCount).toBe(1);
    run(s, 0.2);
    expect(s.player.qbCount).toBe(1);
    run(s, 0.1, {}, { qbPressed: true });
    expect(s.player.qbCount).toBe(2);
  });
  it('最後の消費から0.75秒後に、グライドしたまま回復を始める', () => {
    const s = flat();
    run(s, 0.75, {}, { qbPressed: true });
    expect(s.player.en).toBeCloseTo(84, 9);
    run(s, 1);
    expect(s.player.en).toBeCloseTo(84 + 15, 6);
    expect(s.player.horizontalMode).toBe('glide');
  });
  it('壁に当たると抜けず、反発せず、失った速度は戻らない', () => {
    const s = makeSim(arena({ solids: [solid([-20, 0, -11], [20, 12, -10])] }));
    run(s, 0.15, {}, { qbPressed: true });
    expect(s.player.pos.z).toBeCloseTo(-10 + PLAYER.radius, 3);
    expect(Math.abs(s.player.vel.z)).toBeLessThan(1);
    run(s, 1);
    expect(s.player.pos.z).toBeCloseTo(-10 + PLAYER.radius, 3);
  });
  it('ブレーキ中のQBは不成立でENを消費しない', () => {
    const s = flat();
    run(s, 0.2, { brakeHeld: true }, { qbPressed: true });
    expect(s.player.qbCount).toBe(0);
    expect(s.player.en).toBe(120);
  });
  it('空中QBは垂直速度を変えず、空中定常16m/sへ移行する', () => {
    const s = flat();
    run(s, 0.1, {}, { jumpPressed: true, jumpHeld: true });
    const vy = s.player.vel.y;
    run(s, 1 / 120, {}, { qbPressed: true });
    expect(s.player.vel.y).toBeCloseTo(vy - 18 / 120, 6);
    run(s, 0.7, { }, {});
    expect(s.player.grounded).toBe(false);
    expect(hv(s)).toBeLessThan(80);
  });
});

describe('グライドと通常移動', () => {
  it('EN0でも使え、接地中は回復しながら続き、入力を離しても方向を保つ', () => {
    const s = flat();
    s.player.en = 0; s.player.lastEnSpent = 0;
    run(s, 2, {}, { glidePressed: true });
    expect(s.player.horizontalMode).toBe('glide');
    expect(hv(s)).toBeCloseTo(22, 6);
    expect(s.player.en).toBeCloseTo(15 * 1.25, 5);
    const x = s.player.vel.x;
    run(s, 0.5, { yaw: 1.2 });
    expect(s.player.vel.x).toBeCloseTo(x, 6);
  });
  it('左Ctrlは慣性を伴って減速する', () => {
    const s = flat();
    run(s, 1, {}, { glidePressed: true });
    run(s, 1 / 120, { brakeHeld: true });
    expect(hv(s)).toBeCloseTo(21, 6);
    expect(s.player.horizontalMode).toBe('walk');
    run(s, 0.5, { brakeHeld: true, moveZ: 1 });
    expect(hv(s)).toBe(0);
  });
  it('斜め移動で速くならない', () => {
    const s = flat();
    run(s, 1, { moveX: 1, moveZ: 1, pitch: 1 });
    expect(hv(s)).toBeCloseTo(10, 6);
    expect(s.player.pos.y).toBeCloseTo(2.2, 6);
  });
});

describe('ジャンプと飛行', () => {
  it('短押しは通常ジャンプ（EN消費なし、到達高2.78m）', () => {
    const s = flat();
    let top = 0;
    run(s, 0.1, { jumpHeld: true }, { jumpPressed: true });
    run(s, 1.2, {}, {}, (q) => { top = Math.max(top, q.player.pos.y - 2.2); });
    expect(top).toBeCloseTo(100 / 36, 2);
    expect(s.player.grounded).toBe(true);
    expect(s.player.en).toBe(120);
  });
  it('長押し0.2秒から飛行し、毎秒20EN、上昇8m/s。枯渇後は落下し、回復待ちは空中では進まない', () => {
    const s = flat();
    run(s, 0.2, { jumpHeld: true }, { jumpPressed: true });
    expect(s.player.en).toBe(120);
    run(s, 1, { jumpHeld: true });
    expect(s.player.en).toBeCloseTo(100, 6);
    expect(s.player.vel.y).toBeCloseTo(8, 6);
    expect(s.player.verticalMode).toBe('flying');
    const y = s.player.pos.y;
    run(s, 1, { jumpHeld: true });
    expect(s.player.pos.y - y).toBeCloseTo(8, 5);
    run(s, 4.5, { jumpHeld: true });
    expect(s.player.en).toBe(0);
    expect(s.player.verticalMode).toBe('falling');
    run(s, 0.5, { jumpHeld: true });
    expect(s.player.en).toBe(0);
  });
  it('QBと飛行の同時使用は両方の費用を払う', () => {
    const s = flat();
    run(s, 0.2, { jumpHeld: true }, { jumpPressed: true });
    run(s, 0.5, { jumpHeld: true }, { qbPressed: true });
    expect(s.player.en).toBeCloseTo(120 - 36 - 10, 6);
  });
  it('同じ刻みで QB → ビーム → 飛行 の順に支払う', () => {
    const s = flat();
    run(s, 0.2, { jumpHeld: true }, { jumpPressed: true });
    s.player.en = 40; s.player.weapon = 'beam';
    run(s, 1 / 120, { jumpHeld: true }, { qbPressed: true, firePressed: true });
    expect(s.player.qbCount).toBe(1);
    expect(s.recentShots.length).toBe(0); // 残り4ではビーム不可
    expect(s.player.en).toBeCloseTo(4 - 20 / 120, 9);
  });
  it('高さ6mの段差は通常ジャンプでは上れず、飛行なら着地できる', () => {
    const st = arena({ solids: [solid([-10, 0, -30], [10, 6, -6], 'platform')] });
    const a = makeSim(st);
    for (let i = 0; i < 6; i++) { run(a, 0.1, { moveZ: 1, jumpHeld: true }, { jumpPressed: true }); run(a, 1.2, { moveZ: 1 }); }
    expect(a.player.pos.y).toBeLessThan(5);
    const b = makeSim(st);
    run(b, 1.2, { moveZ: 1, jumpHeld: true }, { jumpPressed: true });
    run(b, 1.5); // 足場の上で入力を離して着地する
    expect(b.player.pos.y).toBeCloseTo(6 + 2.2, 3);
    expect(b.player.grounded).toBe(true);
  });
  it('斜路を滑らかに上り下りし、頂上の床へ引っ掛からない', () => {
    const st = arena({ solids: [
      { shape: 'ramp', min: [-8, 0, -30], max: [8, 6, -10], rampDir: '-z', look: 'ramp', sector: 'range' }, solid([-8, 0, -60], [8, 6, -30], 'platform'),
    ] });
    const s = makeSim(st);
    let bump = 0;
    run(s, 4.5, { moveZ: 1 }, {}, (q) => { bump = Math.max(bump, Math.abs(q.player.pos.y - q.player.prev.y)); });
    expect(s.player.pos.y).toBeCloseTo(8.2, 3);
    expect(bump).toBeLessThan(0.05);
    expect(s.player.grounded).toBe(true);
    run(s, 4, { moveZ: -1 }, {}, (q) => { bump = Math.max(bump, Math.abs(q.player.pos.y - q.player.prev.y)); });
    expect(s.player.pos.y).toBeCloseTo(2.2, 3);
    expect(bump).toBeLessThan(0.05);
  });
});
