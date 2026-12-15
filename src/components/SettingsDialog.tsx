import { useState } from 'react';
import type { DateDisplay } from '../domain/session';
import type { DialogOrientation, InputMode, Prefs } from '../storage/persist';
import { viewportReport } from '../viewport';
import { Dialog } from './Dialog';

/** 対局の切り替えと、表示の設定 */
export function SettingsDialog({
  deg,
  prefs,
  onChangePrefs,
  onNewGame,
  onOpenParticipants,
  onEndSession,
  onClose,
}: {
  deg: number;
  prefs: Prefs;
  onChangePrefs: (p: Prefs) => void;
  onNewGame: () => void;
  onOpenParticipants: () => void;
  onEndSession: () => void;
  onClose: () => void;
}) {
  const [confirmNew, setConfirmNew] = useState(false);
  const [report, setReport] = useState('');

  const landscape = prefs.tableOrientation === 'landscape';

  const radio = <T extends string>(name: string, value: T, current: T, label: string, onChange: (v: T) => void) => (
    <label className="radio">
      <input type="radio" name={name} checked={current === value} onChange={() => onChange(value)} />
      {label}
    </label>
  );

  return (
    <Dialog deg={deg} title="設定" onClose={onClose}>
      <section className="settings-section">
        <h3>参加者</h3>
        <button type="button" className="btn" onClick={onOpenParticipants}>
          参加者一覧を開く
        </button>
      </section>
      <section className="settings-section">
        <h3>対局</h3>
        {confirmNew ? (
          <div className="row">
            <span className="warning">開始画面に移ります。新しい対局を開始するまでは、「対局に戻る」で今の対局に戻れます。{landscape && 'スマホを縦に持ち替えます。'}</span>
            <button type="button" className="btn" onClick={() => setConfirmNew(false)}>
              やめる
            </button>
            <button type="button" className="btn primary" onClick={onNewGame}>
              開始画面へ
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirmNew(true)}>
            設定を変えて続ける（集計は続きます）
          </button>
        )}
        <button type="button" className="btn outlined end-session" onClick={onEndSession}>
          対局を終了する（今日の結果をまとめる）
        </button>
      </section>
      <section className="settings-section">
        <h3>和了の入力方式</h3>
        {(['both', 'hanfu', 'points'] as InputMode[]).map((m) =>
          radio('inputMode', m, prefs.inputMode, { both: '翻符と点数の両方', hanfu: '翻・符で選ぶ', points: '点数で選ぶ' }[m], (v) =>
            onChangePrefs({ ...prefs, inputMode: v }),
          ),
        )}
      </section>
      {/* 横長の画面では、入力画面はいつも画面と同じ向きで開くので、選べるのは縦長のときだけ */}
      {!landscape && (
        <section className="settings-section">
          <h3>入力画面の向き</h3>
          {(['player', 'fixed'] as DialogOrientation[]).map((m) =>
            radio(
              'dialogOrientation',
              m,
              prefs.dialogOrientation,
              { player: 'タップした人の向き', fixed: '一方向（画面の下向き）' }[m],
              (v) => onChangePrefs({ ...prefs, dialogOrientation: v }),
            ),
          )}
        </section>
      )}
      <section className="settings-section">
        <h3>対局中の表示</h3>
        {(['on', 'off'] as const).map((m) =>
          radio('showDiffs', m, prefs.showDiffs ? 'on' : 'off', { on: '他家との点数差を出す', off: '出さない' }[m], (v) =>
            onChangePrefs({ ...prefs, showDiffs: v === 'on' }),
          ),
        )}
      </section>
      <section className="settings-section">
        <h3>集計の日付・時刻の表示</h3>
        {(['datetime', 'date', 'none'] as DateDisplay[]).map((m) =>
          radio(
            'dateDisplay',
            m,
            prefs.dateDisplay,
            { datetime: '日付と時刻（12月1日（月）19:02〜23:15）', date: '日付だけ（12月1日（月））', none: '表示しない' }[m],
            (v) => onChangePrefs({ ...prefs, dateDisplay: v }),
          ),
        )}
      </section>
      <details className="viewport-info" onToggle={(e) => e.currentTarget.open && setReport(viewportReport())}>
        <summary>画面の寸法</summary>
        <pre>{report}</pre>
      </details>
    </Dialog>
  );
}
