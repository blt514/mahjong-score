import { useEffect, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CenterPanel } from './components/CenterPanel';
import { DrawDialog } from './components/DrawDialog';
import { ManualEditDialog } from './components/ManualEditDialog';
import { CenterMenu, ResultDialog, SeatMenu, UndoDialog } from './components/MenuDialogs';
import { ParticipantsDialog } from './components/ParticipantsDialog';
import { seatRotation } from './components/Rotated';
import { Seat } from './components/Seat';
import { SettingsDialog } from './components/SettingsDialog';
import { SetupScreen } from './components/SetupScreen';
import { WinDialog } from './components/WinDialog';
import { makeEvent, SEATS, type GameEvent, type NewEvent, type Seat as SeatNo } from './domain/events';
import { canRiichi, describeEvent, finalResult, replay, type GameState } from './domain/game';
import { activeSeats, computeWaiting, nextSeating, REST_RULE_LABEL, sameName, type Names } from './domain/rotation';
import type { WinType } from './domain/score';
import { useOrientationGuard } from './hooks/useOrientationGuard';
import { useWakeLock } from './hooks/useWakeLock';
import {
  dedupe,
  deleteParticipant,
  loadGame,
  loadLastSetup,
  loadParticipants,
  loadPrefs,
  renameParticipant,
  requestPersistentStorage,
  saveGame,
  saveLastSetup,
  saveParticipants,
  savePrefs,
  type LastSetup,
  type Prefs,
} from './storage/persist';

/** いま開いている入力画面。deg は画面の向き、perspective は卓の図で下に置く席 */
type Modal =
  | { kind: 'none' }
  | { kind: 'seatMenu'; seat: SeatNo }
  | { kind: 'win'; seat: SeatNo; winType: WinType }
  | { kind: 'centerMenu'; deg: number }
  | { kind: 'draw'; deg: number }
  | { kind: 'edit'; deg: number }
  | { kind: 'undo'; deg: number }
  | { kind: 'settings'; deg: number }
  | { kind: 'result'; deg: number }
  | { kind: 'participants'; deg: number };

/** 開始画面の開き方 */
interface SetupContext {
  /** 開き直すたびに変える（開始画面の入力を初期化するため） */
  key: number;
  initial: LastSetup | null;
  showLastButton: boolean;
  band?: string;
}

/** 次の半荘で休む人・入る人を決める */
function planNext(state: GameState, last: LastSetup | null, participants: string[]) {
  const emptySeat = SEATS.find((s) => !state.seats.includes(s));
  const restRule = last?.restRule ?? 'kitacha';
  const next = nextSeating({
    names: state.names as Names,
    dealerSeat: state.startDealer,
    players: state.rules.players,
    emptySeat,
    rule: restRule,
    waiting: computeWaiting(
      participants,
      state.seats.map((s) => state.names[s]),
      last?.waiting ?? [],
    ),
    finalOrder: finalResult(state).order,
  });
  const setup: LastSetup = {
    names: next.names,
    dealerSeat: state.startDealer,
    rules: state.rules,
    emptySeat,
    restRule,
    waiting: next.waiting,
  };
  let text: string | undefined;
  if (next.rotated) text = `次の休み：${next.leaving}（${REST_RULE_LABEL[restRule]}）／入る：${next.entering}`;
  else if (next.reason === 'unnamedSeat' && participants.length > state.seats.length) text = '名前なしの席があるため、入れ替えはしません';
  return { setup, text, next };
}

const FLASH_MS = 4000;

/** 中央をタップした向き（0 / 180）を、卓の図で下に置く席に直す */
const seatForDeg = (deg: number): SeatNo => (deg === 180 ? 2 : 0);

