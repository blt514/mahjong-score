import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent, type Seat, type WinEntry } from './events';
import {
  canRiichi,
  dealerSeat,
  describeEvent,
  finalResult,
  handSeats,
  isSittingOut,
  replay,
  roundLabel,
  sittingOutSeat,
  type GameState,
} from './game';
import { DEFAULT_FOUR_SANMA_RULES, lastRoundIndex, normalizeRules, oka, paymentRules, tableSize, validateRules, type Rules } from './rules';
import { payment, type HandValue } from './score';
import { parseShareView, shareView, toGameState } from './share';
import { isValidEventList } from '../storage/validate';
import { loadLastSetup, saveLastSetup, type KeyValueStore } from '../storage/persist';
import { countStats, makeGameRecord } from './session';

const hf = (han: number, fu: number): HandValue => ({ kind: 'hanfu', han, fu });
const mangan: HandValue = { kind: 'limit', limit: 'mangan' };

/** 休みの人もツモで払う（B）。本場は4人打ちと同じ300点（ツモは各100点） */
const B: Partial<Rules> = { northPaysTsumo: true, honbaRon: 300, honbaTsumoEach: 100 };

const start = (rules: Partial<Rules> = {}, dealer: Seat = 0) =>
  makeEvent({ type: 'start', rules: { ...DEFAULT_FOUR_SANMA_RULES, ...rules }, names: ['A', 'B', 'C', 'D'], dealerSeat: dealer });
const ron = (loser: Seat, ...winners: WinEntry[]) => makeEvent({ type: 'win', winType: 'ron', winners, loser });
const tsumo = (seat: Seat, value: HandValue) => makeEvent({ type: 'win', winType: 'tsumo', winners: [{ seat, value }] });
const draw = (...tenpai: Seat[]) => makeEvent({ type: 'draw', tenpai });
const riichi = (seat: Seat) => makeEvent({ type: 'riichi', seat });
const edit = (scores: [number, number, number, number], roundIndex: number, honba = 0, kyotaku = 0) =>
  makeEvent({ type: 'edit', scores, roundIndex, honba, kyotaku });

const run = (...events: GameEvent[]): GameState => {
  const s = replay(events);
  if (!s) throw new Error('replay failed');
  return s;
};
const total = (s: GameState) => s.scores.reduce((a, b) => a + b, 0) + s.kyotaku * 1000;

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe('4人三麻：席と局の進み方', () => {
  it('4人とも参加し、親の上家（北家）が休む', () => {
    const s = run(start({}, 0));
    expect(s.seats).toEqual([0, 1, 2, 3]);
    expect(s.scores).toEqual([35000, 35000, 35000, 35000]);
    expect(sittingOutSeat(s)).toBe(3);
    expect(handSeats(s)).toEqual([0, 1, 2]);
    expect(isSittingOut(s, 3)).toBe(true);
  });

  it('親が流れると、休みの人も1つずつ移る。東4局のあと南1局', () => {
    let events: GameEvent[] = [start({}, 0)];
    const outs: (Seat | undefined)[] = [];
    const labels: string[] = [];
    for (let i = 0; i < 5; i++) {
      const s = run(...events);
      outs.push(sittingOutSeat(s));
      labels.push(roundLabel(s.roundIndex, s.seats.length));
      // 親でない、打っている人のツモで親を流す
      const child = handSeats(s).find((x) => x !== dealerSeat(s))!;
      events = [...events, tsumo(child, hf(1, 30))];
    }
    expect(outs).toEqual([3, 0, 1, 2, 3]);
    expect(labels).toEqual(['東1局', '東2局', '東3局', '東4局', '南1局']);
  });

  it('連荘のときは、同じ人が休み続ける', () => {
    const s = run(start({}, 1), tsumo(1, hf(1, 30)));
    expect(dealerSeat(s)).toBe(1);
    expect(sittingOutSeat(s)).toBe(0);
    expect(s.honba).toBe(1);
  });

  it('半荘は南4局、東風戦は東4局で終わる', () => {
    expect(tableSize(DEFAULT_FOUR_SANMA_RULES)).toBe(4);
    expect(lastRoundIndex(DEFAULT_FOUR_SANMA_RULES)).toBe(7);
    expect(lastRoundIndex({ ...DEFAULT_FOUR_SANMA_RULES, length: 'tonpu' })).toBe(3);
    const s = run(start({ length: 'tonpu', extension: false, tobi: false }), edit([35000, 35000, 35000, 35000], 3), draw());
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('finished');
  });

  it('手動修正で局を変えると、休みの人もその局の北家に移る', () => {
    const s = run(start({}, 0), edit([35000, 35000, 35000, 35000], 2));
    expect(dealerSeat(s)).toBe(2);
    expect(sittingOutSeat(s)).toBe(1);
  });
});

