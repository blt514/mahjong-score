import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Seat as SeatNo } from '../domain/events';
import {
  parseShareView,
  rotateState,
  shouldFlash,
  toGameState,
  VERSION_MISMATCH,
  type ShareView,
} from '../domain/share';
import { useWakeLock } from '../hooks/useWakeLock';
import { loadFirebase } from '../sharing/client';
import { CenterPanel } from './CenterPanel';
import { Seat } from './Seat';

/** 参加者のスマホに覚えておく、自分の名前（卓のスマホのデータとは別のキー） */
const ME_KEY = 'mjsk.watch.me';
/** 見ているだけ */
const NONE = '\u0000none';
/** 卓のスマホは1分ごとに書き直すので、3分届かなければ「少し前の点数」 */
const STALE_MS = 3 * 60_000;
const EXPIRE_MS = 24 * 3600_000;
/** 新しい入力のとき、直前の出来事と増減を出す長さ（卓の画面と同じ） */
const FLASH_MS = 4000;
const SEATS: SeatNo[] = [0, 1, 2, 3];
const noop = () => {};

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

const pad = (n: number) => String(n).padStart(2, '0');
const timeLabel = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type Phase = 'loading' | 'live' | 'ended' | 'broken' | 'old' | 'error';

/** 参加者のスマホ：卓のスマホと同じ画面を、見るだけで出す */
function WatchScreen({ roomId }: { roomId: string }) {
  const [view, setView] = useState<ShareView | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [connected, setConnected] = useState(true);
  const [me, setMe] = useState<string | null>(loadMe);
  const [now, setNow] = useState(() => Date.now());
  const [flashing, setFlashing] = useState(false);
  const lastN = useRef<number | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  useWakeLock(true);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(flashTimer.current);
    };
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
                setPhase('ended');
                return;
              }
              const v = parseShareView(raw);
              if (v === VERSION_MISMATCH) {
                setPhase('old');
                return;
              }
              if (!v) {
                setPhase('broken');
                return;
              }
              // 新しい入力のときだけ光らせる（初めて読んだとき・同じ値の再送・取り消しでは光らせない）
              if (shouldFlash(lastN.current, v.n)) {
                setFlashing(true);
                window.clearTimeout(flashTimer.current);
                flashTimer.current = window.setTimeout(() => setFlashing(false), FLASH_MS);
              } else if (lastN.current !== null && v.n < lastN.current) {
                setFlashing(false);
              }
              lastN.current = v.n;
              setView(v);
              setUpdatedAt(at);
              setNow(Date.now());
              setPhase('live');
            },
            () => setPhase('error'),
          ),
        );
        stops.push(fb.watchConnected(setConnected));
      },
      () => !cancelled && setPhase('error'),
    );
    return () => {
      cancelled = true;
      stops.forEach((s) => s());
      stops = [];
    };
  }, [roomId]);

  const state = useMemo(() => (view ? toGameState(view) : null), [view]);

  const choose = (v: string | null) => {
    saveMe(v);
    setMe(v);
  };

  if (phase === 'old') {
    return (
      <div className="watch">
        <h1 className="watch-title">アプリを読み込み直してください</h1>
        <p className="watch-message">卓のスマホと、このスマホのアプリの版が違います。</p>
        <button type="button" className="btn big" onClick={() => location.reload()}>
          読み込み直す
        </button>
      </div>
    );
  }

  if (!view || !state) {
    return (
      <div className="watch">
        <h1 className="watch-title">点数を見る</h1>
        <p className="watch-message">
          {phase === 'loading' && 'つないでいます…'}
          {phase === 'ended' && '共有は終わりました'}
          {phase === 'broken' && '読めないデータです。卓のスマホで QR を出し直してもらってください'}
          {phase === 'error' && 'つなげませんでした。ネットにつながっているか確かめて、読み込み直してください'}
        </p>
      </div>
    );
  }

  const named = state.seats.filter((s) => state.names[s].trim());
  const mySeat = me && me !== NONE ? named.find((s) => state.names[s].trim() === me) : undefined;
  const choosing = me === null || (me !== NONE && mySeat === undefined);
  const ended = phase === 'ended';

  if (choosing && !ended) {
    return (
      <div className="watch">
        <h1 className="watch-title">あなたはどの人ですか？</h1>
        <p className="watch-message small">選ぶと、自分の席が画面の下に来ます（このスマホに覚えておきます）</p>
        <div className="watch-choose">
          {named.map((s) => (
            <button key={s} type="button" className="btn big" onClick={() => choose(state.names[s].trim())}>
              {state.names[s].trim()}
            </button>
          ))}
          <button type="button" className="btn big outlined" onClick={() => choose(NONE)}>
            見ているだけ
          </button>
        </div>
      </div>
    );
  }

  // 自分の席が下に来るよう回す（見ているだけの人は、卓のスマホと同じ向き）
  const shown = mySeat !== undefined ? rotateState(state, mySeat) : state;
  const stale = !ended && updatedAt !== null && now - updatedAt > STALE_MS;
  const warning = ended
    ? '共有は終わりました'
    : !connected
      ? 'つながっていません'
      : stale
        ? '少し前の点数です'
        : '';

  return (
    <div className={`app watch-table ${ended ? 'ended' : ''}`}>
      <div className="table">
        {SEATS.map((seat) => (
          <Seat
            key={seat}
            state={shown}
            seat={seat}
            showDelta={flashing && !ended}
            showDiffs
            showRiichiCancel={false}
            onTap={noop}
            onRiichiCancel={noop}
            readOnly
          />
        ))}
        <CenterPanel
          state={shown}
          gameNo={view.gameNo}
          flashText={flashing && !ended && view.last ? view.last : undefined}
          onTap={noop}
          readOnly
        />
      </div>
      <div className="status-line watch-status">
        {warning ? (
          <span className="watch-warn" role="status">
            {warning}
          </span>
        ) : (
          updatedAt !== null && <span>{timeLabel(updatedAt)} 更新</span>
        )}
        <button type="button" className="share-badge" onClick={() => choose(null)}>
          名前を選び直す
        </button>
      </div>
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
