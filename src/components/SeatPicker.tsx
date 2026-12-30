import type { Seat } from '../domain/events';
import { isActive, isSittingOut, seatName, seatWind, type GameState } from '../domain/game';

/**
 * 卓の配置を縮小した図。見ている人（perspective）の席を下にして、
 * 右に下家、上に対面、左に上家を並べる。
 */
export function SeatPicker({
  state,
  perspective,
  disabled = [],
  selected = [],
  marks = {},
  showSelf = false,
  onPick,
}: {
  state: GameState;
  perspective: Seat;
  disabled?: Seat[];
  selected?: Seat[];
  /** 席ごとの補足（「和了」など） */
  marks?: Partial<Record<Seat, string>>;
  /** 下の席に「（自分）」を付ける */
  showSelf?: boolean;
  onPick: (seat: Seat) => void;
}) {
  const positions = ['bottom', 'right', 'top', 'left'] as const;
  return (
    <div className="seat-picker">
      {positions.map((pos, k) => {
        const seat = ((perspective + k) % 4) as Seat;
        const empty = !isActive(state, seat);
        // 4人三麻で、この局を休んでいる人は選べない
        const out = !empty && isSittingOut(state, seat);
        const isDisabled = empty || out || disabled.includes(seat);
        const isSelected = selected.includes(seat);
        return (
          <button
            key={pos}
            type="button"
            className={`picker-seat ${pos} ${isSelected ? 'selected' : ''}`}
            disabled={isDisabled}
            aria-pressed={isSelected}
            onClick={() => onPick(seat)}
          >
            {empty ? (
              <span className="picker-name">空席</span>
            ) : (
              <>
                <span className="picker-wind">{out ? '休み' : seatWind(state, seat)}</span>
                <span className="picker-name">{showSelf && k === 0 ? `${seatName(state, seat)}（自分）` : seatName(state, seat)}</span>
              </>
            )}
            {marks[seat] && <span className="picker-mark">{marks[seat]}</span>}
            {isSelected && <span className="picker-check">✓ 選択中</span>}
          </button>
        );
      })}
      <div className="picker-center">卓</div>
    </div>
  );
}
