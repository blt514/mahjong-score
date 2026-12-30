import { Fragment, useState } from 'react';
import { formatPoints } from '../domain/game';
import {
  formatPeriod,
  formatRate,
  formatShortPeriod,
  placeLabel,
  sessionText,
  summarize,
  type DateDisplay,
  type Session,
} from '../domain/session';
import { imageFileName, renderScoreSheet, shareOrDownload } from './scoreSheetImage';

const signClass = (n: number) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');

/** 1日分の集計（順位の一覧・収支表・成績表） */
export function SessionSummary({
  session,
  dateDisplay,
  justEnded,
  onCycleDate,
  onClose,
  onUndoEnd,
  onDelete,
}: {
  session: Session;
  dateDisplay: DateDisplay;
  /** 終了した直後か（「終了を取り消す」を出す） */
  justEnded: boolean;
  onCycleDate: () => void;
  onClose: () => void;
  onUndoEnd?: () => void;
  /** 過去の結果から開いたときだけ */
  onDelete?: () => void;
}) {
  const [openGame, setOpenGame] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sum = summarize(session);
  const cols = sum.columns;
  const period = formatPeriod(session, dateDisplay);

  const copy = async () => {
    const text = sessionText(session, dateDisplay);
    try {
      await navigator.clipboard.writeText(text);
      setMessage('コピーしました');
    } catch {
      setMessage('コピーできませんでした');
    }
  };

  const saveImage = async () => {
    setBusy(true);
    setMessage('');
    try {
      const blob = await renderScoreSheet(session, dateDisplay);
      const r = await shareOrDownload(blob, imageFileName(session));
      if (r === 'downloaded') setMessage('画像を保存しました');
    } catch {
      setMessage('画像を作れませんでした');
    } finally {
      setBusy(false);
    }
  };

  const shortDate = formatShortPeriod(session, dateDisplay === 'none' ? 'date' : dateDisplay);

  return (
    <div className="summary-screen">
      <div className="summary-safe">
        <div className="summary-page">
          <header className="summary-header">
            <div>
              <h1>{justEnded ? '今日の結果' : '結果'}</h1>
              <button
                type="button"
                className="date-toggle"
                onClick={onCycleDate}
                aria-label="日付・時刻の表示を切り替える"
              >
                {period || '日付を表示しない'}
                <span className="date-count">・{session.games.length}回</span>
              </button>
            </div>
          </header>

          <section aria-label="順位">
            <ol className="ranking">
              {sum.ranking.map((p) => (
                <li key={p.key} className={p.place === 1 ? 'top' : ''}>
                  <span className="ranking-place">{placeLabel(p)}</span>
                  <span className="ranking-name">{p.name}</span>
                  <span className={`ranking-total ${signClass(p.total)}`}>{formatPoints(p.total)}</span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-label="収支">
            <h2 className="summary-h2">収支</h2>
            <p className="legend">
              数字＝1000点単位（ウマ・オカ込み）／太字＝1着／空欄＝休み／途中＝途中終了（その時点の点数）／回を押すと素点
            </p>
            <div className="sheet-scroll">
              <table className="sheet" style={{ minWidth: 34 + 58 * cols.length }}>
                <thead>
                  <tr>
                    <th className="col-no">回</th>
                    {cols.map((p) => (
                      <th key={p.key}>{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {session.games.map((g, gi) => (
                    <Fragment key={g.id}>
                      <tr
                        className={`game-row ${gi % 2 === 1 ? 'zebra' : ''} ${openGame === gi ? 'open' : ''}`}
                        onClick={() => setOpenGame(openGame === gi ? null : gi)}
                        aria-expanded={openGame === gi}
                      >
                        <th className="col-no">
                          {gi + 1}
                          {g.partial && <span className="partial-mark">途中</span>}
                          <span className="row-chevron" aria-hidden="true">
                            ›
                          </span>
                        </th>
                        {cols.map((p) => {
                          const r = g.results.find((x) => x.key === p.key);
                          return (
                            <td key={p.key} className={r ? signClass(r.points) : 'rest'}>
                              {r && (
                                <span className={r.rank === 1 ? 'cell-points first' : 'cell-points'}>
                                  {formatPoints(r.points)}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      {openGame === gi && (
                        <tr className="detail-row">
                          <td colSpan={cols.length + 1}>
                            第{gi + 1}回（{g.length === 'tonpu' ? '東風' : '半荘'}・{g.fourPlayerSanma ? '4人三麻' : g.players === 3 ? '三麻' : '4人'}
                            {g.partial ? '・途中終了' : ''}）：
                            {[...g.results]
                              .sort((a, b) => a.rank - b.rank)
                              .map((r) => `${r.rank}着 ${r.name} ${r.raw.toLocaleString()}点`)
                              .join('　')}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th className="col-no">合計</th>
                    {cols.map((p) => (
                      <td key={p.key} className={signClass(p.total)}>
                        {formatPoints(p.total)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section aria-label="成績">
            <h2 className="summary-h2">成績</h2>
            <p className="legend">
              局数＝その人が座っていた局の、和了と流局の数（途中流局は含みません）／★＝和了率がいちばん高い人・放銃率がいちばん低い人
            </p>
            <div className="sheet-scroll no-max-height">
              <table className="sheet stats">
                <thead>
                  <tr>
                    <th className="col-name" />
                    <th>局数</th>
                    <th>和了</th>
                    <th>和了率</th>
                    <th>放銃</th>
                    <th>放銃率</th>
                  </tr>
                </thead>
                <tbody>
                  {cols.map((p, i) => (
                    <tr key={p.key} className={i % 2 === 1 ? 'zebra' : ''}>
                      <th className="col-name">{p.name}</th>
                      <td>{p.hands}</td>
                      <td>{p.wins}</td>
                      <td className={sum.bestWinKeys.includes(p.key) ? 'best' : ''}>
                        {formatRate(p.wins, p.hands)}
                        {sum.bestWinKeys.includes(p.key) && <span className="star"> ★</span>}
                      </td>
                      <td>{p.dealIns}</td>
                      <td className={sum.bestDealInKeys.includes(p.key) ? 'best' : ''}>
                        {formatRate(p.dealIns, p.hands)}
                        {sum.bestDealInKeys.includes(p.key) && <span className="star"> ★</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-label="リーチ">
            <h2 className="summary-h2">リーチ</h2>
            <p className="legend">リーチ後和了率・放銃率＝リーチした局のうちの割合／—＝記録なし（前の版の対局）またはリーチなし</p>
            <div className="sheet-scroll no-max-height">
              <table className="sheet stats riichi">
                <thead>
                  <tr>
                    <th className="col-name" />
                    <th>
                      リーチ
                      <br />
                      回数
                    </th>
                    <th>
                      リーチ
                      <br />
                      率
                    </th>
                    <th>
                      リーチ後
                      <br />
                      和了率
                    </th>
                    <th>
                      リーチ後
                      <br />
                      放銃率
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {cols.map((p, i) => (
                    <tr key={p.key} className={i % 2 === 1 ? 'zebra' : ''}>
                      <th className="col-name">{p.name}</th>
                      <td>{p.riichiHands > 0 ? p.riichis : '—'}</td>
                      <td>{formatRate(p.riichis, p.riichiHands)}</td>
                      <td>{formatRate(p.riichiWins, p.riichis)}</td>
                      <td>{formatRate(p.riichiDealIns, p.riichis)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="summary-actions">
            <button type="button" className="btn primary wide" disabled={busy} onClick={saveImage}>
              {busy ? '画像を作っています…' : '画像で保存'}
              <small>LINEにそのまま送れます</small>
            </button>
            <button type="button" className="btn wide" onClick={copy}>
              結果をコピー
              <small>文字で貼り付けられます</small>
            </button>
            {message && (
              <p className="hint" role="status">
                {message}
              </p>
            )}
            <button type="button" className="btn wide" onClick={onClose}>
              閉じる
            </button>
          </div>

          {justEnded && onUndoEnd && (
            <div className="undo-end">
              <button type="button" className="text-button" onClick={onUndoEnd}>
                終了を取り消して対局に戻る
              </button>
              <span className="hint">「閉じる」を押すと取り消せなくなります</span>
            </div>
          )}

          {onDelete && (
            <div className="delete-area">
              {confirmDelete ? (
                <>
                  <p className="warning">
                    {shortDate} {session.games.length}回分の結果を削除します。元に戻せません。
                  </p>
                  <div className="row">
                    <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
                      やめる
                    </button>
                    <button type="button" className="btn danger" onClick={onDelete}>
                      削除する
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="text-button danger-text" onClick={() => setConfirmDelete(true)}>
                  この結果を削除
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