describe('4人三麻 A：休みの人は払わない', () => {
  it('ロン：放銃した人だけが払い、休みの人は動かない', () => {
    const s = run(start(), ron(2, { seat: 1, value: mangan }));
    expect(s.scores).toEqual([35000, 43000, 27000, 35000]);
  });

  it('ツモ（ツモ損あり）：打っている2人だけが払う', () => {
    const s = run(start({ sanmaTsumo: 'loss', noHundred: false }), tsumo(1, mangan));
    expect(s.scores).toEqual([31000, 41000, 33000, 35000]);
  });

  it('ツモの額は、三麻（空席あり）と同じ', () => {
    for (const sanmaTsumo of ['loss', 'split'] as const) {
      for (const noHundred of [false, true]) {
        const rules = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, sanmaTsumo, noHundred });
        const four = run(start({ ...rules }, 0), tsumo(1, hf(2, 30)));
        const sanma = replay([
          makeEvent({
            type: 'start',
            rules: { ...rules, fourPlayerSanma: false, uma: [15, 0, -15] },
            names: ['A', 'B', 'C', ''],
            dealerSeat: 0,
            emptySeat: 3,
          }),
          tsumo(1, hf(2, 30)),
        ])!;
        expect(four.scores.slice(0, 3).map((x) => x - 35000)).toEqual(sanma.scores.slice(0, 3).map((x) => x - rules.startingPoints));
        expect(four.scores[3]).toBe(35000);
      }
    }
  });

  it('流局：ノーテン罰符は打つ3人で合計2000点。休みの人はテンパイに選んでも無視する', () => {
    expect(run(start(), draw(1)).scores).toEqual([34000, 37000, 34000, 35000]);
    expect(run(start(), draw(1, 3)).scores).toEqual([34000, 37000, 34000, 35000]);
    expect(run(start(), draw(0, 1)).scores).toEqual([36000, 36000, 33000, 35000]);
  });

  it('休みの人はリーチできず、和了者・放銃者にもなれない', () => {
    const s0 = run(start());
    expect(canRiichi(s0, 3)).toBe(false);
    expect(canRiichi(s0, 0)).toBe(true);
    expect(run(start(), riichi(3)).scores).toEqual(s0.scores);
    expect(run(start(), ron(3, { seat: 1, value: mangan })).scores).toEqual(s0.scores);
    expect(run(start(), tsumo(3, mangan)).scores).toEqual(s0.scores);
    expect(run(start(), ron(1, { seat: 3, value: mangan })).scores).toEqual(s0.scores);
  });
});

describe('4人三麻 B：休みの人もツモで払う', () => {
  it('ツモ：4人打ちと同じ払い方で、休みの人も子として払う', () => {
    const s = run(start(B), tsumo(1, mangan));
    expect(s.scores).toEqual([31000, 43000, 33000, 33000]);
    expect(total(s)).toBe(140000);
  });

  it('本場も4人打ちと同じで、休みの人も払う', () => {
    // 親の連荘で1本場にしてから、子がツモ
    const s = run(start(B), tsumo(0, hf(1, 30)), tsumo(1, hf(1, 30)));
    const after = run(start(B), tsumo(0, hf(1, 30)));
    expect(after.honba).toBe(1);
    // 1翻30符の子のツモ：親500・子300、本場は各100
    expect(s.scores[0] - after.scores[0]).toBe(-600);
    expect(s.scores[2] - after.scores[2]).toBe(-400);
    expect(s.scores[3] - after.scores[3]).toBe(-400);
    expect(s.scores[1] - after.scores[1]).toBe(1400);
  });

  it('ロン・流局では休みの人は動かない', () => {
    expect(run(start(B), ron(2, { seat: 1, value: mangan })).scores[3]).toBe(35000);
    expect(run(start(B), draw(1)).scores).toEqual([34000, 37000, 34000, 35000]);
  });

  it('休みの人が0点を下回ると飛びで終わる', () => {
    const s = run(start({ ...B, tobi: true }), edit([45000, 45000, 49000, 1000], 0), tsumo(1, mangan));
    expect(s.scores[3]).toBe(-1000);
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('tobi');
  });

  it('入力の説明と画面の額も、4人打ちの払い方で出す', () => {
    const rules = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, ...B });
    expect(paymentRules(rules).players).toBe(4);
    expect(payment(mangan, 'tsumo', false, paymentRules(rules))).toEqual(payment(mangan, 'tsumo', false, { ...rules, players: 4 }));
    const before = run(start(B));
    expect(describeEvent(before, tsumo(1, mangan))).toContain('2000/4000');
  });

  it('本場が4人打ちの選び方にないときは、読み込むときに300点（ツモは各100点）に直す', () => {
    const r = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, northPaysTsumo: true, honbaRon: 1000, honbaTsumoEach: 1000 });
    expect([r.honbaRon, r.honbaTsumoEach]).toEqual([300, 100]);
    const kept = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, northPaysTsumo: true, honbaRon: 1500, honbaTsumoEach: 500 });
    expect([kept.honbaRon, kept.honbaTsumoEach]).toEqual([1500, 500]);
    // 休みの人が払わないときは、三麻の本場のまま
    const a = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, noHundred: false, honbaRon: 1000, honbaTsumoEach: 1000 });
    expect([a.honbaRon, a.honbaTsumoEach]).toEqual([1000, 1000]);
  });

  it('100点棒なし・ツモ損なしは一緒に使えない（読み込むときに直す）', () => {
    const r = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, ...B, noHundred: true, sanmaTsumo: 'split' });
    expect(r.noHundred).toBe(false);
    expect(r.sanmaTsumo).toBe('loss');
    expect(r.northPaysTsumo).toBe(true);
  });
});

