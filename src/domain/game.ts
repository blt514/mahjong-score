import type { DrawEvent, GameEvent, GameStartedEvent, ManualEditEvent, NewEvent, Seat, WinEntry, WinEvent } from './events';
import { SEATS } from './events';
import { hasEmptySeat, lastRoundIndex, normalizeRules, northPays, notenPenalty, paymentRules, RIICHI_STICK, type Rules } from './rules';
import { handValueLabel, payment, paymentLabel } from './score';

export type Scores = [number, number, number, number];

export type EndReason = 'finished' | 'tobi' | 'agariYame' | 'tenpaiYame';

export interface GameState {
  rules: Rules;
  names: [string, string, string, string];
  /** 対局に参加している席（手番の順）。三麻では空席を除いた3席 */
  seats: Seat[];
  /** 起家の席 */
  startDealer: Seat;
  /** 席ごとの点数（空席は0のまま） */
  scores: Scores;
  /** 0 = 東1局。1つの場は人数と同じ局数（4人打ちなら4 = 南1局、三麻なら3 = 南1局） */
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

type RoundPos = Pick<GameState, 'startDealer' | 'roundIndex' | 'seats'>;

export function dealerSeat(s: RoundPos): Seat {
  const n = s.seats.length;
  const start = s.seats.indexOf(s.startDealer);
  return s.seats[(start + (s.roundIndex % n)) % n];
}

/** 席の自風（0=東 … 3=北） */
export function seatWindIndex(s: RoundPos, seat: Seat): number {
  const n = s.seats.length;
  return (s.seats.indexOf(seat) - s.seats.indexOf(dealerSeat(s)) + n) % n;
}

export function seatWind(s: RoundPos, seat: Seat): string {
  return WIND[seatWindIndex(s, seat)];
}

/** 「東1局」などの表示 */
export function roundLabel(roundIndex: number, players = 4): string {
  const wind = WIND[Math.floor(roundIndex / players) % 4];
  return `${wind}${(roundIndex % players) + 1}局`;
}

/** 席の表示名（名前がなければ自風） */
export function seatName(s: GameState, seat: Seat): string {
  const n = s.names[seat].trim();
  return n || `${seatWind(s, seat)}家`;
}

export function isActive(s: Pick<GameState, 'seats'>, seat: Seat): boolean {
  return s.seats.includes(seat);
}

/** 4人三麻で、この局を休んでいる席（親の上家＝北家）。4人三麻でなければ undefined */
export function sittingOutSeat(s: Pick<GameState, 'rules' | 'startDealer' | 'roundIndex' | 'seats'>): Seat | undefined {
  if (!s.rules.fourPlayerSanma || s.seats.length !== 4) return undefined;
  const d = s.seats.indexOf(dealerSeat(s));
  return s.seats[(d + 3) % 4];
}

/** この局を休んでいるか（4人三麻の北家） */
export function isSittingOut(s: Pick<GameState, 'rules' | 'startDealer' | 'roundIndex' | 'seats'>, seat: Seat): boolean {
  return sittingOutSeat(s) === seat;
}

/** この局で打つ席（手番の順）。4人三麻では休みの人を除いた3席 */
export function handSeats(s: Pick<GameState, 'rules' | 'startDealer' | 'roundIndex' | 'seats'>): Seat[] {
  const out = sittingOutSeat(s);
  return out === undefined ? s.seats : s.seats.filter((x) => x !== out);
}

/** この局で打っているか（参加していて、休みでない） */
export function inHand(s: Pick<GameState, 'rules' | 'startDealer' | 'roundIndex' | 'seats'>, seat: Seat): boolean {
  return handSeats(s).includes(seat);
}

/** 他家との点数差（自分 − 相手）。相手が空席なら null */
export interface PointDiffs {
  kami: number | null;
  toimen: number | null;
  shimo: number | null;
}

/** 上家・対面・下家との点数差。席は反時計回り（0 下、1 右、2 上、3 左）なので、下家は seat+1 */
export function pointDiffs(s: Pick<GameState, 'seats' | 'scores'>, seat: Seat): PointDiffs {
  const diff = (k: number): number | null => {
    const other = ((seat + k) % 4) as Seat;
    return isActive(s, other) ? s.scores[seat] - s.scores[other] : null;
  };
  return { kami: diff(3), toimen: diff(2), shimo: diff(1) };
}

/** 画面上の方向 */
export type Direction = 'up' | 'down' | 'left' | 'right';
/** 席の画面上の位置（0＝下、1＝右、2＝上、3＝左） */
const SCREEN_POS: readonly Direction[] = ['down', 'right', 'up', 'left'];

/**
 * 正面向きの画面（横長の対局画面）で、上家・対面・下家との差を出す方向。
 * 相手の席の画面上の位置が、そのまま方向になる。outer は自分の席の外側（相手がいない方向）。
 */
export function diffSlots(seat: Seat): { kami: Direction; toimen: Direction; shimo: Direction; outer: Direction } {
  const at = (k: number) => SCREEN_POS[(seat + k) % 4];
  return { kami: at(3), toimen: at(2), shimo: at(1), outer: SCREEN_POS[seat] };
}

export function initialState(e: GameStartedEvent): GameState {
  const rules = normalizeRules(e.rules);
  const empty = hasEmptySeat(rules) ? e.emptySeat : undefined;
  const seats = SEATS.filter((s) => s !== empty);
  const startDealer = seats.includes(e.dealerSeat) ? e.dealerSeat : seats[0];
  const p = rules.startingPoints;
  return {
    rules,
    names: e.names,
    seats,
    startDealer,
    scores: SEATS.map((s) => (seats.includes(s) ? p : 0)) as Scores,
    roundIndex: 0,
    honba: 0,
    kyotaku: 0,
    riichi: [false, false, false, false],
    ended: false,
  };
}

/** 起家に近い順の並び（同点の順位決めに使う） */
function seatOrderFromStart(s: GameState, seat: Seat): number {
  const n = s.seats.length;
  return (s.seats.indexOf(seat) - s.seats.indexOf(s.startDealer) + n) % n;
}

/** 順位の順に並べた席（同点は起家に近い人が上） */
export function ranking(s: GameState, scores: Scores = s.scores): Seat[] {
  return [...s.seats].sort((a, b) => scores[b] - scores[a] || seatOrderFromStart(s, a) - seatOrderFromStart(s, b));
}

export function canRiichi(s: GameState, seat: Seat): boolean {
  if (s.ended || !inHand(s, seat) || s.riichi[seat]) return false;
  if (s.rules.tobi && s.scores[seat] < RIICHI_STICK) return false;
  return true;
}

const activeScores = (s: GameState) => s.seats.map((x) => s.scores[x]);

/** オーラス・延長戦を過ぎたか（局が進んだ後の状態で判定） */
function isPastEnd(s: GameState): boolean {
  const last = lastRoundIndex(s.rules);
  if (s.roundIndex <= last) return false;
  if (!s.rules.extension) return true;
  if (activeScores(s).some((x) => x >= s.rules.extensionTarget)) return true;
  return s.roundIndex > last + s.seats.length;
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
  if (s.rules.tobi && activeScores(next).some((x) => x < 0)) return { ...next, ended: true, endReason: 'tobi' };

  // オーラスの和了止め（親が単独トップのときだけ。延長戦ありなら基準点以上も必要）
  if (prevRound === last && dealerWon) {
    const top = ranking(next)[0];
    const sole = activeScores(next).filter((x) => x === next.scores[top]).length === 1;
    const reached = !s.rules.extension || next.scores[dealer] >= s.rules.extensionTarget;
    if (top === dealer && sole && reached) return { ...next, ended: true, endReason: 'agariYame' };
  }

  // 延長場の最後の局は、連荘しても終わる
  if (renchan && prevRound === last + s.seats.length && s.rules.extension) {
    return { ...next, ended: true, endReason: 'finished' };
  }

  if (isPastEnd(next)) return { ...next, ended: true, endReason: 'finished' };
  return next;
}

/** ロン・ツモの和了者を頭ハネ順（放銃者の下家から）に並べる */
export function orderWinners<T extends { seat: Seat }>(winners: T[], loser: Seat | undefined, seats: Seat[] = [...SEATS]): T[] {
  if (loser === undefined) return winners.slice(0, 1);
  const n = seats.length;
  const pos = (seat: Seat) => (seats.indexOf(seat) - seats.indexOf(loser) + n) % n;
  return [...winners].sort((a, b) => pos(a.seat) - pos(b.seat));
}

function applyWin(s: GameState, e: WinEvent): GameState {
  if (e.winners.length === 0) return s;
  if (e.winType === 'ron' && (e.loser === undefined || !inHand(s, e.loser))) return s;
  const dealer = dealerSeat(s);
  const hand = handSeats(s);
  const winners = orderWinners(
    e.winners.filter((w) => w.seat !== e.loser && hand.includes(w.seat)),
    e.winType === 'ron' ? e.loser : undefined,
    hand,
  );
  // ツモで払う人：この局で打つ人。4人三麻で休みの人も払う決まりなら、休みの人も子として払う
  const payers = northPays(s.rules) ? s.seats : hand;
  const pay = paymentRules(s.rules);
  if (winners.length === 0) return s;
  const deltas = zero();

  winners.forEach((w, i) => {
    const isDealer = w.seat === dealer;
    const p = payment(w.value, e.winType, isDealer, pay);
    const first = i === 0;
    if (p.type === 'ron') {
      const loser = e.loser as Seat;
      const amount = p.amount + (first ? s.rules.honbaRon * s.honba : 0);
      deltas[loser] -= amount;
      deltas[w.seat] += amount;
    } else {
      const honbaEach = s.rules.honbaTsumoEach * s.honba;
      for (const seat of payers) {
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
  const hand = handSeats(s);
  const tenpai = new Set(e.tenpai.filter((x) => hand.includes(x)));
  const n = tenpai.size;
  const total = hand.length;
  const penalty = notenPenalty(s.rules);
  const deltas = zero();
  if (n > 0 && n < total) {
    for (const seat of hand) {
      deltas[seat] = tenpai.has(seat) ? penalty / n : -penalty / (total - n);
    }
  }
  const scores = s.scores.map((x, i) => x + deltas[i]) as Scores;
  const dealerTenpai = tenpai.has(dealerSeat(s));
  const settled: GameState = { ...s, scores, lastDeltas: deltas, lastEventId: e.id };
  // 流局は親が流れても本場+1
  const next = advance(settled, dealerTenpai, false, true);
  // オーラス以降で親が聴牌やめを選んだら、精算した後に終局する
  if (e.stop === true && canTenpaiYame(s, e.tenpai) && !next.ended) return { ...next, ended: true, endReason: 'tenpaiYame' };
  return next;
}

/** 親の聴牌やめを選べるか（オーラス以降の局で、親が聴牌） */
export function canTenpaiYame(s: GameState, tenpai: readonly Seat[]): boolean {
  return !s.ended && s.roundIndex >= lastRoundIndex(s.rules) && tenpai.includes(dealerSeat(s));
}

function applyEdit(s: GameState, e: ManualEditEvent): GameState {
  const scores = SEATS.map((seat) => (isActive(s, seat) ? e.scores[seat] : 0)) as Scores;
  const deltas = scores.map((x, i) => x - s.scores[i]) as Scores;
  // 局か本場を変えたときと途中流局は、別の局になったとみなす（立直の印を消し、終局の判定をやり直す）
  const roundChanged = e.roundIndex !== s.roundIndex || e.honba !== s.honba || e.abort === true;
  const next: GameState = {
    ...s,
    scores,
    roundIndex: e.roundIndex,
    honba: e.honba,
    kyotaku: e.kyotaku,
    riichi: roundChanged ? [false, false, false, false] : s.riichi,
    ended: false,
    endReason: undefined,
    lastDeltas: deltas,
    lastEventId: e.id,
  };
  // 飛びは修正のたびに判定し直す
  if (s.rules.tobi && activeScores(next).some((x) => x < 0)) return { ...next, ended: true, endReason: 'tobi' };
  // 点数・供託だけの修正なら、和了止めなどによる終局はそのまま引き継ぐ（飛びによる終局は上で判定し直した）
  if (!roundChanged && s.ended && s.endReason !== 'tobi') return { ...next, ended: true, endReason: s.endReason };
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
    case 'riichiCancel': {
      // リーチ中のときだけ、リーチ棒をその人に戻す
      if (s.ended || !s.riichi[e.seat] || s.kyotaku < 1) return s;
      const deltas = zero();
      deltas[e.seat] = RIICHI_STICK;
      const scores = [...s.scores] as Scores;
      scores[e.seat] += RIICHI_STICK;
      const riichi = [...s.riichi] as GameState['riichi'];
      riichi[e.seat] = false;
      return { ...s, scores, riichi, kyotaku: s.kyotaku - 1, lastDeltas: deltas, lastEventId: e.id };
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

/** 1000点単位に五捨六入する（500点以下は切り捨て、600点以上は切り上げ。マイナスも絶対値で同じ） */
export function roundGoshaRokunyu(points: number): number {
  const sign = points < 0 ? -1 : 1;
  const k = Math.floor((Math.abs(points) + 400) / 1000);
  return k === 0 ? 0 : sign * k;
}

export interface FinalResult {
  /** 順位順の席 */
  order: Seat[];
  /** 供託を1位に加えた後の素点 */
  scores: Scores;
  /** 1位に加えた供託の本数 */
  kyotakuToTop: number;
  /** 最終スコア（1000点単位。ウマ・オカ込み） */
  points: Scores;
  /** 最終スコアのうちウマの分 */
  uma: Scores;
  /** 最終スコアのうちオカの分（1位だけ） */
  oka: Scores;
}

/**
 * 終局時の結果。
 * 残った供託は同点処理後の1位へ。2位以下は（素点−返し点）を五捨六入し、1位は合計が0になるように決める（オカ込み）。
 * その後、順位ごとのウマを加える。
 */
export function finalResult(s: GameState): FinalResult {
  const first = ranking(s);
  const scores = [...s.scores] as Scores;
  scores[first[0]] += s.kyotaku * RIICHI_STICK;
  const order = ranking(s, scores);
  const points = zero();
  const uma = zero();
  const okaPts = zero();
  let others = 0;
  order.slice(1).forEach((seat) => {
    points[seat] = roundGoshaRokunyu(scores[seat] - s.rules.returnPoints);
    others += points[seat];
  });
  const top = order[0];
  points[top] = -others;
  okaPts[top] = ((s.rules.returnPoints - s.rules.startingPoints) * s.seats.length) / 1000;
  order.forEach((seat, i) => {
    uma[seat] = s.rules.uma[i] ?? 0;
    points[seat] += uma[seat];
  });
  return { order, scores, kyotakuToTop: s.kyotaku, points, uma, oka: okaPts };
}

/** 最終スコア（1000点単位の結果）の表示（+45 / ▲12 / ±0） */
export function formatPoints(p: number): string {
  return p > 0 ? `+${p}` : p < 0 ? `▲${-p}` : '±0';
}

/** 設定値（ウマ・オカ）の表示（+20 / −20 / ±0） */
export function formatSigned(p: number): string {
  return p > 0 ? `+${p}` : p < 0 ? `−${-p}` : '±0';
}

/**
 * 途中流局（九種九牌など）の記録。点数・供託はそのまま、手動修正に印を付けて残す。決まりが卓によって違うので、次の2つは選べる。
 * addHonba：本場を1つ増やすか（増やさないときは、親が流れても今の本場のまま）
 * dealerPasses：親が流れて次の局に進むか
 * リーチの印を消すのと、オーラスで親が流れたときの終局の判定は applyEdit がする
 */
export function abortiveDraw(s: GameState, { addHonba, dealerPasses }: { addHonba: boolean; dealerPasses: boolean }): NewEvent {
  return {
    type: 'edit',
    scores: [...s.scores],
    roundIndex: s.roundIndex + (dealerPasses ? 1 : 0),
    honba: s.honba + (addHonba ? 1 : 0),
    kyotaku: s.kyotaku,
    abort: true,
  };
}

/** 途中流局の記録か。印のない前の版の記録は、本場だけが1つ増えた手動修正を途中流局とみなす */
export function isAbortiveDraw(before: GameState, e: ManualEditEvent): boolean {
  if (e.abort) return true;
  return (
    !before.ended &&
    e.honba === before.honba + 1 &&
    e.roundIndex === before.roundIndex &&
    e.kyotaku === before.kyotaku &&
    before.seats.every((seat) => e.scores[seat] === before.scores[seat])
  );
}

/** 出来事の説明。和了は改行で区切る：1人なら「名前 ツモ」と内容の2行、ダブロンなどは「○○から ダブロン」のあと1人1行 */
export function describeEvent(before: GameState, e: GameEvent): string {
  const name = (seat: Seat) => seatName(before, seat);
  switch (e.type) {
    case 'start':
      return '対局開始';
    case 'riichi':
      return `${name(e.seat)} リーチ`;
    case 'riichiCancel':
      return `${name(e.seat)} リーチ取消`;
    case 'win': {
      const dealer = dealerSeat(before);
      const hand = (w: WinEntry) =>
        `${handValueLabel(w.value, before.rules)} ${paymentLabel(payment(w.value, e.winType, w.seat === dealer, paymentRules(before.rules)))}`;
      const from = e.winType === 'ron' && e.loser !== undefined ? `${name(e.loser)}から` : '';
      if (e.winners.length > 1) {
        const title = `${from} ${e.winners.length === 2 ? 'ダブロン' : 'トリロン'}`.trim();
        return [title, ...e.winners.map((w) => `${name(w.seat)} ${hand(w)}`)].join('\n');
      }
      const w = e.winners[0];
      return `${name(w.seat)} ${e.winType === 'ron' ? 'ロン' : 'ツモ'}\n${hand(w)}${from && `（${from}）`}`;
    }
    case 'draw':
      return e.tenpai.length === 0
        ? '流局（全員ノーテン）'
        : `流局（テンパイ：${e.tenpai.map(name).join('・')}${e.stop ? '・聴牌やめ' : ''}）`;
    case 'edit':
      if (!isAbortiveDraw(before, e)) return '手動修正';
      return `途中流局（${e.roundIndex === before.roundIndex ? '' : '親流れ・'}${e.honba}本場${e.honba === before.honba ? 'のまま' : 'へ'}）`;
  }
}
