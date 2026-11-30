import { useState } from 'react';
import type { Seat } from '../domain/events';
import { DEFAULT_RULES, validateRules, type Rules } from '../domain/rules';
import type { LastSetup } from '../storage/persist';

const POS_LABEL = ['下', '右', '上', '左'];
const POS = ['bottom', 'right', 'top', 'left'] as const;

/** 対局を始める前の設定 */
export function SetupScreen({
  lastSetup,
  notice,
  onStart,
}: {
  lastSetup: LastSetup | null;
  notice?: string;
  onStart: (s: LastSetup) => void;
}) {
  const [names, setNames] = useState<LastSetup['names']>(lastSetup?.names ?? ['', '', '', '']);
  const [dealerSeat, setDealerSeat] = useState<Seat>(lastSetup?.dealerSeat ?? 0);
  const [rules, setRules] = useState<Rules>(lastSetup?.rules ?? DEFAULT_RULES);
  const errors = validateRules(rules);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules({ ...rules, [k]: v });
  const num = (v: string) => (v === '' ? NaN : Number(v));

  return (
    <div className="setup">
      <h1>麻雀 点数管理</h1>
      {notice && <p className="warning">{notice}</p>}

      {lastSetup && (
        <button type="button" className="btn primary wide" onClick={() => onStart(lastSetup)}>
          前回と同じで開始
          <small>
            {lastSetup.names.some((n) => n.trim()) ? lastSetup.names.map((n, i) => n.trim() || POS_LABEL[i]).join('・') : '名前なし'}
            ／{lastSetup.rules.length === 'tonpu' ? '東風' : '半荘'}／{lastSetup.rules.startingPoints}点持ち
          </small>
        </button>
      )}

      <section className="setup-section">
        <h2>席と起家</h2>
        <p className="hint">スマホを卓の真ん中に置いたときの各席です。起家（最初の親）の席の「起家」を押してください。名前は空欄でもかまいません。</p>
        <div className="setup-table">
          {POS.map((pos, i) => {
            const seat = i as Seat;
            return (
              <div key={pos} className={`setup-seat ${pos} ${dealerSeat === seat ? 'dealer' : ''}`}>
                <span className="setup-pos">{POS_LABEL[i]}の席</span>
                <input
                  type="text"
                  placeholder="名前（任意）"
                  maxLength={8}
                  value={names[i]}
                  onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)) as LastSetup['names'])}
                />
                <button
                  type="button"
                  className={`btn small ${dealerSeat === seat ? 'primary' : ''}`}
                  aria-pressed={dealerSeat === seat}
                  onClick={() => setDealerSeat(seat)}
                >
                  {dealerSeat === seat ? '✓ 起家' : '起家'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="setup-section">
        <h2>ルール</h2>
        <div className="rule-grid">
          <label>
            <span>対局の長さ</span>
            <select value={rules.length} onChange={(e) => set('length', e.target.value as Rules['length'])}>
              <option value="hanchan">半荘戦</option>
              <option value="tonpu">東風戦</option>
            </select>
          </label>
          <label>
            <span>持ち点</span>
            <input
              type="number"
              inputMode="numeric"
              step={1000}
              value={Number.isNaN(rules.startingPoints) ? '' : rules.startingPoints}
              onChange={(e) => set('startingPoints', num(e.target.value))}
            />
          </label>
          <label>
            <span>本場の点数</span>
            <select value={rules.honbaValue} onChange={(e) => set('honbaValue', Number(e.target.value))}>
              <option value={300}>300点（ツモは各100点）</option>
              <option value={600}>600点（ツモは各200点）</option>
              <option value={1500}>1500点（ツモは各500点）</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={rules.kiriageMangan} onChange={(e) => set('kiriageMangan', e.target.checked)} />
            <span>切り上げ満貫（4翻30符・3翻60符を満貫に）</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={rules.tobi} onChange={(e) => set('tobi', e.target.checked)} />
            <span>飛びあり（0点未満で終局）</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={rules.extension} onChange={(e) => set('extension', e.target.checked)} />
            <span>延長戦あり（{rules.length === 'tonpu' ? '南入' : '西入'}）</span>
          </label>
          {rules.extension && (
            <label>
              <span>延長戦の基準点</span>
              <input
                type="number"
                inputMode="numeric"
                step={1000}
                value={Number.isNaN(rules.extensionTarget) ? '' : rules.extensionTarget}
                onChange={(e) => set('extensionTarget', num(e.target.value))}
              />
            </label>
          )}
        </div>
        {rules.extension && (
          <p className="hint">
            最終局が終わった時点で全員が{rules.extensionTarget}点未満なら延長し、誰かが届いた局の終わりで終了します。
          </p>
        )}
        {errors.map((e) => (
          <p key={e} className="warning">
            {e}
          </p>
        ))}
      </section>

      <button
        type="button"
        className="btn primary wide"
        disabled={errors.length > 0}
        onClick={() => onStart({ names, dealerSeat, rules })}
      >
        この設定で開始
      </button>
    </div>
  );
}
