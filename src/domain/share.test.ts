import { describe, expect, it } from 'vitest';
import { makeEvent, type Seat } from './events';
import { dealerSeat, finalResult, pointDiffs, replay, roundLabel, seatWind, type GameState } from './game';
import { DEFAULT_RULES, DEFAULT_SANMA_RULES } from './rules';
import {
  isShareExpired,
  newRoomId,
  nextSentAt,
  parseShareView,
  parseWatchHash,
  parseWatchOrientation,
  ROOM_ID_PATTERN,
  SHARE_EXPIRE_MS,
  rotateState,
  shareView,
  shouldFlash,
  toGameState,
  VERSION_MISMATCH,
  watchUrl,
} from './share';

const start4 = makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['あきら', 'ぶん', 'ちか', ''], dealerSeat: 1 });
const sanma = (empty: Seat) =>
  makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['A', 'B', 'C', 'D'], dealerSeat: ((empty + 1) % 4) as Seat, emptySeat: empty });
const riichi = (seat: Seat) => makeEvent({ type: 'riichi', seat });
const ron = (loser: Seat, seat: Seat) => makeEvent({ type: 'win', winType: 'ron', winners: [{ seat, value: { kind: 'hanfu', han: 3, fu: 30 } }], loser });

/** 卓の状態 → 部屋に置く値（JSON を通す） → 読む → 組み立て直す */
const roundTrip = (s: GameState, n = 2, gameNo = 1) => {
  const parsed = parseShareView(JSON.parse(JSON.stringify(shareView(s, '直前', n, gameNo))));
  if (!parsed || parsed === VERSION_MISMATCH) throw new Error('読めない');
  return { view: parsed, state: toGameState(parsed) };
};

/** 表示に使う値がそろっているか */
const shown = (s: GameState) => ({
  seats: s.seats,
  scores: s.seats.map((x) => s.scores[x]),
  names: s.seats.map((x) => s.names[x]),
  dealer: dealerSeat(s),
  winds: s.seats.map((x) => seatWind(s, x)),
  round: roundLabel(s.roundIndex, s.seats.length),
  honba: s.honba,
  kyotaku: s.kyotaku,
  riichi: s.riichi,
  diffs: s.seats.map((x) => pointDiffs(s, x)),
  result: s.ended ? finalResult(s) : null,
});

describe('卓の画面を組み立て直す', () => {
  it('4人：点数・親・自風・局・立直・点差・直前の増減がそろう', () => {
    const s = replay([start4, riichi(2), ron(0, 1)])!;
    const r = roundTrip(s);
    expect(shown(r.state)).toEqual(shown(s));
    expect(r.state.lastDeltas).toEqual(s.lastDeltas);
    expect(Object.keys(r.view)).not.toContain('events');
  });

  it.each([0, 1, 3] as Seat[])('三麻（空席 %i）も同じ', (empty) => {
    const s = replay([sanma(empty), riichi(((empty + 2) % 4) as Seat)])!;
    expect(shown(roundTrip(s).state)).toEqual(shown(s));
  });

  it('終局：順位と最終の点がそろう', () => {
    const s = replay([start4, makeEvent({ type: 'edit', scores: [40000, 30000, 20000, 10000], roundIndex: 7, honba: 0, kyotaku: 2 }), makeEvent({ type: 'draw', tenpai: [] })])!;
    expect(s.ended).toBe(true);
    expect(shown(roundTrip(s).state)).toEqual(shown(s));
  });

  it('卓が作った値は必ず読める（飛んでマイナス・延長戦の最後・供託が上限を超える）', () => {
    const base = replay([start4])!;
    const odd: GameState = { ...base, scores: [-12300, 60000, 30000, 22300], roundIndex: 12, kyotaku: 1500, honba: 20 };
    const r = roundTrip(odd, 12000, 1200);
    expect(r.view.kyotaku).toBe(999);
    expect(r.view.n).toBe(9999);
    expect(r.state.scores[0]).toBe(-12300);
  });
});

