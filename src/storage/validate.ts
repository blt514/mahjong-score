/**
 * 外から入るデータ（読み込み・端末に保存されたデータ）の検証。
 * 型と値の範囲を厳しく調べ、細工されたデータで画面が壊れたり、点数を誤って計算したりしないようにする。
 */
import type { GameEvent, Seat } from '../domain/events';
import { FU_LIST, type LimitName } from '../domain/score';
import { defaultRules, hasEmptySeat, lastRoundIndex, tableSize, normalizeRules, validateRules, type Rules } from '../domain/rules';
import type { Session } from '../domain/session';

/** 貼り付けで読み込めるデータの大きさの上限（文字数） */
export const MAX_IMPORT_CHARS = 1_000_000;
/** 1つの対局のイベントの数の上限 */
export const MAX_EVENTS = 5000;
/** 名前の長さの上限（参加者の名前の入力欄と同じ） */
export const MAX_NAME = 8;

const MAX_POINTS = 10_000_000;
const MAX_COUNT = 999;
const LIMITS: readonly LimitName[] = ['mangan', 'haneman', 'baiman', 'sanbaiman', 'yakuman'];
const TYPES = ['start', 'riichi', 'riichiCancel', 'win', 'draw', 'edit'] as const;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
const isFiniteNum = (x: unknown, min: number, max: number): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const isStr = (x: unknown, max: number, allowEmpty = true): x is string =>
  typeof x === 'string' && x.length <= max && (allowEmpty || x.length > 0);
const isSeat = (x: unknown): x is Seat => isInt(x, 0, 3);

/** ルール：あるキーは型が正しいこと、数は有限で決まった範囲にあること */
function isValidRules(raw: unknown): boolean {
  if (!isObj(raw)) return false;
  if (raw.players !== 3 && raw.players !== 4) return false;
  const base = defaultRules(raw.players, raw.fourPlayerSanma === true);
  for (const k of Object.keys(base) as (keyof Rules)[]) {
    const v = raw[k];
    if (v === undefined) continue; // 古い版のデータは足りない項目を初期値で補う
    if (k === 'uma') {
      if (!Array.isArray(v) || !v.every((u) => isInt(u, -1000, 1000))) return false;
    } else if (typeof v !== typeof base[k]) {
      return false;
    } else if (typeof v === 'number' && !isFiniteNum(v, 0, MAX_POINTS)) {
      return false;
    }
  }
  // 古い版の「本場の点数」
  if (raw.honbaValue !== undefined && !isFiniteNum(raw.honbaValue, 0, MAX_POINTS)) return false;
  return validateRules(normalizeRules(raw)).length === 0;
}

function isValidHandValue(x: unknown): boolean {
  if (!isObj(x)) return false;
  if (x.kind === 'hanfu') return isInt(x.han, 1, 13) && (FU_LIST as readonly unknown[]).includes(x.fu);
  if (x.kind === 'limit') {
    if (!LIMITS.includes(x.limit as LimitName)) return false;
    return x.multiplier === undefined || isInt(x.multiplier, 1, 6);
  }
  return false;
}

/**
 * 1つのイベントが正しい形か。
 * start は開始イベント（2つ目以降のイベントの席が空席でないかを調べるのに使う）。
 */
