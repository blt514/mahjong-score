import type { Seat } from '../domain/events';
import { finalResult, formatPoints, formatSigned, seatName, type GameState } from '../domain/game';
import { Dialog } from './Dialog';

/** 区画をタップしたときのメニュー */
export function SeatMenu({
  state,
  seat,
  deg,
  canRiichi,
  onRiichi,
  onRon,
  onTsumo,
  onClose,
}: {
  state: GameState;
  seat: Seat;
  deg: number;
  canRiichi: boolean;
  onRiichi: () => void;
  onRon: () => void;
  onTsumo: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog deg={deg} title={seatName(state, seat)} onClose={onClose}>
      <div className="menu-grid">
        <button type="button" className="btn big riichi" disabled={!canRiichi} onClick={onRiichi}>
          リーチ
          {!canRiichi && <small>{state.riichi[seat] ? 'リーチ済み' : '1000点未満'}</small>}
        </button>
        <button type="button" className="btn big" onClick={onRon}>
          ロン
        </button>
        <button type="button" className="btn big" onClick={onTsumo}>
          ツモ
        </button>
      </div>
    </Dialog>
  );
}

/** 画面中央をタップしたときのメニュー */
export function CenterMenu({
  deg,
  canUndo,
  onDraw,
  onEdit,
  onUndo,
  onSettings,
  onClose,
  ended,
}: {
  deg: number;
  canUndo: boolean;
  onDraw: () => void;
  onEdit: () => void;
  onUndo: () => void;
  onSettings: () => void;
  onClose: () => void;
  ended: boolean;
}) {
  return (
    <Dialog deg={deg} title="メニュー" onClose={onClose}>
      <div className="menu-list">
        {/* いちばん使う流局は主ボタンの色で大きく。押せないとき（終局後）は普通の色に戻す */}
        <button type="button" className={ended ? 'btn big draw' : 'btn big draw primary'} disabled={ended} onClick={onDraw}>
          流局
        </button>
        <button type="button" className="btn big" onClick={onEdit}>
          手動修正
        </button>
        <button type="button" className="btn big" disabled={!canUndo} onClick={onUndo}>
          取り消し
        </button>
        <button type="button" className="btn big" onClick={onSettings}>
          設定
        </button>
      </div>
    </Dialog>
  );
}

/** 取り消しの確認（何が戻るかを表示する） */
export function UndoDialog({
  deg,
  description,
  onConfirm,
  onClose,
}: {
  deg: number;
  description: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      deg={deg}
      title="取り消し"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button type="button" className="btn primary" onClick={onConfirm}>
            取り消す
          </button>
        </>
      }
    >
      <p className="undo-target">取り消す：{description}</p>
    </Dialog>
  );
}

const END_REASON = { finished: '終局', tobi: '飛びで終局', agariYame: '和了止めで終局', tenpaiYame: '聴牌やめで終局' } as const;

/** 終局の結果 */
export function ResultDialog({
  state,
  deg,
  gameNo,
  canUndo,
  nextInfo,
  onNext,
  onUndo,
  onEdit,
  onNewGame,
  onEndSession,
  onClose,
}: {
  state: GameState;
  deg: number;
  /** 今日の何回目の対局か */
  gameNo: number;
  canUndo: boolean;
  /** 次の半荘で休む人・入る人の予告 */
  nextInfo?: string;
  onNext: () => void;
  onUndo: () => void;
  onEdit: () => void;
  onNewGame: () => void;
  onEndSession: () => void;
  onClose: () => void;
}) {
  const r = finalResult(state);
  return (
    <Dialog
      deg={deg}
      title={`第${gameNo}回 ${END_REASON[state.endReason ?? 'finished']}`}
      onClose={onClose}
      footer={
        <div className="result-actions">
          <button type="button" className="btn primary wide" onClick={onNext}>
            次の対局へ
          </button>
          <div className="result-sub-actions two">
            <button type="button" className="btn" disabled={!canUndo} onClick={onUndo}>
              取り消し
            </button>
            <button type="button" className="btn" onClick={onEdit}>
              手動修正
            </button>
          </div>
          <div className="result-sub-actions two separated">
            <button type="button" className="btn" onClick={onNewGame}>
              設定を変えて続ける
              <small>集計は続きます</small>
            </button>
            <button type="button" className="btn outlined" onClick={onEndSession}>
              対局を終了して集計
            </button>
          </div>
        </div>
      }
    >
      <ol className="result-list">
        {r.order.map((seat, i) => (
          <li key={seat}>
            <span className="rank">{i + 1}位</span>
            <span className="result-name">
              {seatName(state, seat)}
              <small>
                {r.scores[seat]}点・ウマ{formatSigned(r.uma[seat])}
                {r.oka[seat] !== 0 && `・オカ${formatSigned(r.oka[seat])}`}
              </small>
            </span>
            <span className={`result-points ${r.points[seat] > 0 ? 'plus' : r.points[seat] < 0 ? 'minus' : ''}`}>
              {formatPoints(r.points[seat])}
            </span>
          </li>
        ))}
      </ol>
      <p className="hint">
        最終スコアは（素点−返し点{state.rules.returnPoints}点）を1000点単位で五捨六入し、1位は合計が0になるように決めています（オカ込み）。
      </p>
      {r.kyotakuToTop > 0 && <p className="hint">残った供託 {r.kyotakuToTop}本（{r.kyotakuToTop * 1000}点）は1位に加えています</p>}
      {nextInfo && <p className="rest-band">{nextInfo}</p>}
    </Dialog>
  );
}
