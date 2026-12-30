import type { GameEvent, Seat } from './events';
import { applyEvent, finalResult, formatPoints, handSeats, initialState, type GameState } from './game';
import { normalizeName } from './rotation';
import type { GameLength } from './rules';

/** 集計の保存形式の版 */
export const SESSION_SCHEMA_VERSION = 1;

/** 1回の対局での、1人分の結果 */
export interface PlayerResult {
  /** 同じ人を見分ける目印（名前をそろえたもの。名前なしの席は「#席番号」） */
  key: string;
  /** 表示名（記録したときの名前） */
  name: string;
  seat: Seat;
  /** その回の着順（1〜4） */
  rank: number;
  /** 素点（供託を1位に加えた後） */
  raw: number;
  /** 最終スコア（1000点単位、ウマ・オカ込み） */
  points: number;
  /** 局数（和了と流局の数） */
  hands: number;
  wins: number;
  dealIns: number;
  /** 立直した局の数（前の版の記録にはない） */
  riichis?: number;
  /** 立直した局で和了した数 */
  riichiWins?: number;
  /** 立直した局で放銃した数 */
  riichiDealIns?: number;
}

/** 1回の対局の記録 */
export interface GameRecord {
  /** 対局のID（開始イベントのID） */
  id: string;
  endedAt: number;
  players: 3 | 4;
  /** 4人三麻の対局か（前の版の記録にはない） */
  fourPlayerSanma?: boolean;
  length: GameLength;
  /** 途中で終えた対局か */
  partial: boolean;
  /** 席の順（手番の順）に並べた結果 */
  results: PlayerResult[];
}

/** 1日分（「対局を終了する」を押すまで）の記録 */
export interface Session {
  schemaVersion: number;
  id: string;
  startedAt: number;
  endedAt?: number;
  games: GameRecord[];
}

const POS_LABEL = ['下', '右', '上', '左'];

/** 人を見分ける目印。名前なしの席は、名前と混ざらないよう席番号を使う */
export function playerKey(name: string, seat: Seat): string {
  const n = normalizeName(name);
  return n ? `n:${n}` : `#${seat}`;
}

export function displayName(name: string, seat: Seat): string {
  return name.trim() || `名前なし（${POS_LABEL[seat]}の席）`;
}

/** 対局のイベントから、終局した状態と、人ごとの局数・和了・放銃を数える。局数は、その局で打った人だけ数える（4人三麻の休みは数えない） */
export function countStats(events: readonly GameEvent[]): {
  state: GameState;
  hands: number[];
  wins: number[];
  dealIns: number[];
  riichis: number[];
  riichiWins: number[];
  riichiDealIns: number[];
} | null {
  const [first, ...rest] = events;
  if (!first || first.type !== 'start') return null;
  let state = initialState(first);
  const hands = [0, 0, 0, 0];
  const wins = [0, 0, 0, 0];
  const dealIns = [0, 0, 0, 0];
  const riichis = [0, 0, 0, 0];
  const riichiWins = [0, 0, 0, 0];
  const riichiDealIns = [0, 0, 0, 0];
  for (const e of rest) {
    const next = applyEvent(state, e);
    // 受け付けられなかった出来事（終局後の和了など）は数えない
    const applied = next !== state;
    // 局が終わったときに立直していた人（受け付ける前の状態で見る）
    const inRiichi = state.seats.filter((s) => state.riichi[s]);
    const played = handSeats(state);
    if (applied && e.type === 'win') {
      played.forEach((s) => (hands[s] += 1));
      const winners = new Set(e.winners.map((w) => w.seat).filter((s) => s !== e.loser));
      winners.forEach((s) => (wins[s] += 1));
      if (e.winType === 'ron' && e.loser !== undefined) dealIns[e.loser] += 1;
      for (const s of inRiichi) {
        riichis[s] += 1;
        if (winners.has(s)) riichiWins[s] += 1;
        if (e.winType === 'ron' && e.loser === s) riichiDealIns[s] += 1;
      }
    } else if (applied && e.type === 'draw') {
      played.forEach((s) => (hands[s] += 1));
      for (const s of inRiichi) riichis[s] += 1;
    }
    state = next;
  }
  return { state, hands, wins, dealIns, riichis, riichiWins, riichiDealIns };
}

/** 対局の記録を作る（partial：途中で終えた対局を、今の点数で入れるとき） */
export function makeGameRecord(events: readonly GameEvent[], now: number, partial = false): GameRecord | null {
  const counted = countStats(events);
  if (!counted) return null;
  const { state, hands, wins, dealIns, riichis, riichiWins, riichiDealIns } = counted;
  const fr = finalResult(state);
  return {
    id: events[0].id,
    endedAt: now,
    players: state.rules.players,
    ...(state.rules.fourPlayerSanma ? { fourPlayerSanma: true } : {}),
    length: state.rules.length,
    partial,
    results: state.seats.map((seat) => ({
      key: playerKey(state.names[seat], seat),
      name: displayName(state.names[seat], seat),
      seat,
      rank: fr.order.indexOf(seat) + 1,
      raw: fr.scores[seat],
      points: fr.points[seat],
      hands: hands[seat],
      wins: wins[seat],
      dealIns: dealIns[seat],
      riichis: riichis[seat],
      riichiWins: riichiWins[seat],
      riichiDealIns: riichiDealIns[seat],
    })),
  };
}

