import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent, type Seat, type WinEntry } from './events';
import { formatPoints } from './game';
import { DEFAULT_RULES, type Rules } from './rules';
import type { HandValue } from './score';
import {
  countStats,
  formatPeriod,
  formatRate,
  formatShortPeriod,
  gameNumber,
  makeGameRecord,
  newSession,
  sessionText,
  summarize,
  syncSession,
  type Session,
} from './session';

const hf = (han: number, fu: number): HandValue => ({ kind: 'hanfu', han, fu });
let clock = Date.UTC(2026, 11, 1, 10, 0);
const at = () => (clock += 60_000);

const start = (names: [string, string, string, string], rules: Partial<Rules> = {}) =>
  makeEvent({ type: 'start', rules: { ...DEFAULT_RULES, extension: false, ...rules }, names, dealerSeat: 0 }, at());
const ron = (loser: Seat, ...winners: WinEntry[]) => makeEvent({ type: 'win', winType: 'ron', winners, loser }, at());
const tsumo = (seat: Seat, value: HandValue) => makeEvent({ type: 'win', winType: 'tsumo', winners: [{ seat, value }] }, at());
const riichi = (seat: Seat) => makeEvent({ type: 'riichi', seat }, at());
const draw = (...tenpai: Seat[]) => makeEvent({ type: 'draw', tenpai }, at());
const edit = (scores: [number, number, number, number], roundIndex: number) =>
  makeEvent({ type: 'edit', scores, roundIndex, honba: 0, kyotaku: 0 }, at());

/** 南4局で流局して終わる対局 */
const finishedGame = (names: [string, string, string, string], scores: [number, number, number, number]): GameEvent[] => [
  start(names),
  ron(1, { seat: 0, value: hf(1, 30) }),
  tsumo(2, hf(1, 30)),
  edit(scores, 7),
  draw(),
];

describe('局数・和了・放銃の数え方', () => {
  it('ロン・ツモ・流局はそれぞれ1局。ロンだけ放銃を数える', () => {
    const c = countStats([start(['A', 'B', 'C', 'D']), ron(1, { seat: 0, value: hf(1, 30) }), tsumo(2, hf(1, 30)), draw()]);
    expect(c?.hands).toEqual([3, 3, 3, 3]);
    expect(c?.wins).toEqual([1, 0, 1, 0]);
    expect(c?.dealIns).toEqual([0, 1, 0, 0]);
  });

  it('ダブロンは和了2人に1回ずつ、放銃は1回', () => {
    const c = countStats([start(['A', 'B', 'C', 'D']), ron(2, { seat: 0, value: hf(1, 30) }, { seat: 3, value: hf(1, 30) })]);
    expect(c?.hands).toEqual([1, 1, 1, 1]);
    expect(c?.wins).toEqual([1, 0, 0, 1]);
    expect(c?.dealIns).toEqual([0, 0, 1, 0]);
  });

  it('手動修正は局に数えない。終局後の出来事も数えない', () => {
    const c = countStats([...finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]), draw(0)]);
    expect(c?.hands).toEqual([3, 3, 3, 3]);
  });
});

describe('1日分の記録の付け外し', () => {
  it('終局したら記録し、何度呼んでも1件', () => {
    const ev = finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]);
    const s1 = syncSession(null, [], ev, 1000);
    expect(s1?.games).toHaveLength(1);
    expect(s1?.startedAt).toBe(ev[0].at);
    const s2 = syncSession(s1, [], ev, 2000);
    expect(s2).toBe(s1);
  });

  it('取り消して終局でなくなると記録が外れる', () => {
    const ev = finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]);
    const s1 = syncSession(null, [], ev, 1000);
    const s2 = syncSession(s1, [], ev.slice(0, -1), 2000);
    expect(s2?.games).toHaveLength(0);
  });

  it('手動修正で点数が変わると記録が書き換わる', () => {
    const ev = finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]);
    const s1 = syncSession(null, [], ev, 1000);
    const ev2 = [...ev, edit([45000, 25000, 20000, 10000], 8)];
    const s2 = syncSession(s1, [], ev2, 2000);
    expect(s2?.games).toHaveLength(1);
    expect(s2?.games[0].results[0].raw).toBe(45000);
  });

  it('過去の集計にある対局を読み込んでも、二重に記録しない', () => {
    const ev = finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]);
    const past = syncSession(null, [], ev, 1000)!;
    expect(syncSession(null, [past], ev, 2000)).toBeNull();
  });

  it('第○回の数え方：終局前は記録済み＋1、取り消すと戻る', () => {
    const g1 = finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]);
    const s1 = syncSession(null, [], g1, 1000);
    expect(gameNumber(s1, g1[0].id)).toBe(1);
    const g2 = [start(['A', 'B', 'C', 'D'])];
    expect(gameNumber(s1, g2[0].id)).toBe(2);
    const g2done = [...g2, edit([25000, 25000, 25000, 25000], 7), draw()];
    const s2 = syncSession(s1, [], g2done, 2000);
    expect(gameNumber(s2, g2[0].id)).toBe(2);
    const s3 = syncSession(s2, [], g2done.slice(0, -1), 3000);
    expect(gameNumber(s3, g2[0].id)).toBe(2);
    expect(s3?.games).toHaveLength(1);
    expect(gameNumber(null, 'x')).toBe(1);
  });
});

