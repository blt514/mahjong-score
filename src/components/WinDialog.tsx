import { useMemo, useState } from 'react';
import { makeEvent, type NewEvent, type Seat } from '../domain/events';
import { applyEvent, dealerSeat, handSeats, orderWinners, seatName, type GameState } from '../domain/game';
import { paymentRules } from '../domain/rules';
import { handValueLabel, payment, paymentLabel, type HandValue, type WinType } from '../domain/score';
import type { InputMode } from '../storage/persist';
import { DeltaPreview } from './DeltaPreview';
import { Dialog } from './Dialog';
import { SeatPicker } from './SeatPicker';
import { ValuePicker } from './ValuePicker';

interface Entry {
  seat: Seat;
  value: HandValue | null;
}

type Step = { kind: 'loser' } | { kind: 'value'; index: number } | { kind: 'addWinner' } | { kind: 'confirm' };

/** ロン・ツモの入力 */
export function WinDialog({
  state,
  winner,
  winType,
  deg,
  perspective,
  showSelf,
  inputMode,
  onConfirm,
  onClose,
}: {
  state: GameState;
  winner: Seat;
  winType: WinType;
  deg: number;
  perspective: Seat;
  showSelf: boolean;
  inputMode: InputMode;
  onConfirm: (e: NewEvent) => void;
  onClose: () => void;
}) {
  const [loser, setLoser] = useState<Seat | null>(null);
  const [entries, setEntries] = useState<Entry[]>([{ seat: winner, value: null }]);
  const [step, setStep] = useState<Step>(winType === 'ron' ? { kind: 'loser' } : { kind: 'value', index: 0 });
  const dealer = dealerSeat(state);

  const newEvent: NewEvent | null = useMemo(() => {
    if (entries.some((e) => e.value === null)) return null;
    if (winType === 'ron' && loser === null) return null;
    const winners = entries.map((e) => ({ seat: e.seat, value: e.value as HandValue }));
    return winType === 'ron'
      ? { type: 'win', winType, loser: loser as Seat, winners: orderWinners(winners, loser as Seat, handSeats(state)) }
      : { type: 'win', winType, winners };
  }, [entries, loser, winType, state]);

  const preview = useMemo(() => (newEvent ? applyEvent(state, makeEvent(newEvent)) : null), [newEvent, state]);

  const title = winType === 'ron' ? 'ロン' : 'ツモ';
  const name = (s: Seat) => seatName(state, s);

  if (step.kind === 'loser') {
    return (
      <Dialog deg={deg} title={`${name(winner)} ロン：誰から？`} onClose={onClose}>
        <p className="hint">放銃した人をタップしてください</p>
        <SeatPicker
          state={state}
          perspective={perspective}
          showSelf={showSelf}
          disabled={[winner]}
          marks={{ [winner]: '和了' }}
          onPick={(s) => {
            setLoser(s);
            setStep({ kind: 'value', index: 0 });
          }}
        />
      </Dialog>
    );
  }

  if (step.kind === 'addWinner') {
    const taken = entries.map((e) => e.seat);
    const marks: Partial<Record<Seat, string>> = {};
    taken.forEach((s) => (marks[s] = '和了'));
    if (loser !== null) marks[loser] = '放銃';
    return (
      <Dialog deg={deg} title="他にロンした人" onClose={() => setStep({ kind: 'confirm' })}>
        <p className="hint">追加でロンした人をタップしてください</p>
        <SeatPicker
          state={state}
          perspective={perspective}
          showSelf={showSelf}
          disabled={loser !== null ? [...taken, loser] : taken}
          marks={marks}
          onPick={(s) => {
            setEntries([...entries, { seat: s, value: null }]);
            setStep({ kind: 'value', index: entries.length });
          }}
        />
      </Dialog>
    );
  }

  if (step.kind === 'value') {
    const entry = entries[step.index];
    const back = () => {
      if (entries[step.index].value === null && step.index > 0) {
        // 追加しかけた和了者を取り除く
        setEntries(entries.filter((_, i) => i !== step.index));
        setStep({ kind: 'confirm' });
      } else if (winType === 'ron' && entries.length === 1) {
        // 和了者が1人のロンなら、放銃者を選び直せるようにする
        setStep({ kind: 'loser' });
      } else if (entries.every((e) => e.value !== null)) setStep({ kind: 'confirm' });
      else if (winType === 'ron') setStep({ kind: 'loser' });
      else onClose();
    };
    return (
      <Dialog
        deg={deg}
        title={`${name(entry.seat)} ${title}${winType === 'ron' && loser !== null ? `（${name(loser)}から）` : ''}`}
        onClose={onClose}
        footer={
          <button type="button" className="btn" onClick={back}>
            ← 戻る
          </button>
        }
      >
        <ValuePicker
          winType={winType}
          isDealer={entry.seat === dealer}
          rules={paymentRules(state.rules)}
          inputMode={inputMode}
          onPick={(v) => {
            setEntries(entries.map((e, i) => (i === step.index ? { ...e, value: v } : e)));
            setStep({ kind: 'confirm' });
          }}
        />
      </Dialog>
    );
  }

  // 確認
  const ordered = winType === 'ron' && loser !== null ? orderWinners(entries, loser, state.seats) : entries;
  return (
    <Dialog
      deg={deg}
      className="win-confirm"
      title={`${title}の確認`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!newEvent}
            onClick={() => newEvent && onConfirm(newEvent)}
          >
            確定
          </button>
        </>
      }
    >
      {/* 横向きでは、ここを左、点数の動きを右に並べる */}
      <div className="win-side">
        <div className="chips">
          {ordered.map((e) => {
            const index = entries.indexOf(e);
            const p = e.value ? paymentLabel(payment(e.value, winType, e.seat === dealer, paymentRules(state.rules))) : '未入力';
            return (
              <div key={e.seat} className="chip">
                <button type="button" className="chip-main" onClick={() => setStep({ kind: 'value', index })}>
                  <strong>{name(e.seat)}</strong>
                  <span>{e.value ? handValueLabel(e.value, state.rules) : ''}</span>
                  <span className="chip-pay">{p}</span>
                  <span className="chip-edit">変更</span>
                </button>
                {index > 0 && (
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`${name(e.seat)}を外す`}
                    onClick={() => setEntries(entries.filter((_, i) => i !== index))}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {winType === 'ron' && loser !== null && <p className="hint">{name(loser)}から</p>}
        {winType === 'ron' && entries.length < handSeats(state).length - 1 && (
          <button type="button" className="btn wide" onClick={() => setStep({ kind: 'addWinner' })}>
            ＋ 他にもロンした人を追加（ダブロン）
          </button>
        )}
      </div>
      {preview && <DeltaPreview state={state} after={preview} perspective={perspective} />}
    </Dialog>
  );
}
