import type { GameEvent, Seat } from '../domain/events';
import { replay } from '../domain/game';
import { hasEmptySeat, normalizeRules, validateRules, type Rules } from '../domain/rules';
import { isValidEventList, isValidSession, MAX_IMPORT_CHARS, MAX_NAME } from './validate';
import { removeFrom, renameIn, sameName, type RestRule } from '../domain/rotation';
import { SESSION_SCHEMA_VERSION, type DateDisplay, type Session } from '../domain/session';

/** 対局データの保存形式の版 */
export const SCHEMA_VERSION = 1;

const GAME_KEY = 'mjsk.game';
const PREFS_KEY = 'mjsk.prefs';
const LAST_SETUP_KEY = 'mjsk.lastSetup';
const PLAYERS_KEY = 'mjsk.players';
const SESSION_KEY = 'mjsk.session';
const HISTORY_KEY = 'mjsk.history';
const CORRUPT_PREFIX = 'mjsk.game.corrupt.';

export interface SavedGame {
  schemaVersion: number;
  events: GameEvent[];
}

export type InputMode = 'hanfu' | 'points' | 'both';
export type DialogOrientation = 'player' | 'fixed';
/** 対局画面の向き（縦長・横長） */
export type TableOrientation = 'portrait' | 'landscape';
/** 横向きの対局画面の点差：下の席の人から見た差だけ（点数を大きく出す）／全員の差 */
export type DiffView = 'self' | 'all';

/** 表示の設定（対局とは別に保存する） */
export interface Prefs {
  inputMode: InputMode;
  dialogOrientation: DialogOrientation;
  /** 集計の日付・時刻の表示 */
  dateDisplay: DateDisplay;
  /** 対局中に、他家との点数差を出すか */
  showDiffs: boolean;
  /** 対局画面の向き。横長（標準）は、操作する人1人が手元に置いて使うとき。縦長は、卓の真ん中に置いて使うとき */
  tableOrientation: TableOrientation;
  diffView: DiffView;
  /** 設定の版。2 から横向きが標準。1（この値がない）の「縦向き」は、選んだのか最初の設定のままかが分からない */
  layoutVersion: 2;
}

export const DEFAULT_PREFS: Prefs = {
  inputMode: 'both',
  dialogOrientation: 'player',
  dateDisplay: 'datetime',
  showDiffs: true,
  tableOrientation: 'landscape',
  diffView: 'self',
  layoutVersion: 2,
};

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
  /** 保存してあるキーの数と、i 番目のキー（古い退避コピーを探して消すときに使う。ないストレージでは消さない） */
  readonly length?: number;
  key?(index: number): string | null;
}

/** 退避コピーを、種類ごとに新しい方から残す数。古いものは消して、保存の容量（約5MB）が埋まらないようにする */
export const BACKUP_KEEP = 3;
/** 退避コピーのキーの頭（この後ろに保存した時刻が付く） */
export const BACKUP_PREFIXES = [
  'mjsk.game.corrupt.',
  'mjsk.game.replaced.',
  'mjsk.game.error.',
  'mjsk.session.corrupt.',
  'mjsk.session.error.',
  'mjsk.history.corrupt.',
] as const;

/** prefix で始まる退避コピーを、新しい方から keep 件だけ残し、古いものを消す */
export function pruneBackups(store: KeyValueStore, prefix: string, keep = BACKUP_KEEP): void {
  if (typeof store.length !== 'number' || !store.key) return;
  try {
    const found: { key: string; at: number }[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k === null || !k.startsWith(prefix)) continue;
      const at = Number(k.slice(prefix.length));
      if (Number.isFinite(at)) found.push({ key: k, at });
    }
    found.sort((a, b) => b.at - a.at);
    for (const f of found.slice(Math.max(0, keep))) store.removeItem(f.key);
  } catch {
    // 消せなくても続ける
  }
}

/** すべての種類の退避コピーを、新しい方から BACKUP_KEEP 件だけにする（起動のときに、前の版で溜まった分を片付ける） */
export function pruneAllBackups(store: KeyValueStore | null = defaultStore()): void {
  if (!store) return;
  for (const prefix of BACKUP_PREFIXES) pruneBackups(store, prefix);
}

/** 新しい退避コピーを書く前に、古いものを消して、書いたあとも BACKUP_KEEP 件に収める */
function makeRoomForBackup(store: KeyValueStore, prefix: string): void {
  pruneBackups(store, prefix, BACKUP_KEEP - 1);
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
  // 型と値の範囲を、すべてのイベントについて調べる
  if (!isValidEventList(g.events)) return false;
  try {
    return replay(g.events) !== null;
  } catch {
    return false;
  }
}

