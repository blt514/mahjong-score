import { useState } from 'react';
import { makeEvent, SEATS, type NewEvent, type Seat } from '../domain/events';
import { applyEvent, type GameState } from '../domain/game';
import { DeltaPreview } from './DeltaPreview';
import { Dialog } from './Dialog';
import { SeatPicker } from './SeatPicker';

/** 流局（テンパイした人を選ぶ） */
export function DrawDialog({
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
  // リーチした人は最初からテンパイにしておく
  const [tenpai, setTenpai] = useState<Seat[]>(SEATS.filter((s) => state.riichi[s]));
  const event: NewEvent = { type: 'draw', tenpai: [...tenpai].sort() };
  const preview = applyEvent(state, makeEvent(event));

  return (
    <Dialog
      deg={deg}
      title="流局"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button type="button" className="btn primary" onClick={() => onConfirm(event)}>
            確定
          </button>
        </>
      }
    >
      <p className="hint">テンパイした人をタップ（もう一度タップで外す）</p>
      <SeatPicker
        state={state}
        perspective={perspective}
        selected={tenpai}
        marks={Object.fromEntries(SEATS.filter((s) => state.riichi[s]).map((s) => [s, 'リーチ']))}
        onPick={(s) => setTenpai(tenpai.includes(s) ? tenpai.filter((x) => x !== s) : [...tenpai, s])}
      />
      <DeltaPreview state={state} after={preview} perspective={perspective} />
    </Dialog>
  );
}
