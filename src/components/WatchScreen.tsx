import { Component, useEffect, useState, type ReactNode } from 'react';
import type { Seat } from '../domain/events';
import { othersFrom, parseShareView, type SharedSeat, type ShareView } from '../domain/share';
import { useWakeLock } from '../hooks/useWakeLock';
import { loadFirebase } from '../sharing/client';

/** 参加者のスマホに覚えておく、自分の名前（卓のスマホのデータとは別のキー） */
const ME_KEY = 'mjsk.watch.me';
/** 見ているだけ */
const NONE = '\u0000none';
const STALE_MS = 2 * 60_000;
const EXPIRE_MS = 24 * 3600_000;

const loadMe = (): string | null => {
  try {
    return localStorage.getItem(ME_KEY);
  } catch {
    return null;
  }
};
const saveMe = (v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(ME_KEY);
    else localStorage.setItem(ME_KEY, v);
  } catch {
    // 覚えられなくても見られる
  }
};

const seatOf = (view: ShareView, s: Seat): SharedSeat | undefined => view.seats[String(s) as '0'];
const activeSeats = (view: ShareView): Seat[] => ([0, 1, 2, 3] as Seat[]).filter((s) => seatOf(view, s));
const WIND_ORDER = ['東', '南', '西', '北'];
const pad = (n: number) => String(n).padStart(2, '0');
const timeLabel = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

type Phase = { kind: 'loading' } | { kind: 'live' } | { kind: 'ended' } | { kind: 'broken' } | { kind: 'error' };

