import { useState } from 'react';
import { pressScoreKey, SCORE_KEYS, type ScoreKey } from '../domain/scoreKeys';
import { formatDelta } from './DeltaPreview';
import { Dialog } from './Dialog';

/**
 * 手動修正で、1人の点数を数字ボタンで入れる画面。
 * スマホのキーボードは、いつもスマホの向きで出て横向きの画面を隠すので使わない
 */
export function ScoreKeypad({
  deg,
  name,
  before,
  value,
  onDecide,
  onBack,
}: {
  deg: number;
  name: string;
  /** 修正を始める前の点数（差を出すもと） */
  before: number;
  /** 手動修正の画面に今入っている点数 */
  value: number;
  onDecide: (v: number) => void;
  onBack: () => void;
}) {
  const [text, setText] = useState(String(value));
  const [fresh, setFresh] = useState(true);
  const press = (key: ScoreKey) => {
    setText(pressScoreKey(text, key, fresh));
    setFresh(false);
  };
  const diff = Number(text) - before;

  return (
    <Dialog
      deg={deg}
      title={`手動修正：${name}の点数`}
      onClose={onBack}
      footer={
        <>
          <button type="button" className="btn" onClick={onBack}>
            ← 戻る
          </button>
          <button type="button" className="btn primary" onClick={() => onDecide(Number(text))}>
            決定
          </button>
        </>
      }
    >
      <div className="score-pad">
        <div className="score-pad-side">
          <span className="score-pad-before">今の点数 {before}</span>
          <span className="score-pad-value" role="status">
            {text}
          </span>
          <span className={`score-pad-diff ${diff > 0 ? 'plus' : diff < 0 ? 'minus' : ''}`}>{formatDelta(diff)}</span>
          <button type="button" className="btn" onClick={() => press('⌫')}>
            ⌫ 1文字消す
          </button>
        </div>
        <div className="score-pad-keys">
          {SCORE_KEYS.map((k) => (
            <button key={k} type="button" className="btn" aria-label={k === '±' ? 'プラスとマイナスを切り替え' : undefined} onClick={() => press(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
