import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, DEFAULT_SANMA_RULES, normalizeRules, oka, validateRules } from './rules';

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
