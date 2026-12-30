import type { Seat as SeatNo } from '../domain/events';
import { dealerSeat, diffSlots, finalResult, formatPoints, isActive, isSittingOut, pointDiffs, seatName, seatWind, type Direction, type GameState } from '../domain/game';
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
  big = false,
  hint = false,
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
  /** 横長の画面で点数を大きく出し、差は下の席の人（自分）から見た分だけを出す */
  big?: boolean;
  /** 最初の入力まで、点差の代わりに「押す 和了・リーチ」を出す */
  hint?: boolean;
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
  // 4人三麻で、この局を休んでいる人。自風（北）の代わりに「休」と出す（北抜きと見間違えないように）
  const out = !state.ended && isSittingOut(state, seat);
  const delta = state.lastDeltas?.[seat] ?? 0;
  const result = state.ended ? finalResult(state) : null;
  const rank = result ? result.order.indexOf(seat) + 1 : null;
  const score = result ? result.scores[seat] : state.scores[seat];
  // 最初の入力までの案内。休みの席には案内を出さないが、案内が出ている間は点差も出さない（ほかの席とそろえる）
  const hintPhase = hint && !readOnly && !result;
  const showHint = hintPhase && !out;
  const diffs = showDiffs && !result && !hintPhase ? pointDiffs(state, seat) : null;
  /** 下の席の人（自分）から見た、この席の人との差。プラスなら自分が上 */
  const mine = big && diffs && seat !== 0 && isActive(state, 0) ? state.scores[0] - state.scores[seat] : null;
  const flash = showDelta && delta !== 0;
  const mineLabel = mine !== null ? ` 自分が${formatDelta(mine)}点` : '';
  const allLabel = diffs
    ? ([
        ['上家', diffs.kami],
        ['対面', diffs.toimen],
        ['下家', diffs.shimo],
      ] as const)
        .filter(([, d]) => d !== null)
        .map(([who, d]) => ` ${who}と${formatDelta(d as number)}点`)
        .join('')
    : '';

  const seatClass = `seat ${out ? 'sitting-out' : ''} ${isDealer ? 'dealer' : ''} ${state.riichi[seat] ? 'in-riichi' : ''} ${press.phase !== 'idle' ? `press-${press.phase}` : ''}`;
  const seatLabel = `${out ? 'この局は休み' : `${seatWind(state, seat)}家`}${isDealer ? '（親）' : ''} ${seatName(state, seat)} ${score}点${
    result ? ` ${rank}位 ${formatPoints(result.points[seat])}` : ''
  }${state.riichi[seat] ? ' リーチ中' : ''}${big ? mineLabel : allLabel}${showHint ? ' 押すと和了・リーチ' : ''}`;
  const head = (
    <span className="seat-head">
      <span className={out ? 'wind out' : 'wind'}>{out ? '休' : seatWind(state, seat)}</span>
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

  const hintEl = (
    <span className="seat-hint" aria-hidden="true">
      <b>押す</b> 和了・リーチ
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
        <span className={state.riichi[seat] || showHint ? 'u-sub' : 'u-sub u-hidden'}>{showHint ? hintEl : stick}</span>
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

  // 大きな点数：名前・点数・点差の欄（b-note）・リーチ棒の場所を決めておき、何が出ても点数の位置を動かさない。
  // 点差の欄には、増減（数秒）・案内・素点も入れ替えて出す。リーチ取消のボタンも同じ欄の位置に重ねる
  const bigText = result ? formatPoints(result.points[seat]) : String(score);
  const bigShape = `${sideSeat ? 'big-side' : 'big-row'}${bigText.length > 5 ? ' wide' : ''}`;
  const bigInner = big && slots && (
    <>
      <span className="b-head">{head}</span>
      <span className="b-score">{scoreEl}</span>
      <span className="b-note">
        {result ? (
          <span className="raw-score">{score}点</span>
        ) : showRiichiCancel ? null : flash ? (
          <span className={`delta ${delta > 0 ? 'plus' : 'minus'}`} role="status">
            {formatDelta(delta)}
          </span>
        ) : showHint ? (
          hintEl
        ) : (
          mine !== null && (
            <span className="mine" aria-hidden="true">
              <Diff value={mine} />
            </span>
          )
        )}
      </span>
      {state.riichi[seat] && <span className="b-stick">{stick}</span>}
    </>
  );

  const inner = bigInner || uprightInner || (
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
        {showHint && hintEl}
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

  const shapeClass = bigInner
    ? `${seatClass} big ${bigShape}`
    : slots
      ? `${seatClass} upright${sideSeat ? ` pad-${slots.outer}` : ''}`
      : seatClass;

  return (
    <div className={`seat-area ${POS[seat]}`}>
      <Rotated deg={deg} className="seat-rot">
        {readOnly ? (
          <div className={shapeClass} role="group" aria-label={seatLabel}>
            {inner}
          </div>
        ) : (
          <button type="button" className={shapeClass} onClick={out ? undefined : onTap} aria-label={seatLabel} {...(out ? {} : press.handlers)}>
            {inner}
            {/* 長押しの間、区画の枠に沿って線が満ちていく */}
            {press.phase !== 'idle' && (
              <svg className="press-ring" aria-hidden="true">
                <rect pathLength={100} />
              </svg>
            )}
          </button>
        )}
        {showRiichiCancel && bigInner && (
          // 席と同じマス目を重ね、点差の欄の位置にだけボタンを置く（席を押す邪魔をしない）
          <div className={`big-layer ${bigShape}`}>
            <span className="b-note">
              <button type="button" className="btn riichi-undo" onClick={onRiichiCancel}>
                リーチ取消
              </button>
            </span>
          </div>
        )}
        {showRiichiCancel && !bigInner && (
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
