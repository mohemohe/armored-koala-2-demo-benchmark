import type { SolidDef, StageDef } from '../../src/core/types';

export interface Band { name: string; floor: number; top: number; /** 敵・経路をこの帯に描く足元高さの上限 */ until: number }
/** 上面図の高度帯 */
export const BANDS: Band[] = [
  { name: '地下 y=-14', floor: -14, top: -4, until: -2 },
  { name: '地上 y=0', floor: 0, top: 9, until: 8.5 },
  { name: '中層 y=9〜14', floor: 9, top: 20, until: 22 },
  { name: '上層 y=24', floor: 24, top: 34, until: 99 },
];

const FLOORS = new Set(['floor', 'floorGrate', 'floorPlate', 'platform', 'catwalk', 'pool', 'ceiling', 'ramp']);
const COLOR: Record<string, string> = {
  wall: '#59636b', wallPanel: '#66727a', wallBrick: '#7d6557', pillar: '#a9b2b0', beam: '#8d8a6c', container: '#c26a3a', crate: '#b9904d', machine: '#5b8f86', press: '#3f6fa0',
  rollStand: '#8b4f86', furnace: '#c8462c', conveyor: '#4d5a3c', rack: '#a07b36', tank: '#4d8fa8', silo: '#7aa0a8', turbine: '#3f7fb0', coolingTower: '#88a7b5', pipeBox: '#9a5c3a',
  console: '#6cc3a8', barrierFrame: '#d6b13a', lowWall: '#9aa39f', debris: '#6d5a48', vehicle: '#4f7d4a', pedestal: '#8a8f7a', glass: '#7fd0d8', generator: '#5a78a0', robotArm: '#d6843a',
};

