import type { Seat as SeatNo } from '../domain/events';
import { dealerSeat, finalResult, formatPoints, isActive, seatName, seatWind, type GameState } from '../domain/game';
import { formatDelta } from './DeltaPreview';
import { Rotated, seatRotation } from './Rotated';

const POS = ['bottom', 'right', 'top', 'left'] as const;

/** 1人分の区画（その人の向きに回して表示） */
export function Seat({
  state,
  seat,
  showDelta,
  showRiichiCancel,
  onTap,
  onRiichiCancel,
}: {
  state: GameState;
  seat: SeatNo;
  showDelta: boolean;
  showRiichiCancel: boolean;
  onTap: () => void;
  onRiichiCancel: () => void;
}) {
  if (!isActive(state, seat)) {
    return (
      <div className={`seat-area ${POS[seat]}`}>
        <Rotated deg={seatRotation(seat)}>
          <div className="seat empty" aria-label="空席">
            <span className="empty-label">空席</span>
          </div>
        </Rotated>
      </div>
    );
  }

  const isDealer = !state.ended && dealerSeat(state) === seat;
  const delta = state.lastDeltas?.[seat] ?? 0;
  const result = state.ended ? finalResult(state) : null;
  const rank = result ? result.order.indexOf(seat) + 1 : null;
  const score = result ? result.scores[seat] : state.scores[seat];

  return (
    <div className={`seat-area ${POS[seat]}`}>
      <Rotated deg={seatRotation(seat)}>
        <button
          type="button"
          className={`seat ${isDealer ? 'dealer' : ''} ${state.riichi[seat] ? 'in-riichi' : ''}`}
          onClick={onTap}
          aria-label={`${seatWind(state, seat)}家${isDealer ? '（親）' : ''} ${seatName(state, seat)} ${score}点${
            result ? ` ${rank}位 ${formatPoints(result.points[seat])}` : ''
          }${state.riichi[seat] ? ' リーチ中' : ''}`}
        >
          <span className="seat-head">
            <span className="wind">{seatWind(state, seat)}</span>
            {isDealer && <span className="dealer-badge">親</span>}
            <span className="seat-name">{state.names[seat].trim()}</span>
            {rank !== null && <span className="rank-badge">{rank}位</span>}
          </span>
          {result ? (
            <>
              <span className={`score final-points ${result.points[seat] > 0 ? 'plus' : result.points[seat] < 0 ? 'minus' : ''}`}>
                {formatPoints(result.points[seat])}
              </span>
              <span className="raw-score">{score}点</span>
            </>
          ) : (
            <span className="score">{score}</span>
          )}
          {state.riichi[seat] && (
            <span className="riichi-stick" aria-hidden="true">
              <span className="stick">
                <span className="dot" />
              </span>
              <span className="riichi-label">リーチ</span>
            </span>
          )}
          {showDelta && delta !== 0 && (
            <span className={`delta ${delta > 0 ? 'plus' : 'minus'}`} role="status">
              {formatDelta(delta)}
            </span>
          )}
        </button>
        {showRiichiCancel && (
          <button type="button" className="btn riichi-cancel" onClick={onRiichiCancel}>
            リーチ取消
          </button>
        )}
      </Rotated>
    </div>
  );
}
