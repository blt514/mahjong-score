import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, DEFAULT_SANMA_RULES, normalizeRules, oka, UMA_PRESETS, validateRules } from './rules';

describe('ルールの読み直し', () => {
  it('古い版の honbaValue を、ロン＝その値・ツモ＝3等分に直す', () => {
    const r = normalizeRules({ startingPoints: 25000, length: 'tonpu', honbaValue: 1500, kiriageMangan: true });
    expect(r.honbaRon).toBe(1500);
    expect(r.honbaTsumoEach).toBe(500);
    expect(r.players).toBe(4);
    expect(r.length).toBe('tonpu');
    expect(r.kiriageMangan).toBe(true);
    expect(r.uma).toEqual(DEFAULT_RULES.uma);
    expect(validateRules(r)).toEqual([]);
  });

  it('三麻はウマの人数が合わなければ初期値に戻す', () => {
    const r = normalizeRules({ players: 3, uma: [20, 10, -10, -20] });
    expect(r.uma).toEqual(DEFAULT_SANMA_RULES.uma);
    expect(r.startingPoints).toBe(35000);
  });

  it('ウマの合計が0でなければエラー', () => {
    expect(validateRules({ ...DEFAULT_RULES, uma: [20, 10, -10, -10] })).toContain('ウマの合計が0になるようにしてください');
  });

  it('オカは（返し点−持ち点）×人数', () => {
    expect(oka(DEFAULT_RULES)).toBe(20);
    expect(oka(DEFAULT_SANMA_RULES)).toBe(15);
  });
});

describe('三麻の初期値と100点棒なし', () => {
  it('三麻の初期値は100点棒なし・ツモ損なし・本場1000点、ウマ±30も選べる', () => {
    expect(DEFAULT_SANMA_RULES.noHundred).toBe(true);
    expect(DEFAULT_SANMA_RULES.noHundredTable).toBe(2);
    expect(DEFAULT_SANMA_RULES.sanmaTsumo).toBe('split');
    expect(DEFAULT_SANMA_RULES.honbaRon).toBe(1000);
    expect(DEFAULT_SANMA_RULES.honbaTsumoEach).toBe(1000);
    expect(UMA_PRESETS[3].some((p) => p.uma.join() === '30,0,-30')).toBe(true);
  });

  it('項目のない古い三麻の記録は、100点棒あり・ツモ損ありとして読む', () => {
    const { noHundred: _n, sanmaTsumo: _s, ...old } = DEFAULT_SANMA_RULES;
    const r = normalizeRules(old);
    expect(r.noHundred).toBe(false);
    expect(r.sanmaTsumo).toBe('loss');
  });

  it('100点棒なしは本場1000点・ツモ折半に直す。4人打ちでは使わない', () => {
    const r = normalizeRules({ ...DEFAULT_SANMA_RULES, noHundred: true, honbaRon: 300, honbaTsumoEach: 100, sanmaTsumo: 'loss' });
    expect([r.honbaRon, r.honbaTsumoEach, r.sanmaTsumo]).toEqual([1000, 1000, 'split']);
    expect(normalizeRules({ ...DEFAULT_RULES, noHundred: true }).noHundred).toBe(false);
  });
});

describe('100点棒なしの点数表の版', () => {
  it('版の書いていない今までの記録は版1、版2はそのまま', () => {
    const { noHundredTable: _t, ...old } = DEFAULT_SANMA_RULES;
    expect(normalizeRules(old).noHundredTable).toBe(1);
    expect(normalizeRules(DEFAULT_SANMA_RULES).noHundredTable).toBe(2);
    expect(normalizeRules({ ...DEFAULT_SANMA_RULES, noHundredTable: 7 }).noHundredTable).toBe(1);
  });
});
