import { describe, expect, it } from 'vitest';
import {
  activeSeats,
  advanceSeats,
  computeWaiting,
  nextDealer,
  nextSeating,
  normalizeName,
  randomDealer,
  removeFrom,
  renameIn,
  shuffleSeats,
  turnTable,
  type Names,
} from './rotation';

const names: Names = ['A', 'B', 'C', 'D'];

describe('名前の比べ方', () => {
  it('前後の空白と全角・半角の違いをそろえる', () => {
    expect(normalizeName(' Ａｂｃ１ ')).toBe('Abc1');
  });
});

describe('休んでいる人の並び', () => {
  it('前から休んでいた人が先、新しく休んだ人は一覧の順で後ろ', () => {
    expect(computeWaiting(['A', 'B', 'C', 'D', 'E', 'F'], ['A', 'B', 'C', 'F'], ['E'])).toEqual(['E', 'D']);
  });
  it('一覧にいない人や、席にいる人は入れない', () => {
    expect(computeWaiting(['A', 'B', 'C', 'D', 'E'], ['A', 'B', 'C', 'D'], ['Z', 'A'])).toEqual(['E']);
  });
});

describe('次の半荘の席', () => {
  it('北家抜け：起家の上家が休み、休んでいた人がその席に入る', () => {
    // 起家は席1。上家は席0
    const r = nextSeating({ names, dealerSeat: 1, players: 4, rule: 'kitacha', waiting: ['E'] });
    expect(r.rotated).toBe(true);
    expect(r.leaving).toBe('A');
    expect(r.entering).toBe('E');
    expect(r.names).toEqual(['E', 'B', 'C', 'D']);
    expect(r.waiting).toEqual(['A']);
  });

  it('ラス抜け：最下位が休む', () => {
    const r = nextSeating({ names, dealerSeat: 0, players: 4, rule: 'last', waiting: ['E'], finalOrder: [2, 0, 3, 1] });
    expect(r.leaving).toBe('B');
    expect(r.names).toEqual(['A', 'E', 'C', 'D']);
  });

  it('6人なら、いちばん長く休んでいる人が入り、休んだ人は最後に並ぶ', () => {
    const r = nextSeating({ names, dealerSeat: 0, players: 4, rule: 'kitacha', waiting: ['E', 'F'] });
    expect(r.entering).toBe('E');
    expect(r.leaving).toBe('D');
    expect(r.waiting).toEqual(['F', 'D']);
  });

  it('三麻の北家抜けは起家の上家（西家）が休み、空席は使わない', () => {
    // 空席2、参加は 0,1,3。起家0の上家は3
    const r = nextSeating({ names: ['A', 'B', '', 'D'], dealerSeat: 0, players: 3, emptySeat: 2, rule: 'kitacha', waiting: ['E'] });
    expect(r.leaving).toBe('D');
    expect(r.names).toEqual(['A', 'B', '', 'E']);
  });

  it('休んでいる人がいない・名前なしの席がある・自動で決めないときは入れ替えない', () => {
    expect(nextSeating({ names, dealerSeat: 0, players: 4, rule: 'kitacha', waiting: [] }).reason).toBe('noWaiting');
    expect(nextSeating({ names: ['A', '', 'C', 'D'], dealerSeat: 0, players: 4, rule: 'kitacha', waiting: ['E'] }).reason).toBe('unnamedSeat');
    const m = nextSeating({ names, dealerSeat: 0, players: 4, rule: 'manual', waiting: ['E'] });
    expect(m.rotated).toBe(false);
    expect(m.names).toEqual(names);
  });
});

describe('ランダム', () => {
  it('参加する席の中だけで並べ替え、空席はそのまま', () => {
    const seats = activeSeats(3, 2);
    const r = shuffleSeats(['A', 'B', '', 'D'], seats, () => 0);
    expect(r[2]).toBe('');
    expect([r[0], r[1], r[3]].sort()).toEqual(['A', 'B', 'D']);
  });

  it('下の席を除いて渡すと、下の席の人は動かない', () => {
    const r = shuffleSeats(['A', 'B', 'C', 'D'], [1, 2, 3], () => 0);
    expect(r[0]).toBe('A');
    expect([r[1], r[2], r[3]].sort()).toEqual(['B', 'C', 'D']);
    expect(r).not.toEqual(['A', 'B', 'C', 'D']);
  });

  it('卓ごと回すと、選んだ人が下に来て、並び順・起家の人・空席の位置関係は変わらない', () => {
    const r = turnTable({ names: ['A', 'B', 'C', 'D'], dealerSeat: 1, emptySeat: 2 }, 3);
    expect(r.names).toEqual(['D', 'A', 'B', 'C']);
    expect(r.names[r.dealerSeat]).toBe('B');
    expect(r.names[r.emptySeat]).toBe('C');
    expect(turnTable(r, 0)).toEqual(r);
  });

  it('起家は参加する席から選ぶ', () => {
    const seats = activeSeats(3, 0);
    expect(randomDealer(seats, () => 0)).toBe(1);
    expect(randomDealer(seats, () => 0.9999)).toBe(3);
  });
});

describe('参加者の名前変更・削除の反映', () => {
  it('名前を変えると、席と休む順番の名前も変わる', () => {
    const r = renameIn({ names, waiting: ['E'] }, 'E', 'エイ');
    expect(r.waiting).toEqual(['エイ']);
    const s = renameIn({ names, waiting: [] }, 'Ｂ', 'ビー');
    expect(s.names).toEqual(['A', 'ビー', 'C', 'D']);
  });

  it('削除すると、休む順番から外れ、席は名前なしになる', () => {
    const r = removeFrom({ names, waiting: ['E', 'F'] }, 'E');
    expect(r.waiting).toEqual(['F']);
    expect(removeFrom({ names, waiting: [] }, 'C').names).toEqual(['A', 'B', '', 'D']);
  });
});