describe('自分の席を下に回す', () => {
  const check = (s: GameState, me: Seat) => {
    const r = rotateState(s, me);
    const to = (x: Seat) => ((x - me + 4) % 4) as Seat;
    expect(r.names[0]).toBe(s.names[me]);
    expect(r.seats.includes(0)).toBe(true);
    expect(dealerSeat(r)).toBe(to(dealerSeat(s)));
    for (const x of s.seats) {
      expect(seatWind(r, to(x))).toBe(seatWind(s, x));
      expect(pointDiffs(r, to(x))).toEqual(pointDiffs(s, x));
    }
    if (s.ended) {
      const a = finalResult(s);
      const b = finalResult(r);
      expect(b.order).toEqual(a.order.map(to));
      expect(s.seats.map((x) => b.points[to(x)])).toEqual(s.seats.map((x) => a.points[x]));
    }
  };

  it('4人：どの席を選んでも、自風・親・点差が同じ', () => {
    const s = replay([start4, riichi(2), ron(0, 1)])!;
    ([0, 1, 2, 3] as Seat[]).forEach((me) => check(s, me));
  });

  it('三麻で空席の隣の人を選んでも同じ', () => {
    const s = replay([sanma(2), ron(0, 3)])!;
    check(s, 3);
    check(s, 1);
  });

  it('同点がいる終局でも順位が変わらない', () => {
    const s = replay([start4, makeEvent({ type: 'edit', scores: [30000, 30000, 20000, 20000], roundIndex: 7, honba: 0, kyotaku: 0 }), makeEvent({ type: 'draw', tenpai: [] })])!;
    ([1, 2, 3] as Seat[]).forEach((me) => check(s, me));
  });
});

describe('読んだ値の検証', () => {
  const good = () => JSON.parse(JSON.stringify(shareView(replay([start4])!, '対局開始', 1, 1)));

  it('正しい値は読める', () => {
    expect(parseShareView(good())).not.toBeNull();
  });

  it('Firebase が配列にして返した席・ウマも読める', () => {
    const x = good();
    const arr = [x.seats['0'], x.seats['1'], x.seats['2'], x.seats['3']];
    const p = parseShareView({ ...x, seats: arr, rules: { ...x.rules, uma: { 0: 20, 1: 10, 2: -10, 3: -20 } } });
    expect(p).not.toBeNull();
    const s = JSON.parse(JSON.stringify(shareView(replay([sanma(2)])!, '', 1, 1)));
    expect(parseShareView({ ...s, seats: [s.seats['0'], s.seats['1'], null, s.seats['3']] })).not.toBeNull();
  });

  it('版が違えば「読み込み直し」の印', () => {
    expect(parseShareView({ ...good(), v: 1 })).toBe(VERSION_MISMATCH);
  });

  it.each([
    ['名前が長すぎる', (x: any) => (x.seats['0'].name = 'あ'.repeat(9))],
    ['名前が数値', (x: any) => (x.seats['0'].name = 5)],
    ['席が人数より少ない', (x: any) => delete x.seats['0']],
    ['人数が5', (x: any) => (x.players = 5)],
    ['起家が空席', (x: any) => ((x.players = 3), delete x.seats['1'], (x.rules.uma = [15, 0, -15]))],
    ['ウマの数が人数と違う', (x: any) => (x.rules.uma = [20, -20])],
    ['ウマが小数', (x: any) => (x.rules.uma = [20.5, 10, -10, -20.5])],
    ['点数が小数', (x: any) => (x.seats['0'].score = 1.5)],
    ['点数が巨大', (x: any) => (x.seats['0'].score = 1e300)],
    ['増減がない', (x: any) => delete x.seats['0'].delta],
    ['局の番号が範囲外', (x: any) => (x.roundIndex = 16)],
    ['起家が範囲外', (x: any) => (x.startDealer = 4)],
    ['第0回', (x: any) => (x.gameNo = 0)],
    ['出来事の数が負', (x: any) => (x.n = -1)],
    ['持ち点が0', (x: any) => (x.rules.startingPoints = 0)],
    ['直前の出来事が長すぎる', (x: any) => (x.last = 'あ'.repeat(201))],
    ['終局が文字列', (x: any) => (x.ended = 'yes')],
  ])('%s は断る', (_l, patch) => {
    const x = good();
    patch(x);
    expect(parseShareView(x)).toBeNull();
  });

  it('値でないものは断る', () => {
    expect(parseShareView(null)).toBeNull();
    expect(parseShareView('x')).toBeNull();
    expect(parseShareView([])).toBeNull();
  });
});

