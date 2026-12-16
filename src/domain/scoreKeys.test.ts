import { describe, expect, it } from 'vitest';
import { pressScoreKey, type ScoreKey } from './scoreKeys';

const type = (start: string, ...keys: ScoreKey[]) =>
  keys.reduce((s, k, i) => pressScoreKey(s, k, i === 0), start);

describe('点数の数字ボタン', () => {
  it('最初の数字は今の点数を置き換え、続きは後ろに足す', () => {
    expect(type('30000', '3', '1', '5', '00')).toBe('31500');
  });
  it('最初に ⌫ や ± を押したときは、今の点数を直す', () => {
    expect(type('30000', '⌫', '5')).toBe('30005');
    expect(type('30000', '±')).toBe('-30000');
    expect(type('-2100', '±')).toBe('2100');
  });
  it('全部消すと 0。0 にはマイナスを付けない', () => {
    expect(type('5', '⌫')).toBe('0');
    expect(type('-5', '⌫')).toBe('0');
    expect(type('0', '±')).toBe('0');
    expect(type('30000', '00', '0')).toBe('0');
  });
  it('頭の 0 は消し、6桁を超える入力は受けない', () => {
    expect(type('30000', '0', '5')).toBe('5');
    expect(type('0', '1', '2', '3', '4', '5', '6', '7')).toBe('123456');
    expect(type('0', '1', '2', '3', '4', '5', '00')).toBe('12345');
  });
  it('マイナスのまま打ち足せる', () => {
    expect(type('30000', '2', '±', '1', '00')).toBe('-2100');
  });
});