describe('三麻の回り親：全員が1つずつ席を進む', () => {
  // 席：0=下 1=右 2=上 3=左。第5回：空席は右、東 ひなた＝下、南 たかだ＝上、西 ぬま＝左、休み とくなが
  const game5: Names = ['ひなた', '', 'たかだ', 'ぬま'];
  /** 東・南・西の人 */
  const winds = (n: Names, dealer: number, empty: number) => {
    const seats = [0, 1, 2, 3].filter((s) => s !== empty);
    const i = seats.indexOf(dealer);
    return [0, 1, 2].map((k) => n[seats[(i + k) % 3]]);
  };
  it('北家抜けで、入る人が空席の次の席（東・親）に座り、ほかの人は1つずつ進む', () => {
    const r = advanceSeats({ names: game5, dealerSeat: 0, emptySeat: 1, leavingSeat: 3, entering: 'とくなが' });
    expect(r.dealerSeat).toBe(2);
    expect(r.names).toEqual(['たかだ', '', 'とくなが', 'ひなた']);
    expect(winds(r.names, r.dealerSeat, 1)).toEqual(['とくなが', 'ひなた', 'たかだ']);
  });
  it('ラス抜けでは、最下位の人が進むはずだった席に入る人が座る', () => {
    const r = advanceSeats({ names: game5, dealerSeat: 0, emptySeat: 1, leavingSeat: 2, entering: 'とくなが' });
    expect(winds(r.names, r.dealerSeat, 1)).toEqual(['ぬま', 'ひなた', 'とくなが']);
  });
  it('空席が上・下・左・右のどこでも、起家は空席の次の席になる', () => {
    for (const empty of [0, 1, 2, 3] as const) {
      const seats = [0, 1, 2, 3].filter((s) => s !== empty) as (0 | 1 | 2 | 3)[];
      const n = ['', '', '', ''] as Names;
      ['東', '南', '西'].forEach((w, i) => (n[seats[i]] = w));
      const r = advanceSeats({ names: n, dealerSeat: seats[0], emptySeat: empty, leavingSeat: seats[2], entering: '入' });
      expect(r.dealerSeat).toBe((empty + 1) % 4);
      expect(winds(r.names, r.dealerSeat, empty)).toEqual(['入', '東', '南']);
      expect(r.names[empty]).toBe(n[empty]);
    }
  });
  it('北家抜けで4回続けると、全員が1回ずつ休んで同じ風の並びに戻る', () => {
    let cur = { names: game5, dealerSeat: 0 as 0 | 1 | 2 | 3 };
    let waiting = ['とくなが'];
    const seen: string[][] = [];
    for (let k = 0; k < 4; k++) {
      const next = nextSeating({ names: cur.names, dealerSeat: cur.dealerSeat, players: 3, emptySeat: 1, rule: 'kitacha', waiting });
      expect(next.rotated).toBe(true);
      cur = advanceSeats({ names: cur.names, dealerSeat: cur.dealerSeat, emptySeat: 1, leavingSeat: next.seat!, entering: next.entering! });
      waiting = next.waiting;
      expect(cur.dealerSeat).toBe(2);
      seen.push([...winds(cur.names, cur.dealerSeat, 1), waiting[0]]);
    }
    expect(seen).toEqual([
      ['とくなが', 'ひなた', 'たかだ', 'ぬま'],
      ['ぬま', 'とくなが', 'ひなた', 'たかだ'],
      ['たかだ', 'ぬま', 'とくなが', 'ひなた'],
      ['ひなた', 'たかだ', 'ぬま', 'とくなが'],
    ]);
  });
  it('5人でも、長く休んでいる人から東に入り、5回で元に戻る', () => {
    let cur = { names: ['ぬま', '', 'ひなた', 'たかだ'] as Names, dealerSeat: 2 as 0 | 1 | 2 | 3 };
    let waiting = ['とくなが', 'さとう'];
    const enters: string[] = [];
    for (let k = 0; k < 5; k++) {
      const next = nextSeating({ names: cur.names, dealerSeat: cur.dealerSeat, players: 3, emptySeat: 1, rule: 'kitacha', waiting });
      cur = advanceSeats({ names: cur.names, dealerSeat: cur.dealerSeat, emptySeat: 1, leavingSeat: next.seat!, entering: next.entering! });
      waiting = next.waiting;
      enters.push(cur.names[cur.dealerSeat]);
    }
    expect(enters).toEqual(['とくなが', 'さとう', 'ぬま', 'たかだ', 'ひなた']);
    expect(cur.names).toEqual(['ぬま', '', 'ひなた', 'たかだ']);
    expect(waiting).toEqual(['とくなが', 'さとう']);
  });
});

describe('回り親の起家', () => {
  it('4人は下家に回る', () => {
    expect([0, 1, 2, 3].map((s) => nextDealer(s as 0, 4))).toEqual([1, 2, 3, 0]);
  });
  it('三麻は空席を飛ばす', () => {
    expect(nextDealer(1, 3, 2)).toBe(3);
    expect(nextDealer(3, 3, 0)).toBe(1);
    expect(nextDealer(0, 3, 3)).toBe(1);
  });
});
