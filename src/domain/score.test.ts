import { describe, expect, it } from 'vitest';
import {
  limitTier,
  FU_LIST,
  hanfuOptions,
  hanTabOptions,
  limitOptions,
  handValueLabel,
  noHundredOptions,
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

describe('翻のタブと跳満〜のタブ', () => {
  const labels = (opts: { label: string; value: HandValue }[]) =>
    opts.map((o) => (o.value.kind === 'hanfu' ? `${o.value.fu}符` : o.label));
  it('4翻のタブの最後に満貫がある', () => {
    expect(labels(hanTabOptions(4, 'tsumo', false, noKiriage))).toEqual(['20符', '25符', '30符', '満貫']);
    expect(labels(hanTabOptions(4, 'ron', true, noKiriage))).toEqual(['25符', '30符', '満貫']);
    const m = hanTabOptions(4, 'ron', false, noKiriage).at(-1)!;
    expect(m.paymentText).toBe('8000');
  });
  it('切り上げ満貫ありでは、4翻30符を出さず満貫が残る', () => {
    expect(labels(hanTabOptions(4, 'tsumo', false, kiriage))).toEqual(['20符', '25符', '満貫']);
    expect(labels(hanTabOptions(4, 'ron', false, kiriage))).toEqual(['25符', '満貫']);
  });
  it('3翻までのタブには満貫を足さない', () => {
    for (const han of [1, 2, 3]) {
      expect(hanTabOptions(han, 'ron', false, noKiriage).every((o) => o.value.kind === 'hanfu')).toBe(true);
    }
  });
  it('満貫〜のタブは満貫から始まる（4翻のタブの満貫と同じ額）', () => {
    const opts = limitOptions('ron', false, noKiriage);
    expect(opts).toHaveLength(7);
    expect(opts[0].value).toEqual({ kind: 'limit', limit: 'mangan' });
    expect(opts[0].paymentText).toBe(hanTabOptions(4, 'ron', false, noKiriage).at(-1)!.paymentText);
    expect(opts[1].value).toEqual({ kind: 'limit', limit: 'haneman' });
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

describe('三麻の100点棒なし', () => {
  const nh = { kiriageMangan: false, players: 3 as const, noHundred: true };
  const lim = (limit: 'mangan' | 'haneman' | 'baiman' | 'sanbaiman' | 'yakuman', multiplier?: number): HandValue => ({
    kind: 'limit',
    limit,
    multiplier,
  });
  const row = (v: HandValue) => [
    paymentLabel(payment(v, 'ron', true, nh)),
    paymentLabel(payment(v, 'tsumo', true, nh)),
    paymentLabel(payment(v, 'ron', false, nh)),
    paymentLabel(payment(v, 'tsumo', false, nh)),
  ];

  it.each([
    ['1翻', hf(1, 30), [2000, 1000, 1000, 1000, 1000]],
    ['2翻', hf(2, 30), [4000, 2000, 2000, 1000, 1000]],
    ['3翻', hf(3, 30), [6000, 3000, 4000, 1000, 3000]],
    ['4翻は満貫', hf(4, 30), [12000, 6000, 8000, 3000, 5000]],
    ['満貫', lim('mangan'), [12000, 6000, 8000, 3000, 5000]],
    ['跳満', lim('haneman'), [18000, 9000, 12000, 4000, 8000]],
    ['倍満', lim('baiman'), [24000, 12000, 16000, 6000, 10000]],
    ['三倍満', lim('sanbaiman'), [36000, 18000, 24000, 8000, 16000]],
    ['役満', lim('yakuman', 1), [48000, 24000, 32000, 12000, 20000]],
    ['ダブル役満', lim('yakuman', 2), [96000, 48000, 64000, 24000, 40000]],
  ] as const)('%s', (_l, v, [dr, dt, cr, cc, cd]) => {
    expect(row(v as HandValue)).toEqual([
      paymentLabel({ type: 'ron', amount: dr }),
      paymentLabel({ type: 'tsumoDealer', each: dt }),
      paymentLabel({ type: 'ron', amount: cr }),
      paymentLabel({ type: 'tsumoNonDealer', fromNonDealer: cc, fromDealer: cd }),
    ]);
  });

  it('2翻の子はロン2000・ツモ1000オール。1翻の子のツモも「1000オール」', () => {
    expect(paymentLabel(payment(hf(2, 30), 'ron', false, nh))).toBe('2000');
    expect(paymentLabel(payment(hf(2, 30), 'tsumo', false, nh))).toBe('1000オール');
    expect(paymentLabel(payment(hf(1, 30), 'tsumo', false, nh))).toBe('1000オール');
    expect(noHundredOptions('ron', false, nh)[1].paymentText).toBe('2000');
  });

  it('点数表の版1（今までの対局）は、2翻の子がロン3000・ツモ1000/2000のまま', () => {
    const v1 = { ...nh, noHundredTable: 1 as const };
    expect(paymentLabel(payment(hf(2, 30), 'ron', false, v1))).toBe('3000');
    expect(paymentLabel(payment(hf(2, 30), 'tsumo', false, v1))).toBe('1000/2000');
    expect(paymentLabel(payment(hf(2, 30), 'ron', true, v1))).toBe('4000');
    expect(paymentLabel(payment(hf(3, 30), 'ron', false, v1))).toBe('4000');
  });

  it('4人打ちの子のツモの表示は今のまま', () => {
    expect(paymentLabel(payment(hf(3, 30), 'tsumo', false, { kiriageMangan: false, players: 4 }))).toBe('1000/2000');
  });

  it('符は使わない（1翻110符も1翻と同じ）', () => {
    expect(payment(hf(1, 110), 'ron', false, nh)).toEqual(payment(hf(1, 30), 'ron', false, nh));
  });

  it.each([
    [5, 'mangan'],
    [6, 'haneman'],
    [7, 'haneman'],
    [8, 'baiman'],
    [10, 'baiman'],
    [11, 'sanbaiman'],
    [12, 'sanbaiman'],
    [13, 'yakuman'],
  ] as const)('%i翻は表の %s の行', (han, limit) => {
    expect(payment(hf(han, 30), 'ron', false, nh)).toEqual(payment(lim(limit, 1), 'ron', false, nh));
  });

  it('4人打ちでは使わない', () => {
    expect(payment(hf(1, 30), 'ron', false, { ...nh, players: 4 })).toEqual({ type: 'ron', amount: 1000 });
    expect(payment(hf(2, 30), 'ron', false, { ...nh, players: 4 })).toEqual({ type: 'ron', amount: 2000 });
  });

  it('ボタンは翻だけ。4翻は満貫として出す', () => {
    const labels = noHundredOptions('ron', false, nh).map((o) => o.label);
    expect(labels.slice(0, 5)).toEqual(['1翻', '2翻', '3翻', '満貫（4翻）', '跳満']);
    expect(handValueLabel(hf(2, 30), nh)).toBe('2翻');
    expect(handValueLabel(hf(2, 30))).toBe('2翻30符');
  });
});

describe('満貫以上の段階', () => {
  it.each([
    [{ kind: 'hanfu', han: 3, fu: 30 }, null],
    [{ kind: 'limit', limit: 'mangan' }, 'mangan'],
    [{ kind: 'limit', limit: 'haneman' }, 'mangan'],
    [{ kind: 'limit', limit: 'baiman' }, 'baiman'],
    [{ kind: 'limit', limit: 'sanbaiman' }, 'baiman'],
    [{ kind: 'limit', limit: 'yakuman', multiplier: 2 }, 'yakuman'],
    [{ kind: 'hanfu', han: 6, fu: 30 }, 'mangan'],
    [{ kind: 'hanfu', han: 11, fu: 30 }, 'baiman'],
    [{ kind: 'hanfu', han: 13, fu: 30 }, 'yakuman'],
  ] as [HandValue, string | null][])('%o は %s', (v, tier) => {
    expect(limitTier(v)).toBe(tier);
  });
});
