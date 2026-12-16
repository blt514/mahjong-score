import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent } from '../domain/events';
import { DEFAULT_RULES, DEFAULT_SANMA_RULES } from '../domain/rules';
import { loadHistory, loadSession, parseGame, serializeGame, type KeyValueStore } from './persist';
import { MAX_EVENTS, MAX_IMPORT_CHARS } from './validate';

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

const good = (): GameEvent[] => [
  makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['A', 'B', 'C', 'D'], dealerSeat: 0 }),
  makeEvent({ type: 'riichi', seat: 2 }),
  makeEvent({
    type: 'win',
    winType: 'ron',
    loser: 0,
    winners: [
      { seat: 2, value: { kind: 'hanfu', han: 2, fu: 30 } },
      { seat: 3, value: { kind: 'limit', limit: 'mangan' } },
    ],
  }),
  makeEvent({ type: 'draw', tenpai: [1, 2] }),
  makeEvent({ type: 'edit', scores: [25000, 25000, 26000, 23000], roundIndex: 2, honba: 1, kyotaku: 1 }),
];

/** イベントの一部を書き換えた書き出しデータ（JSON の文字列）を作る */
const tamper = (index: number, patch: Record<string, unknown>): string => {
  const ev = good().map((e) => ({ ...e })) as Record<string, unknown>[];
  ev[index] = { ...ev[index], ...patch };
  return JSON.stringify({ schemaVersion: 1, events: ev });
};

describe('読み込むデータの検証', () => {
  it('正しいデータ（ダブロン・流局・修正）は読み込める', () => {
    expect(parseGame(serializeGame(good()))).not.toBeNull();
  });

  it('途中流局の印は、保存して読み直しても残る', () => {
    const ev = [
      ...good().slice(0, 1),
      makeEvent({ type: 'edit', scores: [25000, 25000, 25000, 25000], roundIndex: 0, honba: 0, kyotaku: 0, abort: true }),
      makeEvent({ type: 'edit', scores: [25000, 25000, 25000, 25000], roundIndex: 1, honba: 0, kyotaku: 0, abort: true }),
    ];
    expect(parseGame(serializeGame(ev))?.events[2]).toMatchObject({ roundIndex: 1, abort: true });
    expect(parseGame(serializeGame(ev))?.events[1]).toMatchObject({ type: 'edit', abort: true });
  });

  it('三麻のデータも読み込める', () => {
    const ev = [
      makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['A', 'B', 'C', ''], dealerSeat: 0, emptySeat: 3 }),
      makeEvent({ type: 'win', winType: 'tsumo', winners: [{ seat: 1, value: { kind: 'limit', limit: 'yakuman', multiplier: 2 } }] }),
    ];
    expect(parseGame(serializeGame(ev))).not.toBeNull();
  });

  it.each([
    ['名前が数値', 0, { names: [1, 2, 3, 4] }],
    ['名前が長すぎる', 0, { names: ['あ'.repeat(9), 'B', 'C', 'D'] }],
    ['起家が範囲外', 0, { dealerSeat: 4 }],
    ['ルールの型が違う', 0, { rules: { ...DEFAULT_RULES, tobi: 'yes' } }],
    ['100点棒なしが文字列', 0, { rules: { ...DEFAULT_SANMA_RULES, noHundred: 'yes' } }],
    ['ルールの数が巨大', 0, { rules: { ...DEFAULT_RULES, startingPoints: 1e400 } }],
    ['立直の席が範囲外', 1, { seat: 5 }],
    ['翻が文字列', 2, { winners: [{ seat: 2, value: { kind: 'hanfu', han: '3', fu: 30 } }] }],
    ['符が一覧にない', 2, { winners: [{ seat: 2, value: { kind: 'hanfu', han: 3, fu: 35 } }] }],
    ['和了方法が不明', 2, { winType: 'steal' }],
    ['満貫以上の名前が不明', 2, { winners: [{ seat: 2, value: { kind: 'limit', limit: 'super' } }] }],
    ['聴牌が真偽値でなく文字', 3, { tenpai: ['1'] }],
    ['聴牌やめが文字列', 3, { stop: 'yes' }],
    ['供託が文字列', 4, { kyotaku: '5' }],
    ['途中流局の印が文字列', 4, { abort: 'yes' }],
    ['途中流局の印が false', 4, { abort: false }],
    ['本場が負の数', 4, { honba: -1 }],
    ['局が小数', 4, { roundIndex: 1.5 }],
    ['局が範囲外', 4, { roundIndex: 999 }],
    ['点数が巨大', 4, { scores: [1e400, 0, 0, 0] }],
    ['時刻が文字列', 1, { at: 'now' }],
    ['id が空', 1, { id: '' }],
    ['種類が不明', 1, { type: 'cheat' }],
  ])('%s のデータは読み込まない', (_label, index, patch) => {
    // 1e400 は JSON では Infinity になるため、文字列のまま差し込む
    const text = tamper(index, patch).replace('null', '1e400');
    expect(parseGame(text)).toBeNull();
  });

  it('2つ目の開始イベントは読み込まない', () => {
    const ev = [...good(), makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['A', 'B', 'C', 'D'], dealerSeat: 0 })];
    expect(parseGame(serializeGame(ev))).toBeNull();
  });

  it('リーチ取消を読み込める', () => {
    const ev = [...good().slice(0, 2), makeEvent({ type: 'riichiCancel', seat: 2 })];
    expect(parseGame(serializeGame(ev))?.events).toEqual(ev);
  });

  it('三麻で空席の人の立直は読み込まない', () => {
    const ev = [
      makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['A', 'B', 'C', ''], dealerSeat: 0, emptySeat: 3 }),
      makeEvent({ type: 'riichi', seat: 3 }),
    ];
    expect(parseGame(serializeGame(ev))).toBeNull();
  });

  it('大きすぎるデータは読み込まない', () => {
    expect(parseGame(' '.repeat(MAX_IMPORT_CHARS + 1))).toBeNull();
    const many = [good()[0], ...Array.from({ length: MAX_EVENTS }, () => makeEvent({ type: 'draw', tenpai: [] }))];
    expect(parseGame(serializeGame(many))).toBeNull();
  });
});

