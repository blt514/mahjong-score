import type { CSSProperties, ReactNode } from 'react';
import type { Seat } from '../domain/events';

/** 席に座った人から正面に読める回転角度（0=下、1=右、2=上、3=左） */
export function seatRotation(seat: Seat): number {
  return [0, -90, 180, 90][seat];
}

/**
 * 親要素いっぱいに広がり、中身を deg 度回転して表示する。
 * 横向き（±90度）のときは幅と高さを入れ替える。親要素には container-type: size が必要。
 */
export function Rotated({
  deg,
  className,
  children,
  style,
}: {
  deg: number;
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const sideways = Math.abs(deg) % 180 === 90;
  return (
    <div
      className={`rotated ${className ?? ''}`}
      style={{
        width: sideways ? '100cqh' : '100cqw',
        height: sideways ? '100cqw' : '100cqh',
        transform: `translate(-50%, -50%) rotate(${deg}deg)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