describe('集計', () => {
  const session = (): Session => {
    let s: Session | null = null;
    // 第1回：A B C D（Eは休み）
    s = syncSession(s, [], finishedGame(['A', 'B', 'C', 'D'], [45200, 30600, 17500, 6700]), 1000);
    // 第2回：E B C D（Aは休み）
    s = syncSession(s, [], finishedGame(['E', 'B', 'C', 'D'], [25000, 25000, 25000, 25000]), 2000);
    return s!;
  };

  it('合計・出場数・平均順位、全員の合計は0', () => {
    const sum = summarize(session());
    const byName = (n: string) => sum.columns.find((p) => p.name === n)!;
    // 列は順位の一覧と同じ並び（合計の大きい順）
    expect(sum.columns.map((p) => p.name)).toEqual(sum.ranking.map((p) => p.name));
    expect(sum.columns[0].name).toBe('A');
    for (let i = 1; i < sum.columns.length; i++) expect(sum.columns[i - 1].total).toBeGreaterThanOrEqual(sum.columns[i].total);
    expect(byName('A').played).toBe(1);
    expect(byName('B').played).toBe(2);
    expect(sum.columns.reduce((a, p) => a + p.total, 0)).toBe(0);
    // 第1回 A は1位（+34+20=+54）、第2回は同点で起家（E）が1位
    expect(byName('A').total).toBe(54);
    expect(byName('B').avgRank).toBe((2 + 2) / 2);
    expect(sum.ranking[0].name).toBe('A');
  });

  it('局数・和了・放銃は出場した回だけを数える', () => {
    const sum = summarize(session());
    const a = sum.columns.find((p) => p.name === 'A')!;
    const b = sum.columns.find((p) => p.name === 'B')!;
    expect(a.hands).toBe(3);
    expect(a.wins).toBe(1);
    expect(b.hands).toBe(6);
    expect(b.dealIns).toBe(2);
    expect(formatRate(b.dealIns, b.hands)).toBe('33.3%');
    expect(formatRate(0, 0)).toBe('—');
  });

  it('★は同率の全員に付く', () => {
    const sum = summarize(session());
    // 和了率：A 1/3、C 2/6、E 1/3 が同率でいちばん高い
    expect(sum.bestWinKeys.sort()).toEqual(['n:A', 'n:C', 'n:E']);
  });

  it('同点は同じ順位（タイ）', () => {
    let s: Session | null = null;
    s = syncSession(s, [], finishedGame(['A', 'B', 'C', 'D'], [25000, 25000, 25000, 25000]), 1000);
    s = syncSession(s, [], finishedGame(['B', 'A', 'C', 'D'], [25000, 25000, 25000, 25000]), 2000);
    const sum = summarize(s!);
    const a = sum.columns.find((p) => p.name === 'A')!;
    const b = sum.columns.find((p) => p.name === 'B')!;
    expect(a.total).toBe(b.total);
    expect(a.place).toBe(b.place);
    expect(a.tie).toBe(true);
    // 合計が同じ人は、先に登場した人（A）が左
    expect(sum.columns.indexOf(a)).toBeLessThan(sum.columns.indexOf(b));
  });

  it('名前なしの席は席ごとに別の人。「名前なし（下の席）」という名前の人とも混ざらない', () => {
    const s = syncSession(null, [], finishedGame(['', '名前なし（下の席）', 'C', 'D'], [40000, 30000, 20000, 10000]), 1000)!;
    const sum = summarize(s);
    expect(sum.columns).toHaveLength(4);
    expect(new Set(sum.columns.map((p) => p.key)).size).toBe(4);
  });

  it('途中終了の対局を今の点数で記録できる', () => {
    const rec = makeGameRecord([start(['A', 'B', 'C', 'D']), ron(1, { seat: 0, value: hf(3, 40) })], 1000, true)!;
    expect(rec.partial).toBe(true);
    expect(rec.results.reduce((a, r) => a + r.points, 0)).toBe(0);
    expect(rec.results[0].wins).toBe(1);
  });
});

