import { useState, type CSSProperties } from 'react';
import type { Rules } from '../domain/rules';
import {
  hanTabOptions,
  HAN_TABS,
  isNoHundred,
  limitOptions,
  limitTier,
  noHundredOptions,
  pointOptions,
  type HandValue,
  type ValueOption,
  type WinType,
} from '../domain/score';
import type { InputMode } from '../storage/persist';

type Tab = number | 'limit' | 'points';

/** 翻・符、または点数で和了の価値を選ぶ */
export function ValuePicker({
  winType,
  isDealer,
  rules,
  inputMode,
  onPick,
}: {
  winType: WinType;
  isDealer: boolean;
  rules: Rules;
  inputMode: InputMode;
  onPick: (v: HandValue) => void;
}) {
  // 三麻の100点棒なしは、入力方式の設定に関係なく、翻だけのボタンを1つの一覧で出す
  const simple = isNoHundred(rules);
  const tabs: Tab[] = simple
    ? ['limit']
    : inputMode === 'points'
      ? ['points']
      : inputMode === 'hanfu'
        ? [...HAN_TABS, 'limit']
        : [...HAN_TABS, 'limit', 'points'];
  const [tab, setTab] = useState<Tab>(tabs[0]);

  let options: ValueOption[];
  let mode: 'fu' | 'points' | 'limit';
  if (simple) {
    options = noHundredOptions(winType, isDealer, rules);
    mode = 'limit';
  } else if (tab === 'points') {
    options = pointOptions(winType, isDealer, rules);
    mode = 'points';
  } else if (tab === 'limit') {
    // 満貫は4翻のタブの最後にもあるが、5翻などで探す人のため、こちらの先頭にも置く
    options = limitOptions(winType, isDealer, rules);
    mode = 'limit';
  } else {
    options = hanTabOptions(tab, winType, isDealer, rules);
    mode = 'fu';
  }

  const tabLabel = (t: Tab) => (t === 'points' ? '点数' : t === 'limit' ? '満貫〜' : `${t}翻`);

  return (
    <div className="value-picker">
      {tabs.length > 1 && (
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={String(t)}
              type="button"
              role="tab"
              aria-selected={t === tab}
              className={`tab ${t === tab ? 'active' : ''}`}
              onClick={() => setTab(t)}
            >
              {tabLabel(t)}
            </button>
          ))}
        </div>
      )}
      {/* 三麻の100点棒なしは、1行に1つの縦長の一覧にする */}
      {/* 横向きで2列にするときは、左の列を上から下へ、続けて右の列を読む順にする（--rows＝1列の行数） */}
      <div
        className={simple ? 'value-list' : `value-grid ${mode}`}
        style={simple ? ({ '--rows': Math.ceil(options.length / 2) } as CSSProperties) : undefined}
      >
        {options.map((o) => {
          const main = mode === 'fu' && o.value.kind === 'hanfu' ? `${o.value.fu}符` : mode === 'points' && o.value.kind === 'hanfu' ? o.paymentText : o.label;
          const sub = mode === 'points' && o.value.kind === 'hanfu' ? o.label.split('・')[0] : o.paymentText;
          const tier = limitTier(o.value);
          return (
            <button
              key={`${o.label}-${o.paymentText}`}
              type="button"
              className={`value-btn ${tier ? `tier-${tier}` : ''}`}
              onClick={() => onPick(o.value)}
            >
              <span className="value-main">{main}</span>
              <span className="value-sub">{sub}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