/** 参加者のスマホ：見るだけの画面 */
function WatchScreen({ roomId }: { roomId: string }) {
  const [view, setView] = useState<ShareView | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [connected, setConnected] = useState(true);
  const [me, setMe] = useState<string | null>(loadMe);
  const [now, setNow] = useState(() => Date.now());
  useWakeLock(true);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    let stops: (() => void)[] = [];
    let cancelled = false;
    loadFirebase().then(
      (fb) => {
        if (cancelled) return;
        stops.push(
          fb.watchRoom(
            roomId,
            ({ view: raw, updatedAt: at }) => {
              if (raw === null || (at !== null && Date.now() - at > EXPIRE_MS)) {
                setPhase({ kind: 'ended' });
                return;
              }
              const v = parseShareView(raw);
              if (!v) {
                setPhase({ kind: 'broken' });
                return;
              }
              setView(v);
              setUpdatedAt(at);
              setNow(Date.now());
              setPhase({ kind: 'live' });
            },
            () => setPhase({ kind: 'error' }),
          ),
        );
        stops.push(fb.watchConnected(setConnected));
      },
      () => !cancelled && setPhase({ kind: 'error' }),
    );
    return () => {
      cancelled = true;
      stops.forEach((s) => s());
      stops = [];
    };
  }, [roomId]);

  const choose = (v: string | null) => {
    saveMe(v);
    setMe(v);
  };

  if (!view) {
    return (
      <div className="watch">
        <h1 className="watch-title">点数を見る</h1>
        <p className="watch-message">
          {phase.kind === 'loading' && 'つないでいます…'}
          {phase.kind === 'ended' && '共有は終わりました'}
          {phase.kind === 'broken' && '読めないデータです。卓のスマホで QR を出し直してもらってください'}
          {phase.kind === 'error' && 'つなげませんでした。ネットにつながっているか確かめて、読み込み直してください'}
        </p>
      </div>
    );
  }

  const seats = activeSeats(view);
  const named = seats.filter((s) => seatOf(view, s)!.name);
  const mySeat = me && me !== NONE ? named.find((s) => seatOf(view, s)!.name === me) : undefined;
  const choosing = me === null || (me !== NONE && mySeat === undefined);
  const ended = phase.kind === 'ended';
  const stale = !ended && updatedAt !== null && now - updatedAt > STALE_MS;

  if (choosing && !ended) {
    return (
      <div className="watch">
        <h1 className="watch-title">あなたはどの人ですか？</h1>
        <p className="watch-message small">選ぶと、自分との点差が出ます（このスマホに覚えておきます）</p>
        <div className="watch-choose">
          {named.map((s) => (
            <button key={s} type="button" className="btn big" onClick={() => choose(seatOf(view, s)!.name)}>
              {seatOf(view, s)!.name}
            </button>
          ))}
          <button type="button" className="btn big outlined" onClick={() => choose(NONE)}>
            見ているだけ
          </button>
        </div>
      </div>
    );
  }

  const order =
    mySeat !== undefined
      ? [mySeat, ...othersFrom(view, mySeat)]
      : [...seats].sort((a, b) => WIND_ORDER.indexOf(seatOf(view, a)!.wind) - WIND_ORDER.indexOf(seatOf(view, b)!.wind));
  const top = Math.max(...seats.map((s) => seatOf(view, s)!.score));
  const REL = ['', '下家', '対面', '上家'];

  return (
    <div className={`watch ${ended ? 'ended' : ''}`}>
      <header className="watch-head">
        <span className="watch-round">{view.round}</span>
        <span>{view.honba}本場</span>
        <span>供託{view.kyotaku}</span>
        {view.ended && <span className="watch-tag">終局</span>}
      </header>
      {ended && <p className="watch-banner">共有は終わりました（最後の点数を表示しています）</p>}
      {!ended && !connected && <p className="watch-banner warn">つながっていません</p>}
      {!ended && connected && stale && <p className="watch-banner warn">少し前の点数です</p>}
      <ol className="watch-list">
        {order.map((s, i) => {
          const p = seatOf(view, s)!;
          const isMe = s === mySeat;
          const diff = mySeat !== undefined ? seatOf(view, mySeat)!.score - p.score : p.score - top;
          const rel = mySeat !== undefined && !isMe ? REL[(s - mySeat + 4) % 4] : '';
          return (
            <li key={s} className={`watch-row ${isMe ? 'me' : ''}`}>
              <span className={`watch-wind ${p.dealer ? 'dealer' : ''}`}>{p.wind}</span>
              <span className="watch-name">
                {p.name || `${p.wind}家`}
                {isMe && <small>あなた</small>}
                {rel && <small>{rel}</small>}
                {p.dealer && <small className="dealer-tag">親</small>}
                {p.riichi && <small className="riichi-tag">リーチ</small>}
              </span>
              <span className="watch-score">{p.score.toLocaleString('ja-JP')}</span>
              {!isMe && (
                <span className={`watch-diff ${diff > 0 ? 'plus' : diff < 0 ? 'minus' : ''}`}>
                  {mySeat !== undefined ? signed(diff) : i === 0 || diff === 0 ? 'トップ' : signed(diff)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {mySeat !== undefined && <p className="watch-note">差は「自分の点数 − その人の点数」</p>}
      <footer className="watch-foot">
        {view.last && <p className="watch-last">直前：{view.last}</p>}
        {updatedAt !== null && <p className="watch-time">{timeLabel(updatedAt)} 更新</p>}
        <button type="button" className="btn small" onClick={() => choose(null)}>
          名前を選び直す
        </button>
      </footer>
    </div>
  );
}

/**
 * 見る画面のエラー表示。対局用のエラー画面（データを退避して初めから）は使わず、
 * このスマホにある自分の対局データには触れない。
 */
class WatchErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="watch">
        <h1 className="watch-title">表示できませんでした</h1>
        <p className="watch-message">卓のスマホで QR を出し直してもらい、読み直してください。</p>
      </div>
    );
  }
}

/** 見る画面の入り口（部屋番号の形が違えば、Firebase を読み込まずに断る） */
export function WatchRoot({ roomId }: { roomId: string | null }) {
  if (!roomId) {
    return (
      <div className="watch">
        <h1 className="watch-title">URL が正しくありません</h1>
        <p className="watch-message">卓のスマホに出ている QR を、もう一度読み取ってください。</p>
      </div>
    );
  }
  return (
    <WatchErrorBoundary>
      <WatchScreen roomId={roomId} />
    </WatchErrorBoundary>
  );
}
