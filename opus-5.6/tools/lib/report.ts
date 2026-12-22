import type { SpaceKind, StageDef, Vec3Tuple } from '../../src/core/types';
import type { AuditReport } from './checks';

/** 全角を2桁として数えた表示幅 */
const width = (s: string): number => [...s].reduce((a, c) => a + (c.codePointAt(0)! > 0x2e7f ? 2 : 1), 0);
const pad = (s: string, w: number): string => s + ' '.repeat(Math.max(0, w - width(s)));

export function renderTable(audit: AuditReport): string {
  const rows = audit.results.map((r) => [r.ok ? '合格' : '不合格', r.group, r.name, r.value, r.need]);
  const head = ['判定', '分類', '項目', '実測', '条件'];
  const w = head.map((h, i) => Math.max(width(h), ...rows.map((r) => Math.min(width(r[i]), 72))));
  const line = (r: string[]): string => r.map((c, i) => pad(c, w[i])).join('  ').trimEnd();
  return [line(head), line(w.map((n) => '-'.repeat(n))), ...rows.map(line)].join('\n');
}

const at = (p: Vec3Tuple): string => `(${p.map((v) => +v.toFixed(1)).join(', ')})`;
const size = (a: Vec3Tuple, b: Vec3Tuple): string => `x[${a[0]}, ${b[0]}] y[${a[1]}, ${b[1]}] z[${a[2]}, ${b[2]}]`;
const table = (head: string[], rows: string[][]): string => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

/** README のステージ設計節に貼る Markdown */
export function renderMarkdown(stage: StageDef, audit: AuditReport): string {
  const m = audit.measured, name = (id: string): string => stage.sectors.find((s) => s.id === id)!.name;
  const count = (id: string, kind: string): number => stage.enemies.filter((e) => e.sector === id && e.kind === kind).length;
  const SPACE: Record<SpaceKind, string> = { plaza: '屋内広場', machine: '大型設備', shaft: '縦坑', multilevel: '多層', maze: '迷路', tunnel: '地下通路', warehouse: '高層ラック', corridor: '搬送路', arena: '決戦場' };
  const KIND = { move: '移動', climb: '昇降', drop: '降下', control: '制御砲台', barrier: '隔壁', exit: '脱出' } as const;
  return [
    '### 実測値（`npx tsx tools/stage-audit.ts`）',
    '',
    table(['項目', '値'], [
      ['出発→脱出の最短3D経路（飛行自由・EN無制限、引き締め後）', `${m.pullLength.toFixed(0)} m`],
      ['同 厳密下限（縮小円柱の1m格子最短長 ÷ 1.128）', `${m.strictLength.toFixed(0)} m`],
      ['最短経路が通る区画', `${new Set(m.pathSectors).size} 区画（${m.pathSectors.join(' → ')}）`],
      ['衝突形状 / 装飾 / 照明', `${stage.solids.length} / ${stage.decor.length} / ${stage.lights.length}`],
    ]),
    '',
    '### 区画', '',
    table(['ID', '名称', '構成', '境界（主室）', '床y', '警備', '砲台'], stage.sectors.map((s) => [s.id, `${s.name} / ${s.nameEn}`, SPACE[s.space], size(s.bounds[0].min, s.bounds[0].max), String(s.floorY), String(count(s.id, 'guard')), String(count(s.id, 'turret'))])),
    '',
    '### 接続と隔壁', '',
    table(['開口', '接続', '範囲', '隔壁'], stage.portals.map((p) => [p.id, `${name(p.a)} ⇔ ${name(p.b)}`, size(p.min, p.max), p.barrierId ?? '—'])),
    '',
    table(['隔壁', '開放条件', '位置'], [...stage.barriers, stage.finalGate].map((b) => [b.name, b.controlId ? `制御砲台 ${b.controlId} の破壊` : '制御砲台6基すべての破壊', size(b.min, b.max)])),
    '',
    '### 必須の昇降箇所（最も非力な構成での消費。最大EN 90）', '',
    table(['ID', '区画', '高低差', '消費EN', '所要'], m.climbs.map((c) => [c.id, name(c.sector), `${c.rise} m`, c.en.toFixed(0), `${c.seconds.toFixed(1)} s`])),
    '',
    '### 分岐と環状路', '',
    table(['ID', '内容', '経路長'], [
      ...stage.branches.map((b, i) => [b.id, b.description, `${m.branches[i].a.toFixed(0)} m / ${m.branches[i].b.toFixed(0)} m`]),
      ...stage.loops.map((l, i) => [l.id, l.description, `一周 ${m.loops[i].length.toFixed(0)} m`]),
    ]),
    '',
    '### 戦闘区画の広さと同時に射線が通る敵', '', '有効寸法は、長さ8m以上・高さ5m以上の壁に途切れない最大の長方形です。柱、機械、棚などの設備は遮蔽物として含み、通路や仕切りの向こうの部屋は含みません。', '',
    table(['区画', '有効寸法', '最大同時数', '4体以上に狙われる床の割合', '最大になる足元位置', '敵'], m.crossfire.map((c) => [name(c.sector), `${c.dims[0]}x${c.dims[1]} m`, String(c.count), `${(c.share * 100).toFixed(1)}%`, at(c.at), c.ids.join(' ')])),
    '',
    '### 敵の初期配置（足元座標）', '',
    table(['区画', '警備ロボット', '固定砲台（C=制御砲台）'], stage.sectors.filter((s) => stage.enemies.some((e) => e.sector === s.id)).map((s) => {
      const of = (k: string): string => stage.enemies.filter((e) => e.sector === s.id && e.kind === k).map((e) => `${e.id} ${at(e.pos)}`).join('<br>') || '—';
      return [`${s.id} ${s.name}`, of('guard'), of('turret')];
    })),
    '',
    '### 攻略経路（足元座標）', '',
    table(['節点', '種別', '座標', '内容'], stage.guide.map((g) => [g.id, KIND[g.kind], at(g.pos), g.label])),
    '',
  ].join('\n');
}
