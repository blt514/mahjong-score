import { useEffect, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CenterPanel } from './components/CenterPanel';
import { DrawDialog } from './components/DrawDialog';
import { ManualEditDialog } from './components/ManualEditDialog';
import { CenterMenu, ResultDialog, SeatMenu, UndoDialog } from './components/MenuDialogs';
import { seatRotation } from './components/Rotated';
import { Seat } from './components/Seat';
import { SettingsDialog } from './components/SettingsDialog';
import { SetupScreen } from './components/SetupScreen';
import { WinDialog } from './components/WinDialog';
import { makeEvent, SEATS, type GameEvent, type NewEvent, type Seat as SeatNo } from './domain/events';
import { canRiichi, describeEvent, replay } from './domain/game';
import type { WinType } from './domain/score';
import { useOrientationGuard } from './hooks/useOrientationGuard';
import { useWakeLock } from './hooks/useWakeLock';
import {
  clearGame,
  loadGame,
  loadLastSetup,
  loadPrefs,
  requestPersistentStorage,
  saveGame,
  saveLastSetup,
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
  | { kind: 'result'; deg: number };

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
    saveLastSetup(s);
    setNotice(undefined);
    setEvents([makeEvent({ type: 'start', rules: s.rules, names: s.names, dealerSeat: s.dealerSeat, emptySeat: s.emptySeat })]);
    close();
  };

  const newGame = () => {
    clearGame();
    setEvents(null);
    close();
  };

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

  if (!events || !state) {
    return (
      <>
        {updateBanner}
        <SetupScreen lastSetup={loadLastSetup()} notice={notice} onStart={start} />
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
          onTap={(deg) => setModal(state.ended ? { kind: 'result', deg: centerDeg(deg) } : { kind: 'centerMenu', deg: centerDeg(deg) })}
        />
      </div>
      {(saveFailed || wakeLock === 'failed' || wakeLock === 'unsupported') && (
        <div className="status-line">
          {saveFailed && <span>⚠ 保存できませんでした</span>}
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
          onClose={close}
        />
      )}
      {modal.kind === 'result' && (
        <ResultDialog
          state={state}
          deg={modal.deg}
          canUndo={canUndo}
          onUndo={() => setModal({ kind: 'undo', deg: modal.deg })}
          onEdit={() => setModal({ kind: 'edit', deg: modal.deg })}
          onNewGame={newGame}
          onClose={close}
        />
      )}
    </div>
  );
}
