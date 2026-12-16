import { describe, expect, it } from 'vitest';
import { makeEvent, type GameEvent, type Seat, type WinEntry } from './events';
import { DEFAULT_RULES, type Rules } from './rules';
import { abortiveDraw, canRiichi, dealerSeat, describeEvent, diffSlots, finalResult, pointDiffs, replay, roundGoshaRokunyu, roundLabel, seatWind, type GameState } from './game';
import { DEFAULT_SANMA_RULES } from './rules';
import type { HandValue } from './score';

const hf = (han: number, fu: number): HandValue => ({ kind: 'hanfu', han, fu });
const mangan: HandValue = { kind: 'limit', limit: 'mangan' };

const start = (rules: Partial<Rules> = {}, dealerSeat: Seat = 0) =>
  makeEvent({ type: 'start', rules: { ...DEFAULT_RULES, ...rules }, names: ['', '', '', ''], dealerSeat });
const riichi = (seat: Seat) => makeEvent({ type: 'riichi', seat });
const riichiCancel = (seat: Seat) => makeEvent({ type: 'riichiCancel', seat });
const ron = (loser: Seat, ...winners: WinEntry[]) => makeEvent({ type: 'win', winType: 'ron', winners, loser });
const tsumo = (seat: Seat, value: HandValue) => makeEvent({ type: 'win', winType: 'tsumo', winners: [{ seat, value }] });
const draw = (...tenpai: Seat[]) => makeEvent({ type: 'draw', tenpai });
const edit = (scores: [number, number, number, number], roundIndex: number, honba = 0, kyotaku = 0) =>
  makeEvent({ type: 'edit', scores, roundIndex, honba, kyotaku });

/** 途中流局で、親は続け、本場を増やす（最初に選ばれている動き） */
const keep = { addHonba: true, dealerPasses: false };

const run = (...events: GameEvent[]): GameState => {
  const s = replay(events);
  if (!s) throw new Error('replay failed');
  return s;
};
const total = (s: GameState) => s.scores.reduce((a, b) => a + b, 0) + s.kyotaku * 1000;

describe('基本の進行', () => {
  it('開始時は全員が持ち点で東1局', () => {
    const s = run(start({}, 2));
    expect(s.scores).toEqual([25000, 25000, 25000, 25000]);
    expect(roundLabel(s.roundIndex)).toBe('東1局');
    expect(dealerSeat(s)).toBe(2);
  });

  it('子の和了で親が移り、本場は0に戻る', () => {
    const s = run(start(), ron(0, { seat: 1, value: hf(3, 40) }));
    expect(s.scores).toEqual([19800, 30200, 25000, 25000]);
    expect(roundLabel(s.roundIndex)).toBe('東2局');
    expect(dealerSeat(s)).toBe(1);
    expect(s.honba).toBe(0);
  });

  it('親の和了で連荘し、本場が増える', () => {
    const s = run(start(), tsumo(0, hf(2, 30)));
    expect(s.scores).toEqual([28000, 24000, 24000, 24000]);
    expect(roundLabel(s.roundIndex)).toBe('東1局');
    expect(s.honba).toBe(1);
  });

  it('子3翻40符ロン2本場 → 5800点', () => {
    const s = run(start(), tsumo(0, hf(1, 30)), tsumo(0, hf(1, 30)), ron(2, { seat: 1, value: hf(3, 40) }));
    expect(s.scores[1] - 23900).toBe(5800);
  });

  it('ツモの本場は3人で等分（1500点場なら各500点）', () => {
    const s = run(start({ honbaRon: 1500, honbaTsumoEach: 500 }), draw(0), ron(2, { seat: 3, value: hf(1, 30) }));
    // 流局で親(0)が+3000、各-1000。次の東1局1本場で子(3)が子(2)から1000+1500
    expect(s.scores).toEqual([28000, 24000, 21500, 26500]);
  });

  it('子ツモ満貫は2000/4000、1本場なら2100/4100', () => {
    const s = run(start(), draw(0, 1, 2, 3), tsumo(1, mangan));
    expect(s.scores).toEqual([20900, 33300, 22900, 22900]);
  });
});

