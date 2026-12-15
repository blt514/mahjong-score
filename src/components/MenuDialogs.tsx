import { useState } from 'react';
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
  onRiichiCancel,
  onRon,
  onTsumo,
  onClose,
}: {
  state: GameState;
  seat: Seat;
  deg: number;
  canRiichi: boolean;
  onRiichi: () => void;
  /** リーチの取り消し（リーチ中のとき） */
  onRiichiCancel: () => void;
  onRon: () => void;
  onTsumo: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog deg={deg} title={seatName(state, seat)} onClose={onClose}>
      {/* 上からリーチ・ロン・ツモの3行。押し間違えると困るリーチとロンの間は広く空ける */}
      <div className="seat-menu-list">
        {state.riichi[seat] ? (
          <button type="button" className="btn riichi" onClick={onRiichiCancel}>
            リーチ取消
            <small>席の長押しでも取消</small>
          </button>
        ) : (
          <button type="button" className="btn riichi" disabled={!canRiichi} onClick={onRiichi}>
            リーチ
            <small>{canRiichi ? '席の長押しでもリーチ' : '1000点未満'}</small>
          </button>
        )}
        <button type="button" className="btn" onClick={onRon}>
          ロン
        </button>
        <button type="button" className="btn" onClick={onTsumo}>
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
  onShare,
  sharing,
  onClose,
  ended,
  landscape,
  onToggleOrientation,
}: {
  deg: number;
  canUndo: boolean;
  /** 今、横長の画面か */
  landscape: boolean;
  /** 縦長・横長の画面を切り替える */
  onToggleOrientation: () => void;
  onDraw: () => void;
  onEdit: () => void;
  onUndo: () => void;
  onSettings: () => void;
  /** 観戦モード（共有の機能を出さないときは undefined） */
  onShare?: () => void;
  sharing?: boolean;
  onClose: () => void;
  ended: boolean;
}) {
  return (
    <Dialog deg={deg} title="メニュー" onClose={onClose}>
      <div className={landscape ? 'menu-list pairs' : 'menu-list'}>
        {/* いちばん使う流局は主ボタンの色で大きく。押せないとき（終局後）は普通の色に戻す */}
        {/* 横長の画面では、流局と取り消しは右端に出ているので、ここには出さない */}
        {!landscape && (
          <button type="button" className={ended ? 'btn big draw' : 'btn big draw primary'} disabled={ended} onClick={onDraw}>
            流局
          </button>
        )}
        <button type="button" className="btn big" onClick={onEdit}>
          手動修正
        </button>
        {!landscape && (
          <button type="button" className="btn big" disabled={!canUndo} onClick={onUndo}>
            取り消し
          </button>
        )}
        <button type="button" className="btn big" onClick={onSettings}>
          設定
        </button>
        {onShare && (
          <button type="button" className="btn big" onClick={onShare}>
            {sharing ? '観戦モード中（QR を出す）' : '観戦モード'}
          </button>
        )}
        <button type="button" className="btn big" onClick={onToggleOrientation}>
          {landscape ? '縦向きの画面にする' : '横向きの画面にする'}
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
  rotate,
  onRotate,
  onUndo,
  onEdit,
  onNewGame,
  onEndSession,
  onClose,
  turnToPortrait = false,
}: {
  state: GameState;
  deg: number;
  /** 今日の何回目の対局か */
  gameNo: number;
  canUndo: boolean;
  /** 次の半荘で休む人・入る人の予告 */
  nextInfo?: string;
  onNext: () => void;
  /** 回り親で続行の予告（起家・休む人と入る人）。needsSetup なら開始画面で打つ人を選ぶ */
  rotate: { label: string; summary: string; needsSetup: boolean };
  onRotate: () => void;
  onUndo: () => void;
  onEdit: () => void;
  onNewGame: () => void;
  onEndSession: () => void;
  onClose: () => void;
  /** 横長の画面で使っているか（開始画面は縦なので、持ち替えることを添える） */
  turnToPortrait?: boolean;
}) {
  const r = finalResult(state);
  // 回り親で続行の確認。始めると前の対局に戻れないので、一度確かめる。二度押しで2回始まらないようにする
  const [confirming, setConfirming] = useState(false);
  const [started, setStarted] = useState(false);
  const startRotate = () => {
    if (started) return;
    setStarted(true);
    onRotate();
  };
  return (
    <Dialog
      deg={deg}
      className="split"
      title={`第${gameNo}回 ${END_REASON[state.endReason ?? 'finished']}`}
      onClose={onClose}
      footer={
        <div className="result-actions">
          <button type="button" className="btn primary wide" onClick={onNext}>
            次の対局へ
            <small>開始画面で確認{turnToPortrait && '（縦に持ち替えます）'}</small>
          </button>
          {confirming ? (
            <div className="rotate-confirm" role="group" aria-label="回り親で続行の確認">
              <p>{rotate.summary} で始めます</p>
              <div className="result-sub-actions two">
                <button type="button" className="btn" disabled={started} onClick={() => setConfirming(false)}>
                  やめる
                </button>
                <button type="button" className="btn primary" disabled={started} onClick={startRotate}>
                  開始
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn wide"
              onClick={() => (rotate.needsSetup ? startRotate() : setConfirming(true))}
            >
              回り親で続行
              <small>{rotate.needsSetup ? `開始画面で打つ人を選ぶ${turnToPortrait ? '（縦に持ち替えます）' : ''}` : `すぐ開始・${rotate.label}`}</small>
            </button>
          )}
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
              <small>{turnToPortrait ? '縦に持ち替えます' : '集計は続きます'}</small>
            </button>
            <button type="button" className="btn outlined" onClick={onEndSession}>
              対局を終了して集計
              {turnToPortrait && <small>縦に持ち替えます</small>}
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