export function isValidEvent(x: unknown, start?: { players: 3 | 4; emptySeat?: Seat; maxRound: number }): x is GameEvent {
  if (!isObj(x)) return false;
  if (!isStr(x.id, 200, false) || !isFiniteNum(x.at, 0, 8.64e15)) return false;
  if (x.v !== undefined && !isInt(x.v, 0, 1000)) return false;
  if (!TYPES.includes(x.type as (typeof TYPES)[number])) return false;
  const active = (s: unknown) => isSeat(s) && s !== start?.emptySeat;

  switch (x.type) {
    case 'start':
      return (
        Array.isArray(x.names) &&
        x.names.length === 4 &&
        x.names.every((n) => isStr(n, MAX_NAME)) &&
        isSeat(x.dealerSeat) &&
        (x.emptySeat === undefined || isSeat(x.emptySeat)) &&
        isValidRules(x.rules)
      );
    case 'riichi':
    case 'riichiCancel':
      return active(x.seat);
    case 'win':
      return (
        (x.winType === 'ron' || x.winType === 'tsumo') &&
        Array.isArray(x.winners) &&
        x.winners.length >= 1 &&
        x.winners.length <= 3 &&
        x.winners.every((w) => isObj(w) && active(w.seat) && isValidHandValue(w.value)) &&
        (x.loser === undefined || active(x.loser))
      );
    case 'draw':
      return (
        Array.isArray(x.tenpai) &&
        x.tenpai.length <= 4 &&
        x.tenpai.every(active) &&
        (x.stop === undefined || typeof x.stop === 'boolean')
      );
    case 'edit':
      return (
        Array.isArray(x.scores) &&
        x.scores.length === 4 &&
        x.scores.every((p) => isInt(p, -MAX_POINTS, MAX_POINTS)) &&
        isInt(x.roundIndex, 0, start?.maxRound ?? 100) &&
        isInt(x.honba, 0, MAX_COUNT) &&
        isInt(x.kyotaku, 0, MAX_COUNT) &&
        (x.abort === undefined || x.abort === true)
      );
  }
  return false;
}

/** 対局のイベントの並びが正しい形か（最初が開始イベント、件数の上限、すべてのイベントの形） */
export function isValidEventList(events: unknown): events is GameEvent[] {
  if (!Array.isArray(events) || events.length === 0 || events.length > MAX_EVENTS) return false;
  const first = events[0];
  if (!isValidEvent(first) || first.type !== 'start') return false;
  const rules = normalizeRules(first.rules);
  const empty = hasEmptySeat(rules);
  const start = {
    players: rules.players,
    emptySeat: empty ? first.emptySeat : undefined,
    // 延長戦を入れても届かない局までは許す
    maxRound: lastRoundIndex(rules) + tableSize(rules) * 2,
  };
  if (empty && first.emptySeat === undefined) return false;
  return events.slice(1).every((e) => isValidEvent(e, start) && e.type !== 'start');
}

/** 立直の数：3つとも省略（前の版の記録）か、3つとも0以上の整数で、和了＋放銃が立直した局以下 */
function isValidRiichiCounts(r: Record<string, unknown>): boolean {
  const keys = [r.riichis, r.riichiWins, r.riichiDealIns];
  if (keys.every((v) => v === undefined)) return true;
  if (!keys.every((v) => isInt(v, 0, 100_000))) return false;
  return (r.riichiWins as number) + (r.riichiDealIns as number) <= (r.riichis as number);
}

/** 1日分の集計の記録が正しい形か */
export function isValidSession(x: unknown, schemaVersion: number): x is Session {
  if (!isObj(x)) return false;
  if (x.schemaVersion !== schemaVersion || !isStr(x.id, 200, false) || !isFiniteNum(x.startedAt, 0, 8.64e15)) return false;
  if (x.endedAt !== undefined && !isFiniteNum(x.endedAt, 0, 8.64e15)) return false;
  if (!Array.isArray(x.games) || x.games.length > 10_000) return false;
  return x.games.every(
    (g) =>
      isObj(g) &&
      isStr(g.id, 200, false) &&
      isFiniteNum(g.endedAt, 0, 8.64e15) &&
      (g.players === 3 || g.players === 4) &&
      (g.fourPlayerSanma === undefined || g.fourPlayerSanma === true) &&
      (g.length === 'tonpu' || g.length === 'hanchan') &&
      typeof g.partial === 'boolean' &&
      Array.isArray(g.results) &&
      g.results.length >= 1 &&
      g.results.length <= 4 &&
      g.results.every(
        (r) =>
          isObj(r) &&
          isStr(r.key, 300, false) &&
          isStr(r.name, 40) &&
          isSeat(r.seat) &&
          isInt(r.rank, 1, 4) &&
          isInt(r.raw, -MAX_POINTS, MAX_POINTS) &&
          isFiniteNum(r.points, -100_000, 100_000) &&
          isInt(r.hands, 0, 100_000) &&
          isInt(r.wins, 0, 100_000) &&
          isInt(r.dealIns, 0, 100_000) &&
          isValidRiichiCounts(r),
      ),
  );
}