describe('リーチと供託', () => {
  it('リーチで1000点を供託し、和了者が受け取る', () => {
    const s = run(start(), riichi(1), riichi(2), ron(3, { seat: 1, value: hf(1, 30) }));
    expect(s.scores).toEqual([25000, 27000, 24000, 24000]);
    expect(s.kyotaku).toBe(0);
    expect(s.riichi).toEqual([false, false, false, false]);
  });

  it('流局では供託を持ち越す', () => {
    const s = run(start(), riichi(1), draw(1));
    expect(s.kyotaku).toBe(1);
    expect(s.scores[1]).toBe(25000 - 1000 + 3000);
  });

  it('二重リーチ・1000点未満のリーチは受け付けない', () => {
    const s = run(start(), riichi(1), riichi(1));
    expect(s.kyotaku).toBe(1);
    const low = run(start(), edit([25000, 500, 49500, 25000], 0));
    expect(canRiichi(low, 1)).toBe(false);
    const lowNoTobi = run(start({ tobi: false }), edit([25000, 500, 49500, 25000], 0));
    expect(canRiichi(lowNoTobi, 1)).toBe(true);
  });
});

describe('正面向きの画面で点数差を出す方向', () => {
  it('相手の席の方向に出し、自分の席の外側には出さない', () => {
    expect(diffSlots(0)).toEqual({ kami: 'left', toimen: 'up', shimo: 'right', outer: 'down' });
    expect(diffSlots(1)).toEqual({ kami: 'down', toimen: 'left', shimo: 'up', outer: 'right' });
    expect(diffSlots(2)).toEqual({ kami: 'right', toimen: 'down', shimo: 'left', outer: 'up' });
    expect(diffSlots(3)).toEqual({ kami: 'up', toimen: 'right', shimo: 'down', outer: 'left' });
  });
});

describe('リーチ取消', () => {
  it('リーチを取り消すと、点数・供託・リーチの印が元に戻る', () => {
    const s = run(start(), riichi(1), riichi(2), riichiCancel(1));
    expect(s.scores).toEqual([25000, 25000, 24000, 25000]);
    expect(s.kyotaku).toBe(1);
    expect(s.riichi).toEqual([false, false, true, false]);
    expect(s.lastDeltas).toEqual([0, 1000, 0, 0]);
  });

  it('リーチ中でない席の取消は何もしない', () => {
    const s = run(start(), riichi(2), riichiCancel(1));
    expect(s.scores).toEqual([25000, 25000, 24000, 25000]);
    expect(s.kyotaku).toBe(1);
    expect(run(start(), riichi(1), riichiCancel(1), riichiCancel(1)).scores[1]).toBe(25000);
  });

  it('取り消した後にもう一度リーチでき、取消を消すとリーチ中に戻る', () => {
    const again = run(start(), riichi(1), riichiCancel(1), riichi(1));
    expect(again.riichi[1]).toBe(true);
    expect(again.kyotaku).toBe(1);
    const undone = run(start(), riichi(1));
    expect(undone.riichi[1]).toBe(true);
    expect(undone.scores[1]).toBe(24000);
  });

  it('取り消した人は、和了のときの供託に入らない', () => {
    const s = run(start(), riichi(1), riichi(2), riichiCancel(1), ron(3, { seat: 2, value: hf(1, 30) }));
    expect(total(s)).toBe(100000);
    expect(s.kyotaku).toBe(0);
  });
});

describe('流局', () => {
  it('1人テンパイは3000点、2人テンパイは1500点ずつ', () => {
    expect(run(start(), draw(1)).scores).toEqual([24000, 28000, 24000, 24000]);
    expect(run(start(), draw(1, 2)).scores).toEqual([23500, 26500, 26500, 23500]);
    expect(run(start(), draw(0, 1, 2)).scores).toEqual([26000, 26000, 26000, 22000]);
    expect(run(start(), draw(0, 1, 2, 3)).scores).toEqual([25000, 25000, 25000, 25000]);
  });

  it('親テンパイで連荘、親ノーテンで親が流れる。どちらも本場+1', () => {
    const a = run(start(), draw(0));
    expect([a.roundIndex, a.honba]).toEqual([0, 1]);
    const b = run(start(), draw(1));
    expect([b.roundIndex, b.honba]).toEqual([1, 1]);
  });
});

