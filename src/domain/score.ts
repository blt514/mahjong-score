import { LATEST_NO_HUNDRED_TABLE, type NoHundredTable, type Rules } from './rules';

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
export type PaymentRules = Pick<Rules, 'kiriageMangan'> & Partial<Pick<Rules, 'players' | 'sanmaTsumo' | 'noHundred' | 'noHundredTable'>>;

/** 三麻の100点棒なし（翻だけで決まる点数表）を使うか */
export const isNoHundred = (rules: Partial<Pick<Rules, 'players' | 'noHundred'>>) => rules.players === 3 && rules.noHundred === true;

/**
 * 三麻の100点棒なしの点数表（1翻・2翻・3翻・満貫・跳満・倍満・三倍満・役満）。
 * [親のロン, 親のツモ（オール）, 子のロン, 子のツモ（子の支払い）, 子のツモ（親の支払い）]
 */
const NO_HUNDRED_TABLE: readonly (readonly [number, number, number, number, number])[] = [
  [2000, 1000, 1000, 1000, 1000],
  [4000, 2000, 2000, 1000, 1000],
  [6000, 3000, 4000, 1000, 3000],
  [12000, 6000, 8000, 3000, 5000],
  [18000, 9000, 12000, 4000, 8000],
  [24000, 12000, 16000, 6000, 10000],
  [36000, 18000, 24000, 8000, 16000],
  [48000, 24000, 32000, 12000, 20000],
];
const LIMIT_ROW: Record<LimitName, number> = { mangan: 3, haneman: 4, baiman: 5, sanbaiman: 6, yakuman: 7 };

/** 100点棒なしの点数表の行と、役満の倍数。4翻・5翻は満貫、6〜7翻は跳満…13翻以上は役満 */
function noHundredRow(value: HandValue): { row: number; mult: number } {
  if (value.kind === 'limit') {
    const mult = value.limit === 'yakuman' ? Math.max(1, value.multiplier ?? 1) : 1;
    return { row: LIMIT_ROW[value.limit], mult };
  }
  const { han } = value;
  if (han >= 13) return { row: 7, mult: 1 };
  if (han >= 11) return { row: 6, mult: 1 };
  if (han >= 8) return { row: 5, mult: 1 };
  if (han >= 6) return { row: 4, mult: 1 };
  if (han >= 4) return { row: 3, mult: 1 };
  return { row: Math.max(0, han - 1), mult: 1 };
}

/** 点数表の版1（2翻の子がロン3000・ツモ1000/2000）。版の書いていない今までの対局で使う */
const NO_HUNDRED_TABLE_V1_ROW2 = [4000, 2000, 3000, 1000, 2000] as const;

function noHundredPayment(value: HandValue, winType: WinType, isDealer: boolean, table: NoHundredTable): Payment {
  const { row, mult } = noHundredRow(value);
  const line = table === 1 && row === 1 ? NO_HUNDRED_TABLE_V1_ROW2 : NO_HUNDRED_TABLE[row];
  const [dealerRon, dealerTsumo, childRon, childTsumoChild, childTsumoDealer] = line.map((n) => n * mult);
  if (winType === 'ron') return { type: 'ron', amount: isDealer ? dealerRon : childRon };
  if (isDealer) return { type: 'tsumoDealer', each: dealerTsumo };
  return { type: 'tsumoNonDealer', fromNonDealer: childTsumoChild, fromDealer: childTsumoDealer };
}

/**
 * 支払いを計算する。
 * 三麻のツモ損なし（折半）では、いない北家の分を残りの2人で折半して上乗せする（100点単位で切り上げ）。
 */
export function payment(value: HandValue, winType: WinType, isDealer: boolean, rules: PaymentRules): Payment {
  if (isNoHundred(rules)) return noHundredPayment(value, winType, isDealer, rules.noHundredTable ?? LATEST_NO_HUNDRED_TABLE);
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

/** 満貫以上の段階（ボタンの色分けに使う）。満貫・跳満／倍満・三倍満／役満以上。満貫未満は null */
export type LimitTier = 'mangan' | 'baiman' | 'yakuman';

export function limitTier(v: HandValue): LimitTier | null {
  if (v.kind === 'limit') {
    if (v.limit === 'yakuman') return 'yakuman';
    return v.limit === 'baiman' || v.limit === 'sanbaiman' ? 'baiman' : 'mangan';
  }
  if (v.han >= 13) return 'yakuman';
  if (v.han >= 8) return 'baiman';
  if (v.han >= 5) return 'mangan';
  return null;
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
      // 子と親の払う額が同じ（100点棒なしの1翻・2翻）は「1000オール」
      return p.fromNonDealer === p.fromDealer ? `${p.fromNonDealer}オール` : `${p.fromNonDealer}/${p.fromDealer}`;
  }
}

/** 和了の価値の表示（「3翻40符」「跳満」「ダブル役満」。100点棒なしは符を出さず「3翻」） */
export function handValueLabel(v: HandValue, rules?: Partial<Pick<Rules, 'players' | 'noHundred'>>): string {
  if (v.kind === 'hanfu') return rules && isNoHundred(rules) ? `${v.han}翻` : `${v.han}翻${v.fu}符`;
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
  return { value, payment: p, label: handValueLabel(value, rules), paymentText: paymentLabel(p) };
}

/** 三麻の100点棒なしのボタン（翻だけ。4翻は満貫） */
export function noHundredOptions(winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption[] {
  const hanfu = [1, 2, 3].map((han) => option({ kind: 'hanfu', han, fu: 30 }, winType, isDealer, rules));
  const [mangan, ...rest] = limitOptions(winType, isDealer, rules);
  return [...hanfu, { ...mangan, label: '満貫（4翻）' }, ...rest];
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
 * 翻のタブのボタン。4翻のタブだけは、最後に満貫のボタンを足して、4翻の和了をそのタブだけで選べるようにする。
 */
export function hanTabOptions(han: number, winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption[] {
  const list = hanfuOptions(han, winType, isDealer, rules);
  return han === 4 ? [...list, limitOptions(winType, isDealer, rules)[0]] : list;
}

/** 「跳満〜」のタブのボタン。満貫は4翻のタブにあるので出さない */
export function hanemanOptions(winType: WinType, isDealer: boolean, rules: PaymentRules): ValueOption[] {
  return limitOptions(winType, isDealer, rules).filter((o) => !(o.value.kind === 'limit' && o.value.limit === 'mangan'));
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
