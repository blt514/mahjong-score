import type { GameEvent, Seat } from '../domain/events';
import { replay } from '../domain/game';
import { normalizeRules, validateRules, type Rules } from '../domain/rules';
import { removeFrom, renameIn, sameName, type RestRule } from '../domain/rotation';

/** 対局データの保存形式の版 */
export const SCHEMA_VERSION = 1;

const GAME_KEY = 'mjsk.game';
const PREFS_KEY = 'mjsk.prefs';
const LAST_SETUP_KEY = 'mjsk.lastSetup';
const PLAYERS_KEY = 'mjsk.players';
const CORRUPT_PREFIX = 'mjsk.game.corrupt.';

export interface SavedGame {
  schemaVersion: number;
  events: GameEvent[];
}

export type InputMode = 'hanfu' | 'points' | 'both';
export type DialogOrientation = 'player' | 'fixed';

/** 表示の設定（対局とは別に保存する） */
export interface Prefs {
  inputMode: InputMode;
  dialogOrientation: DialogOrientation;
}

export const DEFAULT_PREFS: Prefs = { inputMode: 'both', dialogOrientation: 'player' };

/** 前回の開始設定 */
export interface LastSetup {
  names: [string, string, string, string];
  rules: Rules;
  dealerSeat: Seat;
  /** 三麻で空いている席 */
  emptySeat?: Seat;
  /** 休む人の決め方 */
  restRule?: RestRule;
  /** 休んでいる人（長く休んでいる順） */
  waiting?: string[];
}

/** ストレージの読み書き（テストでは差し替える） */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 古い版のデータを今の版に変換する。変換できなければ null */
export function migrate(data: unknown): SavedGame | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<SavedGame>;
  if (d.schemaVersion === SCHEMA_VERSION && Array.isArray(d.events)) return d as SavedGame;
  // 版を上げたときは、ここに古い版からの変換を足す
  return null;
}

/** データとして正しいか（最初が開始イベントで、計算し直せるか） */
export function isValidGame(g: SavedGame): boolean {
  if (g.events.length === 0) return false;
  const first = g.events[0];
  if (first.type !== 'start') return false;
  if (validateRules(normalizeRules(first.rules)).length > 0) return false;
  try {
    return replay(g.events) !== null;
  } catch {
    return false;
  }
}

/** 文字列から対局データを読む。読めなければ null */
export function parseGame(text: string): SavedGame | null {
  try {
    const g = migrate(JSON.parse(text));
    return g && isValidGame(g) ? g : null;
  } catch {
    return null;
  }
}

export function serializeGame(events: GameEvent[]): string {
  const data: SavedGame = { schemaVersion: SCHEMA_VERSION, events };
  return JSON.stringify(data);
}

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; game: SavedGame }
  /** 読めなかったので別のキーに退避した */
  | { status: 'corrupt'; backupKey: string | null };

export function loadGame(store: KeyValueStore | null = defaultStore(), now = Date.now()): LoadResult {
  if (!store) return { status: 'empty' };
  let raw: string | null;
  try {
    raw = store.getItem(GAME_KEY);
  } catch {
    return { status: 'empty' };
  }
  if (raw === null) return { status: 'empty' };
  const game = parseGame(raw);
  if (game) return { status: 'ok', game };
  // 消さずに別のキーへ退避してから、元のキーを空ける
  const backupKey = `${CORRUPT_PREFIX}${now}`;
  try {
    store.setItem(backupKey, raw);
    store.removeItem(GAME_KEY);
    return { status: 'corrupt', backupKey };
  } catch {
    return { status: 'corrupt', backupKey: null };
  }
}

/** 保存する。失敗したら false */
export function saveGame(events: GameEvent[], store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(GAME_KEY, serializeGame(events));
    return true;
  } catch {
    return false;
  }
}

export function clearGame(store: KeyValueStore | null = defaultStore()): void {
  try {
    store?.removeItem(GAME_KEY);
  } catch {
    // 消せなくても続ける
  }
}

function readJson<T>(key: string, store: KeyValueStore | null): T | null {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown, store: KeyValueStore | null): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // 保存できなくても動作は続ける
  }
}

