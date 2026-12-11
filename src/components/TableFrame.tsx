import type { ReactNode } from 'react';
import { usePortraitViewport } from '../hooks/useOrientationGuard';
import { Rotated } from './Rotated';

/**
 * 横向きの卓の画面を出すときの回転角度。
 * 横向きを選んでいて画面が縦長なら、画面全体を -90 度回して横長にする。それ以外は回さない。
 * （フックなので、画面を出し分ける早い return より前で呼ぶ）
 */
export function useScreenDeg(landscape: boolean): number {
  const portraitViewport = usePortraitViewport();
  return landscape && portraitViewport ? -90 : 0;
}

/**
 * 横向きの卓の画面の枠（卓のスマホと参加者のスマホで共通）。
 * 枠（app-frame）の大きさに合わせて中身を deg 度回す。根の「app landscape」のクラスは呼ぶ側で付ける。
 */
export function TableFrame({ deg, children }: { deg: number; children: ReactNode }) {
  return (
    <div className="app-frame">
      <Rotated deg={deg}>
        <div className="app-inner">{children}</div>
      </Rotated>
    </div>
  );
}
