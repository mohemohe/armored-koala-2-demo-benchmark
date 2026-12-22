/**
 * ステージ監査。src/stage の StageDef を衝突形状へ変換し、規模・接続・敵配置を実形状から検証する。
 *   npx tsx tools/stage-audit.ts [--md <path>] [--svg <path>]
 * 独立した検査群を子プロセスへ分けて同時に実行する。不合格が1つでもあれば終了コード 1。
 */
import { fork } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildStage } from '../src/stage/stage';
import { Audit, CHECK_NAMES, type AuditPart, type CheckName } from './lib/checks';
import { renderMap } from './lib/map';
import { renderMarkdown, renderTable } from './lib/report';

/** 所要時間がほぼ揃う割り当て。全検査がちょうど1回ずつ入ることを起動時に確かめる */
const PARTS: CheckName[][] = [['routes'], ['barriers', 'seal', 'guide'], ['definitions', 'climbs'], ['path', 'enemies', 'crossfire']];

if (process.send) {
  process.once('message', (only: CheckName[]) => {
    const audit = new Audit(buildStage());
    audit.run(only);
    process.send!(audit.export(), () => process.exit(0));
  });
} else {
  if ([...PARTS.flat()].sort().join() !== [...CHECK_NAMES].sort().join()) throw new Error('PARTS に検査の漏れまたは重複があります');
  const arg = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
  const parts = await Promise.all(PARTS.map((only) => new Promise<AuditPart>((resolve, reject) => {
    const c = fork(fileURLToPath(import.meta.url), [], { execArgv: process.execArgv });
    c.once('message', (m) => resolve(m as AuditPart));
    c.once('error', reject);
    c.once('exit', (code) => reject(new Error(`監査プロセス (${only.join()}) が結果を返さず終了しました: ${code}`)));
    c.send(only);
  })));
  const stage = buildStage(), merged = Audit.merge(parts);
  console.log(renderTable(merged));
  const md = arg('--md'), svg = arg('--svg');
  if (md) { fs.writeFileSync(md, renderMarkdown(stage, merged)); console.log(`Markdown: ${md}`); }
  if (svg) { fs.writeFileSync(svg, renderMap(stage, { path: merged.measured.path })); console.log(`上面図: ${svg}`); }
  const failed = merged.results.filter((r) => !r.ok);
  console.log(failed.length ? `\n不合格 ${failed.length} 件 / ${merged.results.length} 項目` : `\n全 ${merged.results.length} 項目 合格`);
  process.exitCode = failed.length ? 1 : 0;
}
