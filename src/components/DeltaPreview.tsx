import { SEATS, type Seat } from '../domain/events';
import { isSittingOut, seatName, type GameState, type Scores } from '../domain/game';

export const formatDelta = (d: number) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');

/** 確定するとどう点数が動くかの一覧 */
export function DeltaPreview({ state, after, perspective }: { state: GameState; after: GameState; perspective: Seat }) {
  const deltas: Scores = after.lastDeltas ?? [0, 0, 0, 0];
  const order = SEATS.map((_, k) => ((perspective + k) % 4) as Seat).filter((s) => state.seats.includes(s));
  return (
    <table className="delta-preview">
      <tbody>
        {order.map((seat) => (
          <tr key={seat}>
            <th>
              {seatName(state, seat)}
              {/* 4人三麻で、この局を休んでいる人 */}
              {isSittingOut(state, seat) && <span className="out-mark">休</span>}
            </th>
            <td className={deltas[seat] > 0 ? 'plus' : deltas[seat] < 0 ? 'minus' : ''}>{formatDelta(deltas[seat])}</td>
            <td className="after">→ {after.scores[seat]}</td>
          </tr>
        ))}
        {after.ended && (
          <tr>
            <td colSpan={3} className="notice">この結果で終局します</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