describe('ダブロン・トリロン', () => {
  it('本場と供託は頭ハネ順で先の人だけが受け取る', () => {
    // 放銃者2の下家は3、その次が0（親）
    const s = run(start(), draw(0, 1, 2, 3), riichi(0), ron(2, { seat: 0, value: hf(1, 30) }, { seat: 3, value: hf(1, 30) }));
    // 1本場。頭ハネは3（子）：1000+300+供託1000。親0は1500
    expect(s.scores[3]).toBe(25000 + 1000 + 300 + 1000);
    expect(s.scores[0]).toBe(25000 - 1000 + 1500);
    expect(s.scores[2]).toBe(25000 - 1000 - 300 - 1500);
    expect(s.kyotaku).toBe(0);
  });

  it('親が含まれれば連荘で本場+1', () => {
    const s = run(start(), ron(2, { seat: 0, value: hf(1, 30) }, { seat: 3, value: hf(1, 30) }));
    expect([s.roundIndex, s.honba]).toEqual([0, 1]);
  });

  it('親が含まれなければ（放銃者が親でも）親が流れて本場0', () => {
    const s = run(start(), ron(0, { seat: 1, value: hf(1, 30) }, { seat: 2, value: hf(1, 30) }));
    expect([s.roundIndex, s.honba]).toEqual([1, 0]);
  });

  it('トリロンは和了として精算する', () => {
    const s = run(start(), ron(0, { seat: 1, value: hf(1, 30) }, { seat: 2, value: hf(1, 30) }, { seat: 3, value: hf(1, 30) }));
    expect(s.scores).toEqual([22000, 26000, 26000, 26000]);
  });
});

describe('終局判定', () => {
  it('飛びは精算後に判定し、0点ちょうどは続行', () => {
    const zero = run(start(), edit([8000, 25000, 25000, 42000], 0), ron(0, { seat: 1, value: mangan }));
    expect(zero.scores[0]).toBe(0);
    expect(zero.ended).toBe(false);
    const minus = run(start(), edit([7900, 25100, 25000, 42000], 0), ron(0, { seat: 1, value: mangan }));
    expect(minus.ended).toBe(true);
    expect(minus.endReason).toBe('tobi');
  });

  it('飛びなしなら0点未満でも続行', () => {
    const s = run(start({ tobi: false }), edit([7900, 25100, 25000, 42000], 0), ron(0, { seat: 1, value: mangan }));
    expect(s.ended).toBe(false);
  });

  it('南4局で子が和了すれば終局（全員30000点未満でなければ）', () => {
    const s = run(start(), edit([40000, 20000, 20000, 20000], 7), ron(2, { seat: 1, value: hf(1, 30) }));
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('finished');
  });

  it('南4局で親が単独トップで和了すれば和了止め', () => {
    // 起家0のとき南4局の親は3
    const s = run(start(), edit([20000, 20000, 20000, 40000], 7), ron(0, { seat: 3, value: hf(1, 30) }));
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('agariYame');
  });

  it('南4局で親が同点トップなら続行', () => {
    const s = run(start(), edit([30500, 20000, 20000, 29000], 7), ron(1, { seat: 3, value: hf(1, 30) }));
    // 親3: 29000+1500 = 30500 で、0と同点
    expect(s.scores[3]).toBe(30500);
    expect(s.ended).toBe(false);
  });

  it('南4局の流局は親テンパイなら続行（テンパイ止めなし）', () => {
    const s = run(start(), edit([20000, 20000, 20000, 40000], 7), draw(3));
    expect(s.ended).toBe(false);
  });

  it('全員30000点未満なら西入し、誰かが30000点以上になった局の終わりで終了', () => {
    const s = run(start(), edit([25000, 25000, 25000, 25000], 7), draw(0));
    expect(s.ended).toBe(false);
    expect(roundLabel(s.roundIndex)).toBe('西1局');
    const t = run(start(), edit([25000, 25000, 25000, 25000], 8), ron(1, { seat: 0, value: hf(4, 30) }));
    expect(t.scores[0]).toBeGreaterThanOrEqual(30000);
    expect(t.ended).toBe(true);
  });

  it('西入なしなら南4局で終了', () => {
    const s = run(start({ extension: false }), edit([25000, 25000, 25000, 25000], 7), draw(0));
    expect(s.ended).toBe(true);
  });

  it('延長場の4局目は連荘しても終了', () => {
    const s = run(start(), edit([25000, 25000, 25000, 25000], 11), draw(0, 1, 2, 3));
    expect(s.ended).toBe(true);
  });

  it('東風戦の延長は南入', () => {
    const s = run(start({ length: 'tonpu' }), edit([25000, 25000, 25000, 25000], 3), draw());
    expect(s.ended).toBe(false);
    expect(roundLabel(s.roundIndex)).toBe('南1局');
    const t = run(start({ length: 'tonpu' }), edit([35000, 15000, 25000, 25000], 3), draw());
    expect(t.ended).toBe(true);
  });

  it('終局後の和了・流局は受け付けない', () => {
    const s = run(start({ extension: false }), edit([25000, 25000, 25000, 25000], 7), draw(), draw(0));
    expect(s.scores).toEqual([25000, 25000, 25000, 25000]);
  });

  it('手動修正で飛びを直すと対局が続く', () => {
    const ended = run(start(), edit([7900, 25100, 25000, 42000], 0), ron(0, { seat: 1, value: mangan }));
    const fixed = run(
      start(), edit([7900, 25100, 25000, 42000], 0), ron(0, { seat: 1, value: mangan }),
      edit([100, 33100, 25000, 41800], ended.roundIndex, ended.honba, 0),
    );
    expect(fixed.ended).toBe(false);
  });
});

