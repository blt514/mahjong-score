import type { DrawEvent, GameEvent, GameStartedEvent, ManualEditEvent, Seat, WinEvent } from './events';
import { SEATS } from './events';
import { lastRoundIndex, NOTEN_PENALTY, RIICHI_STICK, type Rules } from './rules';
import { handValueLabel, payment, paymentLabel } from './score';

export type Scores = [number, number, number, number];

export type EndReason = 'finished' | 'tobi' | 'agariYame';

export interface GameState {
  rules: Rules;
  names: [string, string, string, string];
  /** 起家の席 */
  startDealer: Seat;
  scores: Scores;
  /** 0 = 東1局、4 = 南1局、8 = 西1局 … */
  roundIndex: number;
  honba: number;
  /** 供託のリーチ棒の本数 */
  kyotaku: number;
  riichi: [boolean, boolean, boolean, boolean];
  ended: boolean;
  endReason?: EndReason;
  /** 直前のイベントでの点数の増減（表示用） */
  lastDeltas?: Scores;
  /** 直前のイベントのID（表示用） */
  lastEventId?: string;
}

const WIND = ['東', '南', '西', '北'] as const;

const zero = (): Scores => [0, 0, 0, 0];

export function dealerSeat(s: Pick<GameState, 'startDealer' | 'roundIndex'>): Seat {
  return ((s.startDealer + (s.roundIndex % 4)) % 4) as Seat;
}

/** 席の自風（0=東 … 3=北） */
export function seatWindIndex(s: Pick<GameState, 'startDealer' | 'roundIndex'>, seat: Seat): number {
  return (seat - dealerSeat(s) + 4) % 4;
}

export function seatWind(s: Pick<GameState, 'startDealer' | 'roundIndex'>, seat: Seat): string {
  return WIND[seatWindIndex(s, seat)];
}

/** 「東1局」などの表示 */
export function roundLabel(roundIndex: number): string {
  const wind = WIND[Math.floor(roundIndex / 4) % 4];
  return `${wind}${(roundIndex % 4) + 1}局`;
}

/** 席の表示名（名前がなければ自風） */
export function seatName(s: GameState, seat: Seat): string {
  const n = s.names[seat].trim();
  return n || `${seatWind(s, seat)}家`;
}

export function initialState(e: GameStartedEvent): GameState {
  const p = e.rules.startingPoints;
  return {
    rules: e.rules,
    names: e.names,
    startDealer: e.dealerSeat,
    scores: [p, p, p, p],
    roundIndex: 0,
    honba: 0,
    kyotaku: 0,
    riichi: [false, false, false, false],
    ended: false,
  };
}

/** 起家に近い順の並び（同点の順位決めに使う） */
function seatOrderFromStart(s: GameState, seat: Seat): number {
  return (seat - s.startDealer + 4) % 4;
}

/** 順位の順に並べた席（同点は起家に近い人が上） */
export function ranking(s: GameState, scores: Scores = s.scores): Seat[] {
  return [...SEATS].sort((a, b) => scores[b] - scores[a] || seatOrderFromStart(s, a) - seatOrderFromStart(s, b));
}

export function canRiichi(s: GameState, seat: Seat): boolean {
  if (s.ended || s.riichi[seat]) return false;
  if (s.rules.tobi && s.scores[seat] < RIICHI_STICK) return false;
  return true;
}

/** オーラス・延長戦を過ぎたか（局が進んだ後の状態で判定） */
function isPastEnd(s: GameState): boolean {
  const last = lastRoundIndex(s.rules);
  if (s.roundIndex <= last) return false;
  if (!s.rules.extension) return true;
  if (s.scores.some((x) => x >= s.rules.extensionTarget)) return true;
  return s.roundIndex > last + 4;
}

/**
 * 和了・流局の後の、次局への進行と終局判定。
 * @param renchan 親が連荘するか
 * @param dealerWon 親が和了したか（和了止めの判定に使う）
 * @param addHonba 本場を1つ増やすか（偽なら0に戻す）
 */
