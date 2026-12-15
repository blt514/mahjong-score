import type { CSSProperties } from 'react';
import { roundLabel, type GameState } from '../domain/game';

/** 1番長い行の長さ（全角＝1、半角＝0.62）。行が折り返さない文字の大きさを決めるのに使う */
function longestLine(text: string): number {
  return Math.max(...text.split('\n').map((l) => [...l].reduce((n, c) => n + (c.charCodeAt(0) < 0x100 ? 0.62 : 1), 0)));
}

function Info({
  state,
  flashText,
  gameNo,
  readOnly,
  hideMenuHint,
}: {
  state: GameState;
  flashText?: string;
  gameNo: number;
  readOnly?: boolean;
  hideMenuHint?: boolean;
}) {
  if (state.ended) {
    return (
      <div className="center-info">
        <span className="game-no">第{gameNo}回</span>
        <span className="round">終局</span>
        {!readOnly && <span className="menu-hint">タップで結果</span>}
      </div>
    );
  }
  const lines = flashText?.includes('\n') ?? false;
  return (
    <div className={lines ? 'center-info has-lines' : 'center-info'}>
      <span className="game-no">第{gameNo}回</span>
      <span className="round">{roundLabel(state.roundIndex, state.seats.length)}</span>
      {flashText ? (
        <span
          className={lines ? 'last-entry lines' : 'last-entry'}
          style={{ '--len': longestLine(flashText), '--rows': flashText.split('\n').length } as CSSProperties}
          role="status"
        >
          {flashText}
        </span>
      ) : (
        <span className="subs">
          <span className={state.honba > 0 ? 'sub on' : 'sub'}>{state.honba}本場</span>
          <span className={state.kyotaku > 0 ? 'sub on' : 'sub'}>供託{state.kyotaku}</span>
        </span>
      )}
      {!readOnly && !hideMenuHint && (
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
  share,
  hideMenuHint = false,
}: {
  state: GameState;
  flashText?: string;
  gameNo: number;
  onTap: (deg: number) => void;
  /** 見るだけ（参加者のスマホ）。押せる部品にせず、「メニュー」の案内を出さない */
  readOnly?: boolean;
  /** 横長の画面で枠の下に置く、観戦モードのボタン */
  share?: { label: string; state: 'off' | 'on' | 'warn'; onTap: () => void };
  /** 「≡ メニュー」を出さない（右端にメニューのボタンがある横長の画面） */
  hideMenuHint?: boolean;
}) {
  return (
    <div className={share ? 'center-area with-share' : 'center-area'}>
      {readOnly ? (
        <div className="center-half single">
          <Info state={state} flashText={flashText} gameNo={gameNo} readOnly />
        </div>
      ) : (
        <button type="button" className="center-half single" onClick={() => onTap(0)} aria-label="メニュー">
          <Info state={state} flashText={flashText} gameNo={gameNo} hideMenuHint={hideMenuHint} />
        </button>
      )}
      {share && (
        <button type="button" className={`center-share ${share.state}`} onClick={share.onTap}>
          {share.label}
        </button>
      )}
    </div>
  );
}