export function newSession(startedAt: number): Session {
  return { schemaVersion: SESSION_SCHEMA_VERSION, id: `s-${startedAt.toString(36)}`, startedAt, games: [] };
}

/** 記録の中身が同じか（終局時刻は比べない） */
function sameRecord(a: GameRecord, b: GameRecord): boolean {
  const strip = (r: GameRecord) => JSON.stringify({ ...r, endedAt: 0 });
  return strip(a) === strip(b);
}

/**
 * 今の対局の状態に合わせて、1日分の記録を付け外しする。
 * - 終局していれば記録する（対局のIDで上書きするので1件だけ）。1日分がなければ作る。
 * - 終局していなければ、その対局の記録を外す（取り消したとき）。
 * - 過去の集計にすでにある対局（読み込んだ古い対局）は、何もしない。
 * 変わらないときは、渡された session をそのまま返す。
 */
export function syncSession(
  session: Session | null,
  history: readonly Session[],
  events: readonly GameEvent[] | null,
  now: number,
): Session | null {
  if (!events || events.length === 0 || events[0].type !== 'start') return session;
  const id = events[0].id;
  if (history.some((h) => h.games.some((g) => g.id === id))) return session;
  const counted = countStats(events);
  if (!counted) return session;
  const index = session ? session.games.findIndex((g) => g.id === id) : -1;

  if (!counted.state.ended) {
    if (!session || index < 0) return session;
    return { ...session, games: session.games.filter((g) => g.id !== id) };
  }

  const existing = index >= 0 ? session!.games[index] : undefined;
  const record = makeGameRecord(events, existing?.endedAt ?? now);
  if (!record) return session;
  if (existing && sameRecord(existing, record)) return session;
  const base = session ?? newSession(events[0].at);
  const games = index >= 0 ? base.games.map((g, i) => (i === index ? record : g)) : [...base.games, record];
  return { ...base, games };
}

/** 今の対局が1日分の中で何回目か（終局前なら記録済みの数＋1） */
export function gameNumber(session: Session | null, gameId: string | undefined): number {
  if (!session) return 1;
  const i = gameId ? session.games.findIndex((g) => g.id === gameId) : -1;
  return i >= 0 ? i + 1 : session.games.length + 1;
}

/** 人ごとの集計 */
export interface PlayerTotal {
  key: string;
  name: string;
  total: number;
  played: number;
  rankCounts: number[];
  avgRank: number;
  hands: number;
  wins: number;
  dealIns: number;
  /** 立直の数を記録している対局での局数（前の版の対局は除く） */
  riichiHands: number;
  riichis: number;
  riichiWins: number;
  riichiDealIns: number;
  /** 合計の順位（同点は同じ順位） */
  place: number;
  /** 同じ順位の人がほかにもいるか */
  tie: boolean;
}

export interface SessionSummaryData {
  /** 収支表・成績表の列の並び（合計の大きい順。順位の一覧と同じ） */
  columns: PlayerTotal[];
  /** 合計の大きい順 */
  ranking: PlayerTotal[];
  games: GameRecord[];
  /** 和了率がいちばん高い人・放銃率がいちばん低い人（同率は全員） */
  bestWinKeys: string[];
  bestDealInKeys: string[];
}

export function rate(n: number, d: number): number | null {
  return d > 0 ? n / d : null;
}

export function formatRate(n: number, d: number): string {
  const r = rate(n, d);
  return r === null ? '—' : `${(Math.round(r * 1000) / 10).toFixed(1)}%`;
}

