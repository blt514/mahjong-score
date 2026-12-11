import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';

/** 長押しと見なす長さ（肘や手が触れただけで決まらないよう、少し長め） */
export const LONG_PRESS_MS = 700;
/** 押していることを見せ始めるまでの長さ（普通のタップでは何も出さない） */
export const PRESS_FEEDBACK_MS = 150;
/** これ以上指が動いたら、長押しをやめる（画面の上での距離） */
const MOVE_TOLERANCE_PX = 10;

/** idle＝押していない、pressing＝押している（見た目を出す）、done＝長押しが決まった */
export type PressPhase = 'idle' | 'pressing' | 'done';

/**
 * 長押しを見分ける。指ごと（pointerId）に分けて扱い、
 * 指が動いたとき・2本目の指が触れたとき・OS が操作を取り消したときはやめる。
 * 長押しが決まったあとの click（指を離したときのタップ）は止める。
 */
export function useLongPress(onLongPress: (() => void) | undefined) {
  const [phase, setPhase] = useState<PressPhase>('idle');
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const timers = useRef<number[]>([]);
  const fired = useRef(false);
  const callback = useRef(onLongPress);
  callback.current = onLongPress;

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const cancel = () => {
    clearTimers();
    pointer.current = null;
    setPhase('idle');
  };
  useEffect(() => clearTimers, []);

  if (!onLongPress) return { phase: 'idle' as PressPhase, handlers: {} };

  const handlers = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // 2本目の指が触れたら、長押しをやめる
      if (pointer.current) {
        cancel();
        return;
      }
      fired.current = false;
      pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      timers.current.push(
        window.setTimeout(() => setPhase('pressing'), PRESS_FEEDBACK_MS),
        window.setTimeout(() => {
          clearTimers();
          pointer.current = null;
          fired.current = true;
          setPhase('done');
          callback.current?.();
          timers.current.push(window.setTimeout(() => setPhase('idle'), 400));
        }, LONG_PRESS_MS),
      );
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const p = pointer.current;
      if (!p || p.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (pointer.current?.id === e.pointerId) cancel();
    },
    onPointerCancel: (e: ReactPointerEvent) => {
      if (pointer.current?.id === e.pointerId) cancel();
    },
    // 長押しで iPhone や Android のメニューが出ないようにする
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
    // 長押しが決まったあと、指を離したときのタップでメニューを開かない
    onClickCapture: (e: ReactMouseEvent) => {
      if (fired.current) {
        fired.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
  return { phase, handlers };
}