function advance(s: GameState, renchan: boolean, dealerWon: boolean, addHonba: boolean): GameState {
  const prevRound = s.roundIndex;
  const last = lastRoundIndex(s.rules);
  const dealer = dealerSeat(s);
  const next: GameState = {
    ...s,
    riichi: [false, false, false, false],
    roundIndex: renchan ? prevRound : prevRound + 1,
    honba: addHonba ? s.honba + 1 : 0,
  };

  // 飛び（本場・供託・ノーテン罰符をすべて精算した後に判定。0点ちょうどは続行）
  if (s.rules.tobi && next.scores.some((x) => x < 0)) return { ...next, ended: true, endReason: 'tobi' };

  // オーラスの和了止め（親が単独トップのときだけ。延長戦ありなら基準点以上も必要）
  if (prevRound === last && dealerWon) {
    const top = ranking(next)[0];
    const sole = next.scores.filter((x) => x === next.scores[top]).length === 1;
    const reached = !s.rules.extension || next.scores[dealer] >= s.rules.extensionTarget;
    if (top === dealer && sole && reached) return { ...next, ended: true, endReason: 'agariYame' };
  }

  // 延長場の4局目は、連荘しても終わる
  if (renchan && prevRound === last + 4 && s.rules.extension) return { ...next, ended: true, endReason: 'finished' };

  if (isPastEnd(next)) return { ...next, ended: true, endReason: 'finished' };
  return next;
}

/** ロン・ツモの和了者を頭ハネ順（放銃者の下家から）に並べる */
export function orderWinners<T extends { seat: Seat }>(winners: T[], loser: Seat | undefined): T[] {
  if (loser === undefined) return winners.slice(0, 1);
  return [...winners].sort((a, b) => ((a.seat - loser + 4) % 4) - ((b.seat - loser + 4) % 4));
}

function applyWin(s: GameState, e: WinEvent): GameState {
  if (e.winners.length === 0) return s;
  if (e.winType === 'ron' && e.loser === undefined) return s;
  const dealer = dealerSeat(s);
  const winners = orderWinners(
    e.winners.filter((w) => w.seat !== e.loser),
    e.winType === 'ron' ? e.loser : undefined,
  );
  if (winners.length === 0) return s;
  const deltas = zero();
  const honbaTotal = s.rules.honbaValue * s.honba;

  winners.forEach((w, i) => {
    const isDealer = w.seat === dealer;
    const p = payment(w.value, e.winType, isDealer, s.rules);
    const first = i === 0;
    if (p.type === 'ron') {
      const loser = e.loser as Seat;
      const amount = p.amount + (first ? honbaTotal : 0);
      deltas[loser] -= amount;
      deltas[w.seat] += amount;
    } else {
      const honbaEach = honbaTotal / 3;
      for (const seat of SEATS) {
        if (seat === w.seat) continue;
        const base = p.type === 'tsumoDealer' ? p.each : seat === dealer ? p.fromDealer : p.fromNonDealer;
        deltas[seat] -= base + honbaEach;
        deltas[w.seat] += base + honbaEach;
      }
    }
    if (first) deltas[w.seat] += s.kyotaku * RIICHI_STICK;
  });

  const scores = s.scores.map((x, i) => x + deltas[i]) as Scores;
  const dealerWon = winners.some((w) => w.seat === dealer);
  const settled: GameState = { ...s, scores, kyotaku: 0, lastDeltas: deltas, lastEventId: e.id };
  return advance(settled, dealerWon, dealerWon, dealerWon);
}

