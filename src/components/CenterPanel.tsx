import { roundLabel, type GameState } from '../domain/game';

function Info({ state, flashText, gameNo, readOnly }: { state: GameState; flashText?: string; gameNo: number; readOnly?: boolean }) {
  if (state.ended) {
    return (
      <div className="center-info">
        <span className="game-no">第{gameNo}回</span>
        <span className="round">終局</span>
        {!readOnly && <span className="menu-hint">タップで結果</span>}
      </div>
    );
  }
  return (
    <div className="center-info">
      <span className="game-no">第{gameNo}回</span>
      <span className="round">{roundLabel(state.roundIndex, state.seats.length)}</span>
      {flashText ? (
        <span className="last-entry" role="status">
          {flashText}
        </span>
      ) : (
        <>
          <span className={state.honba > 0 ? 'sub on' : 'sub'}>{state.honba}本場</span>
          <span className={state.kyotaku > 0 ? 'sub on' : 'sub'}>供託{state.kyotaku}</span>
        </>
      )}
      {!readOnly && (
        <span className="menu-hint" aria-hidden="true">
          ≡ メニュー
        </span>
      )}
    </div>
  );
}

/**
 * 画面中央。上半分は上の人向き（180度）、下半分は下の人向きに表示する。
 * タップした半分の向きでメニューを開く。
 * flashText があるときは、本場・供託の行の代わりに直前の入力の説明を出す。
 */
export function CenterPanel({
  state,
  flashText,
  gameNo,
  onTap,
  readOnly = false,
}: {
  state: GameState;
  flashText?: string;
  gameNo: number;
  onTap: (deg: number) => void;
  /** 見るだけ（参加者のスマホ）。押せる部品にせず、「メニュー」の案内を出さない */
  readOnly?: boolean;
}) {
  if (readOnly) {
    return (
      <div className="center-area">
        <div className="center-half upper">
          <Info state={state} flashText={flashText} gameNo={gameNo} readOnly />
        </div>
        <div className="center-half lower">
          <Info state={state} flashText={flashText} gameNo={gameNo} readOnly />
        </div>
      </div>
    );
  }
  return (
    <div className="center-area">
      <button type="button" className="center-half upper" onClick={() => onTap(180)} aria-label="メニュー（上向き）">
        <Info state={state} flashText={flashText} gameNo={gameNo} />
      </button>
      <button type="button" className="center-half lower" onClick={() => onTap(0)} aria-label="メニュー">
        <Info state={state} flashText={flashText} gameNo={gameNo} />
      </button>
    </div>
  );
}
