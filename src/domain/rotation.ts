import { SEATS, type Seat } from './events';

/** 休む人の決め方：北家抜け／ラス抜け／自動で決めない */
export type RestRule = 'kitacha' | 'last' | 'manual';

export const REST_RULE_LABEL: Record<RestRule, string> = {
  kitacha: '北家抜け',
  last: 'ラス抜け',
  manual: '自動で決めない',
};

export type Names = [string, string, string, string];

/** 名前を比べるための形（前後の空白を除き、全角と半角をそろえる） */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim();
}

export function sameName(a: string, b: string): boolean {
  return normalizeName(a) === normalizeName(b);
}

/** 参加する席（手番の順）。三麻では空席を除く */
export function activeSeats(players: 3 | 4, emptySeat?: Seat): Seat[] {
  return players === 3 && emptySeat !== undefined ? SEATS.filter((s) => s !== emptySeat) : [...SEATS];
}

/**
 * 休んでいる人の並びを作り直す。
 * 前回から休んでいた人を先に（長く休んでいる順のまま）、新しく休みになった人を参加者一覧の順で後ろに並べる。
 */
export function computeWaiting(participants: string[], seatedNames: string[], prevWaiting: string[] = []): string[] {
  const seated = (n: string) => seatedNames.some((s) => s.trim() && sameName(s, n));
  const inList = (n: string) => participants.some((p) => sameName(p, n));
  const result: string[] = [];
  const push = (n: string) => {
    if (!seated(n) && inList(n) && !result.some((r) => sameName(r, n))) result.push(n);
  };
  prevWaiting.forEach(push);
  participants.forEach(push);
  return result;
}

export interface NextSeatingInput {
  names: Names;
  dealerSeat: Seat;
  players: 3 | 4;
  emptySeat?: Seat;
  rule: RestRule;
  /** 休んでいる人（長く休んでいる順） */
  waiting: string[];
  /** 終局時の順位順の席（ラス抜けで使う） */
  finalOrder?: Seat[];
}

export interface NextSeating {
  names: Names;
  waiting: string[];
  /** 入れ替えをしたか */
  rotated: boolean;
  /** 休む人と入る人（入れ替えたときだけ） */
  leaving?: string;
  entering?: string;
  /** 入れ替えた席 */
  seat?: Seat;
  /** 入れ替えなかった理由 */
  reason?: 'manual' | 'noWaiting' | 'unnamedSeat';
}

/**
 * 次の半荘の席を決める。休む人の席に、いちばん長く休んでいる人が入る。
 * 北家抜け：東1局で北家だった人（起家の上家。三麻なら西家）。ラス抜け：最下位。
 */
export function nextSeating(input: NextSeatingInput): NextSeating {
  const { names, dealerSeat, players, emptySeat, rule, waiting, finalOrder } = input;
  const seats = activeSeats(players, emptySeat);
  const keep = (reason: NextSeating['reason']): NextSeating => ({ names: [...names] as Names, waiting: [...waiting], rotated: false, reason });
  if (rule === 'manual') return keep('manual');
  if (waiting.length === 0) return keep('noWaiting');
  if (seats.some((s) => !names[s].trim())) return keep('unnamedSeat');

  let seat: Seat;
  if (rule === 'kitacha') {
    const n = seats.length;
    const start = seats.indexOf(dealerSeat) >= 0 ? seats.indexOf(dealerSeat) : 0;
    seat = seats[(start - 1 + n) % n];
  } else {
    const order = (finalOrder ?? []).filter((s) => seats.includes(s));
    if (order.length === 0) return keep('manual');
    seat = order[order.length - 1];
  }

  const leaving = names[seat];
  const entering = waiting[0];
  const nextNames = [...names] as Names;
  nextNames[seat] = entering;
  return {
    names: nextNames,
    waiting: [...waiting.slice(1), leaving],
    rotated: true,
    leaving,
    entering,
    seat,
  };
}

/** 乱数（0以上1未満）。crypto が使えれば crypto を使う */
export function secureRandom(): number {
  try {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 2 ** 32;
  } catch {
    return Math.random();
  }
}

