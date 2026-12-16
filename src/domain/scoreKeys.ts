/** 点数の数字ボタン。'±' はプラスとマイナスの切り替え、'⌫' は1文字消す */
export const SCORE_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', '00'] as const;
export type ScoreKey = (typeof SCORE_KEYS)[number] | '⌫';

const MAX_DIGITS = 6;

/**
 * 数字ボタンを1つ押したあとの点数の文字。
 * fresh：まだ何も押していないか（最初の数字は、今の点数に足さずに置き換える）
 */
export function pressScoreKey(text: string, key: ScoreKey, fresh: boolean): string {
  const minus = text.startsWith('-');
  const digits = minus ? text.slice(1) : text;
  if (key === '±') return minus ? digits : digits === '0' ? '0' : `-${digits}`;
  if (key === '⌫') {
    const rest = digits.slice(0, -1);
    return rest === '' ? '0' : minus ? `-${rest}` : rest;
  }
  const next = (fresh ? key : digits + key).replace(/^0+(?=\d)/, '');
  if (next.length > MAX_DIGITS) return text;
  return minus && !fresh && next !== '0' ? `-${next}` : next;
}
