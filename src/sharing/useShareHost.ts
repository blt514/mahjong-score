import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameEvent } from '../domain/events';
import { describeEvent, replay, type GameState } from '../domain/game';
import { isShareExpired, newRoomId, ROOM_ID_PATTERN, shareView } from '../domain/share';
import { loadFirebase } from './client';

/** 卓のスマホに覚えておく共有の状態 */
interface ShareMemo {
  /** 共有中の部屋（共有していなければ null） */
  roomId: string | null;
  /** 作った部屋の番号（消し忘れを後で消すため） */
  created: string[];
  /** 最後に送れた時刻（共有を始めた時刻を含む）。切り忘れの判定に使う。前の版の記録にはないので null */
  lastSentAt: number | null;
}

const KEY = 'mjsk.share';

function loadMemo(): ShareMemo {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ShareMemo> | null;
    const ok = (id: unknown): id is string => typeof id === 'string' && ROOM_ID_PATTERN.test(id);
    return {
      roomId: ok(x?.roomId) ? x.roomId : null,
      created: Array.isArray(x?.created) ? x.created.filter(ok).slice(-20) : [],
      lastSentAt: typeof x?.lastSentAt === 'number' && Number.isFinite(x.lastSentAt) ? x.lastSentAt : null,
    };
  } catch {
    return { roomId: null, created: [], lastSentAt: null };
  }
}

function saveMemo(m: ShareMemo) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // 保存できなくても共有は続ける
  }
}

/** 直前の出来事の説明 */
function lastText(events: GameEvent[]): string {
  if (events.length <= 1) return '対局開始';
  const before = replay(events.slice(0, -1));
  return before ? describeEvent(before, events[events.length - 1]) : '';
}

export type ShareStatus = 'off' | 'sending' | 'sent' | 'error';

/**
 * 卓のスマホ：共有中なら、点数が動くたびに部屋を書き換える（続けて動いたときは0.3秒まとめる）。
 * アプリを開き直しても、共有中なら続ける。ただし最後に送ってから12時間たっていたら、切り忘れとみなして共有をやめ、部屋を消す。
 */
export function useShareHost(state: GameState | null, events: GameEvent[] | null, gameNo: number) {
  const [memo, setMemo] = useState<ShareMemo>(loadMemo);
  const [status, setStatus] = useState<ShareStatus>(memo.roomId ? 'sending' : 'off');
  const [notice, setNotice] = useState<string | undefined>();
  const memoRef = useRef(memo);
  memoRef.current = memo;

  const update = (m: ShareMemo) => {
    memoRef.current = m;
    saveMemo(m);
    setMemo(m);
  };

  const roomId = memo.roomId;
  const view = useMemo(
    () => (roomId && state && events ? shareView(state, lastText(events), events.length, gameNo) : null),
    [roomId, state, events, gameNo],
  );
  const viewKey = view ? JSON.stringify(view) : '';

  // 点数が変わらなくても1分ごとに書き直す（参加者の画面で「少し前の点数です」が出ないように。出来事の数は同じなので光らない）
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (!roomId) return;
    const t = window.setInterval(() => setBeat((b) => b + 1), 60_000);
    return () => window.clearInterval(t);
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    // 書く前に確かめる（開き直したときも、開いたまま長く置いて戻ったときも、前の参加者に新しい点数を見せない）
    if (isShareExpired(memoRef.current.lastSentAt, Date.now())) {
      void stop();
      return;
    }
    if (!view) return;
    setStatus('sending');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const fb = await loadFirebase();
        try {
          await fb.writeRoom(roomId, view);
          if (memoRef.current.roomId === roomId) update({ ...memoRef.current, lastSentAt: Date.now() });
          if (!cancelled) setStatus('sent');
        } catch (e) {
          if (cancelled) return;
          if (fb.isPermissionDenied(e)) {
            // 匿名の利用者が変わり、前の部屋に書けなくなった。新しい部屋に移る
            const next = newRoomId();
            const m = memoRef.current;
            update({ roomId: next, created: [...m.created, next], lastSentAt: Date.now() });
            setNotice('QR が変わりました。参加者に読み直してもらってください');
          } else setStatus('error');
        }
      } catch {
        if (!cancelled) setStatus('error');
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // view の中身が変わったときと、1分ごとに書く
  }, [roomId, viewKey, beat]);

  /** 消し忘れた自分の部屋を消す（消せたものは覚えておく一覧から外す） */
  const cleanup = async (keep: string | null) => {
    const fb = await loadFirebase();
    const left: string[] = [];
    for (const id of memoRef.current.created) {
      if (id === keep) continue;
      try {
        await fb.deleteRoom(id);
      } catch {
        left.push(id);
      }
    }
    return left;
  };

  const start = async () => {
    const id = newRoomId();
    let left = memoRef.current.created;
    try {
      left = await cleanup(null);
    } catch {
      // 片付けに失敗しても共有は始める
    }
    setNotice(undefined);
    update({ roomId: id, created: [...left, id], lastSentAt: Date.now() });
  };

  const stop = async () => {
    const id = memoRef.current.roomId;
    update({ ...memoRef.current, roomId: null });
    setStatus('off');
    setNotice(undefined);
    if (!id) return;
    try {
      const fb = await loadFirebase();
      await fb.deleteRoom(id);
      update({ ...memoRef.current, created: memoRef.current.created.filter((x) => x !== id) });
    } catch {
      // 消せなかった部屋は覚えておき、次に共有を始めるときに消す
    }
  };

  return { roomId, status, notice, clearNotice: () => setNotice(undefined), start, stop };
}