export function loadPrefs(store: KeyValueStore | null = defaultStore()): Prefs {
  const p = readJson<Partial<Prefs>>(PREFS_KEY, store) ?? {};
  return {
    inputMode: p.inputMode === 'hanfu' || p.inputMode === 'points' || p.inputMode === 'both' ? p.inputMode : DEFAULT_PREFS.inputMode,
    dialogOrientation: p.dialogOrientation === 'fixed' ? 'fixed' : DEFAULT_PREFS.dialogOrientation,
  };
}

export function savePrefs(p: Prefs, store: KeyValueStore | null = defaultStore()): void {
  writeJson(PREFS_KEY, p, store);
}

export function loadLastSetup(store: KeyValueStore | null = defaultStore()): LastSetup | null {
  const s = readJson<LastSetup>(LAST_SETUP_KEY, store);
  if (!s || !Array.isArray(s.names) || s.names.length !== 4) return null;
  const rules = normalizeRules(s.rules);
  if (validateRules(rules).length > 0) return null;
  const valid = (x: unknown): x is Seat => x === 0 || x === 1 || x === 2 || x === 3;
  const emptySeat = rules.players === 3 && valid(s.emptySeat) ? s.emptySeat : undefined;
  if (rules.players === 3 && emptySeat === undefined) return null;
  let dealerSeat: Seat = valid(s.dealerSeat) ? s.dealerSeat : 0;
  if (dealerSeat === emptySeat) dealerSeat = ((dealerSeat + 1) % 4) as Seat;
  const restRule: RestRule = s.restRule === 'last' || s.restRule === 'manual' ? s.restRule : 'kitacha';
  const waiting = Array.isArray(s.waiting) ? s.waiting.filter((n): n is string => typeof n === 'string' && n.trim() !== '') : [];
  return { names: s.names.map((n) => String(n ?? '')) as LastSetup['names'], rules, dealerSeat, emptySeat, restRule, waiting };
}

export function saveLastSetup(s: LastSetup, store: KeyValueStore | null = defaultStore()): void {
  writeJson(LAST_SETUP_KEY, s, store);
}

/** 端末にデータを消されにくくするよう頼む（対応していなければ何もしない） */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    // 非対応
  }
  return false;
}

/**
 * 参加者一覧を読む。まだ保存されていなければ、前回の開始設定の名前（空欄以外）を初期値にする。
 */
export function loadParticipants(store: KeyValueStore | null = defaultStore()): string[] {
  const saved = readJson<unknown>(PLAYERS_KEY, store);
  if (Array.isArray(saved)) return dedupe(saved.filter((n): n is string => typeof n === 'string'));
  const last = loadLastSetup(store);
  return dedupe([...(last?.names ?? []), ...(last?.waiting ?? [])]);
}

export function saveParticipants(list: string[], store: KeyValueStore | null = defaultStore()): void {
  writeJson(PLAYERS_KEY, list, store);
}

/** 空欄と重複（前後の空白・全角半角の違いは同じとみなす）を除く */
export function dedupe(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const n = raw.trim();
    if (n && !out.some((o) => sameName(o, n))) out.push(n);
  }
  return out;
}

/** 参加者の名前を変え、前回の開始設定と休む順番にも反映する */
export function renameParticipant(from: string, to: string, store: KeyValueStore | null = defaultStore()): string[] {
  const list = loadParticipants(store).map((n) => (sameName(n, from) ? to.trim() : n));
  saveParticipants(list, store);
  const last = loadLastSetup(store);
  if (last) saveLastSetup(renameIn(last, from, to.trim()), store);
  return list;
}

/** 参加者を削除し、前回の開始設定と休む順番からも外す */
export function deleteParticipant(name: string, store: KeyValueStore | null = defaultStore()): string[] {
  const list = loadParticipants(store).filter((n) => !sameName(n, name));
  saveParticipants(list, store);
  const last = loadLastSetup(store);
  if (last) saveLastSetup(removeFrom(last, name), store);
  return list;
}
