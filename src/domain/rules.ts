/** 対局の長さ：東風戦／半荘戦 */
export type GameLength = 'tonpu' | 'hanchan';

/** 人数：4人打ち／三麻 */
export type PlayerCount = 3 | 4;

/** 三麻のツモ：ツモ損あり／ツモ損なし（北家の分を2人で折半） */
export type SanmaTsumo = 'loss' | 'split';

/** 対局開始時に決め、その対局中は変えないルール */
export interface Rules {
  /** 人数 */
  players: PlayerCount;
  /** 持ち点 */
  startingPoints: number;
  /** 返し点（オカ＝（返し点−持ち点）×人数 をトップに加える） */
  returnPoints: number;
  /** ウマ（順位ごと、1000点単位。例：[20, 10, -10, -20]） */
  uma: number[];
  /** 東風戦／半荘戦 */
  length: GameLength;
  /** 1本場あたり、ロンで放銃者が払う点数 */
  honbaRon: number;
  /** 1本場あたり、ツモで支払う人がそれぞれ払う点数 */
  honbaTsumoEach: number;
  /** 切り上げ満貫（4翻30符・3翻60符を満貫にする） */
  kiriageMangan: boolean;
  /** 飛び（0点未満で終局） */
  tobi: boolean;
  /** 延長戦（東風は南入、半荘は西入） */
  extension: boolean;
  /** 延長戦の基準点 */
  extensionTarget: number;
  /** 三麻のツモの支払い */
  sanmaTsumo: SanmaTsumo;
  /**
   * 三麻の100点棒なし。翻だけで決まる1000点単位の点数表で支払う（符は使わない）。
   * ツモは北家分の折半、本場は1000点に固定。4人打ちでは常に false。
   */
  noHundred: boolean;
  /**
   * 100点棒なしの点数表の版。1＝2翻の子がロン3000・ツモ1000/2000、2＝ロン2000・ツモ1000オール。
   * 版の書いていない今までの対局は1のまま計算する（途中の対局の点数が変わらないように）。新しく始める対局はいつも最新の版。
   */
  noHundredTable: NoHundredTable;
  /**
   * 4人三麻。4人が卓につき、毎局、親の上家（北家）が休んで3人で三麻を打つ。players は3のまま（三麻の点数で払う）。
   * 古い版は空席のない三麻を読み込まないので、間違った点数で計算されることがない。
   */
  fourPlayerSanma: boolean;
  /** 4人三麻で、休みの人もツモ和了のときは子として払う（4人打ちと同じ払い方・本場になる） */
  northPaysTsumo: boolean;
}

export type NoHundredTable = 1 | 2;
/** 新しく始める対局で使う、100点棒なしの点数表の版 */
export const LATEST_NO_HUNDRED_TABLE: NoHundredTable = 2;

export const DEFAULT_RULES: Rules = {
  players: 4,
  startingPoints: 25000,
  returnPoints: 30000,
  uma: [20, 10, -10, -20],
  length: 'hanchan',
  honbaRon: 300,
  honbaTsumoEach: 100,
  kiriageMangan: false,
  tobi: true,
  extension: true,
  extensionTarget: 30000,
  sanmaTsumo: 'loss',
  noHundred: false,
  noHundredTable: LATEST_NO_HUNDRED_TABLE,
  fourPlayerSanma: false,
  northPaysTsumo: false,
};

export const DEFAULT_SANMA_RULES: Rules = {
  ...DEFAULT_RULES,
  players: 3,
  startingPoints: 35000,
  returnPoints: 40000,
  uma: [15, 0, -15],
  honbaRon: 1000,
  honbaTsumoEach: 1000,
  extensionTarget: 40000,
  sanmaTsumo: 'split',
  noHundred: true,
};

/** 4人三麻の初めのルール（三麻と同じ持ち点・本場・100点棒なしで、ウマは4人分の10-30） */
export const DEFAULT_FOUR_SANMA_RULES: Rules = {
  ...DEFAULT_SANMA_RULES,
  uma: [30, 10, -10, -30],
  fourPlayerSanma: true,
};

export function defaultRules(players: PlayerCount, fourPlayerSanma = false): Rules {
  if (players === 3) return fourPlayerSanma ? DEFAULT_FOUR_SANMA_RULES : DEFAULT_SANMA_RULES;
  return DEFAULT_RULES;
}

