import { roundLabel, type GameState } from '../domain/game';
import { Dialog } from './Dialog';

/**
 * 「対局を終了する」の確認。
 * 途中の対局があるときは「今の点数で入れる／入れずに終了／やめる」を選ぶ。
 */
export function EndSessionDialog({
  deg,
  state,
  recordedCount,
  onEnd,
  onClose,
  turnToPortrait = false,
}: {
  deg: number;
  /** 今の対局（なければ null） */
  state: GameState | null;
  /** すでに記録した対局の数（終局した今の対局を含む） */
  recordedCount: number;
  /** includeCurrent：途中の対局を今の点数で入れるか */
  onEnd: (includeCurrent: boolean) => void;
  onClose: () => void;
  /** 横長の画面で使っているか（集計は縦なので、持ち替えることを添える） */
  turnToPortrait?: boolean;
}) {
  const inProgress = state !== null && !state.ended;

  if (!inProgress) {
    return (
      <Dialog
        deg={deg}
        title="対局を終了する"
        onClose={onClose}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>
              やめる
            </button>
            <button type="button" className="btn primary" onClick={() => onEnd(false)}>
              終了して集計を見る
              {turnToPortrait && <small>縦に持ち替えます</small>}
            </button>
          </>
        }
      >
        <p className="end-message">
          今日の対局を終了して、結果をまとめます（{recordedCount}回分）。
        </p>
        <p className="hint">集計の画面を閉じるまでは、終了を取り消して対局に戻れます。</p>
      </Dialog>
    );
  }

  const where = `${roundLabel(state.roundIndex, state.seats.length)}・途中`;
  return (
    <Dialog deg={deg} title="対局を終了する" onClose={onClose}>
      <p className="end-message">今の対局はまだ終局していません。集計に入れますか？</p>
      {turnToPortrait && <p className="hint">集計の画面は縦向きです。スマホを縦に持ち替えます。</p>}
      <div className="end-choices">
        <button type="button" className="btn wide choice" onClick={() => onEnd(true)}>
          今の点数で入れる
          <small>{where}の点数で、ウマ・オカ込みの結果にします（「途中」の印が付きます）</small>
        </button>
        <button type="button" className="btn wide choice" onClick={() => onEnd(false)}>
          入れずに終了
          <small>
            {recordedCount > 0 ? `記録した${recordedCount}回分だけで集計します` : '集計する対局はありません（終了だけ行います）'}
          </small>
        </button>
        <button type="button" className="btn ghost wide" onClick={onClose}>
          やめる
        </button>
      </div>
    </Dialog>
  );
}
