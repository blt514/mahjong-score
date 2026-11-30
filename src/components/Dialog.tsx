import type { ReactNode } from 'react';
import { Rotated } from './Rotated';

/** 画面全体を覆う入力画面。deg の向きに回して表示する */
export function Dialog({
  deg,
  title,
  onClose,
  children,
  footer,
}: {
  deg: number;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <Rotated deg={deg}>
        <div className="dialog">
          <header className="dialog-header">
            <h2>{title}</h2>
            <button type="button" className="btn ghost" onClick={onClose} aria-label="閉じる">
              ✕
            </button>
          </header>
          <div className="dialog-body">{children}</div>
          {footer && <footer className="dialog-footer">{footer}</footer>}
        </div>
      </Rotated>
    </div>
  );
}
