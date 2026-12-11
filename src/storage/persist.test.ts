import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent } from '../domain/events';
import { replay } from '../domain/game';
import { DEFAULT_RULES } from '../domain/rules';
import {
  deleteParticipant,
  loadGame,
  loadHistory,
  loadSession,
  saveHistory,
  saveSession,
  loadLastSetup,
  loadParticipants,
  loadPrefs,
  parseGame,
  renameParticipant,
  saveGame,
  saveLastSetup,
  saveParticipants,
  serializeGame,
  stashReplacedGame,
  pruneAllBackups,
  BACKUP_KEEP,
  type KeyValueStore,
} from './persist';

class MemoryStore implements KeyValueStore {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const events = (): GameEvent[] => [
  makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['A', 'B', '', ''], dealerSeat: 1 }),
  makeEvent({ type: 'riichi', seat: 2 }),
  makeEvent({ type: 'win', winType: 'ron', loser: 0, winners: [{ seat: 2, value: { kind: 'hanfu', han: 2, fu: 30 } }] }),
  makeEvent({ type: 'draw', tenpai: [1] }),
];

describe('保存と読み込み', () => {
  it('保存して読み込んでも同じ状態になる', () => {
    const store = new MemoryStore();
    const ev = events();
    expect(saveGame(ev, store)).toBe(true);
    const r = loadGame(store);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(replay(r.game.events)).toEqual(replay(ev));
  });

  it('何も保存されていなければ empty', () => {
    expect(loadGame(new MemoryStore()).status).toBe('empty');
  });

  it('壊れたデータは消さずに別キーへ退避して empty 扱いにする', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.game', '{"schemaVersion":1,"events":[{"type":"riichi"');
    const r = loadGame(store, 12345);
    expect(r.status).toBe('corrupt');
    expect(store.getItem('mjsk.game')).toBeNull();
    expect(store.getItem('mjsk.game.corrupt.12345')).toContain('riichi');
  });

  it('開始イベントがないデータは読まない', () => {
    expect(parseGame(serializeGame(events().slice(1)))).toBeNull();
    expect(parseGame('{"schemaVersion":99,"events":[]}')).toBeNull();
    expect(parseGame('not json')).toBeNull();
  });

  it('書き出した文字列を読み込める', () => {
    const ev = events();
    expect(parseGame(serializeGame(ev))?.events).toEqual(ev);
  });

  it('表示設定はおかしな値なら初期値に戻す', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.prefs', '{"inputMode":"xx","dialogOrientation":"fixed"}');
    expect(loadPrefs(store)).toEqual({ inputMode: 'both', dialogOrientation: 'fixed', dateDisplay: 'datetime', showDiffs: true, tableOrientation: 'portrait' });
  });

  it('対局画面の向きは、古い設定（項目なし）やおかしな値では縦長、landscape のときだけ横長', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.prefs', '{"inputMode":"both"}');
    expect(loadPrefs(store).tableOrientation).toBe('portrait');
    store.setItem('mjsk.prefs', '{"tableOrientation":"sideways"}');
    expect(loadPrefs(store).tableOrientation).toBe('portrait');
    store.setItem('mjsk.prefs', '{"tableOrientation":"landscape"}');
    expect(loadPrefs(store).tableOrientation).toBe('landscape');
  });

  it('点数差の表示は、古い設定（項目なし）ではオン、false のときだけオフ', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.prefs', '{"inputMode":"both"}');
    expect(loadPrefs(store).showDiffs).toBe(true);
    store.setItem('mjsk.prefs', '{"showDiffs":false}');
    expect(loadPrefs(store).showDiffs).toBe(false);
  });
});

describe('参加者一覧', () => {
  const setup = (store: MemoryStore) =>
    saveLastSetup({ names: ['A', 'B', ' ', 'D'], rules: DEFAULT_RULES, dealerSeat: 0, restRule: 'kitacha', waiting: ['E'] }, store);

  it('初めては、前回の開始設定の名前（空欄以外）と休んでいる人を初期値にする', () => {
    const store = new MemoryStore();
    setup(store);
    expect(loadParticipants(store)).toEqual(['A', 'B', 'D', 'E']);
  });

  it('保存した一覧を読み直せる。重複と空欄は除く', () => {
    const store = new MemoryStore();
    saveParticipants(['A', 'Ａ', '', 'B'], store);
    expect(loadParticipants(store)).toEqual(['A', 'B']);
  });

  it('名前を変えると、前回の開始設定と休む順番も変わる', () => {
    const store = new MemoryStore();
    setup(store);
    saveParticipants(['A', 'B', 'D', 'E'], store);
    expect(renameParticipant('E', 'エイ', store)).toEqual(['A', 'B', 'D', 'エイ']);
    expect(loadLastSetup(store)?.waiting).toEqual(['エイ']);
    renameParticipant('B', 'ビー', store);
    expect(loadLastSetup(store)?.names[1]).toBe('ビー');
  });

  it('削除すると、休む順番から外れ、前回の席は名前なしになる', () => {
    const store = new MemoryStore();
    setup(store);
    saveParticipants(['A', 'B', 'D', 'E'], store);
    expect(deleteParticipant('A', store)).toEqual(['B', 'D', 'E']);
    expect(loadLastSetup(store)?.names[0]).toBe('');
    deleteParticipant('E', store);
    expect(loadLastSetup(store)?.waiting).toEqual([]);
  });
});

