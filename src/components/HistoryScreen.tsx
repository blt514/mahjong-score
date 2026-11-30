import { sessionHeadline, summarize, type DateDisplay, type Session } from '../domain/session';

/** 過去の結果の一覧（新しい順） */
export function HistoryScreen({
  history,
  dateDisplay,
  onOpen,
  onClose,
}: {
  history: Session[];
  dateDisplay: DateDisplay;
  onOpen: (session: Session) => void;
  onClose: () => void;
}) {
  const sorted = [...history].sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt));
  // 一覧では日付がないと見分けられないので、「表示しない」でも日付は出す
  const mode: DateDisplay = dateDisplay === 'none' ? 'date' : dateDisplay;
  return (
    <div className="history-screen">
      <div className="setup-header">
        <h1>過去の結果</h1>
        <button type="button" className="btn small" onClick={onClose}>
          閉じる
        </button>
      </div>
      {sorted.length === 0 ? (
        <p className="hint">まだ結果がありません。「対局を終了する」で集計すると、ここに残ります。</p>
      ) : (
        <ul className="history-list">
          {sorted.map((s) => (
            <li key={s.id}>
              <button type="button" className="history-item" onClick={() => onOpen(s)}>
                <span className="history-title">{sessionHeadline(s, mode)}</span>
                <span className="history-names">
                  {summarize(s)
                    .columns.map((p) => p.name)
                    .join('・')}
                </span>
                <span className="row-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