describe('手動修正と終局・立直', () => {
  // 南4局（親は3）で親が単独トップのロン → 和了止め
  const agariYame = () => [start(), edit([20000, 20000, 20000, 40000], 7), ron(0, { seat: 3, value: hf(1, 30) })];

  it('和了止めの後に点数だけを直しても、終局のまま', () => {
    const ended = run(...agariYame());
    expect(ended.endReason).toBe('agariYame');
    const fixed = run(...agariYame(), edit([18400, 20000, 20000, 41600], ended.roundIndex, ended.honba, ended.kyotaku));
    expect(fixed.ended).toBe(true);
    expect(fixed.endReason).toBe('agariYame');
  });

  it('和了止めの後に局を戻す修正をすると、対局が続く', () => {
    const ended = run(...agariYame());
    const back = run(...agariYame(), edit([18500, 20000, 20000, 41500], 6, 0, 0));
    expect(ended.ended).toBe(true);
    expect(back.ended).toBe(false);
  });

  it('延長場の最後の局で終局した後に、点数だけを直しても終局のまま', () => {
    const base = [start(), edit([25000, 25000, 25000, 25000], 11), draw(0, 1, 2, 3)];
    const ended = run(...base);
    const fixed = run(...base, edit([25100, 24900, 25000, 25000], ended.roundIndex, ended.honba, ended.kyotaku));
    expect(fixed.ended).toBe(true);
  });

  it('途中流局は、点数・供託・局はそのまま、本場だけ1つ増え、立直の印が消える', () => {
    const before = run(start(), riichi(1), riichi(3));
    const ev = makeEvent(abortiveDraw(before, keep));
    const after = run(start(), riichi(1), riichi(3), ev as GameEvent);
    expect(after.scores).toEqual(before.scores);
    expect(after.kyotaku).toBe(2);
    expect(after.roundIndex).toBe(before.roundIndex);
    expect(after.honba).toBe(1);
    expect(after.riichi).toEqual([false, false, false, false]);
    expect(after.ended).toBe(false);
    expect(describeEvent(before, ev as GameEvent)).toBe('途中流局（1本場へ）');
  });

  it('本場を増やさない途中流局は、点数・供託・局・本場がそのままで、立直の印が消える', () => {
    const before = run(start(), riichi(1), riichi(3));
    const ev = makeEvent(abortiveDraw(before, { addHonba: false, dealerPasses: false })) as GameEvent;
    const after = run(start(), riichi(1), riichi(3), ev);
    expect(after.scores).toEqual(before.scores);
    expect(after.kyotaku).toBe(2);
    expect(after.roundIndex).toBe(before.roundIndex);
    expect(after.honba).toBe(0);
    expect(after.riichi).toEqual([false, false, false, false]);
    expect(after.ended).toBe(false);
    expect(describeEvent(before, ev)).toBe('途中流局（0本場のまま）');
    expect(run(start(), riichi(1), riichi(3), ev, riichi(1)).kyotaku).toBe(3);
  });

  it('本場を増やさない途中流局も、オーラスで終局しない', () => {
    const last = edit([40000, 20000, 20000, 20000], 7, 2);
    const after = run(start(), last, makeEvent(abortiveDraw(run(start(), last), { addHonba: false, dealerPasses: false })) as GameEvent);
    expect(after.ended).toBe(false);
    expect(after.honba).toBe(2);
  });

  it.each([
    [true, 2, '途中流局（親流れ・2本場へ）'],
    [false, 1, '途中流局（親流れ・1本場のまま）'],
  ])('親が流れる途中流局（本場を増やす：%s）は、次の局に進み、点数・供託はそのまま', (addHonba, honba, text) => {
    const first = [start({}, 3), edit([25000, 25000, 25000, 25000], 0, 1), riichi(1)];
    const before = run(...first);
    const ev = makeEvent(abortiveDraw(before, { addHonba, dealerPasses: true })) as GameEvent;
    const after = run(...first, ev);
    expect(dealerSeat(before)).toBe(3);
    expect(dealerSeat(after)).toBe(0);
    expect(after).toMatchObject({ roundIndex: 1, honba, kyotaku: 1, scores: before.scores, ended: false });
    expect(after.riichi).toEqual([false, false, false, false]);
    expect(describeEvent(before, ev)).toBe(text);
  });

  it('三麻の親が流れる途中流局は、空席を飛ばして親が移る', () => {
    const s0 = makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['', '', '', ''], dealerSeat: 2, emptySeat: 3 });
    const after = run(s0, makeEvent(abortiveDraw(run(s0), { addHonba: true, dealerPasses: true })) as GameEvent);
    expect(dealerSeat(after)).toBe(0);
  });

  it.each([
    ['延長戦なしのオーラスは終局', { extension: false }, 7, [25000, 25000, 25000, 25000], true],
    ['延長戦ありで、基準点に届いた人がいれば終局', { extension: true }, 7, [40000, 20000, 20000, 20000], true],
    ['延長戦ありで、誰も届いていなければ延長戦へ', { extension: true }, 7, [25000, 25000, 25000, 25000], false],
    ['延長戦の最後の局は終局', { extension: true }, 11, [25000, 25000, 25000, 25000], true],
  ] as [string, Partial<Rules>, number, [number, number, number, number], boolean][])(
    '親が流れる途中流局：%s',
    (_, rules, round, scores, ended) => {
      const first = [start(rules), edit(scores, round)];
      const before = run(...first);
      expect(before.ended).toBe(false);
      const after = run(...first, makeEvent(abortiveDraw(before, { addHonba: true, dealerPasses: true })) as GameEvent);
      expect(after.ended).toBe(ended);
      // ふつうの流局で親が流れたとき（全員ノーテン）と同じ判定になる
      expect(run(...first, makeEvent({ type: 'draw', tenpai: [] })).ended).toBe(ended);
    },
  );

  it('前の版の、印のない途中流局の記録も「途中流局」と出す', () => {
    expect(describeEvent(run(start()), edit([25000, 25000, 25000, 25000], 0, 1))).toBe('途中流局（1本場へ）');
  });

  it('和了の説明は、1人なら「名前 ツモ」と内容の2行、ダブロンは放銃者のあとに1人1行', () => {
    const before = run(start());
    expect(describeEvent(before, tsumo(0, hf(1, 80)))).toMatch(/^\S+ ツモ\n1翻80符 1300オール$/);
    expect(describeEvent(before, ron(0, { seat: 1, value: mangan }))).toMatch(/^\S+ ロン\n満貫 8000（\S+から）$/);
    expect(describeEvent(before, ron(0, { seat: 1, value: mangan }, { seat: 2, value: mangan }))).toMatch(
      /^\S+から ダブロン\n\S+ 満貫 8000\n\S+ 満貫 8000$/,
    );
  });

  it('途中流局は、オーラスでも終局しない', () => {
    const before = run(start(), edit([40000, 20000, 20000, 20000], 7));
    const after = run(start(), edit([40000, 20000, 20000, 20000], 7), makeEvent(abortiveDraw(before, keep)) as GameEvent);
    expect(after.ended).toBe(false);
    expect(after.honba).toBe(before.honba + 1);
  });

  it('点数・局・供託も変えた修正や、本場を2つ以上増やした修正は「手動修正」と出す', () => {
    const before = run(start());
    expect(describeEvent(before, edit([25000, 25000, 25000, 25000], 0, 2))).toBe('手動修正');
    expect(describeEvent(before, edit([25000, 25000, 25000, 25000], 1, 1))).toBe('手動修正');
    expect(describeEvent(before, edit([25000, 25000, 25000, 25000], 0, 1, 1))).toBe('手動修正');
    expect(describeEvent(before, edit([26000, 24000, 25000, 25000], 0, 1))).toBe('手動修正');
  });

  it('本場を1つ増やす修正（途中流局）で、立直の印が消え、もう一度立直できる', () => {
    const s = run(start(), riichi(0), edit([24000, 25000, 25000, 25000], 0, 1, 1));
    expect(s.riichi).toEqual([false, false, false, false]);
    expect(canRiichi(s, 0)).toBe(true);
    const again = run(start(), riichi(0), edit([24000, 25000, 25000, 25000], 0, 1, 1), riichi(0));
    expect(again.kyotaku).toBe(2);
  });

  it('点数だけの修正では、立直の印は残る', () => {
    const s = run(start(), riichi(0), edit([24000, 25100, 24900, 25000], 0, 0, 1));
    expect(s.riichi[0]).toBe(true);
  });
});