describe('集計の保存', () => {
  const sample = { schemaVersion: 1, id: 's-1', startedAt: 1, games: [] };

  it('今の1日分を保存して読み直せる。null で消える', () => {
    const store = new MemoryStore();
    expect(saveSession(sample, store)).toBe(true);
    expect(loadSession(store)).toEqual(sample);
    saveSession(null, store);
    expect(loadSession(store)).toBeNull();
  });

  it('読めない1日分は退避して null', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.session', '{"broken"');
    expect(loadSession(store, 99)).toBeNull();
    expect(store.getItem('mjsk.session.corrupt.99')).toBe('{"broken"');
    expect(store.getItem('mjsk.session')).toBeNull();
  });

  it('過去の集計は、読めない1件だけを捨てて残りを使う', () => {
    const store = new MemoryStore();
    saveHistory([sample], store);
    expect(loadHistory(store)).toEqual([sample]);
    store.setItem('mjsk.history', JSON.stringify([sample, { schemaVersion: 1, id: 2 }]));
    expect(loadHistory(store, 7)).toEqual([sample]);
    expect(store.getItem('mjsk.history.corrupt.7')).not.toBeNull();
  });
});

/** localStorage と同じく、キーを数えられるストレージ */
class ListStore implements KeyValueStore {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
}

describe('退避コピーを溜めすぎない', () => {
  const events = [makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['A', 'B', 'C', 'D'], dealerSeat: 0 })];
  const keysOf = (store: ListStore, prefix: string) => [...store.map.keys()].filter((k) => k.startsWith(prefix)).sort();

  it('読み込み前の対局の写しは、新しい方から決まった数だけ残す', () => {
    const store = new ListStore();
    for (let t = 1; t <= 6; t++) expect(stashReplacedGame(events, store, t)).toBe(true);
    expect(keysOf(store, 'mjsk.game.replaced.')).toEqual(['mjsk.game.replaced.4', 'mjsk.game.replaced.5', 'mjsk.game.replaced.6']);
    expect(BACKUP_KEEP).toBe(3);
  });

  it('壊れたデータの退避も、決まった数だけ残す', () => {
    const store = new ListStore();
    for (let t = 1; t <= 5; t++) {
      store.setItem('mjsk.game', '{"broken"');
      expect(loadGame(store, t).status).toBe('corrupt');
    }
    expect(keysOf(store, 'mjsk.game.corrupt.')).toEqual(['mjsk.game.corrupt.3', 'mjsk.game.corrupt.4', 'mjsk.game.corrupt.5']);
  });

  it('起動のときに、前の版で溜まった分を片付ける。ほかのデータには触れない', () => {
    const store = new ListStore();
    for (let t = 1; t <= 5; t++) {
      store.setItem(`mjsk.session.error.${t}`, 'x');
      store.setItem(`mjsk.history.corrupt.${t}`, 'x');
    }
    store.setItem('mjsk.game', serializeGame(events));
    store.setItem('mjsk.players', '[]');
    pruneAllBackups(store);
    expect(keysOf(store, 'mjsk.session.error.')).toEqual(['mjsk.session.error.3', 'mjsk.session.error.4', 'mjsk.session.error.5']);
    expect(keysOf(store, 'mjsk.history.corrupt.')).toHaveLength(3);
    expect(store.getItem('mjsk.game')).not.toBeNull();
    expect(store.getItem('mjsk.players')).toBe('[]');
  });

  it('キーを数えられないストレージでは、何も消さない', () => {
    const store = new MemoryStore();
    for (let t = 1; t <= 5; t++) stashReplacedGame(events, store, t);
    expect([...store.map.keys()]).toHaveLength(5);
  });
});
