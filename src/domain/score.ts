import type { Rules } from './rules';

export type WinType = 'ron' | 'tsumo';

export type LimitName = 'mangan' | 'haneman' | 'baiman' | 'sanbaiman' | 'yakuman';

/** 和了の価値。翻・符、または満貫以上の名前 */
export type HandValue =
  | { kind: 'hanfu'; han: number; fu: number }
  | { kind: 'limit'; limit: LimitName; /** 役満の倍数（ダブル役満なら2） */ multiplier?: number };

/** 支払い（本場・供託は含まない） */
export type Payment =
  | { type: 'ron'; amount: number }
  | { type: 'tsumoDealer'; each: number }
  | { type: 'tsumoNonDealer'; fromNonDealer: number; fromDealer: number };

export const FU_LIST = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110] as const;
export const HAN_TABS = [1, 2, 3, 4] as const;

export const LIMIT_LABEL: Record<LimitName, string> = {
  mangan: '満貫',
  haneman: '跳満',
  baiman: '倍満',
  sanbaiman: '三倍満',
  yakuman: '役満',
};

const LIMIT_BASE: Record<LimitName, number> = {
  mangan: 2000,
  haneman: 3000,
  baiman: 4000,
  sanbaiman: 6000,
  yakuman: 8000,
};

const ceil100 = (n: number) => Math.ceil(n / 100) * 100;

/** 翻・符の組み合わせが、その和了方法で存在するか */
export function isValidHanFu(han: number, fu: number, winType: WinType): boolean {
  if (!Number.isInteger(han) || han < 1) return false;
  if (!(FU_LIST as readonly number[]).includes(fu)) return false;
  if (fu === 20) return winType === 'tsumo' && han >= 2; // 平和ツモ
  if (fu === 25) return winType === 'ron' ? han >= 2 : han >= 3; // 七対子
  return true;
}

/** 基本点（翻・符から計算し、満貫以上は上限で止める） */
export function basePoints(value: HandValue, rules: Pick<Rules, 'kiriageMangan'>): number {
  if (value.kind === 'limit') {
    const mult = value.limit === 'yakuman' ? Math.max(1, value.multiplier ?? 1) : 1;
    return LIMIT_BASE[value.limit] * mult;
  }
  const { han, fu } = value;
  if (han >= 13) return 8000; // 数え役満はシングル役満まで
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  const b = fu * 2 ** (han + 2);
  if (b >= 2000) return 2000;
  if (rules.kiriageMangan && b === 1920) return 2000;
  return b;
}

/** 支払いの計算に使うルール（人数と三麻のツモは省略時4人打ち） */
export type PaymentRules = Pick<Rules, 'kiriageMangan'> & Partial<Pick<Rules, 'players' | 'sanmaTsumo'>>;

/**
 * 支払いを計算する。
 * 三麻のツモ損なし（折半）では、いない北家の分を残りの2人で折半して上乗せする（100点単位で切り上げ）。
 */
export function payment(value: HandValue, winType: WinType, isDealer: boolean, rules: PaymentRules): Payment {
  const b = basePoints(value, rules);
  if (winType === 'ron') return { type: 'ron', amount: ceil100(b * (isDealer ? 6 : 4)) };
  const split = rules.players === 3 && rules.sanmaTsumo === 'split';
  if (isDealer) {
    const each = ceil100(b * 2);
    return { type: 'tsumoDealer', each: split ? each + ceil100(each / 2) : each };
  }
  const fromNonDealer = ceil100(b);
  const fromDealer = ceil100(b * 2);
  const extra = split ? ceil100(fromNonDealer / 2) : 0;
  return { type: 'tsumoNonDealer', fromNonDealer: fromNonDealer + extra, fromDealer: fromDealer + extra };
}

/** 支払いの合計（和了者が受け取る素点） */
export function paymentTotal(p: Payment): number {
  switch (p.type) {
    case 'ron':
      return p.amount;
    case 'tsumoDealer':
      return p.each * 3;
    case 'tsumoNonDealer':
      return p.fromNonDealer * 2 + p.fromDealer;
  }
}

/** 支払いの表示（ロン「7700」、子ツモ「2000/3900」、親ツモ「3900オール」） */
export function paymentLabel(p: Payment): string {
  switch (p.type) {
    case 'ron':
      return `${p.amount}`;
    case 'tsumoDealer':
      return `${p.each}オール`;
    case 'tsumoNonDealer':
      return `${p.fromNonDealer}/${p.fromDealer}`;
  }
}

/** 和了の価値の表示（「3翻40符」「跳満」「ダブル役満」） */
export function handValueLabel(v: HandValue): string {
  if (v.kind === 'hanfu') return `${v.han}翻${v.fu}符`;
  if (v.limit === 'yakuman') {
    const m = v.multiplier ?? 1;
    if (m === 1) return '役満';
    const prefix = ['', '', 'ダブル', 'トリプル'][m] ?? `${m}倍`;
    return `${prefix}役満`;
  }
  return LIMIT_LABEL[v.limit];
}

export interface ValueOption {
  value: HandValue;
  payment: Payment;
  label: string;
  paymentText: string;
}

function option(value: HandValue, winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption {
  const p = payment(value, winType, isDealer, rules);
  return { value, payment: p, label: handValueLabel(value), paymentText: paymentLabel(p) };
}

/**
 * 翻のタブに並べる符のボタン。満貫に届く組み合わせは「満貫以上」のボタンで選ぶので出さない。
 */
export function hanfuOptions(
  han: number,
  winType: WinType,
  isDealer: boolean,
  rules: PaymentRules,
): ValueOption[] {
  return FU_LIST.filter((fu) => isValidHanFu(han, fu, winType))
    .map((fu) => ({ kind: 'hanfu', han, fu }) as HandValue)
    .filter((v) => basePoints(v, rules) < 2000)
    .map((v) => option(v, winType, isDealer, rules));
}

/** 満貫以上のボタン */
export function limitOptions(winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption[] {
  const values: HandValue[] = [
    { kind: 'limit', limit: 'mangan' },
    { kind: 'limit', limit: 'haneman' },
    { kind: 'limit', limit: 'baiman' },
    { kind: 'limit', limit: 'sanbaiman' },
    { kind: 'limit', limit: 'yakuman', multiplier: 1 },
    { kind: 'limit', limit: 'yakuman', multiplier: 2 },
    { kind: 'limit', limit: 'yakuman', multiplier: 3 },
  ];
  return values.map((v) => option(v, winType, isDealer, rules));
}

/**
 * 点数で選ぶときのボタン。同じ支払いになる組み合わせは1つにまとめ、安い順に並べる。
 * label には、その支払いになる代表的な翻符を入れる。
 */
export function pointOptions(winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption[] {
  const map = new Map<string, ValueOption & { labels: string[] }>();
  const all = [...HAN_TABS.flatMap((h) => hanfuOptions(h, winType, isDealer, rules))];
  for (const o of all) {
    const existing = map.get(o.paymentText);
    if (existing) existing.labels.push(o.label);
    else map.set(o.paymentText, { ...o, labels: [o.label] });
  }
  const list = [...map.values()]
    .sort((a, b) => paymentTotal(a.payment) - paymentTotal(b.payment))
    .map(({ labels, ...o }) => ({ ...o, label: labels.join('・') }));
  return [...list, ...limitOptions(winType, isDealer, rules)];
}