describe('親の聴牌やめ', () => {
  const stopDraw = (...tenpai: Seat[]) => makeEvent({ type: 'draw', tenpai, stop: true });

  it('オーラスで親が聴牌、聴牌やめなら罰符と本場を精算して終局（延長戦あり）', () => {
    const s = run(start(), edit([20000, 20000, 20000, 40000], 7), stopDraw(3));
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('tenpaiYame');
    expect(s.scores).toEqual([19000, 19000, 19000, 43000]);
    expect(s.honba).toBe(1);
  });

  it('延長戦なしでも聴牌やめで終局する', () => {
    const s = run(start({ extension: false }), edit([20000, 20000, 20000, 40000], 7), stopDraw(3, 1));
    expect(s.ended).toBe(true);
    expect(s.endReason).toBe('tenpaiYame');
  });

  it('聴牌やめを選ばなければ、今までどおり連荘する', () => {
    const s = run(start(), edit([20000, 20000, 20000, 40000], 7), draw(3));
    expect(s.ended).toBe(false);
  });

  it('オーラス前や、親がノーテンのときは聴牌やめを無視する', () => {
    const early = run(start(), edit([20000, 20000, 20000, 40000], 6), stopDraw(2));
    expect(early.ended).toBe(false);
    const noten = run(start({ extension: false }), edit([25000, 25000, 25000, 25000], 7), stopDraw(1));
    // 親（3）がノーテンなので親が流れて、延長戦なしなら普通に終局する
    expect(noten.endReason).toBe('finished');
  });
});

