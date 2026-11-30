/** 対局の長さ：東風戦／半荘戦 */
export type GameLength = 'tonpu' | 'hanchan';

/** 対局開始時に決め、その対局中は変えないルール */
export interface Rules {
  /** 持ち点 */
  startingPoints: number;
  /** 東風戦／半荘戦 */
  length: GameLength;
  /** 1本場あたりの点数（合計）。300の倍数 */
  honbaValue: number;
  /** 切り上げ満貫（4翻30符・3翻60符を満貫にする） */
  kiriageMangan: boolean;
  /** 飛び（0点未満で終局） */
  tobi: boolean;
  /** 延長戦（東風は南入、半荘は西入） */
  extension: boolean;
  /** 延長戦の基準点 */
  extensionTarget: number;
}

export const DEFAULT_RULES: Rules = {
  startingPoints: 25000,
  length: 'hanchan',
  honbaValue: 300,
  kiriageMangan: false,
  tobi: true,
  extension: true,
  extensionTarget: 30000,
};

/** ノーテン罰符の合計 */
export const NOTEN_PENALTY = 3000;
/** リーチ棒 */
export const RIICHI_STICK = 1000;

/** オーラスの局番号（0 = 東1局、4 = 南1局 …） */
export function lastRoundIndex(rules: Rules): number {
  return rules.length === 'tonpu' ? 3 : 7;
}

/** ルールの値が正しいか確かめ、正しくない項目の説明を返す */
export function validateRules(r: Rules): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(r.startingPoints) || r.startingPoints <= 0 || r.startingPoints % 100 !== 0) {
    errors.push('持ち点は100点単位の正の数にしてください');
  }
  if (!Number.isInteger(r.honbaValue) || r.honbaValue < 0 || r.honbaValue % 300 !== 0) {
    errors.push('本場の点数は300の倍数にしてください');
  }
  if (!Number.isInteger(r.extensionTarget) || r.extensionTarget <= 0 || r.extensionTarget % 100 !== 0) {
    errors.push('延長戦の基準点は100点単位の正の数にしてください');
  }
  return errors;
}