describe('表示', () => {
  const s = (): Session => ({ ...newSession(new Date(2026, 11, 1, 19, 2).getTime()), endedAt: new Date(2026, 11, 1, 23, 15).getTime() });

  it('日付・時刻の表示（3種類）', () => {
    expect(formatPeriod(s(), 'datetime')).toBe('12月1日（火）19:02〜23:15');
    expect(formatPeriod(s(), 'date')).toBe('12月1日（火）');
    expect(formatPeriod(s(), 'none')).toBe('');
    expect(formatShortPeriod(s(), 'datetime')).toBe('12/1 19:02〜');
    expect(formatShortPeriod(s(), 'date')).toBe('12/1');
  });

  it('日付をまたいだときは終わりの日付も出す', () => {
    const x = { ...s(), endedAt: new Date(2026, 11, 2, 1, 10).getTime() };
    expect(formatPeriod(x, 'datetime')).toBe('12月1日（火）19:02〜12月2日（水）01:10');
  });

  it('最終スコアのマイナスは▲', () => {
    expect(formatPoints(-12)).toBe('▲12');
    expect(formatPoints(5)).toBe('+5');
    expect(formatPoints(0)).toBe('±0');
  });

  it('コピーの文字', () => {
    let x: Session | null = syncSession(null, [], finishedGame(['A', 'B', 'C', 'D'], [45200, 30600, 17500, 6700]), 1000);
    x = { ...x!, startedAt: new Date(2026, 11, 1, 19, 2).getTime() };
    const text = sessionText(x, 'date');
    expect(text.split('\n')[0]).toBe('12/1 の結果（1回・1000点単位）');
    expect(text).toContain('1位 A +54（1戦）');
    expect(text).toContain('第1回 A+54 B+11 C▲22 D▲43');
    expect(text).toContain('【成績】');
    expect(text).toContain('【リーチ】');
    expect(text).toContain('A リーチ0回(0.0%) 和了— 放銃—');
    expect(sessionText(x, 'none').split('\n')[0]).toBe('結果（1回・1000点単位）');
  });
});

describe('和了止めの後の手動修正', () => {
  it('点数だけを直しても、集計から外れない', () => {
    // 南4局（親は3）で親が単独トップのロン → 和了止め
    const game = [start(['A', 'B', 'C', 'D']), edit([20000, 20000, 20000, 40000], 7), ron(0, { seat: 3, value: hf(1, 30) })];
    const s1 = syncSession(null, [], game, 1000);
    expect(s1?.games).toHaveLength(1);
    const fix = makeEvent({ type: 'edit', scores: [18400, 20000, 20000, 41600], roundIndex: 7, honba: 1, kyotaku: 0 }, at());
    const s2 = syncSession(s1, [], [...game, fix], 2000);
    expect(s2?.games).toHaveLength(1);
    expect(s2?.games[0].results.find((r) => r.name === 'D')?.raw).toBe(41600);
  });
});

describe('リーチの成績', () => {
  it('立直して和了・放銃・流局・立直なしを数える', () => {
    const c = countStats([
      start(['A', 'B', 'C', 'D']),
      riichi(0),
      riichi(1),
      ron(1, { seat: 0, value: hf(1, 30) }), // A 立直和了、B 立直放銃
      riichi(2),
      draw(2), // C 立直流局
      tsumo(3, hf(1, 30)), // 立直なし
    ]);
    expect(c?.riichis).toEqual([1, 1, 1, 0]);
    expect(c?.riichiWins).toEqual([1, 0, 0, 0]);
    expect(c?.riichiDealIns).toEqual([0, 1, 0, 0]);
  });

  it('ダブロンで2人とも立直していれば、2人とも立直和了', () => {
    const c = countStats([start(['A', 'B', 'C', 'D']), riichi(0), riichi(3), ron(2, { seat: 0, value: hf(1, 30) }, { seat: 3, value: hf(1, 30) })]);
    expect(c?.riichiWins).toEqual([1, 0, 0, 1]);
    expect(c?.riichiDealIns).toEqual([0, 0, 0, 0]);
  });

  it('前の版の記録（立直の数なし）は、リーチの成績に入れない', () => {
    const base = syncSession(null, [], finishedGame(['A', 'B', 'C', 'D'], [40000, 30000, 20000, 10000]), 1000)!;
    const old: Session = {
      ...base,
      games: base.games.map((g) => ({
        ...g,
        results: g.results.map(({ riichis: _a, riichiWins: _b, riichiDealIns: _c, ...r }) => r),
      })),
    };
    const a = summarize(old).columns.find((p) => p.name === 'A')!;
    expect(a.riichiHands).toBe(0);
    expect(formatRate(a.riichis, a.riichiHands)).toBe('—');
    const both = summarize({ ...old, games: [...old.games, ...base.games.map((g) => ({ ...g, id: 'g2' }))] });
    const a2 = both.columns.find((p) => p.name === 'A')!;
    expect(a2.riichiHands).toBe(3);
    expect(a2.hands).toBe(6);
  });
});
