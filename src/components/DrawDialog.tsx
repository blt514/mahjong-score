import { useState } from 'react';
import { makeEvent, SEATS, type NewEvent, type Seat } from '../domain/events';
import { applyEvent, canTenpaiYame, type GameState } from '../domain/game';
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
  const [stop, setStop] = useState(false);
  const sorted = [...tenpai].sort();
  // 聴牌やめは、オーラス以降で親が聴牌のときだけ選べる
  const canStop = canTenpaiYame(state, sorted);
  const event: NewEvent = canStop && stop ? { type: 'draw', tenpai: sorted, stop: true } : { type: 'draw', tenpai: sorted };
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
      {canStop && (
        <label className="check-row">
          <input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />
          親の聴牌やめ（ここで終局）
        </label>
      )}
      <DeltaPreview state={state} after={preview} perspective={perspective} />
    </Dialog>
  );
}
