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
        <span className="subs">
          <span className={state.honba > 0 ? 'sub on' : 'sub'}>{state.honba}本場</span>
          <span className={state.kyotaku > 0 ? 'sub on' : 'sub'}>供託{state.kyotaku}</span>
        </span>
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
 * 画面中央。局情報を下向きに1つだけ、大きく出す。
 * 押すとメニュー（終局後は結果）を下向きで開く。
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
  return (
    <div className="center-area">
      {readOnly ? (
        <div className="center-half single">
          <Info state={state} flashText={flashText} gameNo={gameNo} readOnly />
        </div>
      ) : (
        <button type="button" className="center-half single" onClick={() => onTap(0)} aria-label="メニュー">
          <Info state={state} flashText={flashText} gameNo={gameNo} />
        </button>
      )}
    </div>
  );
}
