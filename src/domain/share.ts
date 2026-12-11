import type { Seat } from './events';
import { dealerSeat, roundLabel, seatWind, type GameState } from './game';

/**
 * 参加者のスマホに見せる、今の対局の状況（Firebase の部屋に置く中身）。
 * 出来事の一覧は送らず、見せる分だけにする。
 */
export const SHARE_VERSION = 1;

export interface SharedSeat {
  /** 名前（名前なしの席は空文字） */
  name: string;
  /** 自風（東・南・西・北） */
  wind: string;
  dealer: boolean;
  score: number;
  riichi: boolean;
}

export interface ShareView {
  v: number;
  /** 局の名前（東1局など） */
  round: string;
  honba: number;
  kyotaku: number;
  ended: boolean;
  /** 直前の出来事の説明（なければ空文字） */
  last: string;
  /** 席番号（0〜3）ごと。空席は入れない */
  seats: Partial<Record<'0' | '1' | '2' | '3', SharedSeat>>;
}

/** 部屋に置く値の上限（データベースの規則と同じ値にする） */
export const SHARE_LIMITS = {
  name: 8,
  round: 10,
  last: 200,
  score: 10_000_000,
  count: 999,
} as const;

const WINDS = ['東', '南', '西', '北'];

/** 今の状況から、見せる分だけを取り出す */
export function shareView(state: GameState, lastEventText: string): ShareView {
  const dealer = dealerSeat(state);
  const seats: ShareView['seats'] = {};
  for (const seat of state.seats) {
    seats[String(seat) as '0'] = {
      name: state.names[seat].trim().slice(0, SHARE_LIMITS.name),
      wind: seatWind(state, seat),
      dealer: seat === dealer,
      score: state.scores[seat],
      riichi: state.riichi[seat],
    };
  }
  return {
    v: SHARE_VERSION,
    round: roundLabel(state.roundIndex, state.rules.players).slice(0, SHARE_LIMITS.round),
    honba: Math.min(state.honba, SHARE_LIMITS.count),
    kyotaku: Math.min(state.kyotaku, SHARE_LIMITS.count),
    ended: state.ended,
    last: lastEventText.slice(0, SHARE_LIMITS.last),
    seats,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const isInt = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/**
 * 部屋から読んだ値を確かめる。部屋は誰でも作れるので、中身は信用しない。
 * 正しくなければ null。
 */
export function parseShareView(x: unknown): ShareView | null {
  if (!isObj(x)) return null;
  if (x.v !== SHARE_VERSION) return null;
  if (!isStr(x.round, SHARE_LIMITS.round) || !isStr(x.last, SHARE_LIMITS.last)) return null;
  if (!isInt(x.honba, 0, SHARE_LIMITS.count) || !isInt(x.kyotaku, 0, SHARE_LIMITS.count)) return null;
  if (typeof x.ended !== 'boolean') return null;
  // Firebase は「0〜3」のキーの値を配列にして返すことがある（空席は null）。どちらの形も受け付ける
  const rawSeats: unknown = Array.isArray(x.seats)
    ? Object.fromEntries(x.seats.map((s, i) => [String(i), s] as const).filter(([, s]) => s !== null && s !== undefined))
    : x.seats;
  if (!isObj(rawSeats) || (Array.isArray(x.seats) && x.seats.length > 4)) return null;
  const keys = Object.keys(rawSeats);
  if (keys.length < 3 || keys.length > 4 || !keys.every((k) => /^[0-3]$/.test(k))) return null;
  const seats: ShareView['seats'] = {};
  for (const k of keys) {
    const s = rawSeats[k];
    if (!isObj(s)) return null;
    if (!isStr(s.name, SHARE_LIMITS.name) || typeof s.wind !== 'string' || !WINDS.includes(s.wind)) return null;
    if (typeof s.dealer !== 'boolean' || typeof s.riichi !== 'boolean') return null;
    if (!isInt(s.score, -SHARE_LIMITS.score, SHARE_LIMITS.score)) return null;
    seats[k as '0'] = { name: s.name, wind: s.wind, dealer: s.dealer, score: s.score, riichi: s.riichi };
  }
  return { v: SHARE_VERSION, round: x.round, honba: x.honba, kyotaku: x.kyotaku, ended: x.ended, last: x.last, seats };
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

/** 見る画面の URL */
export function watchUrl(base: string, roomId: string): string {
  return `${base.replace(/#.*$/, '')}#watch=${roomId}`;
}

/** 自分の席から見た、ほかの席の並び（下家・対面・上家の順） */
export function othersFrom(view: ShareView, me: Seat): Seat[] {
  return [1, 2, 3].map((d) => ((me + d) % 4) as Seat).filter((s) => view.seats[String(s) as '0']);
}