/** 卓につく人数（局数・順位・ウマ・オカの人数）。4人三麻は4 */
export function tableSize(rules: Pick<Rules, 'players'> & Partial<Pick<Rules, 'fourPlayerSanma'>>): PlayerCount {
  return rules.players === 3 && rules.fourPlayerSanma !== true ? 3 : 4;
}

/** 空席があるか（4人三麻でない三麻） */
export function hasEmptySeat(rules: Pick<Rules, 'players'> & Partial<Pick<Rules, 'fourPlayerSanma'>>): boolean {
  return rules.players === 3 && rules.fourPlayerSanma !== true;
}

/** 4人三麻で、休みの人もツモで払うか */
export function northPays(rules: Partial<Pick<Rules, 'players' | 'fourPlayerSanma' | 'northPaysTsumo'>>): boolean {
  return rules.players === 3 && rules.fourPlayerSanma === true && rules.northPaysTsumo === true;
}

/**
 * 和了の支払いの計算に使うルール。4人三麻で休みの人も払うときは、4人打ちと同じ払い方で計算する。
 * 和了の計算・画面の額・入力の説明で、すべてこれを通す（額が食い違わないように）。
 */
export function paymentRules(rules: Rules): Rules {
  return northPays(rules) ? { ...rules, players: 4, noHundred: false } : rules;
}

/** ウマの選択肢の人数 */
export const umaPresetsFor = (rules: Pick<Rules, 'players' | 'fourPlayerSanma'>) => UMA_PRESETS[tableSize(rules)];

export interface UmaPreset {
  label: string;
  uma: number[];
}

export const UMA_PRESETS: Record<PlayerCount, UmaPreset[]> = {
  4: [
    { label: 'なし', uma: [0, 0, 0, 0] },
    { label: '5-10', uma: [10, 5, -5, -10] },
    { label: '10-20', uma: [20, 10, -10, -20] },
    { label: '10-30', uma: [30, 10, -10, -30] },
    { label: '20-30', uma: [30, 20, -20, -30] },
  ],
  3: [
    { label: 'なし', uma: [0, 0, 0] },
    { label: '±10', uma: [10, 0, -10] },
    { label: '±15', uma: [15, 0, -15] },
    { label: '±20', uma: [20, 0, -20] },
    { label: '±30', uma: [30, 0, -30] },
  ],
};

export interface HonbaOption {
  label: string;
  ron: number;
  tsumoEach: number;
}

export const HONBA_OPTIONS: Record<PlayerCount, HonbaOption[]> = {
  4: [
    { label: '300点（ツモは各100点）', ron: 300, tsumoEach: 100 },
    { label: '600点（ツモは各200点）', ron: 600, tsumoEach: 200 },
    { label: '1500点（ツモは各500点）', ron: 1500, tsumoEach: 500 },
  ],
  3: [
    { label: '1000点（ツモは各自1000点）', ron: 1000, tsumoEach: 1000 },
    { label: '200点（ツモは各100点）', ron: 200, tsumoEach: 100 },
  ],
};

/** 本場の選択肢（4人三麻で休みの人も払うときは4人打ちと同じ） */
export const honbaOptionsFor = (rules: Pick<Rules, 'players' | 'fourPlayerSanma' | 'northPaysTsumo'>) =>
  HONBA_OPTIONS[northPays(rules) ? 4 : rules.players];

/** リーチ棒 */
export const RIICHI_STICK = 1000;

/** ノーテン罰符の合計（4人打ち3000点、三麻2000点） */
export function notenPenalty(rules: Pick<Rules, 'players'>): number {
  return rules.players === 3 ? 2000 : 3000;
}

/** オーラスの局番号（0 = 東1局。1つの場は卓の人数と同じ局数） */
export function lastRoundIndex(rules: Pick<Rules, 'length' | 'players'> & Partial<Pick<Rules, 'fourPlayerSanma'>>): number {
  return (rules.length === 'tonpu' ? 1 : 2) * tableSize(rules) - 1;
}

