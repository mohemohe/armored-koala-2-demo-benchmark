// 開発用: ヘッドレス Chromium でページを開き、任意のスクリプトを実行して画面を保存する。
// 使い方: node tools/shot.mjs <url> <out.png> [--wait=3000] [--size=1280x720] [--eval="js"] [--evalFile=path] [--evalWait=500]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const [url, out, ...rest] = process.argv.slice(2);
const opt = Object.fromEntries(rest.map((a) => { const m = a.match(/^--([^=]+)=?([\s\S]*)$/); return [m[1], m[2]]; }));
const [w, h] = (opt.size || '1280x720').split('x').map(Number);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || opt.verbose !== undefined) console.log(`[${m.type()}]`, m.text().slice(0, 1500)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.stack || e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(Number(opt.wait || 3000));
const js = opt.evalFile ? fs.readFileSync(opt.evalFile, 'utf8') : opt.eval;
if (js) { const r = await page.evaluate(js); if (r !== undefined) console.log('[eval]', typeof r === 'string' ? r : JSON.stringify(r)); await page.waitForTimeout(Number(opt.evalWait || 500)); }
await page.screenshot({ path: out });
await browser.close();
console.log('saved', out);
