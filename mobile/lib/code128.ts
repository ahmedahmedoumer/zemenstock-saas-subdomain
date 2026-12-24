/**
 * Code 128 symbols as bar and space widths. Each symbol is three bars and three spaces that add up
 * to 11 modules; the stop symbol has a closing bar and adds up to 13.
 */
const patterns = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const startB = 104;
const startC = 105;
const stop = 106;

/** Quiet zone on each side, in modules. The standard asks for at least ten. */
export const quietZone = 10;

export type Code128 = {
  /** Symbol values in order: start, data, check, stop. */
  values: number[];
  /** Bars as module offsets from the left edge, quiet zone included. */
  bars: { x: number; width: number }[];
  /** Full width in modules, quiet zones included. */
  modules: number;
};

/** True when every character can be drawn in Code 128 set B (printable ASCII). */
export function canEncode128(text: string) {
  return text.length > 0 && text.length <= 48 && /^[\x20-\x7e]+$/.test(text);
}

/**
 * Encodes text as Code 128. An even run of digits uses set C, which packs two digits into one
 * symbol and keeps number-only codes short; everything else uses set B.
 */
export function encode128(text: string): Code128 | null {
  if (!canEncode128(text)) return null;
  const numeric = /^\d+$/.test(text) && text.length % 2 === 0;
  const values = [numeric ? startC : startB];
  if (numeric) {
    for (let index = 0; index < text.length; index += 2) values.push(Number(text.slice(index, index + 2)));
  } else {
    for (const char of text) values.push(char.charCodeAt(0) - 32);
  }
  let sum = values[0];
  for (let index = 1; index < values.length; index += 1) sum += values[index] * index;
  values.push(sum % 103);
  values.push(stop);

  const bars: Code128["bars"] = [];
  let x = quietZone;
  for (const value of values) {
    const widths = patterns[value];
    for (let index = 0; index < widths.length; index += 1) {
      const width = Number(widths[index]);
      if (index % 2 === 0) bars.push({ x, width });
      x += width;
    }
  }
  return { values, bars, modules: x + quietZone };
}
