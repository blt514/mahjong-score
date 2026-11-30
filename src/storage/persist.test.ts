import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent } from '../domain/events';
import { replay } from '../domain/game';
import { DEFAULT_RULES } from '../domain/rules';
import { loadGame, loadPrefs, parseGame, saveGame, serializeGame, type KeyValueStore } from './persist';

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
    expect(loadPrefs(store)).toEqual({ inputMode: 'both', dialogOrientation: 'fixed' });
  });
});
