import { useState } from 'react';
import type { Seat } from '../domain/events';
import { formatPoints } from '../domain/game';
import {
  defaultRules,
  HONBA_OPTIONS,
  oka,
  UMA_PRESETS,
  validateRules,
  type PlayerCount,
  type Rules,
} from '../domain/rules';
import type { LastSetup } from '../storage/persist';

const POS_LABEL = ['下', '右', '上', '左'];
const POS = ['bottom', 'right', 'top', 'left'] as const;
const CUSTOM = 'custom';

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
  const [emptySeat, setEmptySeat] = useState<Seat>(lastSetup?.emptySeat ?? 2);
  const [rules, setRules] = useState<Rules>(lastSetup?.rules ?? defaultRules(4));
  const presets = UMA_PRESETS[rules.players];
  const matchedPreset = presets.findIndex((p) => p.uma.every((u, i) => u === rules.uma[i]));
  const [umaMode, setUmaMode] = useState<string>(matchedPreset >= 0 ? String(matchedPreset) : CUSTOM);

  const sanma = rules.players === 3;
  const errors = validateRules(rules);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules({ ...rules, [k]: v });
  const num = (v: string) => (v === '' ? NaN : Number(v));
  const honbaOptions = HONBA_OPTIONS[rules.players];
  const honbaIndex = honbaOptions.findIndex((o) => o.ron === rules.honbaRon && o.tsumoEach === rules.honbaTsumoEach);

  const switchPlayers = (players: PlayerCount) => {
    if (players === rules.players) return;
    const next = defaultRules(players);
    setRules({ ...next, length: rules.length, kiriageMangan: rules.kiriageMangan, tobi: rules.tobi, extension: rules.extension });
    const idx = UMA_PRESETS[players].findIndex((p) => p.uma.every((u, i) => u === next.uma[i]));
    setUmaMode(String(idx));
    if (players === 3 && dealerSeat === emptySeat) setDealerSeat(((emptySeat + 1) % 4) as Seat);
  };

  const chooseEmpty = (seat: Seat) => {
    setEmptySeat(seat);
    if (dealerSeat === seat) setDealerSeat(((seat + 1) % 4) as Seat);
  };

  const start = () => onStart({ names, dealerSeat, rules, emptySeat: sanma ? emptySeat : undefined });

  const lastSummary = (s: LastSetup) => {
    const shown = s.names
      .map((n, i) => (s.rules.players === 3 && i === s.emptySeat ? null : n.trim() || POS_LABEL[i]))
      .filter((n) => n !== null);
    return `${s.rules.players === 3 ? '三麻' : '4人'}／${shown.join('・')}／${s.rules.length === 'tonpu' ? '東風' : '半荘'}／${s.rules.startingPoints}点持ち`;
  };

  return (
    <div className="setup">
      <h1>麻雀 点数管理</h1>
      {notice && <p className="warning">{notice}</p>}

      {lastSetup && (
        <button type="button" className="btn primary wide" onClick={() => onStart(lastSetup)}>
          前回と同じで開始
          <small>{lastSummary(lastSetup)}</small>
        </button>
      )}

      <section className="setup-section">
        <h2>人数</h2>
        <div className="mode-toggle">
          {([4, 3] as PlayerCount[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`btn ${rules.players === p ? 'primary' : ''}`}
              aria-pressed={rules.players === p}
              onClick={() => switchPlayers(p)}
            >
              {p === 4 ? '4人打ち' : '三麻（3人）'}
            </button>
          ))}
        </div>
      </section>

      <section className="setup-section">
        <h2>席と起家</h2>
        <p className="hint">
          スマホを卓の真ん中に置いたときの各席です。起家（最初の親）の席の「起家」を押してください。
          {sanma && '三麻では、人が座らない席の「空席」を押してください。'}
          名前は空欄でもかまいません。
        </p>
        <div className="setup-table">
          {POS.map((pos, i) => {
            const seat = i as Seat;
            const isEmpty = sanma && emptySeat === seat;
            return (
              <div key={pos} className={`setup-seat ${pos} ${dealerSeat === seat ? 'dealer' : ''} ${isEmpty ? 'empty' : ''}`}>
                <span className="setup-pos">
                  {POS_LABEL[i]}の席{isEmpty && '（空席）'}
                </span>
                {!isEmpty && (
                  <input
                    type="text"
                    placeholder="名前（任意）"
                    maxLength={8}
                    value={names[i]}
                    onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)) as LastSetup['names'])}
                  />
                )}
                <div className="setup-seat-buttons">
                  {!isEmpty && (
                    <button
                      type="button"
                      className={`btn small ${dealerSeat === seat ? 'primary' : ''}`}
                      aria-pressed={dealerSeat === seat}
                      onClick={() => setDealerSeat(seat)}
                    >
                      {dealerSeat === seat ? '✓ 起家' : '起家'}
                    </button>
                  )}
                  {sanma && (
                    <button
                      type="button"
                      className={`btn small ${isEmpty ? 'primary' : ''}`}
                      aria-pressed={isEmpty}
                      onClick={() => chooseEmpty(seat)}
                    >
                      {isEmpty ? '✓ 空席' : '空席'}
                    </button>
                  )}
                </div>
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
            <span>返し点</span>
            <input
              type="number"
              inputMode="numeric"
              step={1000}
              value={Number.isNaN(rules.returnPoints) ? '' : rules.returnPoints}
              onChange={(e) => set('returnPoints', num(e.target.value))}
            />
          </label>
          {!Number.isNaN(rules.returnPoints) && !Number.isNaN(rules.startingPoints) && (
            <p className="hint">オカ：トップに {formatPoints(oka(rules))}</p>
          )}
          <label>
            <span>ウマ</span>
            <select
              value={umaMode}
              onChange={(e) => {
                setUmaMode(e.target.value);
                if (e.target.value !== CUSTOM) set('uma', [...presets[Number(e.target.value)].uma]);
              }}
            >
              {presets.map((p, i) => (
                <option key={p.label} value={String(i)}>
                  {p.label}
                </option>
              ))}
              <option value={CUSTOM}>自由入力</option>
            </select>
          </label>
          {umaMode === CUSTOM ? (
            <div className="uma-inputs">
              {rules.uma.map((u, i) => (
                <label key={i}>
                  {i + 1}位
                  <input
                    type="number"
                    inputMode="numeric"
                    value={Number.isNaN(u) ? '' : u}
                    onChange={(e) => set('uma', rules.uma.map((x, j) => (j === i ? num(e.target.value) : x)))}
                  />
                </label>
              ))}
            </div>
          ) : (
            <p className="hint">{rules.uma.map((u, i) => `${i + 1}位 ${formatPoints(u)}`).join('／')}</p>
          )}
          <label>
            <span>本場の点数</span>
            <select
              value={honbaIndex}
              onChange={(e) => {
                const o = honbaOptions[Number(e.target.value)];
                setRules({ ...rules, honbaRon: o.ron, honbaTsumoEach: o.tsumoEach });
              }}
            >
              {honbaIndex < 0 && <option value={-1}>そのほか</option>}
              {honbaOptions.map((o, i) => (
                <option key={o.label} value={i}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {sanma && (
            <label>
              <span>ツモの支払い</span>
              <select value={rules.sanmaTsumo} onChange={(e) => set('sanmaTsumo', e.target.value as Rules['sanmaTsumo'])}>
                <option value="loss">ツモ損あり</option>
                <option value="split">ツモ損なし（北家分を折半）</option>
              </select>
            </label>
          )}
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
        {sanma && <p className="hint">三麻のノーテン罰符は合計2000点です。北抜きドラは和了のときの翻数に含めて入力してください。</p>}
        {errors.map((e) => (
          <p key={e} className="warning">
            {e}
          </p>
        ))}
      </section>

      <button type="button" className="btn primary wide" disabled={errors.length > 0} onClick={start}>
        この設定で開始
      </button>
    </div>
  );
}
