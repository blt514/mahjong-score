import { APP_VERSION } from '../appVersion';
import { useEffect, useRef, useState } from 'react';
import type { Seat } from '../domain/events';
import { formatSigned } from '../domain/game';
import {
  activeSeats,
  randomDealer,
  REST_RULE_LABEL,
  sameName,
  shuffleSeats,
  turnTable,
  type Names,
  type RestRule,
} from '../domain/rotation';
import {
  DEFAULT_FOUR_SANMA_RULES,
  defaultRules,
  hasEmptySeat,
  HONBA_OPTIONS,
  honbaOptionsFor,
  northPays,
  oka,
  tableSize,
  umaPresetsFor,
  validateRules,
  type Rules,
} from '../domain/rules';

/** 開始画面の人数の選び方：4人打ち・三麻（3人と空席）・4人三麻（4人で、毎局北家が休む三麻） */
type Mode = 4 | 3 | 'four';
const modeOf = (r: Pick<Rules, 'players' | 'fourPlayerSanma'>): Mode => (r.fourPlayerSanma ? 'four' : r.players);
const MODE_LABEL: Record<Mode, string> = { 4: '4人打ち', 3: '三麻（3人）', four: '4人三麻' };
const MODE_SHORT: Record<Mode, string> = { 4: '4人', 3: '三麻', four: '4人三麻' };
import type { LastSetup } from '../storage/persist';
import { NewParticipantDialog } from './ParticipantsDialog';

const POS_LABEL = ['下', '右', '上', '左'];
const POS = ['bottom', 'right', 'top', 'left'] as const;
const WIND = ['東', '南', '西', '北'];
const CUSTOM = 'custom';
const NEW = '__new__';

