import type { Seat as SeatNo } from '../domain/events';
import { dealerSeat, diffSlots, finalResult, formatPoints, isActive, pointDiffs, seatName, seatWind, type Direction, type GameState } from '../domain/game';
import { useLongPress } from '../hooks/useLongPress';
import { formatDelta } from './DeltaPreview';
import { Rotated, seatRotation } from './Rotated';

const POS = ['bottom', 'right', 'top', 'left'] as const;

/** 1人分の区画（その人の向きに回して表示） */
export function Seat({
  state,
  seat,
  showDelta,
  showDiffs,
  showRiichiCancel,
  onTap,
  onRiichiCancel,
  onLongPress,
  readOnly = false,
  upright = false,
}: {
  state: GameState;
  seat: SeatNo;
  showDelta: boolean;
  /** 他家との点数差を出すか（設定） */
  showDiffs: boolean;
  showRiichiCancel: boolean;
  onTap: () => void;
  onRiichiCancel: () => void;
  /** 区画の長押し（対局中はリーチ） */
  onLongPress?: () => void;
  /** 見るだけ（参加者のスマホ）。押せる部品にしない */
  readOnly?: boolean;
  /** 席の向きに回さず、正面向きで出す（横長の画面） */
  upright?: boolean;
}) {
  const deg = upright ? 0 : seatRotation(seat);
  // 見るだけの席では長押しを受けない（フックは毎回同じ順で呼ぶ）
  const press = useLongPress(readOnly ? undefined : onLongPress);
  if (!isActive(state, seat)) {
    return (
      <div className={`seat-area ${POS[seat]}`}>
        <Rotated deg={deg}>
          <div className="seat empty" aria-label="空席">
            <span className="empty-label">空席</span>
          </div>
        </Rotated>
      </div>
    );
  }

  const isDealer = !state.ended && dealerSeat(state) === seat;
  const delta = state.lastDeltas?.[seat] ?? 0;
  const result = state.ended ? finalResult(state) : null;
  const rank = result ? result.order.indexOf(seat) + 1 : null;
  const score = result ? result.scores[seat] : state.scores[seat];
  const diffs = showDiffs && !result ? pointDiffs(state, seat) : null;
  const flash = showDelta && delta !== 0;
  const diffLabel = diffs
    ? ([
        ['上家', diffs.kami],
        ['対面', diffs.toimen],
        ['下家', diffs.shimo],
      ] as const)
        .filter(([, d]) => d !== null)
        .map(([who, d]) => ` ${who}と${formatDelta(d as number)}点`)
        .join('')
    : '';

  const seatClass = `seat ${isDealer ? 'dealer' : ''} ${state.riichi[seat] ? 'in-riichi' : ''} ${press.phase !== 'idle' ? `press-${press.phase}` : ''}`;
  const seatLabel = `${seatWind(state, seat)}家${isDealer ? '（親）' : ''} ${seatName(state, seat)} ${score}点${
    result ? ` ${rank}位 ${formatPoints(result.points[seat])}` : ''
  }${state.riichi[seat] ? ' リーチ中' : ''}${diffLabel}`;
  const head = (
    <span className="seat-head">
      <span className="wind">{seatWind(state, seat)}</span>
      {isDealer && <span className="dealer-badge">親</span>}
      <span className="seat-name">{state.names[seat].trim()}</span>
      {rank !== null && <span className="rank-badge">{rank}位</span>}
    </span>
  );
  const scoreEl = result ? (
    <span className={`score final-points ${result.points[seat] > 0 ? 'plus' : result.points[seat] < 0 ? 'minus' : ''}`}>
      {formatPoints(result.points[seat])}
    </span>
  ) : (
    <span className="score">{score}</span>
  );
  const stick = (
    <span className="riichi-stick" aria-hidden="true">
      <span className="stick">
        <span className="dot" />
      </span>
      <span className="riichi-label">リーチ</span>
    </span>
  );

  // 正面向き（横長の画面）：差はその相手の席の方向に、点数の増減とリーチ取消は席の外側に出す
  const slots = upright ? diffSlots(seat) : null;
  const diffAt = (dir: Direction) => {
    if (!slots || !diffs) return null;
    const who = (['kami', 'toimen', 'shimo'] as const).find((k) => slots[k] === dir);
    const v = who ? diffs[who] : null;
    return v === null ? null : (
      <span className={`u-${dir}`} aria-hidden="true">
        <Diff value={v} />
      </span>
    );
  };
  // 点数の増減：左右の席は外側（幅を空けておく）、上下の席は横幅が広いので右端
  const sideSeat = slots !== null && (slots.outer === 'left' || slots.outer === 'right');
  const deltaSide = slots && sideSeat ? slots.outer : 'right';
  const uprightInner = slots && (
    <>
      {diffAt('up')}
      <span className="u-head">{head}</span>
      {diffAt('left')}
      <span className="u-score">{scoreEl}</span>
      {diffAt('right')}
      {result ? (
        <span className="u-sub raw-score">{score}点</span>
      ) : (
        // リーチ棒の段は、リーチしていなくても高さを残す（下の差の位置が動かないように）
        <span className={state.riichi[seat] ? 'u-sub' : 'u-sub u-hidden'}>{stick}</span>
      )}
      {diffAt('down')}
      {flash && (
        <span className={`delta u-delta u-delta-${deltaSide} ${delta > 0 ? 'plus' : 'minus'}`} role="status">
          {formatDelta(delta)}
        </span>
      )}
    </>
  );
  const cancelCorner = slots ? { right: 'top-right', left: 'top-left', up: 'top-left', down: 'bottom-left' }[slots.outer] : null;

  const inner = uprightInner ?? (
    <>
      <span className="seat-side kami" aria-hidden="true">
        {/* リーチ取消のボタンが出ている間は、ボタンの下に隠れるので出さない */}
        {diffs && !showRiichiCancel && <Diff value={diffs.kami} />}
      </span>
      <span className="seat-main">
        {diffs && (
          <span className="seat-toimen" aria-hidden="true">
            <Diff value={diffs.toimen} />
          </span>
        )}
        {head}
        {scoreEl}
        {result && <span className="raw-score">{score}点</span>}
        {state.riichi[seat] && stick}
      </span>
      <span className="seat-side shimo">
        {flash ? (
          <span className={`delta ${delta > 0 ? 'plus' : 'minus'}`} role="status">
            {formatDelta(delta)}
          </span>
        ) : (
          diffs && (
            <span aria-hidden="true">
              <Diff value={diffs.shimo} />
            </span>
          )
        )}
      </span>
    </>
  );

  return (
    <div className={`seat-area ${POS[seat]}`}>
      <Rotated deg={deg} className="seat-rot">
        {readOnly ? (
          <div className={upright ? `${seatClass} upright${sideSeat ? ` pad-${slots.outer}` : ''}` : seatClass} role="group" aria-label={seatLabel}>
            {inner}
          </div>
        ) : (
          <button type="button" className={upright ? `${seatClass} upright${sideSeat ? ` pad-${slots.outer}` : ''}` : seatClass} onClick={onTap} aria-label={seatLabel} {...press.handlers}>
            {inner}
            {/* 長押しの間、区画の枠に沿って線が満ちていく */}
            {press.phase !== 'idle' && (
              <svg className="press-ring" aria-hidden="true">
                <rect pathLength={100} />
              </svg>
            )}
          </button>
        )}
        {showRiichiCancel && (
          <button type="button" className={cancelCorner ? `btn riichi-cancel at-${cancelCorner}` : 'btn riichi-cancel'} onClick={onRiichiCancel}>
            リーチ取消
          </button>
        )}
      </Rotated>
    </div>
  );
}

/** 1人との点数差。相手が空席（null）なら、高さだけ残して何も出さない */
function Diff({ value }: { value: number | null }) {
  if (value === null) return <span className="diff empty">±0</span>;
  return <span className={`diff ${value > 0 ? 'plus' : value < 0 ? 'minus' : 'zero'}`}>{formatDelta(value)}</span>;
}
