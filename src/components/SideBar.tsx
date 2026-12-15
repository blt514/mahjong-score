import type { DiffView } from '../storage/persist';

/**
 * 横長の対局画面の右端のボタン。よく使う流局・取り消しを、メニューを開かずに押せるようにする。
 * 終局したら、流局の場所は「結果」になる（押しても何も確定しない）。
 */
export function SideBar({
  ended,
  canUndo,
  diffView,
  onDraw,
  onResult,
  onUndo,
  onMenu,
  onDiffView,
}: {
  ended: boolean;
  canUndo: boolean;
  /** 点差の切り替え。出さないとき（点差を出さない設定・終局後・下の席が空席）は undefined */
  diffView?: DiffView;
  onDraw: () => void;
  onResult: () => void;
  onUndo: () => void;
  onMenu: () => void;
  onDiffView: (v: DiffView) => void;
}) {
  return (
    <div className="side-bar">
      {ended ? (
        <button type="button" className="btn side-main result" onClick={onResult}>
          結果
        </button>
      ) : (
        <button type="button" className="btn primary side-main" onClick={onDraw}>
          流局
        </button>
      )}
      <button type="button" className="btn" disabled={!canUndo} onClick={onUndo}>
        取り消し
      </button>
      <button type="button" className="btn" onClick={onMenu}>
        メニュー
      </button>
      {diffView && <DiffToggle value={diffView} onChange={onDiffView} className="btn" />}
    </div>
  );
}

/** 点差の切り替え（自分｜全員）。どこを押しても、もう一方に変わる */
export function DiffToggle({ value, onChange, className }: { value: DiffView; onChange: (v: DiffView) => void; className: string }) {
  return (
    <button
      type="button"
      className={`${className} diff-toggle`}
      aria-label={`点差の表示：今は${value === 'self' ? '自分との差' : '全員の差'}。押すと切り替え`}
      onClick={() => onChange(value === 'self' ? 'all' : 'self')}
    >
      <span>点差</span>
      <span className="diff-choice" aria-hidden="true">
        <span className={value === 'self' ? 'on' : ''}>自分</span>
        <span className={value === 'all' ? 'on' : ''}>全員</span>
      </span>
    </button>
  );
}