describe('最終結果', () => {
  it('残った供託は同点処理後の1位に加える。同点は起家に近い人が上', () => {
    const s = run(start({ extension: false }, 1), edit([30000, 30000, 20000, 19000], 7, 0, 1), draw());
    expect(s.ended).toBe(true);
    const r = finalResult(s);
    // 起家は席1。席1と席0が同点 → 起家の席1が上
    expect(r.order[0]).toBe(1);
    expect(r.scores[1]).toBe(31000);
    expect(r.kyotakuToTop).toBe(1);
  });
});

describe('不変条件', () => {
  it('どんな出来事の後も、点数と供託の合計は一定（手動修正を除く）', () => {
    const events: GameEvent[] = [start()];
    const seq: GameEvent[] = [
      riichi(0), ron(1, { seat: 0, value: hf(3, 30) }), riichi(2), draw(2), tsumo(3, hf(2, 20)),
      riichi(1), riichi(3), ron(2, { seat: 1, value: hf(1, 40) }, { seat: 3, value: mangan }),
      draw(), draw(0, 1), tsumo(0, { kind: 'limit', limit: 'haneman' }),
    ];
    for (const e of seq) {
      events.push(e);
      expect(total(run(...events))).toBe(100000);
    }
  });

  it('最後のイベントを取り除くと1つ前の状態に戻る', () => {
    const events: GameEvent[] = [start(), riichi(0), ron(1, { seat: 0, value: hf(3, 30) }), draw(2)];
    for (let i = 1; i < events.length; i++) {
      const before = run(...events.slice(0, i));
      const after = run(...events.slice(0, i + 1));
      expect(run(...events.slice(0, i + 1).slice(0, -1))).toEqual(before);
      expect(after).not.toEqual(before);
    }
  });
});

