import { useState } from 'react';
import { SEATS, type NewEvent, type Seat } from '../domain/events';
import { roundLabel, seatName, type GameState, type Scores } from '../domain/game';
import { lastRoundIndex } from '../domain/rules';
import { Dialog } from './Dialog';
import { ScoreKeypad } from './ScoreKeypad';

/** 点数・局・本場・供託の手動修正（チョンボ・責任払いなどにも使う） */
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
  const [pickingRound, setPickingRound] = useState(false);
  /** 点数を数字ボタンで入れている人 */
  const [typingSeat, setTypingSeat] = useState<Seat | null>(null);

  const expectedTotal = state.rules.startingPoints * state.seats.length;
  const total = scores.reduce((a, b) => a + b, 0) + kyotaku * 1000;
  // 延長戦なしなら、オーラスまで。延長戦ありなら延長場まで選べる
  // 今の局（終局後はオーラスの次の局になっている）は必ず選べるようにする
  const maxRound = Math.max(state.roundIndex, lastRoundIndex(state.rules) + (state.rules.extension ? state.seats.length : 0));
  const rounds = Array.from({ length: maxRound + 1 }, (_, i) => i);
  const order = SEATS.map((_, k) => ((perspective + k) % 4) as Seat).filter((s) => state.seats.includes(s));

  const setScore = (seat: Seat, v: number) => setScores(scores.map((x, i) => (i === seat ? v : x)) as Scores);
  const unchanged =
    scores.every((x, i) => x === state.scores[i]) &&
    roundIndex === state.roundIndex &&
    honba === state.honba &&
    kyotaku === state.kyotaku;

  if (typingSeat !== null) {
    return (
      <ScoreKeypad
        deg={deg}
        name={seatName(state, typingSeat)}
        before={state.scores[typingSeat]}
        value={scores[typingSeat]}
        onDecide={(v) => {
          setScore(typingSeat, v);
          setTypingSeat(null);
        }}
        onBack={() => setTypingSeat(null)}
      />
    );
  }

  // 局はこの画面の中で選ぶ。スマホの選択欄（select）は、いつもスマホの向きで開き、横向きの画面と合わないため
  if (pickingRound) {
    const back = () => setPickingRound(false);
    return (
      <Dialog
        deg={deg}
        title="手動修正：局を選ぶ"
        onClose={back}
        footer={
          <button type="button" className="btn" onClick={back}>
            ← 戻る
          </button>
        }
      >
        <div className="round-choices" style={{ gridTemplateColumns: `repeat(${state.seats.length}, minmax(0, 1fr))` }}>
          {rounds.map((r) => (
            <button
              key={r}
              type="button"
              className="btn"
              aria-pressed={r === roundIndex}
              onClick={() => {
                setRoundIndex(r);
                back();
              }}
            >
              {roundLabel(r, state.seats.length)}
            </button>
          ))}
        </div>
      </Dialog>
    );
  }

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
          <div key={seat} className="edit-row seat-score">
            <span>{seatName(state, seat)}</span>
            <span className="stepper">
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] - 1000)}>
                −1000
              </button>
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] - 100)}>
                −100
              </button>
              <button
                type="button"
                className="score-input"
                aria-label={`${seatName(state, seat)}の点数 ${scores[seat]}。押して数字で入れる`}
                onClick={() => setTypingSeat(seat)}
              >
                {scores[seat]}
              </button>
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] + 100)}>
                +100
              </button>
              <button type="button" className="btn small" onClick={() => setScore(seat, scores[seat] + 1000)}>
                +1000
              </button>
            </span>
          </div>
        ))}
        <div className="edit-row">
          <span>局</span>
          <button
            type="button"
            className="btn round-pick"
            aria-label={`局：${roundLabel(roundIndex, state.seats.length)}。押して選ぶ`}
            onClick={() => setPickingRound(true)}
          >
            {roundLabel(roundIndex, state.seats.length)}
            <span aria-hidden="true">▾</span>
          </button>
        </div>
        <CountRow label="本場" unit="本場" value={honba} onChange={setHonba} />
        <CountRow label="供託" unit="本" value={kyotaku} onChange={setKyotaku} />
      </div>
      <p className={total === expectedTotal ? 'hint' : 'warning'}>
        合計（供託込み）：{total}点
        {total !== expectedTotal && `（本来は${expectedTotal}点。${total > expectedTotal ? '+' : '−'}${Math.abs(total - expectedTotal)}点ずれています）`}
      </p>
      <p className="hint">途中流局は「流局」の画面から入れられます。修正後にもう一度、終局かどうかを判定します。</p>
    </Dialog>
  );
}

/** 本場・供託の増減（キーボードを出さずにボタンで変える） */
function CountRow({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="edit-row">
      <span>{label}</span>
      <span className="stepper count">
        <button
          type="button"
          className="btn small"
          disabled={value <= 0}
          aria-label={`${label}を1つ減らす`}
          onClick={() => onChange(Math.max(0, value - 1))}
        >
          −1
        </button>
        <span className="count-value" aria-live="polite">
          {value}
          <small>{unit}</small>
        </span>
        <button type="button" className="btn small" aria-label={`${label}を1つ増やす`} onClick={() => onChange(value + 1)}>
          +1
        </button>
      </span>
    </div>
  );
}
