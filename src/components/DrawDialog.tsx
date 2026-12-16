import { useState } from 'react';
import { makeEvent, SEATS, type NewEvent, type Seat } from '../domain/events';
import { abortiveDraw, applyEvent, canTenpaiYame, roundLabel, type GameState } from '../domain/game';
import { DeltaPreview } from './DeltaPreview';
import { Dialog } from './Dialog';
import { SeatPicker } from './SeatPicker';

/** 流局（テンパイした人を選ぶ）。「途中流局」を入にすると、点数を動かさず、親が流れるかと本場を増やすかを選ぶ */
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
  const [abort, setAbort] = useState(false);
  /** 途中流局で本場を増やすか */
  const [addHonba, setAddHonba] = useState(true);
  /** 途中流局で親が流れるか */
  const [dealerPasses, setDealerPasses] = useState(false);
  const sorted = [...tenpai].sort();
  // 聴牌やめは、オーラス以降で親が聴牌のときだけ選べる
  const canStop = canTenpaiYame(state, sorted);
  const drawEvent: NewEvent = canStop && stop ? { type: 'draw', tenpai: sorted, stop: true } : { type: 'draw', tenpai: sorted };
  const event = abort ? abortiveDraw(state, { addHonba, dealerPasses }) : drawEvent;
  const preview = applyEvent(state, makeEvent(event));

  return (
    <Dialog
      deg={deg}
      className="draw"
      title={abort ? '途中流局' : '流局：テンパイした人を押す'}
      onClose={onClose}
      footer={
        <>
          {/* 押し間違えても決まらないよう、入・切にして「確定」で決める。「確定」の隣には置かない */}
          <button type="button" className={abort ? 'btn abort on' : 'btn abort'} aria-pressed={abort} onClick={() => setAbort(!abort)}>
            {abort ? '✓ 途中流局' : '途中流局'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button type="button" className="btn primary" onClick={() => onConfirm(event)}>
            確定
          </button>
        </>
      }
    >
      <SeatPicker
        state={state}
        perspective={perspective}
        selected={abort ? [] : tenpai}
        disabled={abort ? [...SEATS] : []}
        marks={Object.fromEntries(SEATS.filter((s) => state.riichi[s]).map((s) => [s, 'リーチ']))}
        onPick={(s) => setTenpai(tenpai.includes(s) ? tenpai.filter((x) => x !== s) : [...tenpai, s])}
      />
      <div className="draw-side">
        {abort ? (
          <div className="abort-note">
            <strong role="status">
              {preview.ended
                ? '確定すると終局します'
                : `次は ${roundLabel(preview.roundIndex, state.seats.length)} ${preview.honba}本場`}
            </strong>
            <Choice label="親" options={['続ける', '流れる']} second={dealerPasses} onChange={setDealerPasses} />
            <Choice
              label="本場"
              options={[`${state.honba + 1}本場にする`, `${state.honba}本場のまま`]}
              second={!addHonba}
              onChange={(v) => setAddHonba(!v)}
            />
            <span>点数は動きません{state.kyotaku > 0 && `・供託${state.kyotaku}は${preview.ended ? '1位の人へ' : '残ります'}`}</span>
          </div>
        ) : (
          <>
            {canStop && (
              <label className="check-row">
                <input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />
                親の聴牌やめ（ここで終局）
              </label>
            )}
            <DeltaPreview state={state} after={preview} perspective={perspective} />
          </>
        )}
      </div>
    </Dialog>
  );
}

/** 2つから1つを選ぶ行（途中流局の親と本場） */
function Choice({
  label,
  options,
  second,
  onChange,
}: {
  label: string;
  options: [string, string];
  /** 2つ目を選んでいるか */
  second: boolean;
  onChange: (second: boolean) => void;
}) {
  return (
    <div className="abort-choice" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map((text, i) => {
        const on = second === (i === 1);
        return (
          <button key={i} type="button" className="btn" aria-pressed={on} onClick={() => onChange(i === 1)}>
            {on && '✓ '}
            {text}
          </button>
        );
      })}
    </div>
  );
}