function applyDraw(s: GameState, e: DrawEvent): GameState {
  const tenpai = new Set(e.tenpai);
  const n = tenpai.size;
  const deltas = zero();
  if (n > 0 && n < 4) {
    for (const seat of SEATS) {
      deltas[seat] = tenpai.has(seat) ? NOTEN_PENALTY / n : -NOTEN_PENALTY / (4 - n);
    }
  }
  const scores = s.scores.map((x, i) => x + deltas[i]) as Scores;
  const dealerTenpai = tenpai.has(dealerSeat(s));
  const settled: GameState = { ...s, scores, lastDeltas: deltas, lastEventId: e.id };
  // 流局は親が流れても本場+1
  return advance(settled, dealerTenpai, false, true);
}

function applyEdit(s: GameState, e: ManualEditEvent): GameState {
  const deltas = e.scores.map((x, i) => x - s.scores[i]) as Scores;
  const next: GameState = {
    ...s,
    scores: [...e.scores],
    roundIndex: e.roundIndex,
    honba: e.honba,
    kyotaku: e.kyotaku,
    ended: false,
    endReason: undefined,
    lastDeltas: deltas,
    lastEventId: e.id,
  };
  // 手動修正の後も終局判定をやり直す
  if (s.rules.tobi && next.scores.some((x) => x < 0)) return { ...next, ended: true, endReason: 'tobi' };
  if (isPastEnd(next)) return { ...next, ended: true, endReason: 'finished' };
  return next;
}

export function applyEvent(s: GameState, e: GameEvent): GameState {
  switch (e.type) {
    case 'start':
      return initialState(e);
    case 'riichi': {
      if (!canRiichi(s, e.seat)) return s;
      const deltas = zero();
      deltas[e.seat] = -RIICHI_STICK;
      const scores = [...s.scores] as Scores;
      scores[e.seat] -= RIICHI_STICK;
      const riichi = [...s.riichi] as GameState['riichi'];
      riichi[e.seat] = true;
      return { ...s, scores, riichi, kyotaku: s.kyotaku + 1, lastDeltas: deltas, lastEventId: e.id };
    }
    case 'win':
      return s.ended ? s : applyWin(s, e);
    case 'draw':
      return s.ended ? s : applyDraw(s, e);
    case 'edit':
      return applyEdit(s, e);
  }
}

/** イベントの列から現在の状態を計算する。最初は start イベントでなければならない */
export function replay(events: readonly GameEvent[]): GameState | null {
  const [first, ...rest] = events;
  if (!first || first.type !== 'start') return null;
  return rest.reduce(applyEvent, initialState(first));
}

export interface FinalResult {
  /** 順位順の席 */
  order: Seat[];
  /** 供託を1位に加えた後の点数 */
  scores: Scores;
  /** 1位に加えた供託の本数 */
  kyotakuToTop: number;
}

/** 終局時の結果（残った供託は同点処理後の1位へ） */
export function finalResult(s: GameState): FinalResult {
  const order = ranking(s);
  const scores = [...s.scores] as Scores;
  scores[order[0]] += s.kyotaku * RIICHI_STICK;
  return { order: ranking(s, scores), scores, kyotakuToTop: s.kyotaku };
}

/** 取り消すイベントの説明（「南家 ロン 7700」など） */
export function describeEvent(before: GameState, e: GameEvent): string {
  const name = (seat: Seat) => seatName(before, seat);
  switch (e.type) {
    case 'start':
      return '対局開始';
    case 'riichi':
      return `${name(e.seat)} リーチ`;
    case 'win': {
      const dealer = dealerSeat(before);
      const parts = e.winners.map((w) => {
        const p = payment(w.value, e.winType, w.seat === dealer, before.rules);
        return `${name(w.seat)} ${e.winType === 'ron' ? 'ロン' : 'ツモ'} ${handValueLabel(w.value)} ${paymentLabel(p)}`;
      });
      const from = e.winType === 'ron' && e.loser !== undefined ? `（${name(e.loser)}から）` : '';
      return parts.join('、') + from;
    }
    case 'draw':
      return e.tenpai.length === 0
        ? '流局（全員ノーテン）'
        : `流局（テンパイ：${e.tenpai.map(name).join('・')}）`;
    case 'edit':
      return '手動修正';
  }
}
