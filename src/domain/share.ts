import type { Seat } from './events';
import type { GameState } from './game';
import { activeSeats } from './rotation';
import { defaultRules, tableSize } from './rules';

/**
 * 参加者のスマホに見せる、今の対局の状況（Firebase の部屋に置く中身）。
 * 出来事の一覧は送らず、卓の画面を組み立て直すのに要る分だけにする。
 */
export const SHARE_VERSION = 2;

export interface SharedSeat {
  /** 名前（名前なしの席は空文字） */
  name: string;
  score: number;
  riichi: boolean;
  /** 直前の出来事での点数の増減 */
  delta: number;
}

export interface ShareView {
  v: number;
  players: 3 | 4;
  /** 0 = 東1局 */
  roundIndex: number;
  /** 起家の席 */
  startDealer: Seat;
  /** 今日の第何回か */
  gameNo: number;
  honba: number;
  kyotaku: number;
  ended: boolean;
  /** 直前の出来事の説明（なければ空文字） */
  last: string;
  /** 出来事の数（新しい入力があったときだけ光らせるため） */
  n: number;
  /** 終局の結果（順位・最終の点）を出すためのルールの一部 */
  rules: { startingPoints: number; returnPoints: number; uma: number[] };
  /** 席番号（0〜3）ごと。空席は入れない */
  seats: Partial<Record<'0' | '1' | '2' | '3', SharedSeat>>;
}