describe('ウマ・オカ（五捨六入）', () => {
  it('五捨六入は500点以下を切り捨て、600点以上を切り上げる（マイナスも同じ）', () => {
    expect(roundGoshaRokunyu(12500)).toBe(12);
    expect(roundGoshaRokunyu(12600)).toBe(13);
    expect(roundGoshaRokunyu(-12500)).toBe(-12);
    expect(roundGoshaRokunyu(-12600)).toBe(-13);
    expect(roundGoshaRokunyu(-400)).toBe(0);
  });

  it('25000点持ち30000点返し・ウマ10-20', () => {
    const s = run(start({ extension: false }), edit([45200, 30600, 17500, 6700], 7), draw());
    const r = finalResult(s);
    // 2位 +0.6→+1、3位 −12.5→−12、4位 −23.3→−23、1位は合計0になるよう +34（オカ20込み）
    expect(r.points[1]).toBe(1 + 10);
    expect(r.points[2]).toBe(-12 - 10);
    expect(r.points[3]).toBe(-23 - 20);
    expect(r.points[0]).toBe(34 + 20);
    expect(r.points.reduce((a, b) => a + b, 0)).toBe(0);
    expect(r.oka[0]).toBe(20);
  });

  it('全員同点なら起家から順に順位がつく', () => {
    const s = run(start({ extension: false }, 2), edit([25000, 25000, 25000, 25000], 7), draw());
    const r = finalResult(s);
    expect(r.order).toEqual([2, 3, 0, 1]);
    expect(r.points[2]).toBe(15 + 20);
    expect(r.points[1]).toBe(-5 - 20);
  });
});

