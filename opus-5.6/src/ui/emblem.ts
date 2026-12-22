/** 自作の紋章・ロゴ・図記号（全て SVG の自作図形）。 */

const svg = (box: string, body: string, cls = ''): string =>
  `<svg class="${cls}" viewBox="${box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;

/** コアラの前足跡。親指2本が対向する5指の配置を抽象化した。 */
const PAW = `<path d="M24.5 34.5C27 30.5 40 30 43.5 34.5C46.5 38.5 44 46.5 38.5 48C35 49 32 49 28.5 47.5C23.5 45.5 22 38.5 24.5 34.5Z"/>
<ellipse cx="28.5" cy="21.5" rx="3.7" ry="6.4" transform="rotate(-10 28.5 21.5)"/>
<ellipse cx="38" cy="20.5" rx="3.7" ry="6.6" transform="rotate(6 38 20.5)"/>
<ellipse cx="47" cy="25.5" rx="3.5" ry="6" transform="rotate(26 47 25.5)"/>
<ellipse cx="17.5" cy="30" rx="3.5" ry="5.6" transform="rotate(-52 17.5 30)"/>
<ellipse cx="17" cy="40.5" rx="3.3" ry="5.2" transform="rotate(-82 17 40.5)"/>`;

/** ユーカリの鎌形の葉。主脈を抜いて刻印らしく見せる。 */
const LEAF = `<path d="M0 0C6 -9 20 -11 31 -3C22 5 8 7 0 0Z"/>`;

export const crest = (cls = 'crest'): string => svg('0 0 64 64', `
<path class="crest-plate" d="M13.5 1.5H50.5L62.5 13.5V50.5L50.5 62.5H13.5L1.5 50.5V13.5Z"/>
<path class="crest-line" d="M15.5 5.5H48.5L58.5 15.5V48.5L48.5 58.5H15.5L5.5 48.5V15.5Z"/>
<g class="crest-paw" transform="translate(6.4 2.2) scale(.8)">${PAW}</g>
<g class="crest-leaf"><g transform="translate(32 55) rotate(-164) scale(.74)">${LEAF}</g><g transform="translate(32 55) rotate(-16) scale(.74 -.74)">${LEAF}</g></g>
<path class="crest-vein" d="M11.5 49.8L32 55L52.5 49.8"/>`, cls);

export const paw = (cls = 'paw'): string => svg('10 12 44 40', PAW, cls);

// ── ロゴ: 10x14 の升目に面取り折れ線で組んだ専用文字 ──
const GLYPHS: Record<string, { w: number; d: string }> = {
  A: { w: 10, d: 'M1.5 14V5L5 1.5L8.5 5V14M4 9.3H8.5' },
  R: { w: 10, d: 'M1.5 14V1.5H6.6L8.5 3.4V6.2L6.6 8.1H3.6M5.2 8.1L8.5 11.4V14' },
  M: { w: 13, d: 'M1.5 14V1.5H2.4L6.5 7.2L10.6 1.5H11.5V14' },
  O: { w: 10, d: 'M3.6 1.5H6.4L8.5 3.6V10.4L6.4 12.5H3.6L1.5 10.4V3.6Z' },
  E: { w: 9.4, d: 'M9 1.5H3.4L1.5 3.4V10.6L3.4 12.5H9M3.8 7H8' },
  D: { w: 10, d: 'M1.5 3.8V12.5H5.9L8.5 9.9V4.1L5.9 1.5H0' },
  K: { w: 10, d: 'M1.5 0V14M8.8 0V2.4L4.2 7L8.8 11.6V14' },
  L: { w: 9, d: 'M1.5 0V10.6L3.4 12.5H9' },
};
/** KOALA の O は丸い耳と鼻を持つコアラの頭にする */
const KOALA_O = `<circle class="logo-ear" cx="0.9" cy="2.3" r="2.7"/><circle class="logo-ear" cx="11.1" cy="2.3" r="2.7"/>
<path d="M4.2 1.5H7.8L10.5 4.2V10L8 12.5H4L1.5 10V4.2Z"/><path class="logo-nose" d="M4.9 5.6H7.1L7.9 7V9.2L6 10.6L4.1 9.2V7Z"/>`;

function word(text: string, x: number): { body: string; end: number } {
  let body = '';
  for (const ch of text) {
    if (ch === '@') { body += `<g transform="translate(${x + 1.6} 0)">${KOALA_O}</g>`; x += 15.2 + 2.2; continue; }
    const g = GLYPHS[ch];
    body += `<path transform="translate(${x} 0)" d="${g.d}"/>`;
    x += g.w + 2.2;
  }
  return { body, end: x - 2.2 };
}

/** タイトルロゴ「ARMORED KOALA 2 DEMO」 */
export function logo(cls = 'logo'): string {
  const top = word('ARMORED', 0), main = word('K@ALA', 0), demo = word('DEMO', 0);
  const s = 1.62, d = 0.52, two = main.end * s + 7, right = two + 40, demoX = right - demo.end * d;
  return `<span class="${cls}" role="img" aria-label="ARMORED KOALA 2 DEMO">${svg(`0 0 ${right} 54`, `
<g class="logo-top" transform="scale(.84)">${top.body}</g>
<path class="logo-rule" d="M${top.end * 0.84 + 4} 5.9H${main.end * s}"/>
<g class="logo-main" transform="translate(0 20.3) scale(${s})">${main.body}</g>
<path class="logo-two-plate" d="M${two + 7} 0H${right}V36L${right - 7} 43H${two}V7Z"/>
<path class="logo-two-ink" transform="translate(${two} -.7)" d="M9.5 15.5V13L13.5 9H26.5L30.5 13V18.5L9.5 31.6V35H31"/>
<path class="logo-rule" d="M0 50H${demoX - 4}"/><g class="logo-demo" transform="translate(${demoX} 46.4) scale(${d})">${demo.body}</g>`)}</span>`;
}

// ── 図記号 ──
export const icons = {
  koala: svg('-2.2 -1 16.4 15', '<path fill-rule="evenodd" d="M.6 5.1A2.9 2.9 0 1 1 3.4 .4H8.6A2.9 2.9 0 1 1 11.4 5.1V10L8.6 13H3.4L.6 10ZM4.6 5.6L3.9 7.4L4.6 10.2H7.4L8.1 7.4L7.4 5.6Z"/>'),
  machinegun: svg('0 0 48 20', '<path d="M2 7H17V4H27V7H46V11H27V14H22L20 19H15L16 14H2Z"/><path d="M31 13H44V15H31Z"/>'),
  beam: svg('0 0 48 20', '<path d="M2 5H15L18 8H46V12H18L15 15H2Z"/><path d="M21 3H42V5.5H21ZM21 14.5H42V17H21Z"/>'),
  missile: svg('0 0 48 20', '<path d="M4 3L11 7H35L46 10L35 13H11L4 17L7 10Z"/><path d="M25 3H30L33 6H25ZM25 14H33L30 17H25Z"/>'),
  infinity: svg('0 0 40 20', '<path fill="none" stroke="currentColor" stroke-width="4" d="M20 10C16 4 13 3 10 3A7 7 0 0 0 10 17C13 17 16 16 20 10C24 4 27 3 30 3A7 7 0 0 1 30 17C27 17 24 16 20 10Z"/>'),
  arrow: svg('0 0 24 24', '<path d="M12 2L20.5 21L12 16.5L3.5 21Z"/>'),
  mouse: svg('0 0 24 32', '<path fill="none" stroke="currentColor" stroke-width="1.6" d="M7 1.5H17L22 6.5V24L16 30.5H8L2 24V6.5ZM2 13H22M12 1.5V13"/>'),
} as const;
