import { useState } from 'react';
import type { GameEvent } from '../domain/events';
import { replay, roundLabel, seatName, type GameState } from '../domain/game';
import type { DateDisplay } from '../domain/session';
import { MAX_IMPORT_CHARS } from '../storage/validate';
import { parseGame, serializeGame, type DialogOrientation, type InputMode, type Prefs } from '../storage/persist';
import { viewportReport } from '../viewport';
import { Dialog } from './Dialog';

/** 表示の設定と、対局データの書き出し・読み込み */
export function SettingsDialog({
  deg,
  prefs,
  events,
  onChangePrefs,
  onImport,
  onNewGame,
  onOpenParticipants,
  onEndSession,
  onClose,
}: {
  deg: number;
  prefs: Prefs;
  events: GameEvent[];
  onChangePrefs: (p: Prefs) => void;
  onImport: (events: GameEvent[]) => void;
  onNewGame: () => void;
  onOpenParticipants: () => void;
  onEndSession: () => void;
  onClose: () => void;
}) {
  const [importText, setImportText] = useState('');
  const [message, setMessage] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const [report, setReport] = useState('');
  const exportText = serializeGame(events);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setMessage('書き出したデータをコピーしました');
    } catch {
      setMessage('コピーできませんでした。下の欄を長押しして選択してください');
    }
  };

  /** 読み込んだ対局（置き換えの確認中） */
  const [pending, setPending] = useState<GameEvent[] | null>(null);

  const doImport = () => {
    const text = importText.trim();
    if (text.length > MAX_IMPORT_CHARS) {
      setMessage('データが大きすぎます。書き出したデータをそのまま貼り付けてください');
      return;
    }
    const g = parseGame(text);
    if (!g) {
      setMessage('読み込めませんでした。書き出したデータをそのまま貼り付けてください');
      return;
    }
    setMessage('');
    setPending(g.events);
  };

  /** 確認の文言に使う「東2局・あきら／みずき…」 */
  const describe = (s: GameState | null) => {
    if (!s) return '';
    const names = s.seats.map((seat) => seatName(s, seat)).join('／');
    return `${s.ended ? '終局' : roundLabel(s.roundIndex, s.seats.length)}・${names}`;
  };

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
            <span className="warning">開始画面に移ります。新しい対局を開始するまでは、「対局に戻る」で今の対局に戻れます。</span>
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
      <section className="settings-section">
        <h3>対局データの書き出し・読み込み</h3>
        <p className="hint">iPhone では、しばらく使わないと保存データが消えることがあります。長い対局の途中などで書き出しておくと、後から読み込んで再開できます。</p>
        <button type="button" className="btn" onClick={copy}>
          書き出してコピー
        </button>
        <textarea readOnly value={exportText} rows={3} onFocus={(e) => e.currentTarget.select()} />
        <textarea
          placeholder="書き出したデータをここに貼り付け"
          value={importText}
          rows={3}
          onChange={(e) => setImportText(e.target.value)}
        />
        {pending ? (
          <div className="import-confirm">
            <p className="warning">
              今の対局（{describe(replay(events))}）を、読み込んだ対局（{describe(replay(pending))}）に置き換えます。今の対局は端末の別の場所に控えを残します。
            </p>
            <div className="row">
              <button type="button" className="btn" onClick={() => setPending(null)}>
                やめる
              </button>
              <button type="button" className="btn primary" onClick={() => onImport(pending)}>
                置き換える
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn" disabled={!importText.trim()} onClick={doImport}>
            読み込んで再開
          </button>
        )}
        {message && <p className="hint">{message}</p>}
      </section>
      <details className="viewport-info" onToggle={(e) => e.currentTarget.open && setReport(viewportReport())}>
        <summary>画面の寸法</summary>
        <pre>{report}</pre>
      </details>
    </Dialog>
  );
}
