import type { Rules } from './rules';
import type { HandValue, WinType } from './score';

/**
 * 席の番号。画面の 0=下、1=右、2=上、3=左。
 * 番号が1つ増えるごとに下家（手番の次の人）になる。
 */
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

/** イベント型の版番号 */
export const EVENT_VERSION = 1;

interface EventBase {
  v: number;
  id: string;
  /** 記録した時刻（ミリ秒） */
  at: number;
}

export interface GameStartedEvent extends EventBase {
  type: 'start';
  rules: Rules;
  names: [string, string, string, string];
  /** 起家の席 */
  dealerSeat: Seat;
  /** 三麻で空いている席 */
  emptySeat?: Seat;
}

export interface RiichiEvent extends EventBase {
  type: 'riichi';
  seat: Seat;
}

/** リーチの取り消し（リーチ棒を戻す） */
export interface RiichiCancelEvent extends EventBase {
  type: 'riichiCancel';
  seat: Seat;
}

export interface WinEntry {
  seat: Seat;
  value: HandValue;
}

export interface WinEvent extends EventBase {
  type: 'win';
  winType: WinType;
  /** 和了者。ロンのときは頭ハネ順（放銃者の下家から）に並べる */
  winners: WinEntry[];
  /** 放銃者（ロンのときだけ） */
  loser?: Seat;
}

export interface DrawEvent extends EventBase {
  type: 'draw';
  /** テンパイした人 */
  tenpai: Seat[];
  /** オーラス以降で、親が聴牌やめをして終局する */
  stop?: boolean;
}

export interface ManualEditEvent extends EventBase {
  type: 'edit';
  /** 修正後の値 */
  scores: [number, number, number, number];
  roundIndex: number;
  honba: number;
  kyotaku: number;
  /** 途中流局の印。本場を増やさない途中流局は、ほかの値がすべて同じなので、これで見分ける */
  abort?: true;
}

export type GameEvent = GameStartedEvent | RiichiEvent | RiichiCancelEvent | WinEvent | DrawEvent | ManualEditEvent;

/** GameEvent から共通の項目を除いたもの（新しくイベントを作るときに使う） */
export type NewEvent =
  | Omit<GameStartedEvent, keyof EventBase>
  | Omit<RiichiEvent, keyof EventBase>
  | Omit<RiichiCancelEvent, keyof EventBase>
  | Omit<WinEvent, keyof EventBase>
  | Omit<DrawEvent, keyof EventBase>
  | Omit<ManualEditEvent, keyof EventBase>;

let counter = 0;
export function makeEvent<E extends NewEvent>(e: E, now = Date.now()): E & EventBase {
  counter = (counter + 1) % 1_000_000;
  return { ...e, v: EVENT_VERSION, id: `${now.toString(36)}-${counter.toString(36)}`, at: now } as E & EventBase;
}
