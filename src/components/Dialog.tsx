import type { ReactNode } from 'react';
import { Rotated } from './Rotated';

/**
 * 画面全体を覆う入力画面。deg の向きに回して表示する。
 * ステータスバーやホームバーにかからないよう、セーフエリアを除いた枠の中に置く。
 * 背景を押しても閉じない（卓上で誤って触れるため）。
 */
export function Dialog({
  deg,
  title,
  onClose,
  children,
  footer,
  className,
}: {
  deg: number;
  /** 'split'：高さが足りないとき（横向き）は、本文を左・下のボタンを右に並べる */
  className?: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="overlay-safe">
        <Rotated deg={deg} className="dialog-rot">
          <div className={className ? `dialog ${className}` : 'dialog'}>
            <header className="dialog-header">
              <h2>{title}</h2>
              <button type="button" className="dialog-close" onClick={onClose} aria-label="閉じる">
                ✕
              </button>
            </header>
            <div className="dialog-body">{children}</div>
            {footer && <footer className="dialog-footer">{footer}</footer>}
          </div>
        </Rotated>
      </div>
    </div>
  );
}
