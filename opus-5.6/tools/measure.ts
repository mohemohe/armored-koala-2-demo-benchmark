/**
 * README の検証節に載せる実測値を、試験と同じ本編の Sim から表にして出す。
 *   npx tsx tools/measure.ts
 * 条件ごとに子プロセスへ分けて並列に実行する。
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PLAYER, SIM_DT } from '../src/config/params';
import type { Weapon } from '../src/core/types';
import { bench, CASES, type BenchResult, type Motion } from '../tests/fcsBench';
import { arena, BIPED, makeSim, QUAD, run } from '../tests/helpers';

type Job = { id: string; weapon: Weapon; motion: Motion };
const JOBS: Job[] = [
  ...CASES.map((c): Job => ({ id: c.id, weapon: 'machinegun', motion: 'static' })),
  ...CASES.map((c): Job => ({ id: c.id, weapon: 'beam', motion: 'static' })),
  ...['A05', 'A06', 'A07'].map((id): Job => ({ id, weapon: 'missile', motion: 'static' })),
  ...(['glide', 'fly', 'quickboost'] as const).flatMap((motion) => (['machinegun', 'beam', 'missile'] as const).map((weapon): Job => ({ id: 'A05', weapon, motion }))),
];

if (process.send) {
  process.on('message', (j: Job) => process.send!(bench(j.id, j.weapon, j.motion)));
} else {
  const results = new Map<number, BenchResult>();
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, () => new Promise<void>((done, fail) => {
    const c = fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv });
    let at = -1;
    const give = (): void => { if (next < JOBS.length) { at = next++; c.send(JOBS[at]); } else { c.kill(); done(); } };
    c.on('message', (r) => { results.set(at, r as BenchResult); give(); });
    c.on('error', fail);
    c.on('exit', (code) => { if (code) fail(new Error(`計測プロセスが終了しました: ${code}`)); });
    give();
  })));
  const W = { machinegun: 'マシンガン', beam: 'ビーム', missile: 'ミサイル' }, MO = { static: '静止', glide: 'グライド中', fly: '飛行中', quickboost: 'QB中' };
  console.log('### FCS（実際のロック・射撃・弾体・衝突処理、標的半径0.5m）\n\n| 条件 | 武器 | 自機 | 発射 | 命中 | 予測到達時間 [s] | 初速度 [m/s] | 残差の最大 [m] |\n|---|---|---|---:|---:|---:|---|---:|');
  JOBS.forEach((j, i) => {
    const r = results.get(i)!;
    console.log(`| ${j.id} | ${W[j.weapon]} | ${MO[j.motion]} | ${r.shots} | ${r.hits} | ${r.flight === null ? '—' : r.flight.toFixed(9)} | ${r.v0 ? `(${r.v0.x.toFixed(6)}, ${r.v0.y.toFixed(6)}, ${r.v0.z.toFixed(6)})` : '—'} | ${r.maxResidual.toExponential(1)} |`);
  });

  console.log('\n### QB（平坦な地面、時刻0にQを1回だけ入力し、以後は無入力）\n\n| 脚部 | 0.15秒 | 0.75秒 | 5秒後の移動モードと速度 | EN | EN回復の開始 | QB成功回数 |\n|---|---:|---:|---|---|---:|---:|');
  for (const lo of [BIPED, QUAD]) {
    const s = makeSim(arena(), lo), z0 = s.player.pos.z, at: number[] = [];
    let minEn = Infinity, regen = 0;
    run(s, 5, {}, { qbPressed: true }, (q) => {
      for (const t of [0.15, 0.75]) if (Math.abs(q.time - t) < SIM_DT / 2) at.push(z0 - q.player.pos.z);
      if (q.player.en < minEn) minEn = q.player.en; else if (!regen && q.player.en > minEn) regen = q.time - SIM_DT;
    });
    const m = Math.hypot(s.player.vel.x, s.player.vel.z);
    console.log(`| ${lo.legs === 'biped' ? '2脚' : '4脚'} | ${at[0].toFixed(3)} m | ${at[1].toFixed(3)} m | ${s.player.glideEnabled ? 'グライド' : '歩行'} ${m.toFixed(2)} m/s | ${s.stats.maxEn} → ${minEn.toFixed(2)} → ${s.player.en.toFixed(2)} | ${regen.toFixed(3)} s | ${s.player.qbCount} |`);
  }

  console.log('\n### 静止した HP1000 の自機が撃破されるまで（警備ロボット2体＋固定砲台1体、35〜50m、遮蔽なし）\n');
  const guard = (id: string, x: number, z: number) => ({ id, kind: 'guard' as const, pos: [x, 0, z] as [number, number, number], yaw: 0, sector: 'range' });
  const st = arena({ size: 120, enemies: [guard('G1', -20, -38), guard('G2', 20, -38), { id: 'T1', kind: 'turret', pos: [0, 0, -45], yaw: 0, sector: 'range' }] });
  const times: string[] = [];
  for (let i = 0; i < 5; i++) {
    const s = makeSim(st, BIPED, { seed: 20260908 + i });
    let first = 0;
    while (!s.outcome && s.time < 30) { run(s, SIM_DT); if (!first && s.enemies.some((e) => e.los)) first = s.time; }
    times.push(`${(s.time - first).toFixed(2)} s`);
  }
  console.log(`シード 20260908〜20260912: ${times.join(' / ')}（最大HP ${PLAYER.maxHp}）`);
}
