import { describe, expect, it } from 'vitest';
import {
  FU_LIST,
  hanfuOptions,
  isValidHanFu,
  payment,
  paymentLabel,
  pointOptions,
  type HandValue,
  type WinType,
} from './score';

const noKiriage = { kiriageMangan: false };
const kiriage = { kiriageMangan: true };
const hf = (han: number, fu: number): HandValue => ({ kind: 'hanfu', han, fu });
const label = (han: number, fu: number, winType: WinType, dealer: boolean, rules = noKiriage) =>
  paymentLabel(payment(hf(han, fu), winType, dealer, rules));

describe('子のロン', () => {
  const table: [number, number, string][] = [
    [1, 30, '1000'], [1, 40, '1300'], [1, 50, '1600'], [1, 60, '2000'], [1, 70, '2300'],
    [1, 80, '2600'], [1, 90, '2900'], [1, 100, '3200'], [1, 110, '3600'],
    [2, 25, '1600'], [2, 30, '2000'], [2, 40, '2600'], [2, 50, '3200'], [2, 60, '3900'],
    [2, 70, '4500'], [2, 80, '5200'], [2, 90, '5800'], [2, 100, '6400'], [2, 110, '7100'],
    [3, 25, '3200'], [3, 30, '3900'], [3, 40, '5200'], [3, 50, '6400'], [3, 60, '7700'], [3, 70, '8000'],
    [4, 25, '6400'], [4, 30, '7700'], [4, 40, '8000'],
    [5, 30, '8000'], [6, 30, '12000'], [8, 30, '16000'], [11, 30, '24000'], [13, 30, '32000'], [26, 30, '32000'],
  ];
  it.each(table)('%i翻%i符 → %s', (han, fu, expected) => {
    expect(label(han, fu, 'ron', false)).toBe(expected);
  });
});

describe('親のロン', () => {
  const table: [number, number, string][] = [
    [1, 30, '1500'], [1, 40, '2000'], [2, 25, '2400'], [2, 30, '2900'], [3, 30, '5800'],
    [3, 40, '7700'], [3, 60, '11600'], [4, 30, '11600'], [4, 40, '12000'], [6, 30, '18000'], [13, 30, '48000'],
  ];
  it.each(table)('%i翻%i符 → %s', (han, fu, expected) => {
    expect(label(han, fu, 'ron', true)).toBe(expected);
  });
});

describe('子のツモ', () => {
  const table: [number, number, string][] = [
    [1, 30, '300/500'], [1, 40, '400/700'], [2, 20, '400/700'], [2, 30, '500/1000'],
    [3, 25, '800/1600'], [3, 30, '1000/2000'], [4, 25, '1600/3200'], [4, 30, '2000/3900'],
    [3, 60, '2000/3900'], [5, 30, '2000/4000'], [6, 30, '3000/6000'], [13, 30, '8000/16000'],
  ];
  it.each(table)('%i翻%i符 → %s', (han, fu, expected) => {
    expect(label(han, fu, 'tsumo', false)).toBe(expected);
  });
});

describe('親のツモ', () => {
  const table: [number, number, string][] = [
    [1, 30, '500オール'], [2, 20, '700オール'], [2, 30, '1000オール'], [3, 30, '2000オール'],
    [4, 30, '3900オール'], [5, 30, '4000オール'], [13, 30, '16000オール'],
  ];
  it.each(table)('%i翻%i符 → %s', (han, fu, expected) => {
    expect(label(han, fu, 'tsumo', true)).toBe(expected);
  });
});

describe('切り上げ満貫', () => {
  it('4翻30符と3翻60符が満貫になる', () => {
    expect(label(4, 30, 'ron', false, kiriage)).toBe('8000');
    expect(label(3, 60, 'ron', false, kiriage)).toBe('8000');
    expect(label(4, 30, 'ron', true, kiriage)).toBe('12000');
    expect(label(4, 30, 'tsumo', false, kiriage)).toBe('2000/4000');
  });
  it('それ以外は変わらない', () => {
    expect(label(3, 50, 'ron', false, kiriage)).toBe('6400');
    expect(label(4, 25, 'ron', false, kiriage)).toBe('6400');
  });
});

describe('満貫以上・役満の倍数', () => {
  const lim = (limit: 'mangan' | 'haneman' | 'baiman' | 'sanbaiman' | 'yakuman', multiplier?: number): HandValue => ({
    kind: 'limit', limit, multiplier,
  });
  it('子ロン', () => {
    expect(paymentLabel(payment(lim('mangan'), 'ron', false, noKiriage))).toBe('8000');
    expect(paymentLabel(payment(lim('haneman'), 'ron', false, noKiriage))).toBe('12000');
    expect(paymentLabel(payment(lim('baiman'), 'ron', false, noKiriage))).toBe('16000');
    expect(paymentLabel(payment(lim('sanbaiman'), 'ron', false, noKiriage))).toBe('24000');
    expect(paymentLabel(payment(lim('yakuman'), 'ron', false, noKiriage))).toBe('32000');
    expect(paymentLabel(payment(lim('yakuman', 2), 'ron', false, noKiriage))).toBe('64000');
  });
  it('親ツモのダブル役満', () => {
    expect(paymentLabel(payment(lim('yakuman', 2), 'tsumo', true, noKiriage))).toBe('32000オール');
  });
});

describe('翻符の組み合わせ表', () => {
  // 存在しない：1翻20符・1翻25符・ロンの20符。ツモ専用：2翻以上の20符。ロン専用：2翻25符
  const expectedValid = (han: number, fu: number, w: WinType) => {
    if (fu === 20) return w === 'tsumo' && han >= 2;
    if (fu === 25) return w === 'ron' ? han >= 2 : han >= 3;
    return true;
  };
  for (const w of ['ron', 'tsumo'] as const) {
    for (const han of [1, 2, 3, 4]) {
      for (const fu of FU_LIST) {
        it(`${w} ${han}翻${fu}符`, () => {
          expect(isValidHanFu(han, fu, w)).toBe(expectedValid(han, fu, w));
        });
      }
    }
  }
  it('ボタンには満貫に届く組み合わせを出さない', () => {
    const fus = hanfuOptions(3, 'ron', false, noKiriage).map((o) => (o.value.kind === 'hanfu' ? o.value.fu : 0));
    expect(fus).toEqual([25, 30, 40, 50, 60]);
    const fus4 = hanfuOptions(4, 'tsumo', false, kiriage).map((o) => (o.value.kind === 'hanfu' ? o.value.fu : 0));
    expect(fus4).toEqual([20, 25]);
  });
});

describe('点数で選ぶボタン', () => {
  it('同じ支払いは1つにまとめ、安い順に並ぶ', () => {
    const opts = pointOptions('ron', false, noKiriage);
    const texts = opts.map((o) => o.paymentText);
    expect(new Set(texts.slice(0, -7)).size).toBe(texts.length - 7);
    expect(texts[0]).toBe('1000');
    expect(opts.find((o) => o.paymentText === '2000')?.label).toContain('1翻60符');
    expect(opts.find((o) => o.paymentText === '2000')?.label).toContain('2翻30符');
  });
});
