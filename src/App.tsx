import { useEffect, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { CenterPanel } from './components/CenterPanel';
import { DrawDialog } from './components/DrawDialog';
import { ManualEditDialog } from './components/ManualEditDialog';
import { CenterMenu, ResultDialog, SeatMenu, UndoDialog } from './components/MenuDialogs';
import { EndSessionDialog } from './components/EndSessionDialog';
import { HistoryScreen } from './components/HistoryScreen';
import { SideBar } from './components/SideBar';
import { ShareDialog } from './components/ShareDialog';
import { SHARING_AVAILABLE } from './sharing/client';
import { useShareHost } from './sharing/useShareHost';
import { ParticipantsDialog } from './components/ParticipantsDialog';
import { SessionSummary } from './components/SessionSummary';
import { seatRotation } from './components/Rotated';
import { TableFrame, useScreenDeg } from './components/TableFrame';
import { Seat } from './components/Seat';
import { SettingsDialog } from './components/SettingsDialog';
import { SetupScreen } from './components/SetupScreen';
import { WinDialog } from './components/WinDialog';
import { makeEvent, SEATS, type GameEvent, type NewEvent, type Seat as SeatNo } from './domain/events';
import { canRiichi, describeEvent, finalResult, replay, type GameState } from './domain/game';
import { activeSeats, advanceSeats, computeWaiting, nextDealer, nextSeating, REST_RULE_LABEL, sameName, type Names } from './domain/rotation';
import { LATEST_NO_HUNDRED_TABLE, tableSize } from './domain/rules';
import {
  gameNumber,
  makeGameRecord,
  newSession,
  syncSession,
  type DateDisplay,
  type Session,
} from './domain/session';
import type { WinType } from './domain/score';
import { useOrientationGuard } from './hooks/useOrientationGuard';
import { useWakeLock } from './hooks/useWakeLock';
import {
  clearGame,
  dedupe,
  deleteParticipant,
  loadGame,
  loadHistory,
  loadLastSetup,
  loadParticipants,
  loadPrefs,
  loadSession,
  movedToLandscape,
  renameParticipant,
  requestPersistentStorage,
  saveGame,
  saveHistory,
  saveLastSetup,
  saveParticipants,
  savePrefs,
  saveSession,
  type LastSetup,
  type Prefs,
} from './storage/persist';

/** いま開いている入力画面。deg は画面の向き、perspective は卓の図で下に置く席 */
type Modal =
  | { kind: 'none' }
  | { kind: 'seatMenu'; seat: SeatNo }
  | { kind: 'win'; seat: SeatNo; winType: WinType }
  | { kind: 'centerMenu'; deg: number }
  | { kind: 'share'; deg: number }
  | { kind: 'draw'; deg: number }
  | { kind: 'edit'; deg: number }
  | { kind: 'undo'; deg: number }
  | { kind: 'settings'; deg: number }
  | { kind: 'result'; deg: number }
  | { kind: 'participants'; deg: number }
  | { kind: 'endSession'; deg: number };

/** 集計の画面の開き方 */
interface SummaryContext {
  session: Session;
  /** 終了した直後か */
  justEnded: boolean;
  /** 終了を取り消すための、終了する直前の状態 */
  undo?: { session: Session | null; events: GameEvent[] | null };
}

const DATE_CYCLE: DateDisplay[] = ['datetime', 'date', 'none'];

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
    // 卓の人数（4人三麻は空席がないので4）
    players: tableSize(state.rules),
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

/**
 * 回り親で続行するときの、次の半荘の席。
 * - 三麻で休む人・入る人がいるとき：空席を北家として、全員が東→南→西の順に1つずつ席を進め、入る人は休む人が進むはずだった席に座る（advanceSeats）。
 * - それ以外：休む人は「次の対局へ」と同じく入れ替え、起家だけ下家に回す。
 * 休む人を手で選ぶ決め方で、休んでいる人がいるときは、開始画面で選び直す（needsSetup）。
 * confirm は、押す前に出す確認の文（改行で区切る）。
 */
function planRotate(state: GameState, last: LastSetup | null, participants: string[], landscape: boolean) {
  const { setup, next } = planNext(state, last, participants);
  const advance =
    state.rules.players === 3 && next.rotated && setup.emptySeat !== undefined && next.seat !== undefined && next.entering !== undefined;
  const rotated: LastSetup = advance
    ? {
        ...setup,
        ...advanceSeats({
          names: state.names as Names,
          dealerSeat: state.startDealer,
          emptySeat: setup.emptySeat!,
          leavingSeat: next.seat!,
          entering: next.entering!,
        }),
      }
    : { ...setup, dealerSeat: nextDealer(state.startDealer, tableSize(state.rules), setup.emptySeat) };
  const dealer = rotated.dealerSeat;
  const needsSetup = next.reason === 'manual' && next.waiting.length > 0;
  const who = (seat: SeatNo) => (rotated.names[seat].trim() ? `${rotated.names[seat].trim()}さん` : `${['下', '右', '上', '左'][seat]}の席の人`);
  const dealerLabel = `起家 ${who(dealer)}`;
  // 下の席は、このスマホの前の席。対局ごとに座る人が変わるので、始める前に見せる（横向きのときだけ）
  const bottomSeated = landscape && activeSeats(tableSize(state.rules), rotated.emptySeat).includes(0);
  let confirm: string;
  if (advance) {
    const enteringIsDealer = sameName(rotated.names[dealer], next.entering!);
    const first = enteringIsDealer
      ? `${next.leaving}さんが休み、${next.entering}さんが入って親になります`
      : `${next.leaving}さんが休み、${next.entering}さんが入ります（親 ${who(dealer)}）`;
    confirm = bottomSeated ? `${first}\n下の席（スマホの前）は${who(0)}です` : first;
  } else {
    const parts = [dealerLabel];
    if (next.rotated) parts.push(`休み ${next.leaving}さん・入る ${next.entering}さん`);
    if (bottomSeated) parts.push(`下の席 ${who(0)}`);
    confirm = `${parts.join('／')} で始めます`;
  }
  return { setup: rotated, needsSetup, dealerLabel, confirm };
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
  /** 前の版の縦向きから横向きに変わった知らせを出すか */
  const [movedNotice, setMovedNotice] = useState(() => movedToLandscape());
  // 知らせが要らない人（初めて使う人など）は、今の版の設定を先に保存しておく。
  // 保存しないと、対局を始めてから開き直したときに、前の版を使っていた人と見分けられない
  useEffect(() => {
    if (!movedNotice) savePrefs(prefs);
  }, []);
  const [modal, setModal] = useState<Modal>({ kind: 'none' });
  const [bannerLater, setBannerLater] = useState(false);
  const [participants, setParticipants] = useState<string[]>(() => loadParticipants());
  const [lastSetup, setLastSetup] = useState<LastSetup | null>(() => loadLastSetup());
  const [view, setView] = useState<'game' | 'setup' | 'summary' | 'history'>(initial.status === 'ok' ? 'game' : 'setup');
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [history, setHistory] = useState<Session[]>(() => loadHistory());
  const [summary, setSummary] = useState<SummaryContext | null>(null);
  const [setupCtx, setSetupCtx] = useState<SetupContext>(() => ({ key: 0, initial: loadLastSetup(), showLastButton: true }));
  const [flashId, setFlashId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);

  const state = useMemo(() => (events ? replay(events) : null), [events]);
  const landscape = useOrientationGuard();
  // 横向きの対局画面のときの、画面全体の回転（縦長の画面なら -90 度）
  const screenDeg = useScreenDeg(prefs.tableOrientation === 'landscape');
  const wakeLock = useWakeLock(state !== null && !state.ended);
  const share = useShareHost(state, events, gameNumber(session, events?.[0]?.id));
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

  // 対局が終局したら今日の集計に記録し、取り消しで終局でなくなったら外す
  useEffect(() => {
    const next = syncSession(session, history, events, Date.now());
    if (next !== session) {
      if (!saveSession(next)) setSaveFailed(true);
      setSession(next);
    }
  }, [events, history, session]);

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
    // 新しく始める対局は、前回のルールを引き継いでも、いつも最新の点数表を使う
    const rules = { ...s.rules, noHundredTable: LATEST_NO_HUNDRED_TABLE };
    setEvents([makeEvent({ type: 'start', rules, names: s.names, dealerSeat: s.dealerSeat, emptySeat: s.emptySeat })]);
    setView('game');
    close();
  };

  /** 開始画面を開く。開始を押すまで、今の対局は消さない */
  const openSetup = (ctx: Omit<SetupContext, 'key'>) => {
    setSetupCtx((c) => ({ ...ctx, key: c.key + 1 }));
    setView('setup');
    close();
  };

  /** 設定を変えて続ける。終局していれば、「次の対局へ」と同じく抜け番を回した席を初期値にする */
  const newGame = () => {
    if (state?.ended) {
      const { setup, next } = planNext(state, lastSetup, participants);
      const band = next.rotated ? `次は${next.leaving}さんが休み、${next.entering}さんが入ります` : undefined;
      openSetup({ initial: setup, showLastButton: true, band });
    } else openSetup({ initial: lastSetup, showLastButton: true });
  };

  /** 対局を終了して、今日の結果をまとめる */
  const endSession = (includeCurrent: boolean) => {
    // 対局を終了して集計したら、共有もやめて部屋を消す
    if (share.roomId) void share.stop();
    const now = Date.now();
    const undoState = { session, events };
    let s = syncSession(session, history, events, now);
    if (includeCurrent && events && state && !state.ended) {
      const rec = makeGameRecord(events, now, true);
      if (rec) {
        const base = s ?? newSession(events[0].at);
        s = { ...base, games: [...base.games.filter((g) => g.id !== rec.id), rec] };
      }
    }
    clearGame();
    setEvents(null);
    setFlashId(null);
    saveSession(null);
    setSession(null);
    close();
    if (!s || s.games.length === 0) {
      setNotice('集計する対局がなかったため、終了だけ行いました。');
      openSetup({ initial: lastSetup, showLastButton: true });
      return;
    }
    const finished: Session = { ...s, endedAt: now };
    const nextHistory = [...history, finished];
    if (!saveHistory(nextHistory)) setSaveFailed(true);
    setHistory(nextHistory);
    setSummary({ session: finished, justEnded: true, undo: undoState });
    setView('summary');
  };

  /** 終了を取り消して、終了する直前に戻す */
  const undoEndSession = () => {
    if (!summary?.undo) return;
    const nextHistory = history.filter((h) => h.id !== summary.session.id);
    saveHistory(nextHistory);
    setHistory(nextHistory);
    saveSession(summary.undo.session);
    setSession(summary.undo.session);
    setEvents(summary.undo.events);
    setSummary(null);
    setView(summary.undo.events ? 'game' : 'setup');
  };

  const closeSummary = () => {
    const fromHistory = summary !== null && !summary.justEnded;
    setSummary(null);
    if (fromHistory) setView('history');
    else openSetup({ initial: lastSetup, showLastButton: true });
  };

  const deleteHistory = (id: string) => {
    const nextHistory = history.filter((h) => h.id !== id);
    saveHistory(nextHistory);
    setHistory(nextHistory);
    setSummary(null);
    setView(nextHistory.length > 0 ? 'history' : 'setup');
  };

  const nextGame = () => {
    if (!state) return;
    const { setup, next } = planNext(state, lastSetup, participants);
    const band = next.rotated ? `次は${next.leaving}さんが休み、${next.entering}さんが入ります` : undefined;
    openSetup({ initial: setup, showLastButton: false, band });
  };
  /** 回り親で続行：起家を回し（三麻で休む人がいるときは全員が1つずつ席を進め）、同じルールですぐ次の半荘を始める */
  const rotateGame = () => {
    if (!state) return;
    const plan = planRotate(state, lastSetup, participants, landscapeLayout);
    if (plan.needsSetup) {
      openSetup({ initial: plan.setup, showLastButton: false, band: '回り親：起家を次の人に回しました。打つ人を選んでください' });
    } else start(plan.setup);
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

  const cycleDate = () => {
    const i = DATE_CYCLE.indexOf(prefs.dateDisplay);
    changePrefs({ ...prefs, dateDisplay: DATE_CYCLE[(i + 1) % DATE_CYCLE.length] });
  };

  const showBanner = needRefresh && !bannerLater;
  /** 新しい版の帯。floating のときは画面の上に重ねる（入力画面を開いている間は出さない） */
  const banner = (floating: boolean) =>
    showBanner &&
    !(floating && modal.kind !== 'none') && (
      <div className={floating ? 'banner floating' : 'banner'} role="status">
        <span className="banner-text">新しい版があります（対局は保存されています）</span>
        <button type="button" className="btn small primary" onClick={() => void updateServiceWorker(true)}>
          更新する
        </button>
        <button type="button" className="btn small" onClick={() => setBannerLater(true)}>
          あとで
        </button>
      </div>
    );

  /** 対局画面を横長で出すか（標準。操作する人1人の手元に置いて使う） */
  const landscapeLayout = prefs.tableOrientation === 'landscape';
  const inGame = view === 'game' && events !== null && state !== null;
  const setTableOrientation = (o: Prefs['tableOrientation']) => {
    changePrefs({ ...prefs, tableOrientation: o });
    setMovedNotice(false);
  };

  // 横長の対局画面は、スマホを横にしても使える。それ以外の画面は縦向きだけ
  if (landscape && !(inGame && landscapeLayout)) {
    return (
      <div className="rotate-notice">
        <span className="rotate-icon" aria-hidden="true">
          ⟲
        </span>
        スマホを縦に戻してください
        {inGame && (
          <button type="button" className="btn primary" onClick={() => setTableOrientation('landscape')}>
            横向きの画面にする
          </button>
        )}
      </div>
    );
  }

  if (view === 'summary' && summary) {
    return (
      <>
        {banner(true)}
        <SessionSummary
          key={summary.session.id}
          session={summary.session}
          dateDisplay={prefs.dateDisplay}
          justEnded={summary.justEnded}
          onCycleDate={cycleDate}
          onClose={closeSummary}
          onUndoEnd={summary.undo ? undoEndSession : undefined}
          onDelete={summary.justEnded ? undefined : () => deleteHistory(summary.session.id)}
        />
      </>
    );
  }

  if (view === 'history') {
    return (
      <>
        {banner(true)}
        <HistoryScreen
          history={history}
          dateDisplay={prefs.dateDisplay}
          onOpen={(h) => {
            setSummary({ session: h, justEnded: false });
            setView('summary');
          }}
          onClose={() => setView('setup')}
        />
      </>
    );
  }

  if (view === 'setup' || !events || !state) {
    return (
      <>
        {banner(true)}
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
          onOpenHistory={history.length > 0 ? () => setView('history') : undefined}
          landscape={landscapeLayout}
        />
        {modal.kind === 'participants' && participantsDialog(0)}
      </>
    );
  }

  // 横長の画面で、スマホの画面が縦長のまま（自動回転がオフ・まだ回していない）なら、画面全体を -90 度回して描く
  // 横長の画面では、入力画面は全部、画面と同じ向きで開く（各席の人の向きにはしない）
  const playerMode = prefs.dialogOrientation === 'player' && !landscapeLayout;
  /** 区画からの操作の向き */
  const seatDeg = (seat: SeatNo) => (landscapeLayout ? screenDeg : playerMode ? seatRotation(seat) : 0);
  /** 中央からの操作の向き */
  const centerDeg = (deg: number) => (landscapeLayout ? screenDeg : playerMode ? deg : 0);
  /** 開いている入力画面の向き。横長の画面では、開いた後にスマホを回しても、いまの画面の向きに合わせる */
  const dlgDeg = (deg: number) => (landscapeLayout ? screenDeg : deg);
  const canUndo = events.length > 1;
  const lastEvent = events[events.length - 1];
  const showDeltas = flashId !== null && flashId === lastEvent.id;
  const riichiCancelSeat = showDeltas && lastEvent.type === 'riichi' ? lastEvent.seat : null;
  const undoDescription = canUndo ? describeEvent(replay(events.slice(0, -1))!, lastEvent) : '';
  const gameNo = gameNumber(session, events[0]?.id);
  const recordedCount = (session?.games.filter((g) => g.id !== events[0]?.id).length ?? 0) + (state.ended ? 1 : 0);

  // 横長の画面：下の席の人（操作する人）がいれば、点数を大きく出し、その人から見た差だけを出す（右端のボタンで全員の差に変えられる）
  const hasSelf = state.seats.includes(0);
  const big = landscapeLayout && hasSelf && (!prefs.showDiffs || prefs.diffView === 'self');
  const shareLabel = share.notice
    ? '観戦モード中・QR が変わりました'
    : share.status === 'error'
      ? '観戦モード中・送れていません'
      : '観戦モード中';
  const shareWarn = share.status === 'error' || Boolean(share.notice);
  const openShare = () => setModal({ kind: 'share', deg: centerDeg(0) });

  const table = (
    <div className="table">
      {SEATS.map((seat) => (
        <Seat
          key={seat}
          state={state}
          seat={seat}
          showDelta={showDeltas}
          showDiffs={prefs.showDiffs}
          showRiichiCancel={riichiCancelSeat === seat}
          onTap={() => (state.ended ? setModal({ kind: 'result', deg: centerDeg(seatRotation(seat)) }) : setModal({ kind: 'seatMenu', seat }))}
          onRiichiCancel={undo}
          upright={landscapeLayout}
          big={big}
          hint={events.length === 1}
          onLongPress={() => {
            if (state.ended) setModal({ kind: 'result', deg: centerDeg(seatRotation(seat)) });
            else if (canRiichi(state, seat)) {
              dispatch({ type: 'riichi', seat });
              navigator.vibrate?.(30);
            } else if (state.riichi[seat]) {
              // リーチ中なら、長押しでリーチを取り消す（真ん中のメニューの「取り消し」で戻せる）
              dispatch({ type: 'riichiCancel', seat });
              navigator.vibrate?.(30);
            } else setModal({ kind: 'seatMenu', seat }); // 1000点未満は、理由の出るメニューを開く
          }}
        />
      ))}
      <CenterPanel
        state={state}
        gameNo={gameNo}
        flashText={showDeltas && canUndo ? undoDescription : undefined}
        hideMenuHint={landscapeLayout}
        share={
          landscapeLayout && SHARING_AVAILABLE
            ? {
                label: share.roomId ? shareLabel : '観戦モードをONにする',
                state: !share.roomId ? 'off' : shareWarn ? 'warn' : 'on',
                onTap: openShare,
              }
            : undefined
        }
        onTap={(deg) => setModal(state.ended ? { kind: 'result', deg: centerDeg(deg) } : { kind: 'centerMenu', deg: centerDeg(deg) })}
      />
    </div>
  );

  const screen = (
    <>
      {banner(false)}
      {movedNotice && landscapeLayout && !showBanner && (
        <div className="banner" role="status">
          <span className="banner-text">対局画面は、横向きが標準になりました</span>
          <button type="button" className="btn small primary" onClick={() => setTableOrientation('landscape')}>
            このまま
          </button>
          <button type="button" className="btn small" onClick={() => setTableOrientation('portrait')}>
            縦に戻す
          </button>
        </div>
      )}
      {landscapeLayout ? (
        <div className="play-row">
          {table}
          <SideBar
            ended={state.ended}
            canUndo={canUndo}
            diffView={prefs.showDiffs && hasSelf && !state.ended ? prefs.diffView : undefined}
            onDraw={() => setModal({ kind: 'draw', deg: screenDeg })}
            onResult={() => setModal({ kind: 'result', deg: screenDeg })}
            onUndo={() => setModal({ kind: 'undo', deg: screenDeg })}
            onMenu={() => setModal({ kind: 'centerMenu', deg: screenDeg })}
            onDiffView={(v) => changePrefs({ ...prefs, diffView: v })}
          />
        </div>
      ) : (
        table
      )}
      {(saveFailed || wakeLock === 'failed' || wakeLock === 'unsupported' || (share.roomId && !landscapeLayout)) && (
        <div className="status-line">
          {share.roomId && !landscapeLayout && (
            <button type="button" className={`share-badge ${shareWarn ? 'warn' : ''}`} onClick={openShare}>
              {shareLabel}
            </button>
          )}
          {saveFailed && <span className="save-failed">⚠ 保存できませんでした</span>}
          {wakeLock !== 'active' && wakeLock !== 'idle' && <span>画面の自動消灯を止められません</span>}
        </div>
      )}
    </>
  );

  return (
    <div className={landscapeLayout ? 'app landscape' : 'app'}>
      {landscapeLayout ? (
        <TableFrame deg={screenDeg}>{screen}</TableFrame>
      ) : (
        screen
      )}

      {modal.kind === 'seatMenu' && (
        <SeatMenu
          state={state}
          seat={modal.seat}
          deg={seatDeg(modal.seat)}
          canRiichi={canRiichi(state, modal.seat)}
          onRiichi={() => dispatch({ type: 'riichi', seat: modal.seat })}
          onRiichiCancel={() => dispatch({ type: 'riichiCancel', seat: modal.seat })}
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
          deg={dlgDeg(modal.deg)}
          ended={state.ended}
          canUndo={canUndo}
          onDraw={() => setModal({ kind: 'draw', deg: modal.deg })}
          onEdit={() => setModal({ kind: 'edit', deg: modal.deg })}
          onUndo={() => setModal({ kind: 'undo', deg: modal.deg })}
          onSettings={() => setModal({ kind: 'settings', deg: modal.deg })}
          onShare={SHARING_AVAILABLE ? () => setModal({ kind: 'share', deg: modal.deg }) : undefined}
          sharing={share.roomId !== null}
          landscape={landscapeLayout}
          onToggleOrientation={() => {
            setTableOrientation(landscapeLayout ? 'portrait' : 'landscape');
            close();
          }}
          onClose={close}
        />
      )}
      {modal.kind === 'share' && (
        <ShareDialog
          deg={dlgDeg(modal.deg)}
          roomId={share.roomId}
          status={share.status}
          notice={share.notice}
          onStart={share.start}
          onStop={() => {
            void share.stop();
            close();
          }}
          onClose={() => {
            share.clearNotice();
            close();
          }}
        />
      )}
      {modal.kind === 'draw' && (
        <DrawDialog state={state} deg={dlgDeg(modal.deg)} perspective={seatForDeg(modal.deg)} onConfirm={dispatch} onClose={close} />
      )}
      {modal.kind === 'edit' && (
        <ManualEditDialog state={state} deg={dlgDeg(modal.deg)} perspective={seatForDeg(modal.deg)} onConfirm={dispatch} onClose={close} />
      )}
      {modal.kind === 'undo' && <UndoDialog deg={dlgDeg(modal.deg)} description={undoDescription} onConfirm={undo} onClose={close} />}
      {modal.kind === 'settings' && (
        <SettingsDialog
          deg={dlgDeg(modal.deg)}
          prefs={prefs}
          onChangePrefs={changePrefs}
          onNewGame={newGame}
          onOpenParticipants={() => setModal({ kind: 'participants', deg: modal.deg })}
          onEndSession={() => setModal({ kind: 'endSession', deg: modal.deg })}
          onClose={close}
        />
      )}
      {modal.kind === 'endSession' && (
        <EndSessionDialog deg={dlgDeg(modal.deg)} state={state} recordedCount={recordedCount} onEnd={endSession} onClose={close} turnToPortrait={landscapeLayout} />
      )}
      {modal.kind === 'participants' && participantsDialog(dlgDeg(modal.deg))}
      {modal.kind === 'result' && (
        <ResultDialog
          turnToPortrait={landscapeLayout}
          state={state}
          deg={dlgDeg(modal.deg)}
          gameNo={gameNo}
          canUndo={canUndo}
          nextInfo={planNext(state, lastSetup, participants).text}
          onNext={nextGame}
          rotate={(() => {
            const plan = planRotate(state, lastSetup, participants, landscapeLayout);
            return { label: plan.dealerLabel, confirm: plan.confirm, needsSetup: plan.needsSetup };
          })()}
          onRotate={rotateGame}
          onUndo={() => setModal({ kind: 'undo', deg: modal.deg })}
          onEdit={() => setModal({ kind: 'edit', deg: modal.deg })}
          onNewGame={newGame}
          onEndSession={() => setModal({ kind: 'endSession', deg: modal.deg })}
          onClose={close}
        />
      )}
    </div>
  );
}
