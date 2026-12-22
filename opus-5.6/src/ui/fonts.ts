import '@fontsource/m-plus-1p/japanese-500.css';
import '@fontsource/m-plus-1p/japanese-700.css';
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-600.css';
import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-600.css';

/** 同梱書体を先に読み込む。canvas の文字は読み込み済みの書体でしか描けないため、初回描画前に要求しておく。 */
export function loadFonts(): Promise<unknown> {
  return Promise.allSettled([
    document.fonts.load('500 16px "M PLUS 1p"', '区画'),
    document.fonts.load('700 16px "M PLUS 1p"', '出撃'),
    document.fonts.load('500 16px "Chakra Petch"', 'AK2'),
    document.fonts.load('600 16px "Chakra Petch"', 'AK2'),
    document.fonts.load('500 16px "Saira Condensed"', '0123'),
    document.fonts.load('600 16px "Saira Condensed"', '0123'),
  ]);
}