describe('保存された集計の検証', () => {
  const session = (patch: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    id: 's1',
    startedAt: 1000,
    games: [
      {
        id: 'g1',
        endedAt: 2000,
        players: 4,
        length: 'hanchan',
        partial: false,
        results: [
          { key: 'n:A', name: 'A', seat: 0, rank: 1, raw: 40000, points: 50, hands: 8, wins: 2, dealIns: 0, ...patch },
          { key: 'n:B', name: 'B', seat: 1, rank: 2, raw: 30000, points: 10, hands: 8, wins: 1, dealIns: 1 },
          { key: 'n:C', name: 'C', seat: 2, rank: 3, raw: 20000, points: -20, hands: 8, wins: 0, dealIns: 1 },
          { key: 'n:D', name: 'D', seat: 3, rank: 4, raw: 10000, points: -40, hands: 8, wins: 0, dealIns: 1 },
        ],
      },
    ],
  });

  it('正しい集計は読める', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.session', JSON.stringify(session()));
    expect(loadSession(store)).not.toBeNull();
  });

  it.each([
    ['名前が数値', { name: 5 }],
    ['着順が範囲外', { rank: 9 }],
    ['点数が文字列', { points: '50' }],
    ['局数が負の数', { hands: -1 }],
    ['立直の数が負の数', { riichis: -1, riichiWins: 0, riichiDealIns: 0 }],
    ['立直の数が一部だけ', { riichis: 2 }],
    ['立直後の和了と放銃が立直の数より多い', { riichis: 1, riichiWins: 1, riichiDealIns: 1 }],
  ])('%s の集計は退避する', (_label, patch) => {
    const store = new MemoryStore();
    store.setItem('mjsk.session', JSON.stringify(session(patch)));
    expect(loadSession(store, 5)).toBeNull();
    expect(store.getItem('mjsk.session.corrupt.5')).not.toBeNull();
  });

  it('過去の結果は、壊れた1件だけを外して残りを使う', () => {
    const store = new MemoryStore();
    store.setItem('mjsk.history', JSON.stringify([session(), session({ rank: 'x' }), { ...session(), id: 's2' }]));
    expect(loadHistory(store, 7).map((s) => s.id)).toEqual(['s1', 's2']);
    expect(store.getItem('mjsk.history.corrupt.7')).not.toBeNull();
  });
});
