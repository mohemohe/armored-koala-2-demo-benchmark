/**
 * 実ブラウザー試験。実際のキー・マウス入力で操作し、window.__AK2__.getSnapshot() の実値で判定する。
 *   node tools/e2e.mjs [--base=http://127.0.0.1:5173] [--part=app|range] [--shots=<dir>]
 * part を省くと両方を別プロセスで同時に実行する。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)=?(.*)$/); return [m[1], m[2]]; }));
const base = opt.base || 'http://127.0.0.1:5173';

if (!opt.part) {
  const codes = await Promise.all(['app', 'range'].map((p) => new Promise((r) => {
    spawn(process.execPath, [process.argv[1], ...process.argv.slice(2), `--part=${p}`], { stdio: 'inherit' }).on('exit', r);
  })));
  process.exit(codes.some((c) => c) ? 1 : 0);
}

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'OK  ' : 'FAIL'} [${opt.part}] ${name}${detail === '' ? '' : `  ${detail}`}`); };
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.stack || e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url ?? ''}`); });
const external = [];
page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
const snap = () => page.evaluate(() => window.__AK2__.getSnapshot());
const until = (fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout, polling: 30 });
const state = (s, timeout) => until((x) => window.__AK2__.getSnapshot().state === x, s, timeout);
const simTime = (t) => until((x) => window.__AK2__.getSnapshot().elapsedSeconds >= x, t, 40000);
const shot = async (name) => { if (opt.shots) { fs.mkdirSync(opt.shots, { recursive: true }); await page.screenshot({ path: `${opt.shots}/${name}.png` }); } };

const t0 = Date.now();
await page.goto(base + (opt.part === 'range' ? '/tests/range/' : '/'));
await page.locator('.sortie').waitFor({ state: 'visible', timeout: 60000 });
console.log(`     [${opt.part}] 格納庫まで ${((Date.now() - t0) / 1000).toFixed(1)}s`);

if (opt.part === 'app') {
  const FCS = { 広範囲FCS: ['wide', 1.2, 0.3], 中範囲FCS: ['medium', 0.8, 0.2], 狭範囲FCS: ['narrow', 0.4, 0.1] };
  const GEN = { 大容量ジェネレーター: ['capacity', 180, 10], 均衡ジェネレーター: ['balanced', 120, 15], 高回復ジェネレーター: ['recovery', 90, 20] };
  const LEG = { '2脚': ['biped', 1, 1, 1], '4脚': ['quadruped', 0.8, 0.75, 1.5] };
  let good = 0;
  const picked = new Set(['中範囲FCS', '均衡ジェネレーター', '2脚']);
  const groups = [Object.keys(FCS), Object.keys(GEN), Object.keys(LEG)];
  // 変わる部品だけを押す
  const pick = async (...names) => {
    for (const [i, t] of names.entries()) {
      if (picked.has(t)) continue;
      await page.locator('label.part', { hasText: t }).first().click();
      for (const o of groups[i]) picked.delete(o);
      picked.add(t);
    }
  };
  for (const [f, fv] of Object.entries(FCS)) for (const [l, lv] of Object.entries(LEG)) for (const [g, gv] of Object.entries(GEN)) {
    await pick(f, g, l);
    const s = await snap(), e = s.effectiveStats, near = (a, b) => Math.abs(a - b) < 1e-9;
    if (s.loadout.fcs === fv[0] && s.loadout.generator === gv[0] && s.loadout.legs === lv[0] && near(e.maxEn, gv[1]) && near(e.regenPerSecond, gv[2] * lv[2])
      && near(e.lockSeconds, fv[1] / lv[3]) && near(e.horizontalSpeedMultiplier, lv[1]) && near(s.lock.radiusCssPx, fv[2] * 720)) good++;
  }
  check('全18構成を選択でき、実効値が定義どおり', good === 18, `${good}/18`);
  await shot('garage-quad');
  await pick('中範囲FCS', '均衡ジェネレーター', '2脚');

  await page.evaluate(() => { const p = HTMLElement.prototype; window.__orig = p.requestPointerLock; p.requestPointerLock = () => Promise.reject(new Error('denied by test')); });
  await page.locator('.sortie').click();
  await page.getByText('もう一度試す').waitFor({ timeout: 8000 });
  check('ポインターロック拒否時は戦闘を始めず、再試行を案内する', (await snap()).state === 'garage');
  await shot('lock-refused');
  await page.evaluate(() => { HTMLElement.prototype.requestPointerLock = window.__orig; });
  await page.getByText('もう一度試す').click();
  await state('playing');
  await page.waitForTimeout(300);
  let s = await snap();
  check('再試行で出撃し、開始クリックは射撃にならない', s.recentPlayerShots.length === 0 && s.player.ammo.machinegun === 300);

  // 描画が遅い環境でも判定が揺れないよう、固定時間ではなく結果が記録されるまで待つ
  const lastShot = async () => (await snap()).recentPlayerShots.at(-1)?.id ?? 0;
  const newShot = (after) => until((n) => (window.__AK2__.getSnapshot().recentPlayerShots.at(-1)?.id ?? 0) > n, after, 8000);
  await page.keyboard.down('KeyW'); await until((z) => window.__AK2__.getSnapshot().player.position[2] < z - 3, s.player.position[2], 8000).catch(() => {}); await page.keyboard.up('KeyW');
  let shotId = await lastShot();
  await page.mouse.down(); await newShot(shotId).catch(() => {}); await page.mouse.up();
  const s2 = await snap();
  check('歩行と射撃', s2.player.position[2] < s.player.position[2] - 2 && s2.recentPlayerShots.length > 0, `z ${s.player.position[2].toFixed(1)}→${s2.player.position[2].toFixed(1)}, ${s2.recentPlayerShots.length}発`);
  await shot('start');
  const yaw0 = await page.evaluate(() => window.__AK2__.getSnapshot().recentPlayerShots.at(-1).launchDirection);
  await page.mouse.move(700, 360); await page.mouse.move(1000, 360, { steps: 6 });
  await page.waitForTimeout(400); shotId = await lastShot();
  await page.mouse.down(); await newShot(shotId).catch(() => {}); await page.mouse.up();
  const yaw1 = await page.evaluate(() => window.__AK2__.getSnapshot().recentPlayerShots.at(-1).launchDirection);
  check('マウスを右へ動かすと右を向く', yaw0[2] * yaw1[0] - yaw0[0] * yaw1[2] < -0.05, `${yaw0.map((v) => v.toFixed(2))} → ${yaw1.map((v) => v.toFixed(2))}`);

  // 開けた正面へ向き直り、QB の成立を確認した描画の中で Esc を送って、噴射または慣性の途中で止める。
  // 描画1回が 0.75 秒を超えると見つけた時点で減速が終わっているので、そのときは再開してやり直す
  await page.mouse.move(700, 360, { steps: 6 }); await page.waitForTimeout(300);
  let a, v = 0;
  for (let i = 1; i <= 6 && v <= 23; i++) {
    if (i > 1) { await page.keyboard.up('KeyQ'); await page.locator('button', { hasText: '再開' }).first().click(); await state('playing', 8000); await simTime(a.elapsedSeconds + 1.2); }
    await page.evaluate((n) => { const f = () => { if (window.__AK2__.getSnapshot().player.movement.qbSuccessfulCount >= n) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true })); else requestAnimationFrame(f); }; f(); }, i);
    await page.keyboard.down('KeyQ');
    await state('paused', 8000);
    a = await snap(); v = Math.hypot(a.player.velocity[0], a.player.velocity[2]);
  }
  await page.waitForTimeout(1200); const b = await snap();
  check('QBの噴射・慣性の途中で一時停止しても全ての値が止まる', v > 23 && JSON.stringify(a) === JSON.stringify(b), `v=${v.toFixed(1)}m/s 噴射残り${a.player.movement.qbImpulseRemainingSeconds.toFixed(3)}s`);
  await shot('paused');
  await page.locator('button', { hasText: '再開' }).first().click();
  await state('playing', 8000);
  await page.waitForTimeout(1300);
  s = await snap();
  check('押しっぱなしのQは復帰時に再発動しない', a.player.movement.qbSuccessfulCount >= 1 && s.player.movement.qbSuccessfulCount === a.player.movement.qbSuccessfulCount, `${s.player.movement.qbSuccessfulCount}回`);
  check('停止中の実時間を復帰後に加えない', s.elapsedSeconds - b.elapsedSeconds < 2.2, `${(s.elapsedSeconds - b.elapsedSeconds).toFixed(2)}s`);
  await page.keyboard.up('KeyQ');

  await page.setViewportSize({ width: 1600, height: 900 }); await until(() => window.__AK2__.getSnapshot().lock.radiusCssPx !== 144, null, 8000).catch(() => {});
  s = await snap(); check('リサイズ後のロック円半径', Math.abs(s.lock.radiusCssPx - 180) < 1e-9, `${s.lock.radiusCssPx}px @1600x900`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await state('paused', 5000);
  check('フォーカス喪失で一時停止', true);
  await page.locator('button', { hasText: '再出撃' }).first().click();
  await state('playing', 8000);
  s = await snap();
  check('再出撃で初期化', s.elapsedSeconds < 1.5 && s.player.hp === 1000 && s.player.ammo.machinegun === 300 && s.player.movement.qbSuccessfulCount === 0 && s.enemies.length === 45 && s.enemies.every((e) => e.alive));
  await page.evaluate(() => document.exitPointerLock());
  await state('paused', 5000);
  check('ポインターロック喪失で一時停止', true);
  // 「再出撃」の位置でクリックを連打したまま一時停止しても、進行を失わない
  const again = await page.locator('button', { hasText: '再出撃' }).first().boundingBox();
  await page.locator('button', { hasText: '再開' }).first().click(); await state('playing', 8000);
  await page.keyboard.press('Tab'); await page.waitForTimeout(500);
  check('戦闘中の Tab で止まらない', (await snap()).state === 'playing');
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  const mash = async (n, press) => { for (let i = 0; i < n; i++) { await press(); await page.waitForTimeout(130); } };
  const click = async () => { await page.mouse.down(); await page.mouse.up(); };
  await mash(4, click); await page.keyboard.press('Escape'); await mash(10, click);
  s = await snap(); check('連打しながら一時停止しても、一時停止画面に留まる', s.state === 'paused' && s.elapsedSeconds > 0.5, `${s.state} ${s.elapsedSeconds.toFixed(2)}s`);
  await page.waitForTimeout(600); await click(); await state('playing', 8000);
  s = await snap(); check('連打が止まれば、メニューの再出撃を押せる', s.elapsedSeconds < 1.5, `${s.elapsedSeconds.toFixed(2)}s`);
} else {
  const run = async (label, quad) => {
    await page.locator('label.part', { hasText: quad ? '4脚' : '2脚' }).first().click();
    await page.locator('.sortie').click();
    await state('playing', 8000);
    await page.evaluate(() => { window.__log = []; const f = () => { const s = window.__AK2__.getSnapshot(); if (s.state === 'playing') { window.__log.push(s); requestAnimationFrame(f); } }; requestAnimationFrame(f); });
    return label;
  };
  const measure = async (label, mult, holdMs) => {
    const s0 = await snap();
    await page.keyboard.down('KeyQ'); await page.waitForTimeout(holdMs); await page.keyboard.up('KeyQ');
    await simTime(s0.elapsedSeconds + Math.max(2.2, holdMs / 1000 + 0.2));
    const log = await page.evaluate(() => window.__log), m = log.at(-1).player.movement, start = m.qbLastStartedAtSeconds;
    const dist = (s) => Math.hypot(s.player.position[0] - s0.player.position[0], s.player.position[2] - s0.player.position[2]);
    const inBurst = log.find((s) => s.player.movement.horizontalMode === 'quickboost');
    const after = log.find((s) => s.elapsedSeconds >= start + 0.75), v = Math.hypot(after.player.velocity[0], after.player.velocity[2]);
    const at075 = dist(after) - v * (after.elapsedSeconds - start - 0.75);
    const minEn = Math.min(...log.map((s) => s.player.en));
    console.log(`     [range] ${label}: Q ${holdMs}ms, QB開始 t=${start.toFixed(3)}s, t+${(after.elapsedSeconds - start).toFixed(3)}sで ${dist(after).toFixed(3)}m (${v.toFixed(2)}m/s) → 0.75s時点 ${at075.toFixed(3)}m, EN ${s0.player.en}→最小${minEn.toFixed(2)}→${log.at(-1).player.en.toFixed(2)}, 噴射中の記録 ${inBurst ? '有' : '無'}, 描画 ${(log.length / (log.at(-1).elapsedSeconds - log[0].elapsedSeconds)).toFixed(1)}fps`);
    check(`${label}: 0.75秒の移動量`, Math.abs(at075 - 42.6 * mult) < 0.01, `${(after.elapsedSeconds - start).toFixed(3)}秒の実測 ${dist(after).toFixed(3)}m から等速分を引いて ${at075.toFixed(3)}m`);
    check(`${label}: QB成功は1回、ENは36だけ減る`, m.qbSuccessfulCount === 1 && Math.abs(minEn - (s0.player.en - 36)) < 1e-6);
    check(`${label}: 全キー解放後も自動グライド`, m.horizontalMode === 'glide' && m.glideEnabled && Math.abs(Math.hypot(log.at(-1).player.velocity[0], log.at(-1).player.velocity[2]) - 22 * mult) < 1e-6);
  };
  await run('2脚', false); await measure('2脚 短押し', 1, 60);
  await shot('range-glide');
  await page.keyboard.press('Escape'); await state('paused');
  await page.locator('button', { hasText: '再出撃' }).first().click(); await state('playing', 8000);
  await page.evaluate(() => { window.__log = []; const f = () => { const s = window.__AK2__.getSnapshot(); if (s.state === 'playing') { window.__log.push(s); requestAnimationFrame(f); } }; requestAnimationFrame(f); });
  await measure('2脚 5秒長押し', 1, 5000);
  await page.keyboard.press('Escape'); await state('paused');
  await page.locator('button', { hasText: '格納庫' }).first().click(); await state('garage', 5000);
  await run('4脚', true); await measure('4脚 短押し', 0.8, 60);
  await page.keyboard.press('Escape'); await state('paused');
  await page.locator('button', { hasText: '再出撃' }).first().click(); await state('playing', 8000);
  // 静止標的: ロック完了を待って射撃し、実弾の命中を標的のHPで確かめる
  await until(() => window.__AK2__.getSnapshot().lock.state === 'locked', null, 10000);
  await shot('range-lock');
  const hp = (s) => s.enemies.find((e) => e.id === 'STATIC-60').hp;
  const h0 = hp(await snap());
  await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(1200);
  let s = await snap(); const n = s.recentPlayerShots.length;
  check('マシンガン: ロック後の全弾が手動補正なしで命中', n > 0 && Math.abs(h0 - hp(s) - n * 12) < 1e-3, `${n}発 / 残差最大 ${Math.max(...s.recentPlayerShots.map((r) => { const t = r.predictedFlightSeconds, q = (i) => r.muzzlePosition[i] + r.initialVelocity[i] * t + 0.5 * r.accelerationAtFire[i] * t * t - r.predictedInterceptPosition[i]; return Math.hypot(q(0), q(1), q(2)); })).toExponential(1)}m`);
  await page.keyboard.press('Digit2'); await page.waitForTimeout(120); const h1 = hp(await snap());
  await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.up(); await page.waitForTimeout(200);
  s = await snap(); const beams = s.recentPlayerShots.filter((r) => r.weapon === 'beam').length;
  check('ビーム: 命中と1射8EN', beams > 0 && Math.abs(h1 - hp(s) - beams * 40) < 1e-3, `${beams}射`);
  await page.keyboard.press('Digit3'); await page.waitForTimeout(120); const h2 = hp(await snap());
  await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up(); await page.waitForTimeout(2200);
  s = await snap(); check('ミサイル: 命中', Math.abs(h2 - hp(s) - 180) < 1e-3 && s.player.ammo.missile === 11);
  // Space を押したまま撃破されても、反復と解放で再出撃ボタンが押されない
  await page.keyboard.down('Space'); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__GAME__.sim.player.hp = 0; });
  await state('failed', 5000);
  for (let i = 0; i < 30; i++) { await page.keyboard.down('Space'); await page.waitForTimeout(33); }
  await page.keyboard.up('Space'); await page.waitForTimeout(400);
  check('Space を押したまま撃破されても結果画面に留まる', (await snap()).state === 'failed');
  await shot('range-failed');
  await page.keyboard.press('Space'); await state('playing', 8000);
  s = await snap(); check('結果画面で新しく押した Space では再出撃できる', s.player.hp === 1000 && s.recentPlayerShots.length === 0);
  await page.evaluate(() => { window.__GAME__.sim.player.hp = 0; });
  for (let i = 0; i < 14; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(130); }
  check('Space を連打したまま撃破されても結果画面に留まる', (await snap()).state === 'failed');
  await page.waitForTimeout(600); await page.keyboard.press('Space'); await state('playing', 8000);
  await page.keyboard.press('Escape'); await state('paused');
  await page.locator('button', { hasText: '格納庫' }).first().click(); await state('garage', 5000);
  // 遅れて成立したポインターロックは解放される
  await page.evaluate(() => { const p = HTMLElement.prototype, o = p.requestPointerLock; p.requestPointerLock = function (...a) { p.requestPointerLock = o; return new Promise((r) => setTimeout(() => r(o.apply(this, a)), 2500)); }; });
  await page.locator('.sortie').click(); await page.getByText('もう一度試す').waitFor({ timeout: 8000 });
  await page.waitForTimeout(1200);
  check('案内後に遅れて成立したポインターロックは解放される', await page.evaluate(() => document.pointerLockElement === null && window.__AK2__.getSnapshot().state === 'garage'));
}
check('ページエラーなし', errors.length === 0, errors.slice(0, 3).join(' | '));
check('外部への通信なし', external.length === 0, external.slice(0, 3).join(' '));
await browser.close();
console.log(`     [${opt.part}] 所要 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
process.exit(failed ? 1 : 0);