export default function App() {
  const [initial] = useState(() => loadGame());
  const [events, setEvents] = useState<GameEvent[] | null>(initial.status === 'ok' ? initial.game.events : null);
  const [notice, setNotice] = useState<string | undefined>(
    initial.status === 'corrupt' ? '保存されていた対局データが読めなかったため、別の場所に退避して初期画面に戻しました。' : undefined,
  );
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [modal, setModal] = useState<Modal>({ kind: 'none' });
  const [participants, setParticipants] = useState<string[]>(() => loadParticipants());
  const [lastSetup, setLastSetup] = useState<LastSetup | null>(() => loadLastSetup());
  const [view, setView] = useState<'game' | 'setup'>(initial.status === 'ok' ? 'game' : 'setup');
  const [setupCtx, setSetupCtx] = useState<SetupContext>(() => ({ key: 0, initial: loadLastSetup(), showLastButton: true }));
  const [flashId, setFlashId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);

  const state = useMemo(() => (events ? replay(events) : null), [events]);
  const landscape = useOrientationGuard();
  const wakeLock = useWakeLock(state !== null && !state.ended);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    if (events) setSaveFailed(!saveGame(events));
  }, [events]);

  const close = () => setModal({ kind: 'none' });

  const flash = (id: string) => {
    setFlashId(id);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashId(null), FLASH_MS);
  };

  const dispatch = (e: NewEvent) => {
    if (!events) return;
    const ev = makeEvent(e);
    setEvents([...events, ev]);
    flash(ev.id);
    close();
  };

  const undo = () => {
    if (!events || events.length <= 1) return;
    setEvents(events.slice(0, -1));
    setFlashId(null);
    close();
  };

  const start = (s: LastSetup) => {
    const seated = activeSeats(s.rules.players, s.emptySeat).map((seat) => s.names[seat]);
    const saved: LastSetup = { ...s, waiting: computeWaiting(participants, seated, s.waiting) };
    saveLastSetup(saved);
    setLastSetup(saved);
    setNotice(undefined);
    setFlashId(null);
    setEvents([makeEvent({ type: 'start', rules: s.rules, names: s.names, dealerSeat: s.dealerSeat, emptySeat: s.emptySeat })]);
    setView('game');
    close();
  };

  /** 開始画面を開く。開始を押すまで、今の対局は消さない */
  const openSetup = (ctx: Omit<SetupContext, 'key'>) => {
    setSetupCtx((c) => ({ ...ctx, key: c.key + 1 }));
    setView('setup');
    close();
  };

  const newGame = () => openSetup({ initial: lastSetup, showLastButton: true });

  const nextGame = () => {
    if (!state) return;
    const { setup, next } = planNext(state, lastSetup, participants);
    const band = next.rotated ? `次は${next.leaving}さんが休み、${next.entering}さんが入ります` : undefined;
    openSetup({ initial: setup, showLastButton: false, band });
  };

  const addParticipant = (name: string) => {
    const list = dedupe([...participants, name]);
    saveParticipants(list);
    setParticipants(list);
  };
  const renameP = (from: string, to: string) => {
    setParticipants(renameParticipant(from, to));
    setLastSetup(loadLastSetup());
  };
  const deleteP = (name: string) => {
    setParticipants(deleteParticipant(name));
    setLastSetup(loadLastSetup());
  };

  const participantsDialog = (deg: number) => (
    <ParticipantsDialog
      deg={deg}
      participants={participants}
      resting={
        view === 'game' && state
          ? participants.filter((p) => !state.seats.some((seat) => sameName(state.names[seat], p)))
          : (lastSetup?.waiting ?? [])
      }
      inGame={view === 'game'}
      onAdd={addParticipant}
      onRename={renameP}
      onDelete={deleteP}
      onClose={close}
    />
  );

  const changePrefs = (p: Prefs) => {
    setPrefs(p);
    savePrefs(p);
  };

  const updateBanner = needRefresh && (
    <div className="banner">
      新しい版があります。
      <button type="button" className="btn small" onClick={() => void updateServiceWorker(true)}>
        更新する
      </button>
      <span className="hint">（対局は保存されています）</span>
    </div>
  );

  if (landscape) {
    return (
      <div className="rotate-notice">
        <span className="rotate-icon" aria-hidden="true">
          ⟲
        </span>
        スマホを縦に戻してください
      </div>
    );
  }

  if (view === 'setup' || !events || !state) {
    return (
      <>
        {updateBanner}
        <SetupScreen
          key={setupCtx.key}
          initial={setupCtx.initial}
          lastSetup={lastSetup}
          showLastButton={setupCtx.showLastButton}
          band={setupCtx.band}
          notice={notice}
          participants={participants}
          onAddParticipant={addParticipant}
          onOpenParticipants={() => setModal({ kind: 'participants', deg: 0 })}
          onStart={start}
          backLabel={state?.ended ? '結果に戻る' : '対局に戻る'}
          onBack={events && state ? () => setView('game') : undefined}
        />
        {modal.kind === 'participants' && participantsDialog(0)}
      </>
    );
  }

  const playerMode = prefs.dialogOrientation === 'player';
  /** 区画からの操作の向き */
  const seatDeg = (seat: SeatNo) => (playerMode ? seatRotation(seat) : 0);
  /** 中央からの操作の向き */
  const centerDeg = (deg: number) => (playerMode ? deg : 0);
  const canUndo = events.length > 1;
  const lastEvent = events[events.length - 1];
  const showDeltas = flashId !== null && flashId === lastEvent.id;
  const riichiCancelSeat = showDeltas && lastEvent.type === 'riichi' ? lastEvent.seat : null;
  const undoDescription = canUndo ? describeEvent(replay(events.slice(0, -1))!, lastEvent) : '';

  return (
    <div className="app">
      {updateBanner}
      <div className="table">
        {SEATS.map((seat) => (
          <Seat
            key={seat}
            state={state}
            seat={seat}
            showDelta={showDeltas}
            showRiichiCancel={riichiCancelSeat === seat}
            onTap={() => (state.ended ? setModal({ kind: 'result', deg: centerDeg(seatRotation(seat)) }) : setModal({ kind: 'seatMenu', seat }))}
            onRiichiCancel={undo}
          />
        ))}
        <CenterPanel
          state={state}
          flashText={showDeltas && canUndo ? undoDescription : undefined}
          onTap={(deg) => setModal(state.ended ? { kind: 'result', deg: centerDeg(deg) } : { kind: 'centerMenu', deg: centerDeg(deg) })}
        />
      </div>
      {(saveFailed || wakeLock === 'failed' || wakeLock === 'unsupported') && (
        <div className="status-line">
          {saveFailed && <span className="save-failed">⚠ 保存できませんでした</span>}
          {wakeLock !== 'active' && wakeLock !== 'idle' && <span>画面の自動消灯を止められません</span>}
        </div>
      )}

      {modal.kind === 'seatMenu' && (
        <SeatMenu
          state={state}
          seat={modal.seat}
          deg={seatDeg(modal.seat)}
          canRiichi={canRiichi(state, modal.seat)}
          onRiichi={() => dispatch({ type: 'riichi', seat: modal.seat })}
          onRon={() => setModal({ kind: 'win', seat: modal.seat, winType: 'ron' })}
          onTsumo={() => setModal({ kind: 'win', seat: modal.seat, winType: 'tsumo' })}
          onClose={close}
        />
      )}
      {modal.kind === 'win' && (
        <WinDialog
          state={state}
          winner={modal.seat}
          winType={modal.winType}
          deg={seatDeg(modal.seat)}
          perspective={playerMode ? modal.seat : 0}
          showSelf={playerMode}
          inputMode={prefs.inputMode}
          onConfirm={dispatch}
          onClose={close}
        />
      )}
      {modal.kind === 'centerMenu' && (
        <CenterMenu
          deg={modal.deg}
          ended={state.ended}
          canUndo={canUndo}
          onDraw={() => setModal({ kind: 'draw', deg: modal.deg })}
          onEdit={() => setModal({ kind: 'edit', deg: modal.deg })}
          onUndo={() => setModal({ kind: 'undo', deg: modal.deg })}
          onSettings={() => setModal({ kind: 'settings', deg: modal.deg })}
          onClose={close}
        />
      )}
      {modal.kind === 'draw' && (
        <DrawDialog state={state} deg={modal.deg} perspective={seatForDeg(modal.deg)} onConfirm={dispatch} onClose={close} />
      )}
      {modal.kind === 'edit' && (
        <ManualEditDialog state={state} deg={modal.deg} perspective={seatForDeg(modal.deg)} onConfirm={dispatch} onClose={close} />
      )}
      {modal.kind === 'undo' && <UndoDialog deg={modal.deg} description={undoDescription} onConfirm={undo} onClose={close} />}
      {modal.kind === 'settings' && (
        <SettingsDialog
          deg={modal.deg}
          prefs={prefs}
          events={events}
          onChangePrefs={changePrefs}
          onImport={(ev) => {
            setEvents(ev);
            close();
          }}
          onNewGame={newGame}
          onOpenParticipants={() => setModal({ kind: 'participants', deg: modal.deg })}
          onClose={close}
        />
      )}
      {modal.kind === 'participants' && participantsDialog(modal.deg)}
      {modal.kind === 'result' && (
        <ResultDialog
          state={state}
          deg={modal.deg}
          canUndo={canUndo}
          nextInfo={planNext(state, lastSetup, participants).text}
          onNext={nextGame}
          onUndo={() => setModal({ kind: 'undo', deg: modal.deg })}
          onEdit={() => setModal({ kind: 'edit', deg: modal.deg })}
          onNewGame={newGame}
          onClose={close}
        />
      )}
    </div>
  );
}