/** 対局を始める前の設定 */
export function SetupScreen({
  initial,
  lastSetup,
  showLastButton,
  band,
  notice,
  participants,
  onAddParticipant,
  onOpenParticipants,
  onStart,
  backLabel,
  onBack,
  onOpenHistory,
  landscape,
}: {
  /** 画面を開いたときの値 */
  initial: LastSetup | null;
  /** 「前回と同じで開始」に使う前回の設定 */
  lastSetup: LastSetup | null;
  showLastButton: boolean;
  /** 「次は〇〇さんが休み…」の帯 */
  band?: string;
  notice?: string;
  participants: string[];
  onAddParticipant: (name: string) => void;
  onOpenParticipants: () => void;
  onStart: (s: LastSetup) => void;
  backLabel?: string;
  onBack?: () => void;
  /** 過去の結果があるときだけ */
  onOpenHistory?: () => void;
  /** 対局画面を横長で使うか。下の席を操作する人として扱う */
  landscape: boolean;
}) {
  const [names, setNames] = useState<Names>(initial?.names ?? ['', '', '', '']);
  const [dealerSeat, setDealerSeat] = useState<Seat>(initial?.dealerSeat ?? 0);
  const [emptySeat, setEmptySeat] = useState<Seat>(initial?.emptySeat ?? 2);
  const [rules, setRules] = useState<Rules>(initial?.rules ?? defaultRules(4));
  const [restRule, setRestRule] = useState<RestRule>(initial?.restRule ?? 'kitacha');
  const presets = umaPresetsFor(rules);
  const matchedPreset = presets.findIndex((p) => p.uma.every((u, i) => u === rules.uma[i]));
  const [umaMode, setUmaMode] = useState<string>(matchedPreset >= 0 ? String(matchedPreset) : CUSTOM);
  const [addingFor, setAddingFor] = useState<Seat | null>(null);
  const [randomCount, setRandomCount] = useState(0);
  const [lastRandom, setLastRandom] = useState<'seats' | 'dealer'>('seats');
  const [flashSeats, setFlashSeats] = useState<Seat[]>([]);
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const mode = modeOf(rules);
  /** 空席がある（4人三麻でない三麻） */
  const sanma = hasEmptySeat(rules);
  /** 三麻の点数で払う（三麻と4人三麻） */
  const sanmaScore = rules.players === 3;
  /** 4人三麻で、休みの人もツモで払う */
  const northPay = northPays(rules);
  const noHundred = sanmaScore && rules.noHundred;
  const seats = activeSeats(rules.players, sanma ? emptySeat : undefined);
  const errors = validateRules(rules);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules({ ...rules, [k]: v });
  const num = (v: string) => (v === '' ? NaN : Number(v));
  const honbaOptions = honbaOptionsFor(rules);
  const honbaIndex = honbaOptions.findIndex((o) => o.ron === rules.honbaRon && o.tsumoEach === rules.honbaTsumoEach);
  const showRest = participants.length > tableSize(rules);
  const noRotation = restRule !== 'manual' && (participants.length <= tableSize(rules) || seats.some((s) => !names[s].trim()));

  /** 起家を東として、参加する席の自風 */
  const windOf = (seat: Seat) => {
    const i = seats.indexOf(seat);
    const d = seats.indexOf(dealerSeat);
    return i < 0 || d < 0 ? '' : WIND[(i - d + seats.length) % seats.length];
  };

  const flash = (list: Seat[]) => {
    setFlashSeats(list);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlashSeats([]), 1200);
  };

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    const next = defaultRules(m === 4 ? 4 : 3, m === 'four');
    setRules({ ...next, length: rules.length, kiriageMangan: rules.kiriageMangan, tobi: rules.tobi, extension: rules.extension });
    const idx = umaPresetsFor(next).findIndex((p) => p.uma.every((u, i) => u === next.uma[i]));
    setUmaMode(String(idx));
    if (m === 3 && dealerSeat === emptySeat) setDealerSeat(((emptySeat + 1) % 4) as Seat);
  };

  /**
   * 4人三麻の休みの人の払い。払うときは4人打ちと同じ払い方・本場になり、100点棒なしは使えない。
   * 払わないに戻したときは、4人三麻の初めの値（100点棒なし・ツモは折半・本場1000点）に戻す
   */
  const setNorthPays = (pays: boolean) => {
    if (pays) {
      const honba = HONBA_OPTIONS[4][0];
      setRules({ ...rules, northPaysTsumo: true, noHundred: false, sanmaTsumo: 'loss', honbaRon: honba.ron, honbaTsumoEach: honba.tsumoEach });
    } else {
      const d = DEFAULT_FOUR_SANMA_RULES;
      setRules({ ...rules, northPaysTsumo: false, noHundred: d.noHundred, sanmaTsumo: d.sanmaTsumo, honbaRon: d.honbaRon, honbaTsumoEach: d.honbaTsumoEach });
    }
  };

  const chooseEmpty = (seat: Seat) => {
    setEmptySeat(seat);
    if (dealerSeat === seat) setDealerSeat(((seat + 1) % 4) as Seat);
  };

  /** 席に人を入れる。ほかの席にいる人なら、2つの席を入れ替える */
  const assign = (seat: Seat, name: string) => {
    const next = [...names] as Names;
    const other = seats.find((s) => s !== seat && name.trim() && sameName(next[s], name));
    if (other !== undefined) {
      next[other] = next[seat];
      flash([seat, other]);
    }
    next[seat] = name;
    setNames(next);
  };

  const shuffle = () => {
    // 横長で使うときは、下の席（このスマホを操作する人）は動かさず、ほかの人だけを入れ替える
    const next = shuffleSeats(names, landscape ? seats.filter((s) => s !== 0) : seats);
    setLastRandom('seats');
    flash(seats.filter((s) => next[s] !== names[s]));
    setNames(next);
    setRandomCount((c) => c + 1);
  };

  /** 並び順と起家の人を変えずに、卓ごと回して、この人を下の席にする */
  const bringToBottom = (seat: Seat) => {
    const next = turnTable({ names, dealerSeat, emptySeat }, seat);
    setNames(next.names);
    setDealerSeat(next.dealerSeat);
    setEmptySeat(next.emptySeat);
    flash([0]);
  };

  const pickDealer = () => {
    const d = randomDealer(seats);
    setDealerSeat(d);
    setLastRandom('dealer');
    flash([d]);
    setRandomCount((c) => c + 1);
  };

  const start = () =>
    onStart({ names, dealerSeat, rules, emptySeat: sanma ? emptySeat : undefined, restRule, waiting: initial?.waiting });

  const umaLabel = matchedPreset >= 0 ? presets[matchedPreset].label : rules.uma.map(formatSigned).join('/');
  const summary = [
    MODE_SHORT[mode],
    rules.length === 'tonpu' ? '東風' : '半荘',
    `${rules.startingPoints}点持ち${rules.returnPoints}返し`,
    `ウマ${umaLabel}`,
    ...(noHundred ? ['100点棒なし'] : []),
    ...(northPay ? ['休みの人もツモで払う'] : []),
    ...(showRest ? [REST_RULE_LABEL[restRule]] : []),
  ].join('・');

  const lastSummary = (s: LastSetup) => {
    const shown = s.names
      .map((n, i) => (hasEmptySeat(s.rules) && i === s.emptySeat ? null : n.trim() || POS_LABEL[i]))
      .filter((n) => n !== null);
    return `${MODE_SHORT[modeOf(s.rules)]}／${shown.join('・')}／${s.rules.length === 'tonpu' ? '東風' : '半荘'}`;
  };

  const randomResult = seats
    .slice()
    .sort((a, b) => WIND.indexOf(windOf(a)) - WIND.indexOf(windOf(b)))
    .map((s) => `${windOf(s)} ${names[s].trim() || `${POS_LABEL[s]}の席`}`)
    .join('／');

  return (
    <div className="setup">
      {onBack && (
        <button type="button" className="btn small back-button" onClick={onBack}>
          ← {backLabel}
        </button>
      )}
      <div className="setup-header">
        <h1>
          点数計算モンパくん<span className="app-version">{APP_VERSION}</span>
        </h1>
        {onOpenHistory && (
          <button type="button" className="btn small" onClick={onOpenHistory}>
            過去の結果
          </button>
        )}
        <button type="button" className="btn small" onClick={onOpenParticipants}>
          参加者一覧（{participants.length}人）
        </button>
      </div>
      {notice && <p className="warning">{notice}</p>}
      {band && <p className="rest-band">{band}</p>}

      {showLastButton && lastSetup && (
        <button type="button" className="btn wide" onClick={() => onStart(lastSetup)}>
          前回と同じで開始
          <small>{lastSummary(lastSetup)}</small>
        </button>
      )}

      <section className="setup-section">
        <div className="mode-toggle three" role="group" aria-label="人数">
          {([4, 3, 'four'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`btn ${mode === m ? 'primary' : ''}`}
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
            >
              {mode === m && '✓ '}
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        {mode === 'four' && <p className="hint">4人で打ち、毎局、親の上家（北家）が休んで3人で打ちます。親は4人を順に回ります。</p>}
      </section>

      <section className="setup-section">
        <h2>席と起家</h2>
        <p className="hint">
          {landscape
            ? '下の席が、このスマホを操作する人です。ほかの人は、その人から見た位置に選びます。'
            : 'スマホを卓の真ん中に置いたときの各席に、座る人を選びます。'}
        </p>
        <div className="setup-table">
          {POS.map((pos, i) => {
            const seat = i as Seat;
            const isEmpty = sanma && emptySeat === seat;
            const current = names[i];
            const known = participants.some((p) => sameName(p, current));
            return (
              <div
                key={pos}
                className={`setup-seat ${pos} ${dealerSeat === seat ? 'dealer' : ''} ${isEmpty ? 'empty' : ''} ${
                  flashSeats.includes(seat) ? 'flash' : ''
                }`}
              >
                <div className="setup-seat-head">
                  <span className="setup-pos">
                    {POS_LABEL[i]}の席
                    {isEmpty ? '（空席）' : mode === 'four' && windOf(seat) === '北' ? '・休み' : windOf(seat) && `・${windOf(seat)}`}
                    {flashSeats.includes(seat) && <span className="flash-mark"> ↻</span>}
                  </span>
                  {!isEmpty && (
                    <button
                      type="button"
                      className={`btn tiny ${dealerSeat === seat ? 'primary' : ''}`}
                      aria-pressed={dealerSeat === seat}
                      onClick={() => setDealerSeat(seat)}
                    >
                      {dealerSeat === seat ? '✓起家' : '起家'}
                    </button>
                  )}
                  {sanma && (
                    <button
                      type="button"
                      className={`btn tiny ${isEmpty ? 'primary' : ''}`}
                      aria-pressed={isEmpty}
                      onClick={() => chooseEmpty(seat)}
                    >
                      {isEmpty ? '✓空席' : '空席'}
                    </button>
                  )}
                </div>
                {!isEmpty && (
                  <select
                    aria-label={`${POS_LABEL[i]}の席の人`}
                    value={current}
                    onChange={(e) => {
                      if (e.target.value === NEW) setAddingFor(seat);
                      else assign(seat, e.target.value);
                    }}
                  >
                    <option value="">（名前なし）</option>
                    {current.trim() && !known && <option value={current}>{current}</option>}
                    {participants.map((p) => {
                      const at = seats.find((s) => s !== seat && sameName(names[s], p));
                      return (
                        <option key={p} value={p}>
                          {p}
                          {at !== undefined ? `（${POS_LABEL[at]}の席）` : ''}
                        </option>
                      );
                    })}
                    <option value={NEW}>＋ 新しい参加者</option>
                  </select>
                )}
                {landscape && !isEmpty && seat !== 0 && current.trim() && (
                  <button type="button" className="btn tiny to-bottom" onClick={() => bringToBottom(seat)}>
                    この人を下に
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="random-buttons">
          <button type="button" className="btn" onClick={shuffle}>
            席をランダムに
          </button>
          <button type="button" className="btn" onClick={pickDealer}>
            起家をランダムに
          </button>
        </div>
        {randomCount > 0 && (
          <div className="random-result" role="status">
            <span className="random-count">ランダム{randomCount}回目</span>
            <strong>{randomResult}</strong>
            {lastRandom === 'seats' && (
              <span className="hint">
                {`起家の席は変わりません（${POS_LABEL[dealerSeat]}の席${names[dealerSeat].trim() && `・${names[dealerSeat].trim()}さん`}）。「起家をランダムに」でも決められます`}
              </span>
            )}
            <span className="hint">この席に移ってください</span>
          </div>
        )}
      </section>

      <details className="setup-section rules-details" open={!lastSetup}>
        <summary>
          <span className="summary-title">ルール</span>
          <span className="summary-text">{summary}</span>
        </summary>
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
            <p className="hint">オカ：トップに {formatSigned(oka(rules))}</p>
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
            <p className="hint">{rules.uma.map((u, i) => `${i + 1}位 ${formatSigned(u)}`).join('／')}</p>
          )}
          {showRest && (
            <label>
              <span>
                休む人の決め方
                {noRotation && <small className="no-rotation">入れ替えなし</small>}
              </span>
              <select value={restRule} onChange={(e) => setRestRule(e.target.value as RestRule)}>
                {(Object.keys(REST_RULE_LABEL) as RestRule[]).map((r) => (
                  <option key={r} value={r}>
                    {REST_RULE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {showRest && (
            <p className="hint">
              {restRule === 'kitacha' && '東1局で北家だった人（三麻は西家）が、次の半荘を休みます。'}
              {restRule === 'last' && '最下位の人が、次の半荘を休みます。'}
              {restRule === 'manual' && '次の半荘で打つ人を、開始画面で選び直します。'}
              {noRotation && '（参加者が打つ人数以下、または名前なしの席があるときは入れ替えません）'}
            </p>
          )}
          {rules.fourPlayerSanma && (
            <label>
              <span>休みの払い</span>
              <select value={northPay ? 'pay' : 'none'} onChange={(e) => setNorthPays(e.target.value === 'pay')}>
                <option value="none">払わない（点数は動かない）</option>
                <option value="pay">ツモのときは子として払う</option>
              </select>
            </label>
          )}
          {rules.fourPlayerSanma && (
            <p className="hint">
              {northPay
                ? 'ツモは4人打ちと同じ払い方（本場も）で、休みの人も子として払います。0点を下回れば飛びになります。'
                : '休みの人の点数は動きません。'}
            </p>
          )}
          {sanmaScore && !northPay && (
            <label className="check">
              <input
                type="checkbox"
                checked={rules.noHundred}
                onChange={(e) =>
                  setRules(
                    e.target.checked
                      ? { ...rules, noHundred: true, sanmaTsumo: 'split', honbaRon: 1000, honbaTsumoEach: 1000 }
                      : { ...rules, noHundred: false },
                  )
                }
              />
              <span>
                100点棒なし（翻だけで計算）
                <small className="check-note">支払いは1000点単位の点数表。ツモは北家分を折半、本場は1000点</small>
              </span>
            </label>
          )}
          {!noHundred && (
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
          )}
          {sanmaScore && !noHundred && !northPay && (
            <label>
              <span>ツモの支払い</span>
              <select value={rules.sanmaTsumo} onChange={(e) => set('sanmaTsumo', e.target.value as Rules['sanmaTsumo'])}>
                <option value="loss">ツモ損あり</option>
                <option value="split">ツモ損なし（北家分を折半）</option>
              </select>
            </label>
          )}
          {!noHundred && (
            <label className="check">
              <input type="checkbox" checked={rules.kiriageMangan} onChange={(e) => set('kiriageMangan', e.target.checked)} />
              <span>切り上げ満貫（4翻30符・3翻60符を満貫に）</span>
            </label>
          )}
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
        {sanmaScore && <p className="hint">三麻のノーテン罰符は合計2000点です（4人三麻は打つ3人で）。北抜きドラは和了のときの翻数に含めて入力してください。</p>}
      </details>

      <div className="setup-footer">
        {errors.map((e) => (
          <p key={e} className="warning">
            {e}（ルール欄）
          </p>
        ))}
        <button type="button" className="btn primary wide" disabled={errors.length > 0} onClick={start}>
          この設定で開始
          {landscape && <small>始めると横向きになります</small>}
        </button>
      </div>

      {addingFor !== null && (
        <NewParticipantDialog
          seatLabel={`${POS_LABEL[addingFor]}の席`}
          participants={participants}
          onAdd={(name) => {
            onAddParticipant(name);
            assign(addingFor, name);
            setAddingFor(null);
          }}
          onClose={() => setAddingFor(null)}
        />
      )}
    </div>
  );
}