describe('4人三麻：順位・ウマ・オカ', () => {
  it('ウマとオカは4人分', () => {
    expect(DEFAULT_FOUR_SANMA_RULES.uma).toEqual([30, 10, -10, -30]);
    expect(oka(DEFAULT_FOUR_SANMA_RULES)).toBe(20);
    const s = run(start({ tobi: false }), edit([50000, 40000, 30000, 20000], 7), draw());
    expect(s.ended).toBe(true);
    const fr = finalResult(s);
    expect(fr.order).toEqual([0, 1, 2, 3]);
    expect(fr.uma).toEqual([30, 10, -10, -30]);
    expect(fr.oka[0]).toBe(20);
    expect(fr.points.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('読み込み時の補正のあともウマは4人分', () => {
    const r = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, uma: [20, 10, -10, -20] });
    expect(r.uma).toEqual([20, 10, -10, -20]);
    expect(validateRules(r)).toEqual([]);
    // 3人分のウマは4人三麻では使えない
    expect(normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, uma: [15, 0, -15] }).uma).toEqual([30, 10, -10, -30]);
  });

  it('4人三麻でないときは、2つの項目は偽になる', () => {
    expect(normalizeRules({ players: 4, fourPlayerSanma: true, northPaysTsumo: true })).toMatchObject({ fourPlayerSanma: false, northPaysTsumo: false });
    expect(normalizeRules({ players: 3, northPaysTsumo: true })).toMatchObject({ fourPlayerSanma: false, northPaysTsumo: false });
  });
});

describe('4人三麻：保存・観戦・成績', () => {
  it('空席のない4人三麻の対局を、保存データとして読める', () => {
    const events = [start(), ron(2, { seat: 1, value: mangan }), draw(0)];
    expect(isValidEventList(JSON.parse(JSON.stringify(events)))).toBe(true);
  });

  it('前回の設定を保存して読み直せる', () => {
    const store = new MemoryStore();
    const rules = normalizeRules({ ...DEFAULT_FOUR_SANMA_RULES, ...B });
    saveLastSetup({ names: ['A', 'B', 'C', 'D'], dealerSeat: 2, rules, restRule: 'kitacha', waiting: [] }, store);
    const back = loadLastSetup(store);
    expect(back).not.toBeNull();
    expect(back!.rules.fourPlayerSanma).toBe(true);
    expect(back!.rules.northPaysTsumo).toBe(true);
    expect(back!.emptySeat).toBeUndefined();
    expect(back!.dealerSeat).toBe(2);
  });

  it('観戦モードには4人の卓として送り、読める', () => {
    const s = run(start(), ron(2, { seat: 1, value: mangan }));
    const view = shareView(s, '', 2, 1);
    expect(view.players).toBe(4);
    expect(Object.keys(view.seats)).toHaveLength(4);
    const parsed = parseShareView(JSON.parse(JSON.stringify(view)));
    expect(parsed).not.toBeNull();
    const g = toGameState(parsed as Exclude<typeof parsed, null | 'version'>);
    expect(g.seats).toEqual([0, 1, 2, 3]);
    expect(roundLabel(g.roundIndex, g.seats.length)).toBe('東2局');
  });

  it('成績の局数は、その局で打った人だけ数える（休んだ局は数えない）', () => {
    // 東1局は席3が休み、子のツモで東2局（席0が休み）、流局
    const c = countStats([start(), tsumo(1, hf(1, 30)), draw()]);
    expect(c?.hands).toEqual([1, 2, 2, 1]);
    const rec = makeGameRecord([start({ tobi: false }), tsumo(1, hf(1, 30)), edit([50000, 40000, 30000, 20000], 7), draw()], 1);
    // 南4局（席3が親、席2が休み）の流局：東1局は席0・1・2、南4局は席3・0・1
    expect(rec?.results.map((r) => r.hands)).toEqual([2, 2, 1, 1]);
  });

  it('成績の記録に4人三麻の印が付き、4人分の順位が入る', () => {
    const events = [start({ tobi: false }), edit([50000, 40000, 30000, 20000], 7), draw()];
    const rec = makeGameRecord(events, 1);
    expect(rec?.fourPlayerSanma).toBe(true);
    expect(rec?.results.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });
});