export function summarize(session: Session): SessionSummaryData {
  const map = new Map<string, PlayerTotal>();
  for (const g of session.games) {
    for (const r of g.results) {
      let p = map.get(r.key);
      if (!p) {
        p = {
          key: r.key,
          name: r.name,
          total: 0,
          played: 0,
          rankCounts: [0, 0, 0, 0],
          avgRank: 0,
          hands: 0,
          wins: 0,
          dealIns: 0,
          riichiHands: 0,
          riichis: 0,
          riichiWins: 0,
          riichiDealIns: 0,
          place: 0,
          tie: false,
        };
        map.set(r.key, p);
      }
      p.name = r.name;
      p.total += r.points;
      p.played += 1;
      p.rankCounts[r.rank - 1] += 1;
      p.avgRank += r.rank;
      p.hands += r.hands;
      p.wins += r.wins;
      p.dealIns += r.dealIns;
      // 前の版の記録（立直の数なし）は、リーチの成績に入れない
      if (r.riichis !== undefined) {
        p.riichiHands += r.hands;
        p.riichis += r.riichis;
        p.riichiWins += r.riichiWins ?? 0;
        p.riichiDealIns += r.riichiDealIns ?? 0;
      }
    }
  }
  // 登場順。合計が同じ人は、先に登場した人を前にする
  const appearance = [...map.values()];
  appearance.forEach((p) => (p.avgRank = p.played > 0 ? p.avgRank / p.played : 0));
  appearance.forEach((p) => {
    p.place = 1 + appearance.filter((q) => q.total > p.total).length;
    p.tie = appearance.some((q) => q !== p && q.total === p.total);
  });
  const ranking = [...appearance].sort((a, b) => b.total - a.total || appearance.indexOf(a) - appearance.indexOf(b));
  const columns = ranking;

  const pick = (value: (p: PlayerTotal) => number | null, better: (a: number, b: number) => boolean) => {
    let best: number | null = null;
    for (const p of columns) {
      const v = value(p);
      if (v !== null && (best === null || better(v, best))) best = v;
    }
    return best === null ? [] : columns.filter((p) => value(p) === best).map((p) => p.key);
  };
  return {
    columns,
    ranking,
    games: session.games,
    bestWinKeys: pick((p) => rate(p.wins, p.hands), (a, b) => a > b),
    bestDealInKeys: pick((p) => rate(p.dealIns, p.hands), (a, b) => a < b),
  };
}

/** 日付・時刻の表示 */
export type DateDisplay = 'datetime' | 'date' | 'none';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayLabel = (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
const timeLabel = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** 集計の画面・画像に出す期間（例：12月1日（月）19:02〜23:15） */
export function formatPeriod(session: Session, mode: DateDisplay): string {
  if (mode === 'none') return '';
  const start = new Date(session.startedAt);
  if (mode === 'date') return dayLabel(start);
  const endAt = session.endedAt ?? session.games[session.games.length - 1]?.endedAt;
  if (endAt === undefined) return `${dayLabel(start)}${timeLabel(start)}〜`;
  const end = new Date(endAt);
  return `${dayLabel(start)}${timeLabel(start)}〜${sameDay(start, end) ? '' : dayLabel(end)}${timeLabel(end)}`;
}

/** 短い期間の表示（コピーの文字・一覧用。例：12/1 19:02〜） */
export function formatShortPeriod(session: Session, mode: DateDisplay): string {
  if (mode === 'none') return '';
  const d = new Date(session.startedAt);
  const day = `${d.getMonth() + 1}/${d.getDate()}`;
  return mode === 'date' ? day : `${day} ${timeLabel(d)}〜`;
}

export function placeLabel(p: PlayerTotal): string {
  return `${p.place}位${p.tie ? 'タイ' : ''}`;
}

/** LINE などに貼る文字 */
export function sessionText(session: Session, mode: DateDisplay): string {
  const s = summarize(session);
  const when = formatShortPeriod(session, mode);
  const lines: string[] = [];
  lines.push(`${when ? `${when} の` : ''}結果（${session.games.length}回・1000点単位）`);
  for (const p of s.ranking) {
    lines.push(`${placeLabel(p)} ${p.name} ${formatPoints(p.total)}（${p.played}戦）`);
  }
  lines.push('');
  session.games.forEach((g, i) => {
    const sorted = [...g.results].sort((a, b) => a.rank - b.rank);
    lines.push(`第${i + 1}回${g.partial ? '（途中終了）' : ''} ${sorted.map((r) => `${r.name}${formatPoints(r.points)}`).join(' ')}`);
  });
  lines.push('');
  lines.push('【成績】');
  for (const p of s.columns) {
    lines.push(`${p.name} 和了${p.wins}/${p.hands}局(${formatRate(p.wins, p.hands)}) 放銃${p.dealIns}(${formatRate(p.dealIns, p.hands)})`);
  }
  lines.push('');
  lines.push('【リーチ】');
  for (const p of s.columns) {
    lines.push(
      `${p.name} リーチ${p.riichis}回(${formatRate(p.riichis, p.riichiHands)}) 和了${formatRate(p.riichiWins, p.riichis)} 放銃${formatRate(p.riichiDealIns, p.riichis)}`,
    );
  }
  return lines.join('\n');
}

/** 一覧用の要約（例：12/1 19:02〜 4回 トップ：あきら +62） */
export function sessionHeadline(session: Session, mode: DateDisplay): string {
  const s = summarize(session);
  const top = s.ranking[0];
  const when = formatShortPeriod(session, mode);
  return `${when ? `${when} ` : ''}${session.games.length}回${top ? ` トップ：${top.name} ${formatPoints(top.total)}` : ''}`;
}
