import { describe, expect, it } from 'vitest';
import { makeEvent, type Seat } from './events';
import { replay } from './game';
import { DEFAULT_RULES, DEFAULT_SANMA_RULES } from './rules';
import { newRoomId, othersFrom, parseShareView, parseWatchHash, ROOM_ID_PATTERN, shareView, watchUrl } from './share';

const start4 = makeEvent({ type: 'start', rules: DEFAULT_RULES, names: ['あきら', 'ぶん', 'ちか', ''], dealerSeat: 1 });
const riichi = (seat: Seat) => makeEvent({ type: 'riichi', seat });

describe('見せる内容', () => {
  it('4人：名前・自風・親・点数・立直と、局・本場・供託・直前の出来事', () => {
    const s = replay([start4, riichi(2)])!;
    const v = shareView(s, 'ちか リーチ');
    expect(v.round).toBe('東1局');
    expect(v.kyotaku).toBe(1);
    expect(v.last).toBe('ちか リーチ');
    expect(v.seats['1']).toEqual({ name: 'ぶん', wind: '東', dealer: true, score: 25000, riichi: false });
    expect(v.seats['2']).toEqual({ name: 'ちか', wind: '南', dealer: false, score: 24000, riichi: true });
    expect(v.seats['3']?.name).toBe('');
    expect(Object.keys(v)).not.toContain('events');
  });

  it('三麻は空席を入れない', () => {
    const s = replay([makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['A', 'B', '', 'D'], dealerSeat: 0, emptySeat: 2 })])!;
    const v = shareView(s, '');
    expect(Object.keys(v.seats).sort()).toEqual(['0', '1', '3']);
    expect(parseShareView(JSON.parse(JSON.stringify(v)))).toEqual(v);
  });

  it('自分から見た、下家・対面・上家の順', () => {
    const v = shareView(replay([start4])!, '');
    expect(othersFrom(v, 2)).toEqual([3, 0, 1]);
  });
});

describe('読んだ値の検証', () => {
  const good = () => JSON.parse(JSON.stringify(shareView(replay([start4])!, '対局開始')));

  it('正しい値は読める', () => {
    expect(parseShareView(good())).not.toBeNull();
  });

  it.each([
    ['版が違う', (x: any) => (x.v = 2)],
    ['名前が長すぎる', (x: any) => (x.seats['0'].name = 'あ'.repeat(9))],
    ['名前が数値', (x: any) => (x.seats['0'].name = 5)],
    ['席が5つ', (x: any) => (x.seats['4'] = x.seats['0'])],
    ['席が2つ', (x: any) => delete x.seats['0'] && delete x.seats['1']],
    ['点数が小数', (x: any) => (x.seats['0'].score = 1.5)],
    ['点数が巨大', (x: any) => (x.seats['0'].score = 1e300)],
    ['風が不明', (x: any) => (x.seats['0'].wind = '<b>')],
    ['直前の出来事が長すぎる', (x: any) => (x.last = 'あ'.repeat(201))],
    ['本場が負の数', (x: any) => (x.honba = -1)],
    ['終局が文字列', (x: any) => (x.ended = 'yes')],
  ])('%s は断る', (_l, patch) => {
    const x = good();
    patch(x);
    expect(parseShareView(x)).toBeNull();
  });

  it('Firebase が配列にして返した席も読める（空席は null）', () => {
    const x = good();
    const arr = [x.seats['0'], x.seats['1'], null, x.seats['3']];
    expect(parseShareView({ ...x, seats: arr })?.seats).toEqual({ '0': x.seats['0'], '1': x.seats['1'], '3': x.seats['3'] });
    expect(parseShareView({ ...x, seats: [...arr, x.seats['0']] })).toBeNull();
  });

  it('値でないものは断る', () => {
    expect(parseShareView(null)).toBeNull();
    expect(parseShareView('x')).toBeNull();
    expect(parseShareView([])).toBeNull();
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
  });
});