/** 高度帯ごとの平面図を1枚の SVG にまとめる */
export function renderMap(stage: StageDef, opt: { bands?: Band[]; path?: readonly [number, number, number][]; view?: { x: [number, number]; z: [number, number] }; scale?: number; labels?: boolean } = {}): string {
  const bands = opt.bands ?? BANDS, view = opt.view ?? { x: [-6, 334], z: [-186, 266] }, k = opt.scale ?? 3;
  const W = (view.x[1] - view.x[0]) * k, H = (view.z[1] - view.z[0]) * k + 26, cols = Math.min(2, bands.length);
  const parts: string[] = [];
  bands.forEach((band, i) => {
    const ox = (i % cols) * (W + 16), oy = Math.floor(i / cols) * (H + 16);
    const X = (x: number): string => ((x - view.x[0]) * k).toFixed(1), Z = (z: number): string => ((z - view.z[0]) * k + 26).toFixed(1);
    const inside = (min: readonly number[], max: readonly number[]): boolean => max[0] > view.x[0] && min[0] < view.x[1] && max[2] > view.z[0] && min[2] < view.z[1];
    const out: string[] = [`<rect width="${W}" height="${H}" fill="#12181b"/>`, `<text x="8" y="19" fill="#e8e2cc" font-size="16" font-weight="700">${band.name}</text>`];
    const box = (s: Pick<SolidDef, 'min' | 'max' | 'shape'>, fill: string, extra = ''): string => (s.shape === 'cyl'
      ? `<circle cx="${X((s.min[0] + s.max[0]) / 2)}" cy="${Z((s.min[2] + s.max[2]) / 2)}" r="${((s.max[0] - s.min[0]) / 2) * k}" fill="${fill}" ${extra}/>`
      : `<rect x="${X(s.min[0])}" y="${Z(s.min[2])}" width="${(s.max[0] - s.min[0]) * k}" height="${(s.max[2] - s.min[2]) * k}" fill="${fill}" ${extra}/>`);
    const near = stage.solids.filter((s) => inside(s.min, s.max));
    // 歩行面 → 斜路 → 障害物の順に塗る。低いものほど暗い
    for (const s of near) if (FLOORS.has(s.look) && s.look !== 'ceiling' && s.shape !== 'ramp' && s.max[1] > band.floor - 1.6 && s.max[1] <= band.floor + 5.5 + (band.floor === 9 ? 1 : 0)) out.push(box(s, s.look === 'pool' ? '#1d4a57' : s.max[1] > band.floor + 0.6 ? '#3a4742' : '#27322f'));
    for (const s of near) if (s.shape === 'ramp' && s.max[1] > band.floor && s.min[1] < band.top) out.push(box(s, '#6b6a3a', `stroke="#d6c94a" stroke-width="1"`));
    for (const s of near) {
      if (FLOORS.has(s.look) || s.max[1] <= band.floor + 0.6 || s.min[1] >= band.floor + 5.5) continue;
      const high = s.max[1] - band.floor > 5;
      out.push(box(s, COLOR[s.look] ?? '#888', `opacity="${high ? 1 : 0.6}" stroke="${high ? '#0b0f11' : '#333'}" stroke-width="0.6"`));
    }
    for (const b of [...stage.barriers, stage.finalGate]) if (inside(b.min, b.max) && b.min[1] < band.top - 2 && b.max[1] > band.floor + 1) out.push(box({ ...b, shape: 'box' }, '#ff3b2f'), `<text x="${X(b.max[0])}" y="${Z(b.min[2])}" fill="#ff8070" font-size="13" font-weight="700">${b.id}</text>`);
    const path = opt.path ?? [];
    for (let n = 1; n < path.length; n++) {
      const a = path[n - 1], b = path[n], y = (a[1] + b[1]) / 2;
      if (y >= band.floor - 2 && y < band.until) out.push(`<line x1="${X(a[0])}" y1="${Z(a[2])}" x2="${X(b[0])}" y2="${Z(b[2])}" stroke="#4fe0c4" stroke-width="1.6"/>`);
    }
    for (let n = 0; n < stage.guide.length; n++) {
      const g = stage.guide[n];
      if (g.pos[1] < band.floor - 1.5 || g.pos[1] >= band.until) continue;
      const prev = stage.guide[n - 1];
      if (prev) out.push(`<line x1="${X(prev.pos[0])}" y1="${Z(prev.pos[2])}" x2="${X(g.pos[0])}" y2="${Z(g.pos[2])}" stroke="#ffd24a" stroke-width="1" stroke-dasharray="4 3"/>`);
      out.push(`<circle cx="${X(g.pos[0])}" cy="${Z(g.pos[2])}" r="${g.kind === 'move' ? 2.4 : 4}" fill="${g.kind === 'climb' ? '#7dff9a' : g.kind === 'control' ? '#ffb020' : '#ffd24a'}"/>`);
    }
    for (const e of stage.enemies) {
      if (e.pos[1] < band.floor - 1.5 || e.pos[1] >= band.until || !inside(e.pos, e.pos)) continue;
      out.push(`<circle cx="${X(e.pos[0])}" cy="${Z(e.pos[2])}" r="${(e.kind === 'guard' ? 1.4 : 2) * k}" fill="${e.id[0] === 'C' ? '#ffb020' : '#ff3b2f'}" stroke="#fff" stroke-width="1"/><text x="${X(e.pos[0] + 2.4)}" y="${Z(e.pos[2] + 1)}" fill="#fff" font-size="12">${e.id}</text>`);
    }
    if (opt.labels !== false) for (const s of stage.sectors) {
      const b = s.bounds[0];
      if (b.max[1] <= band.floor + 1 || b.min[1] > band.floor + 5 || !inside(b.min, b.max)) continue;
      out.push(`<text x="${X(b.min[0] + 2)}" y="${Z(b.min[2] + 6)}" fill="#fff" font-size="14" font-weight="700" opacity="0.85">${s.id} ${s.name}</text>`);
    }
    parts.push(`<g transform="translate(${ox},${oy})"><clipPath id="c${i}"><rect width="${W}" height="${H}"/></clipPath><g clip-path="url(#c${i})">${out.join('')}</g></g>`);
  });
  const rows = Math.ceil(bands.length / cols), w = cols * (W + 16) - 16, h = rows * (H + 16) - 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif" style="background:#0a0d0f">${parts.join('')}</svg>`;
}
