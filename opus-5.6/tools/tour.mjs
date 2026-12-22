/**
 * 自動操縦の通しプレイを一定間隔で撮影する（開発サーバーが必要）。
 *   node tools/tour.mjs --base=http://127.0.0.1:5173 --out=<dir> [--from=0 --to=300 --step=12] [--query=fight=1]
 */
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)=?(.*)$/); return [m[1], m[2]]; }));
const from = Number(opt.from || 0), to = Number(opt.to || 300), step = Number(opt.step || 12), out = opt.out || 'tour';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERROR', e.message));
await page.goto(`${opt.base || 'http://127.0.0.1:5173'}/tests/autoplay/?${opt.query || ''}`);
await page.waitForFunction(() => window.__AUTO__, null, { timeout: 60000 });
if (from > 0) await page.evaluate((t) => window.__AUTO__.advance(t), from);
for (let t = from; t <= to; t += step) {
  // 実時間で少し動かして残光・煙・HUDを通常の状態にしてから撮る
  await page.evaluate(() => window.__AUTO__.run());
  const t0 = await page.evaluate(() => window.__AK2__.getSnapshot().elapsedSeconds);
  await page.waitForFunction((x) => { const s = window.__AK2__.getSnapshot(); return s.state !== 'playing' || s.elapsedSeconds >= x; }, t0 + 0.8, { timeout: 30000, polling: 30 });
  const s = await page.evaluate(() => window.__AK2__.getSnapshot());
  const name = `${String(Math.round(s.elapsedSeconds)).padStart(3, '0')}-${s.stage.currentSectorId}-${s.state}`;
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, `hp=${s.player.hp} controls=${s.objective.controlsDestroyed} lock=${s.lock.state}`);
  if (s.state !== 'playing') { await page.waitForTimeout(1200); await page.screenshot({ path: `${out}/${name}-end.png` }); break; }
  await page.evaluate((d) => { window.__AUTO__.stop(); window.__AUTO__.advance(d); }, step - 0.8);
}
await browser.close();
