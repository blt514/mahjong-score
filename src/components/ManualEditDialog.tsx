import { useState } from 'react';
import { SEATS, type NewEvent, type Seat } from '../domain/events';
import { roundLabel, seatName, type GameState, type Scores } from '../domain/game';
import { lastRoundIndex } from '../domain/rules';
import { Dialog } from './Dialog';

/** 点数・局・本場・供託の手動修正（途中流局・チョンボ・責任払いなどにも使う） */
export function ManualEditDialog({
  state,
  deg,
  perspective,
  onConfirm,
  onClose,
}: {
  state: GameState;
  deg: number;
  perspective: Seat;
  onConfirm: (e: NewEvent) => void;
  onClose: () => void;
}) {
  const [scores, setScores] = useState<Scores>([...state.scores]);
  const [roundIndex, setRoundIndex] = useState(state.roundIndex);
  const [honba, setHonba] = useState(state.honba);
  const [kyotaku, setKyotaku] = useState(state.kyotaku);

  const expectedTotal = state.rules.startingPoints * state.seats.length;
  const total = scores.reduce((a, b) => a + b, 0) + kyotaku * 1000;
  const maxRound = lastRoundIndex(state.rules) + state.seats.length;
  const rounds = Array.from({ length: maxRound + 1 }, (_, i) => i);
  const order = SEATS.map((_, k) => ((perspective + k) % 4) as Seat).filter((s) => state.seats.includes(s));

  const setScore = (seat: Seat, v: number) => setScores(scores.map((x, i) => (i === seat ? v : x)) as Scores);
  const num = (v: string) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : 0);
  const unchanged =
    scores.every((x, i) => x === state.scores[i]) &&
    roundIndex === state.roundIndex &&
    honba === state.honba &&
    kyotaku === state.kyotaku;

  return (
    <Dialog
      deg={deg}
      title="手動修正"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={unchanged}
            onClick={() => onConfirm({ type: 'edit', scores, roundIndex, honba, kyotaku })}
          >
            確定
          </button>
        </>
      }
    >
      <div className="edit-grid">
        {order.map((seat) => (
          <div key={seat} className="edit-row">
            <span>{seatName(state, seat)}</span>
            <span className="stepper">
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] - 1000)}>
                −1000
              </button>
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] - 100)}>
                −100
              </button>
              <input
                type="number"
                inputMode="numeric"
                step={100}
                aria-label={`${seatName(state, seat)}の点数`}
                value={scores[seat]}
                onChange={(e) => setScore(seat, num(e.target.value))}
              />
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] + 100)}>
                +100
              </button>
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] + 1000)}>
                +1000
              </button>
            </span>
          </div>
        ))}
        <label className="edit-row">
          <span>局</span>
          <select value={roundIndex} onChange={(e) => setRoundIndex(Number(e.target.value))}>
            {rounds.map((r) => (
              <option key={r} value={r}>
                {roundLabel(r, state.seats.length)}
              </option>
            ))}
          </select>
        </label>
        <label className="edit-row">
          <span>本場</span>
          <input type="number" inputMode="numeric" min={0} value={honba} onChange={(e) => setHonba(Math.max(0, num(e.target.value)))} />
        </label>
        <label className="edit-row">
          <span>供託（本）</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={kyotaku}
            onChange={(e) => setKyotaku(Math.max(0, num(e.target.value)))}
          />
        </label>
      </div>
      <p className={total === expectedTotal ? 'hint' : 'warning'}>
        合計（供託込み）：{total}点
        {total !== expectedTotal && `（本来は${expectedTotal}点。${total > expectedTotal ? '+' : '−'}${Math.abs(total - expectedTotal)}点ずれています）`}
      </p>
      <p className="hint">途中流局は「本場」を1つ増やしてください。修正後にもう一度、終局かどうかを判定します。</p>
    </Dialog>
  );
}