/** 文字列から対局データを読む。読めなければ null */
export function parseGame(text: string): SavedGame | null {
  if (text.length > MAX_IMPORT_CHARS) return null;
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
    makeRoomForBackup(store, CORRUPT_PREFIX);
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
    dateDisplay: p.dateDisplay === 'date' || p.dateDisplay === 'none' ? p.dateDisplay : DEFAULT_PREFS.dateDisplay,
    showDiffs: p.showDiffs !== false,
    // 前の版の「縦向き」は、一度だけ横向きに変える（知らせは movedToLandscape）
    tableOrientation: p.layoutVersion === 2 && p.tableOrientation === 'portrait' ? 'portrait' : 'landscape',
    diffView: p.diffView === 'all' ? 'all' : 'self',
    layoutVersion: 2,
  };
}

/**
 * 前の版を縦向きで使っていて、今回横向きに変わったか（「横向きが標準になりました」の知らせを出すか）。
 * 初めて使う人（前の版のデータがない人）には出さない。新しい版の設定を保存したあとは false になる
 */
export function movedToLandscape(store: KeyValueStore | null = defaultStore()): boolean {
  const p = readJson<Partial<Prefs>>(PREFS_KEY, store);
  if (p?.layoutVersion === 2 || p?.tableOrientation === 'landscape') return false;
  try {
    return [PREFS_KEY, LAST_SETUP_KEY, GAME_KEY, HISTORY_KEY].some((key) => (store?.getItem(key) ?? null) !== null);
  } catch {
    return false;
  }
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
  const emptySeat = hasEmptySeat(rules) && valid(s.emptySeat) ? s.emptySeat : undefined;
  if (hasEmptySeat(rules) && emptySeat === undefined) return null;
  let dealerSeat: Seat = valid(s.dealerSeat) ? s.dealerSeat : 0;
  if (dealerSeat === emptySeat) dealerSeat = ((dealerSeat + 1) % 4) as Seat;
  const restRule: RestRule = s.restRule === 'last' || s.restRule === 'manual' ? s.restRule : 'kitacha';
  const waiting = Array.isArray(s.waiting) ? s.waiting.filter((n): n is string => typeof n === 'string' && n.trim() !== '') : [];
  return { names: s.names.map((n) => String(n ?? '').slice(0, MAX_NAME)) as LastSetup['names'], rules, dealerSeat, emptySeat, restRule, waiting };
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
  if (Array.isArray(saved)) return dedupe(saved.filter((n): n is string => typeof n === 'string').map((n) => n.slice(0, MAX_NAME)));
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

/** 集計として読めるか（1件分） */
export function isSession(x: unknown): x is Session {
  return isValidSession(x, SESSION_SCHEMA_VERSION);
}

function backup(store: KeyValueStore, prefix: string, raw: string, now: number): void {
  try {
    makeRoomForBackup(store, prefix);
    store.setItem(`${prefix}${now}`, raw);
  } catch {
    // 退避できなくても続ける
  }
}

/** 今の1日分を読む。読めなければ別のキーに退避して null */
export function loadSession(store: KeyValueStore | null = defaultStore(), now = Date.now()): Session | null {
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(SESSION_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isSession(parsed)) return parsed;
  } catch {
    // 下で退避する
  }
  backup(store, 'mjsk.session.corrupt.', raw, now);
  try {
    store.removeItem(SESSION_KEY);
  } catch {
    // 消せなくても続ける
  }
  return null;
}

/** 今の1日分を保存する（null なら消す）。失敗したら false */
export function saveSession(session: Session | null, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    if (session) store.setItem(SESSION_KEY, JSON.stringify(session));
    else store.removeItem(SESSION_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 過去の集計を読む。読めない1件だけを捨て、残りは使う（捨てたときは元のデータを退避する） */
export function loadHistory(store: KeyValueStore | null = defaultStore(), now = Date.now()): Session[] {
  if (!store) return [];
  let raw: string | null = null;
  try {
    raw = store.getItem(HISTORY_KEY);
  } catch {
    return [];
  }
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backup(store, 'mjsk.history.corrupt.', raw, now);
    return [];
  }
  if (!Array.isArray(parsed)) {
    backup(store, 'mjsk.history.corrupt.', raw, now);
    return [];
  }
  const ok = parsed.filter(isSession);
  if (ok.length !== parsed.length) backup(store, 'mjsk.history.corrupt.', raw, now);
  return ok;
}

export function saveHistory(list: Session[], store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(HISTORY_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