/** 参加する席の名前をランダムに並べ替える（Fisher–Yates） */
export function shuffleSeats(names: Names, seats: Seat[], rand: () => number = secureRandom): Names {
  const pool = seats.map((s) => names[s]);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const next = [...names] as Names;
  seats.forEach((s, i) => (next[s] = pool[i]));
  return next;
}

/**
 * 卓ごと回して、seat の人を下の席にする。座っている並び順・起家の人・空席はそのまま。
 * 下の席は、このスマホを操作する人。休んで戻ったあとなど、別の席に入ったときに使う
 */
export function turnTable(
  t: { names: Names; dealerSeat: Seat; emptySeat: Seat },
  seat: Seat,
): { names: Names; dealerSeat: Seat; emptySeat: Seat } {
  const back = (s: Seat) => ((s - seat + 4) % 4) as Seat;
  return {
    names: SEATS.map((s) => t.names[(s + seat) % 4]) as Names,
    dealerSeat: back(t.dealerSeat),
    emptySeat: back(t.emptySeat),
  };
}

/** 参加する席の中から、起家をランダムに選ぶ */
export function randomDealer(seats: Seat[], rand: () => number = secureRandom): Seat {
  return seats[Math.min(seats.length - 1, Math.floor(rand() * seats.length))];
}

/** 席の名前を書き換える（参加者一覧で名前を変えたとき） */
export function renameIn<T extends { names: Names; waiting?: string[] }>(setup: T, from: string, to: string): T {
  const rep = (n: string) => (n.trim() && sameName(n, from) ? to : n);
  return {
    ...setup,
    names: setup.names.map(rep) as Names,
    waiting: setup.waiting?.map(rep),
  };
}

/** 参加者を外す（参加者一覧から削除したとき）。席にいれば「名前なし」にする */
export function removeFrom<T extends { names: Names; waiting?: string[] }>(setup: T, name: string): T {
  return {
    ...setup,
    names: setup.names.map((n) => (n.trim() && sameName(n, name) ? '' : n)) as Names,
    waiting: setup.waiting?.filter((n) => !sameName(n, name)),
  };
}

/**
 * 三麻の回り親で、休む人と入る人がいるときの次の席。空席を北家とみなし、空席の次の席（下家）から東・南・西とする。
 * 前の対局の東の人は南へ、南の人は西へ、西の人は東へ進み、休む人が進むはずだった席に入る人が座る。
 * 前の対局の風は起家の席から数える（起家が参加する席にないときは先頭の席を東とする。nextSeating と同じ）。
 * 起家は空席の次の席になり、空席は動かない。
 */
export function advanceSeats(input: {
  names: Names;
  dealerSeat: Seat;
  emptySeat: Seat;
  /** 休む人の席（nextSeating が返す seat） */
  leavingSeat: Seat;
  entering: string;
}): { names: Names; dealerSeat: Seat } {
  const { names, dealerSeat, emptySeat, leavingSeat, entering } = input;
  const seats = activeSeats(3, emptySeat);
  const start = Math.max(0, seats.indexOf(dealerSeat));
  /** 前の対局の東・南・西の席 */
  const prev = [0, 1, 2].map((i) => seats[(start + i) % 3]);
  /** 次の対局の東・南・西の席（空席の次から順に） */
  const next = [1, 2, 3].map((i) => ((emptySeat + i) % 4) as Seat);
  const result = [...names] as Names;
  prev.forEach((from, wind) => {
    const to = next[(wind + 1) % 3];
    result[to] = from === leavingSeat ? entering : names[from];
  });
  return { names: result, dealerSeat: next[0] };
}

/** 回り親：次の対局の起家（今の起家の下家。三麻は空席を飛ばす） */
export function nextDealer(dealerSeat: Seat, players: 3 | 4, emptySeat?: Seat): Seat {
  const seats = activeSeats(players, emptySeat);
  const i = seats.indexOf(dealerSeat);
  return seats[(i < 0 ? 0 : i + 1) % seats.length];
}