/** オカ（1000点単位） */
export function oka(rules: Pick<Rules, 'players' | 'startingPoints' | 'returnPoints'> & Partial<Pick<Rules, 'fourPlayerSanma'>>): number {
  return ((rules.returnPoints - rules.startingPoints) * tableSize(rules)) / 1000;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * 保存されていたルールを今の形に直す。足りない項目は初期値で埋める。
 * 古い版の「honbaValue」（1本場の合計）は、ロン＝その値、ツモ＝3等分に直す。
 */
export function normalizeRules(raw: unknown): Rules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Rules> & { honbaValue?: number };
  const players: PlayerCount = r.players === 3 ? 3 : 4;
  const four = players === 3 && r.fourPlayerSanma === true;
  const base = defaultRules(players, four);
  const merged: Rules = { ...base };
  for (const k of Object.keys(base) as (keyof Rules)[]) {
    const v = r[k];
    if (v !== undefined && typeof v === typeof base[k]) (merged as unknown as Record<string, unknown>)[k] = v;
  }
  merged.players = players;
  merged.fourPlayerSanma = four;
  merged.northPaysTsumo = four && r.northPaysTsumo === true;
  if (r.honbaRon === undefined && isNum(r.honbaValue)) {
    merged.honbaRon = r.honbaValue;
    merged.honbaTsumoEach = r.honbaValue / 3;
  }
  if (!Array.isArray(r.uma) || r.uma.length !== tableSize(merged) || !r.uma.every(isNum)) merged.uma = [...base.uma];
  // 項目がない古い記録は、その項目ができる前の計算のまま読む（初期値を変えても点数が変わらないように）
  if (r.sanmaTsumo !== 'loss' && r.sanmaTsumo !== 'split') merged.sanmaTsumo = 'loss';
  // 休みの人も払う4人三麻は4人打ちと同じ払い方なので、100点棒なし（休みの人の分を折半した表）は使えない
  merged.noHundred = players === 3 && r.noHundred === true && !merged.northPaysTsumo;
  if (merged.northPaysTsumo) {
    merged.sanmaTsumo = 'loss';
    // 休みの人も払うときの本場は4人打ちの選び方だけ。合わないもの（三麻の「ツモは各自1000点」など）は300点に直す
    const ok = HONBA_OPTIONS[4].some((o) => o.ron === merged.honbaRon && o.tsumoEach === merged.honbaTsumoEach);
    if (!ok) {
      merged.honbaRon = HONBA_OPTIONS[4][0].ron;
      merged.honbaTsumoEach = HONBA_OPTIONS[4][0].tsumoEach;
    }
  }
  merged.noHundredTable = r.noHundredTable === 2 ? 2 : 1;
  if (merged.noHundred) {
    // 100点棒なしは、ツモは折半、本場は1000点に固定
    merged.sanmaTsumo = 'split';
    merged.honbaRon = 1000;
    merged.honbaTsumoEach = 1000;
  }
  if (r.length !== 'tonpu' && r.length !== 'hanchan') merged.length = base.length;
  return merged;
}

/** ルールの値が正しいか確かめ、正しくない項目の説明を返す */
export function validateRules(r: Rules): string[] {
  const errors: string[] = [];
  const hundred = (v: number) => Number.isInteger(v) && v % 100 === 0;
  if (!hundred(r.startingPoints) || r.startingPoints <= 0) {
    errors.push('持ち点は100点単位の正の数にしてください');
  }
  if (!hundred(r.returnPoints) || r.returnPoints <= 0) {
    errors.push('返し点は100点単位の正の数にしてください');
  }
  if (!hundred(r.honbaRon) || r.honbaRon < 0 || !hundred(r.honbaTsumoEach) || r.honbaTsumoEach < 0) {
    errors.push('本場の点数は100点単位にしてください');
  }
  if (!hundred(r.extensionTarget) || r.extensionTarget <= 0) {
    errors.push('延長戦の基準点は100点単位の正の数にしてください');
  }
  if (r.uma.length !== tableSize(r) || !r.uma.every((u) => Number.isInteger(u))) {
    errors.push('ウマは順位ごとに整数で入れてください');
  } else if (r.uma.reduce((a, b) => a + b, 0) !== 0) {
    errors.push('ウマの合計が0になるようにしてください');
  }
  return errors;
}
