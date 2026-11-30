import { roundLabel, type GameState } from '../domain/game';

function Info({ state }: { state: GameState }) {
  return (
    <div className="center-info">
      {state.ended ? (
        <>
          <span className="round">終局</span>
          <span className="sub">タップで結果</span>
        </>
      ) : (
        <>
          <span className="round">{roundLabel(state.roundIndex, state.seats.length)}</span>
          <span className="sub">
            {state.honba}本場・供託{state.kyotaku}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * 画面中央。上半分は上の人向き（180度）、下半分は下の人向きに表示する。
 * タップした半分の向きでメニューを開く。
 */
export function CenterPanel({ state, onTap }: { state: GameState; onTap: (deg: number) => void }) {
  return (
    <div className="center-area">
      <button type="button" className="center-half upper" onClick={() => onTap(180)} aria-label="メニュー（上向き）">
        <Info state={state} />
      </button>
      <button type="button" className="center-half lower" onClick={() => onTap(0)} aria-label="メニュー">
        <Info state={state} />
      </button>
    </div>
  );
}