describe('光らせる判定', () => {
  it('新しい入力（出来事の数が増えた）のときだけ光る', () => {
    expect(shouldFlash(null, 5)).toBe(false); // 初めて読んだ
    expect(shouldFlash(5, 5)).toBe(false); // 同じ値の再送
    expect(shouldFlash(5, 4)).toBe(false); // 取り消し
    expect(shouldFlash(5, 6)).toBe(true);
  });
});

describe('部屋番号とURL', () => {
  it('部屋番号は22文字の決まった形で、毎回違う', () => {
    const a = newRoomId();
    expect(a).toMatch(ROOM_ID_PATTERN);
    expect(newRoomId()).not.toBe(a);
    expect(newRoomId(new Uint8Array(16).fill(255))).toBe('_____________________w');
  });

  it('#watch= は決まった形だけ通す', () => {
    const id = newRoomId();
    expect(parseWatchHash(`#watch=${id}`)).toBe(id);
    expect(parseWatchHash('#watch=short')).toBeNull();
    expect(parseWatchHash(`#watch=${id}x`)).toBeNull();
    expect(parseWatchHash('#watch=aaaaaaaaaaaaaaaaaaaa/.')).toBeNull();
    expect(parseWatchHash('#watch=')).toBeNull();
    expect(parseWatchHash('')).toBeUndefined();
    expect(parseWatchHash('#other')).toBeUndefined();
  });

  it('見る画面の URL', () => {
    expect(watchUrl('https://x.test/app/#old', 'A'.repeat(22))).toBe(`https://x.test/app/#watch=${'A'.repeat(22)}`);
    // ?以降（広告の計測の印など）は入れない
    expect(watchUrl('https://x.test/app/?utm_source=x&id=1#old', 'A'.repeat(22))).toBe(`https://x.test/app/#watch=${'A'.repeat(22)}`);
  });
});

describe('共有の切り忘れ', () => {
  it('最後に送ってから12時間で切り忘れとみなす', () => {
    expect(SHARE_EXPIRE_MS).toBe(12 * 60 * 60 * 1000);
    expect(isShareExpired(1000, 1000 + SHARE_EXPIRE_MS - 1)).toBe(false);
    expect(isShareExpired(1000, 1000 + SHARE_EXPIRE_MS)).toBe(true);
  });
  it('送った時刻が分からない（前の版で始めた）共有は、切り忘れとみなす', () => {
    expect(isShareExpired(null, 1000)).toBe(true);
  });
  it('時計が戻ったときは続ける', () => {
    expect(isShareExpired(5000, 1000)).toBe(false);
  });
  it('覚えるのは送り始めた時刻で、前の記録より古ければ変えない', () => {
    expect(nextSentAt(null, 1000)).toBe(1000);
    expect(nextSentAt(1000, 2000)).toBe(2000);
    expect(nextSentAt(2000, 1000)).toBe(2000);
  });
  it('溜まっていた送信が13時間後に届いても、切り忘れと分かる', () => {
    const sentAt = 60_000;
    const arrived = sentAt + 13 * 3600_000;
    expect(isShareExpired(nextSentAt(0, sentAt), arrived)).toBe(true);
  });
});

describe('見る画面の向き', () => {
  it('縦向きを覚えていれば縦向き、それ以外は横向き', () => {
    expect(parseWatchOrientation('landscape')).toBe('landscape');
    expect(parseWatchOrientation('portrait')).toBe('portrait');
    expect(parseWatchOrientation(null)).toBe('landscape');
    expect(parseWatchOrientation('sideways')).toBe('landscape');
  });
});