describe('三麻', () => {
  const sanma = (rules: Partial<Rules> = {}, dealer: Seat = 0, empty: Seat = 3) =>
    makeEvent({
      type: 'start',
      // ここのテストは100点棒あり・ツモ損ありの計算を確かめる（100点棒なしは別のテスト）
      rules: { ...DEFAULT_SANMA_RULES, noHundred: false, sanmaTsumo: 'loss', ...rules },
      names: ['', '', '', ''],
      dealerSeat: dealer,
      emptySeat: empty,
    });

  it('空席を除いた3人で始まり、各場は3局', () => {
    const s = run(sanma({}, 2, 0));
    expect(s.seats).toEqual([1, 2, 3]);
    expect(s.scores).toEqual([0, 35000, 35000, 35000]);
    expect(seatWind(s, 2)).toBe('東');
    expect(seatWind(s, 3)).toBe('南');
    expect(seatWind(s, 1)).toBe('西');
    expect(roundLabel(3, 3)).toBe('南1局');
  });

  it('親が流れると、空席を飛ばして次の人が親になる', () => {
    const s = run(sanma({}, 2, 3), draw());
    expect(dealerSeat(s)).toBe(0);
  });

  it('ツモ損あり：子の満貫ツモは 2000/4000 の計6000', () => {
    const s = run(sanma(), tsumo(1, mangan));
    expect(s.scores).toEqual([31000, 41000, 33000, 0]);
  });

  it('ツモ損なし（折半）：子の満貫ツモは 3000/5000、親の満貫ツモは 6000オール', () => {
    const a = run(sanma({ sanmaTsumo: 'split' }), tsumo(1, mangan));
    expect(a.scores).toEqual([30000, 43000, 32000, 0]);
    const b = run(sanma({ sanmaTsumo: 'split' }), tsumo(0, mangan));
    expect(b.scores).toEqual([47000, 29000, 29000, 0]);
  });

  it('本場1000点：ロンは1000点、ツモは支払う人がそれぞれ1000点', () => {
    const s = run(sanma(), draw(0), ron(1, { seat: 2, value: hf(1, 30) }));
    // 流局で親(0)が+2000、1と2が−1000ずつ。東1局1本場で2が1から1000+1000
    expect(s.scores).toEqual([37000, 32000, 36000, 0]);
    const t = run(sanma(), draw(0), tsumo(2, hf(1, 30)));
    // 子ツモ 300/500 に各1000点
    expect(t.scores).toEqual([37000 - 1500, 34000 - 1300, 34000 + 2800, 0]);
  });

  it('ノーテン罰符は合計2000点', () => {
    expect(run(sanma(), draw(1)).scores).toEqual([34000, 37000, 34000, 0]);
    expect(run(sanma(), draw(1, 2)).scores).toEqual([33000, 36000, 36000, 0]);
  });

  it('ダブロンの頭ハネは空席を飛ばす', () => {
    // 放銃者2の下家は（空席3を飛ばして）0
    const s = run(sanma(), riichi(1), ron(2, { seat: 1, value: hf(1, 30) }, { seat: 0, value: hf(1, 30) }));
    expect(s.scores[0]).toBe(35000 + 1500 + 1000);
    expect(s.scores[1]).toBe(35000 - 1000 + 1000);
  });

  it('半荘は南3局がオーラスで、全員40000点未満なら西入', () => {
    const s = run(sanma(), edit([35000, 35000, 35000, 0], 5), draw());
    expect(s.ended).toBe(false);
    expect(roundLabel(s.roundIndex, 3)).toBe('西1局');
    const t = run(sanma({ extension: false }), edit([35000, 35000, 35000, 0], 5), draw());
    expect(t.ended).toBe(true);
  });

  it('ウマ±15・オカ+15で、合計が0になる', () => {
    const s = run(sanma({ extension: false }), edit([50000, 35000, 20000, 0], 5), draw());
    const r = finalResult(s);
    expect(r.order).toEqual([0, 1, 2]);
    expect(r.points[1]).toBe(-5);
    expect(r.points[2]).toBe(-20 - 15);
    expect(r.points[0]).toBe(25 + 15);
    expect(r.points[3]).toBe(0);
  });
});

describe('他家との点数差', () => {
  // 下 33500、右 14800、上 27300、左 24400（ユーザーのイメージと同じ）
  const s = run(start(), edit([33500, 14800, 27300, 24400], 1));

  it('下の席：上家（左）・対面（上）・下家（右）との差（自分 − 相手）', () => {
    expect(pointDiffs(s, 0)).toEqual({ kami: 9100, toimen: 6200, shimo: 18700 });
  });

  it('ほかの席も、その人から見た上家・対面・下家との差になる', () => {
    expect(pointDiffs(s, 1)).toEqual({ kami: -18700, toimen: -9600, shimo: -12500 });
    expect(pointDiffs(s, 2)).toEqual({ kami: 12500, toimen: -6200, shimo: 2900 });
    expect(pointDiffs(s, 3)).toEqual({ kami: -2900, toimen: 9600, shimo: -9100 });
  });

  it('三麻では、空席の向きは null', () => {
    const sanma = run(
      makeEvent({ type: 'start', rules: DEFAULT_SANMA_RULES, names: ['', '', '', ''], dealerSeat: 0, emptySeat: 2 }),
    );
    expect(pointDiffs(sanma, 0)).toEqual({ kami: 0, toimen: null, shimo: 0 });
    expect(pointDiffs(sanma, 1)).toEqual({ kami: 0, toimen: 0, shimo: null });
  });
});
