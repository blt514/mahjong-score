import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameEvent } from '../domain/events';
import { describeEvent, replay, type GameState } from '../domain/game';
import { isShareExpired, newRoomId, nextSentAt, ROOM_ID_PATTERN, shareView } from '../domain/share';
import { loadFirebase } from './client';

/** 卓のスマホに覚えておく共有の状態 */
interface ShareMemo {
  /** 共有中の部屋（共有していなければ null） */
  roomId: string | null;
  /** 作った部屋の番号（消し忘れを後で消すため） */
  created: string[];
  /** 最後に送れたときの、送り始めた時刻（共有を始めた時刻を含む）。切り忘れの判定に使う。前の版の記録にはないので null */
  lastSentAt: number | null;
}

const KEY = 'mjsk.share';

/** 最後の更新からこの時間がたった部屋は、誰でも消せる（database.rules.json） */
const ROOM_OPEN_MS = 24 * 3600_000;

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
  /** 今の memo（書き換えは update だけで行う） */
  const memoRef = useRef(memo);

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
    const next = () => setBeat((b) => b + 1);
    const t = window.setInterval(next, 60_000);
    // 画面に戻ったら、次の1分を待たずに切り忘れを確かめる
    const onVisible = () => {
      if (document.visibilityState === 'visible') next();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [roomId]);

  // 開いたときに、消し残した部屋を片付ける（なければ Firebase は読み込まない）
  useEffect(() => {
    void cleanup();
  }, []);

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
        if (cancelled) return;
        // 待っている間にスマホが眠っていたかもしれないので、送る直前にもう一度確かめる
        const sentAt = Date.now();
        if (isShareExpired(memoRef.current.lastSentAt, sentAt)) {
          void stop();
          return;
        }
        try {
          await fb.writeRoom(roomId, view);
          const m = memoRef.current;
          if (m.roomId === roomId) update({ ...m, lastSentAt: nextSentAt(m.lastSentAt, sentAt) });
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

  /** 覚えておく一覧から部屋を外す */
  const forget = (id: string) =>
    update({ ...memoRef.current, created: memoRef.current.created.filter((x) => x !== id) });

  /** 消し残した自分の部屋を消す（共有中の部屋は除く）。消せたものから順に、覚えておく一覧から外す */
  const cleanup = async () => {
    const { created, roomId: keep, lastSentAt } = memoRef.current;
    const ids = created.filter((id) => id !== keep);
    if (ids.length === 0) return;
    // どの部屋も24時間より前のものなら誰でも消せるので、断られるのは、もう部屋がないとき
    const allOld = lastSentAt !== null && Date.now() - lastSentAt >= ROOM_OPEN_MS;
    try {
      const fb = await loadFirebase();
      for (const id of ids) {
        try {
          await fb.deleteRoom(id);
          forget(id);
        } catch (e) {
          if (allOld && fb.isPermissionDenied(e)) forget(id);
        }
      }
    } catch {
      // 片付けられなければ、次に開いたときか、次に共有を始めるときに消す
    }
  };

  const start = () => {
    const id = newRoomId();
    setNotice(undefined);
    update({ roomId: id, created: [...memoRef.current.created, id], lastSentAt: Date.now() });
    // ネットがないと片付けは終わらないので、待たずに共有を始める
    void cleanup();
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
      forget(id);
    } catch {
      // 消せなかった部屋は覚えておき、次に開いたときか、次に共有を始めるときに消す
    }
  };

  return { roomId, status, notice, clearNotice: () => setNotice(undefined), start, stop };
}