/** 部屋に置く値の上限（データベースの規則と同じ値にする） */
export const SHARE_LIMITS = {
  name: 8,
  last: 200,
  points: 10_000_000,
  count: 999,
  round: 15,
  events: 9999,
  uma: 1000,
} as const;

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** 今の状況から、見せる分だけを取り出す */
export function shareView(state: GameState, lastEventText: string, eventCount: number, gameNo: number): ShareView {
  const seats: ShareView['seats'] = {};
  for (const seat of state.seats) {
    seats[String(seat) as '0'] = {
      name: state.names[seat].trim().slice(0, SHARE_LIMITS.name),
      score: clamp(state.scores[seat], -SHARE_LIMITS.points, SHARE_LIMITS.points),
      riichi: state.riichi[seat],
      delta: clamp(state.lastDeltas?.[seat] ?? 0, -SHARE_LIMITS.points, SHARE_LIMITS.points),
    };
  }
  return {
    v: SHARE_VERSION,
    // 4人三麻は4人の卓として送る（局数・順位・ウマは4人分。古い版の観戦画面でも4人の表で見られる）
    players: tableSize(state.rules),
    roundIndex: clamp(state.roundIndex, 0, SHARE_LIMITS.round),
    startDealer: state.startDealer,
    gameNo: clamp(gameNo, 1, SHARE_LIMITS.count),
    honba: clamp(state.honba, 0, SHARE_LIMITS.count),
    kyotaku: clamp(state.kyotaku, 0, SHARE_LIMITS.count),
    ended: state.ended,
    last: lastEventText.slice(0, SHARE_LIMITS.last),
    n: clamp(eventCount, 0, SHARE_LIMITS.events),
    rules: {
      startingPoints: state.rules.startingPoints,
      returnPoints: state.rules.returnPoints,
      uma: state.rules.uma.map((u) => clamp(u, -SHARE_LIMITS.uma, SHARE_LIMITS.uma)),
    },
    seats,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const isInt = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/**
 * Firebase は「0, 1, 2…」の番号の付いた値を配列にして返すことがある（抜けた番号は null）。
 * 配列でも物でも、番号 → 値 の物にそろえる。
 */
function indexed(x: unknown, max: number): Record<string, unknown> | null {
  if (Array.isArray(x)) {
    if (x.length > max) return null;
    return Object.fromEntries(x.map((v, i) => [String(i), v] as const).filter(([, v]) => v !== null && v !== undefined));
  }
  return isObj(x) ? x : null;
}

/** 古い版のアプリで開いたなど、版が合わないときの印 */
export const VERSION_MISMATCH = 'version' as const;

/**
 * 部屋から読んだ値を確かめる。部屋は誰でも作れるので、中身は信用しない。
 * 正しくなければ null、版が違えば VERSION_MISMATCH。
 */
export function parseShareView(x: unknown): ShareView | null | typeof VERSION_MISMATCH {
  if (!isObj(x)) return null;
  if (x.v !== SHARE_VERSION) return typeof x.v === 'number' ? VERSION_MISMATCH : null;
  const players = x.players;
  if (players !== 3 && players !== 4) return null;
  if (!isInt(x.roundIndex, 0, SHARE_LIMITS.round) || !isInt(x.startDealer, 0, 3)) return null;
  if (!isInt(x.gameNo, 1, SHARE_LIMITS.count) || !isInt(x.n, 0, SHARE_LIMITS.events)) return null;
  if (!isInt(x.honba, 0, SHARE_LIMITS.count) || !isInt(x.kyotaku, 0, SHARE_LIMITS.count)) return null;
  if (typeof x.ended !== 'boolean' || !isStr(x.last, SHARE_LIMITS.last)) return null;

  if (!isObj(x.rules)) return null;
  const { startingPoints, returnPoints } = x.rules;
  if (!isInt(startingPoints, 1, SHARE_LIMITS.points) || !isInt(returnPoints, 1, SHARE_LIMITS.points)) return null;
  const umaObj = indexed(x.rules.uma, 4);
  if (!umaObj) return null;
  const uma = Array.from({ length: players }, (_, i) => umaObj[String(i)]);
  if (Object.keys(umaObj).length !== players || !uma.every((u) => isInt(u, -SHARE_LIMITS.uma, SHARE_LIMITS.uma))) return null;

  const rawSeats = indexed(x.seats, 4);
  if (!rawSeats) return null;
  const keys = Object.keys(rawSeats);
  if (keys.length !== players || !keys.every((k) => /^[0-3]$/.test(k))) return null;
  if (!keys.includes(String(x.startDealer))) return null; // 起家は参加している席
  const seats: ShareView['seats'] = {};
  for (const k of keys) {
    const s = rawSeats[k];
    if (!isObj(s)) return null;
    if (!isStr(s.name, SHARE_LIMITS.name) || typeof s.riichi !== 'boolean') return null;
    if (!isInt(s.score, -SHARE_LIMITS.points, SHARE_LIMITS.points) || !isInt(s.delta, -SHARE_LIMITS.points, SHARE_LIMITS.points)) return null;
    seats[k as '0'] = { name: s.name, score: s.score, riichi: s.riichi, delta: s.delta };
  }
  return {
    v: SHARE_VERSION,
    players,
    roundIndex: x.roundIndex,
    startDealer: x.startDealer as Seat,
    gameNo: x.gameNo,
    honba: x.honba,
    kyotaku: x.kyotaku,
    ended: x.ended,
    last: x.last,
    n: x.n,
    rules: { startingPoints, returnPoints, uma: uma as number[] },
    seats,
  };
}

const SEATS: Seat[] = [0, 1, 2, 3];
const seatOf = (view: ShareView, s: Seat) => view.seats[String(s) as '0'];

/**
 * 部屋のデータから、卓の画面を描くための状態を組み立てる。
 * 表示専用で、出来事を足す処理（applyEvent）には使わない（終局の理由・延長戦・飛びなどは送っていない）。
 */
export function toGameState(view: ShareView): GameState {
  const emptySeat = view.players === 3 ? SEATS.find((s) => !seatOf(view, s)) : undefined;
  const four = <T,>(f: (s: Seat) => T) => SEATS.map(f) as [T, T, T, T];
  return {
    rules: { ...defaultRules(view.players), ...view.rules, uma: [...view.rules.uma] },
    names: four((s) => seatOf(view, s)?.name ?? ''),
    seats: activeSeats(view.players, emptySeat),
    startDealer: view.startDealer,
    scores: four((s) => seatOf(view, s)?.score ?? 0),
    roundIndex: view.roundIndex,
    honba: view.honba,
    kyotaku: view.kyotaku,
    riichi: four((s) => seatOf(view, s)?.riichi ?? false),
    ended: view.ended,
    lastDeltas: four((s) => seatOf(view, s)?.delta ?? 0),
  };
}

/**
 * 自分の席が下（席0）に来るように、席の番号を回す。
 * 新しい席は (席 − 自分の席 + 4) % 4。手番の順（反時計回り）は変わらないので、自風・親・点差・順位は正しいまま。
 */
export function rotateState(state: GameState, me: Seat): GameState {
  const to = (s: Seat) => ((s - me + 4) % 4) as Seat;
  const move = <T,>(arr: readonly T[]) => {
    const out = [...arr] as [T, T, T, T];
    SEATS.forEach((s) => (out[to(s)] = arr[s]));
    return out;
  };
  return {
    ...state,
    names: move(state.names),
    scores: move(state.scores),
    riichi: move(state.riichi),
    lastDeltas: state.lastDeltas ? move(state.lastDeltas) : undefined,
    seats: state.seats.map(to).sort((a, b) => a - b),
    startDealer: to(state.startDealer),
  };
}

/** 新しい入力があったときだけ光らせる（初めて読んだとき・同じ値の再送・取り消しでは光らせない） */
export function shouldFlash(prevN: number | null, n: number): boolean {
  return prevN !== null && n > prevN;
}

/** 部屋番号の形（16バイトを base64url にした22文字） */
export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** 推測できない部屋番号を作る（crypto の乱数16バイト） */
export function newRoomId(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** URL の「#watch=部屋番号」を読む。形が違えば null、見る画面の URL でなければ undefined */
export function parseWatchHash(hash: string): string | null | undefined {
  const m = /^#watch=(.*)$/.exec(hash);
  if (!m) return undefined;
  return ROOM_ID_PATTERN.test(m[1]) ? m[1] : null;
}

/** 参加者のスマホに覚えておいた、見る画面の向き。「landscape」以外（知らない値・覚えていない）は縦向き */
export function parseWatchOrientation(raw: string | null): 'portrait' | 'landscape' {
  return raw === 'portrait' ? 'portrait' : 'landscape';
}

/** 最後に送ってからこの時間がたった共有は、切り忘れとみなす */
export const SHARE_EXPIRE_MS = 12 * 3600_000;

/** 共有の切り忘れか（送った時刻が分からない、前の版で始めた共有も、切り忘れとみなす） */
export function isShareExpired(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= SHARE_EXPIRE_MS;
}

/**
 * 送れたときに覚える時刻。sentAt は、送り終えた時刻ではなく送り始めた時刻。
 * 圏外で溜まった送信は、つながったときに遅れて届く。届いた時刻を覚えると、切り忘れても「今送った」ことになってしまう
 */
export function nextSentAt(prev: number | null, sentAt: number): number {
  return prev === null ? sentAt : Math.max(prev, sentAt);
}

/** 見る画面の URL */
export function watchUrl(base: string, roomId: string): string {
  // 卓のスマホの URL に付いている「?…」や「#…」は QR に入れない
  return `${base.replace(/[?#].*$/, '')}#watch=${roomId}`;
}
