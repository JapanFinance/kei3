// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  calculatePensionPremium,
  calculatePensionBreakdown,
  calculatePensionBonusBreakdown,
  calculateNationalPensionFullExemptionThreshold,
  calculateFamilyNationalPension,
  getEffectiveFamilyNationalPensionAmount,
} from '../utils/pensionCalculator';
import { makeDependent, makeSpouse } from './fixtures/dependents';

const TEST_INCOME_YEAR = 2026;

describe('calculatePensionPremium', () => {
  it('calculates employees pension correctly for employment income below cap', () => {
    expect(calculatePensionPremium(true, 5_000_000 / 12, true, [], TEST_INCOME_YEAR)).toBe(450_180);
  });

  it('respects maximum cap for high employment income', () => {
    expect(calculatePensionPremium(true, 10_000_000 / 12, true, [], TEST_INCOME_YEAR)).toBe(
      713_700,
    ); // Capped at 59,475 * 12
  });

  it('applies phased Employees Pension SMR cap increases from October paychecks (翌月徴収)', () => {
    // 2027, monthly income [635k, 665k): stays in Grade 32 (650k SMR) all year
    expect(calculatePensionPremium(true, 650_000, true, [], 2027)).toBe(713_700);

    // 2027, monthly income >= 665k: Jan-Sep at Grade 32 (59,475) + Oct-Dec at Grade 33 (62,220)
    expect(calculatePensionPremium(true, 10_000_000 / 12, true, [], 2027)).toBe(
      59_475 * 9 + 62_220 * 3,
    );

    // 2028, monthly income >= 695k: Jan-Sep at Grade 33 (62,220) + Oct-Dec at Grade 34 (64,965)
    expect(calculatePensionPremium(true, 10_000_000 / 12, true, [], 2028)).toBe(
      62_220 * 9 + 64_965 * 3,
    );

    // 2029, monthly income >= 730k: Jan-Sep at Grade 34 (64,965) + Oct-Dec at Grade 35 (68,625)
    expect(calculatePensionPremium(true, 10_000_000 / 12, true, [], 2029)).toBe(
      64_965 * 9 + 68_625 * 3,
    );
  });

  it('calculates fixed national pension for non-employment income (2027)', () => {
    // 3 months FY2026 (17,920) + 9 months FY2027 (18,290) = 53,760 + 164,610 = 218,370
    expect(calculatePensionPremium(false, 5_000_000 / 12, true, [], 2027)).toBe(218_370);
    expect(calculatePensionPremium(false, 10_000_000 / 12, true, [], 2027)).toBe(218_370);
  });

  it('calculates fixed national pension for non-employment income (2026)', () => {
    // 3 months FY2025 (17,510) + 9 months FY2026 (17,920) = 52,530 + 161,280 = 213,810
    expect(calculatePensionPremium(false, 5_000_000 / 12, true, [], 2026)).toBe(213_810);
    expect(calculatePensionPremium(false, 10_000_000 / 12, true, [], 2026)).toBe(213_810); // Same fixed amount regardless of income
  });

  it('calculates fixed national pension for non-employment income (2025)', () => {
    // 3 months FY2024 (16,980) + 9 months FY2025 (17,510) = 50,940 + 157,590 = 208,530
    expect(calculatePensionPremium(false, 5_000_000 / 12, true, [], 2025)).toBe(208_530);
    expect(calculatePensionPremium(false, 10_000_000 / 12, true, [], 2025)).toBe(208_530);
  });

  it('handles zero income correctly', () => {
    expect(calculatePensionPremium(true, 0, true, [], TEST_INCOME_YEAR)).toBe(96_624);
    expect(calculatePensionPremium(false, 0, true, [], 2026)).toBe(213_810); // Fixed amount (2026)
    expect(calculatePensionPremium(false, 0, true, [], 2025)).toBe(208_530); // Fixed amount (2025)
  });

  it('handles negative income correctly', () => {
    expect(() => calculatePensionPremium(true, -1_000_000, true, [], TEST_INCOME_YEAR)).toThrow(
      'Monthly income must be a positive number',
    );
    expect(calculatePensionPremium(false, -1_000_000, true, [], 2026)).toBe(213_810); // Still pays fixed amount
  });
});

describe('calculatePensionBreakdown with bonuses', () => {
  // Rate: 18.3% -> half amount 9.15% (0.0915)

  it('calculates premium for a single bonus below cap', () => {
    // Bonus: 1,000,000 => Standard: 1,000,000
    // Premium: 1,000,000 * 0.0915 = 91,500
    const bonuses = [{ amount: 1_000_000, id: '1', type: 'bonus' as const, month: 6 }];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(91_500);
  });

  it('calculates premium for a single bonus above per-payment cap', () => {
    // Bonus: 2,000,000 => Capped at 1,500,000
    // Premium: 1,500,000 * 0.0915 = 137,250
    const bonuses = [{ amount: 2_000_000, id: '1', type: 'bonus' as const, month: 6 }];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(137_250);
  });

  it('calculates premium for multiple bonuses each below cap but summing above cap in same month', () => {
    // Bonus 1: 1,000,000 in June
    // Bonus 2: 1,000,000 in June
    // Total: 2,000,000 -> Capped at 1,500,000
    // Premium: 1,500,000 * 0.0915 = 137,250
    const bonuses = [
      { amount: 1_000_000, id: '1', type: 'bonus' as const, month: 6 },
      { amount: 1_000_000, id: '2', type: 'bonus' as const, month: 6 },
    ];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(137_250);
  });

  it('calculates premium for multiple bonuses in different months', () => {
    // Bonus 1: 1,000,000 in June -> Premium: 91,500
    // Bonus 2: 1,000,000 in Dec -> Premium: 91,500
    // Total: 183,000
    const bonuses = [
      { amount: 1_000_000, id: '1', type: 'bonus' as const, month: 6 },
      { amount: 1_000_000, id: '2', type: 'bonus' as const, month: 12 },
    ];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(183_000);
  });

  it('calculates premium for multiple bonuses with one above cap', () => {
    // Bonus 1: 2,000,000 => Capped 1.5M => 137,250
    // Bonus 2: 1,000,000 => 91,500
    // Total: 228,750
    const bonuses = [
      { amount: 2_000_000, id: '1', type: 'bonus' as const, month: 6 },
      { amount: 1_000_000, id: '2', type: 'bonus' as const, month: 12 },
    ];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(228_750);
  });

  it('applies rounding to standard bonus amount', () => {
    // Bonus: 100,999 => Standard: 100,000
    // Premium: 100,000 * 0.0915 = 9,150
    const bonuses = [{ amount: 100_999, id: '1', type: 'bonus' as const, month: 6 }];
    const result = calculatePensionBreakdown(true, 300_000, true, bonuses, TEST_INCOME_YEAR);

    expect(result.bonusPortion).toBe(9_150);
  });
});

describe('calculatePensionBonusBreakdown', () => {
  it('returns empty array for no bonuses', () => {
    expect(calculatePensionBonusBreakdown([])).toEqual([]);
  });

  it('correctly calculates breakdown for single bonus', () => {
    const bonuses = [{ amount: 1_000_000, id: '1', type: 'bonus' as const, month: 6 }];
    const breakdown = calculatePensionBonusBreakdown(bonuses, true);

    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]).toEqual({
      month: 6,
      totalBonusAmount: 1_000_000,
      standardBonusAmount: 1_000_000,
      premium: 91_500,
    });
  });

  it('correctly calculates breakdown for capped bonus', () => {
    const bonuses = [{ amount: 2_000_000, id: '1', type: 'bonus' as const, month: 6 }];
    const breakdown = calculatePensionBonusBreakdown(bonuses, true);

    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]).toEqual({
      month: 6,
      totalBonusAmount: 2_000_000,
      standardBonusAmount: 1_500_000,
      premium: 137_250,
    });
  });

  it('aggregates multiple bonuses in same month', () => {
    const bonuses = [
      { amount: 800_000, id: '1', type: 'bonus' as const, month: 6 },
      { amount: 300_000, id: '2', type: 'bonus' as const, month: 6 },
    ];
    const breakdown = calculatePensionBonusBreakdown(bonuses, true);

    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]).toEqual({
      month: 6,
      totalBonusAmount: 1_100_000,
      standardBonusAmount: 1_100_000,
      premium: 100_650, // 1,100,000 * 0.0915
    });
  });

  it('sorts breakdown by month', () => {
    const bonuses = [
      { amount: 500_000, id: '1', type: 'bonus' as const, month: 12 },
      { amount: 500_000, id: '2', type: 'bonus' as const, month: 6 },
    ];
    const breakdown = calculatePensionBonusBreakdown(bonuses, true);

    expect(breakdown).toHaveLength(2);
    expect(breakdown[0]!.month).toBe(6);
    expect(breakdown[1]!.month).toBe(12);
  });

  it('rounds standard bonus amount after summing bonuses for the same month', () => {
    // Reference: https://support.yayoi-kk.co.jp/faq_Subcontents.html?page_id=19494
    // Bonus 1: 200,500
    // Bonus 2: 100,600
    // Total raw: 301,100
    // Rounded Standard Bonus Amount: 301,000 (NOT 200,000 + 100,000 = 300,000)
    // Premium: 301,000 * 0.0915 = 27,541.5 -> 27,541 (halfTrunc)
    const bonuses = [
      { amount: 200_500, id: '1', type: 'bonus' as const, month: 6 },
      { amount: 100_600, id: '2', type: 'bonus' as const, month: 6 },
    ];
    const breakdown = calculatePensionBonusBreakdown(bonuses, true);

    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]!.totalBonusAmount).toBe(301_100);
    expect(breakdown[0]!.standardBonusAmount).toBe(301_000);
    expect(breakdown[0]!.premium).toBe(27_541);
  });
});

describe('National Pension full exemption (全額免除)', () => {
  it('computes the statutory income threshold from the dependent count', () => {
    // (扶養親族等の数 + 1) × 350,000 + 320,000
    // Source: 国民年金法施行令 第6条の7
    expect(calculateNationalPensionFullExemptionThreshold(0)).toBe(670_000);
    expect(calculateNationalPensionFullExemptionThreshold(1)).toBe(1_020_000);
    expect(calculateNationalPensionFullExemptionThreshold(2)).toBe(1_370_000);
  });
});

describe('family National Pension contributions', () => {
  it('returns statutory full-year amount for 20-59 members when paid without custom amount', () => {
    const member = makeDependent({
      id: 'c1',
      ageRange: '20to22',
      taxpayerPaysNationalPension: true,
    });

    const amount2026 = getEffectiveFamilyNationalPensionAmount(member, TEST_INCOME_YEAR);
    const amount2027 = getEffectiveFamilyNationalPensionAmount(member, 2027);

    expect(amount2026).toBe(213_810);
    expect(amount2027).toBe(218_370);
  });

  it('rounds positive custom amounts and clamps zero, negative, or non-finite values to zero', () => {
    expect(
      getEffectiveFamilyNationalPensionAmount(
        {
          ageRange: '20to39',
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: 107_520.6,
        },
        TEST_INCOME_YEAR,
      ),
    ).toBe(107_521);
    expect(
      getEffectiveFamilyNationalPensionAmount(
        { ageRange: '20to39', taxpayerPaysNationalPension: true, nationalPensionCustomAmount: 0 },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
    expect(
      getEffectiveFamilyNationalPensionAmount(
        {
          ageRange: '20to39',
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: -500,
        },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
    expect(
      getEffectiveFamilyNationalPensionAmount(
        {
          ageRange: '20to39',
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: Number.NaN,
        },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
    expect(
      getEffectiveFamilyNationalPensionAmount(
        {
          ageRange: '20to39',
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: Number.POSITIVE_INFINITY,
        },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
  });

  it('returns zero outside the 20-59 statutory band even when flagged paid', () => {
    expect(
      getEffectiveFamilyNationalPensionAmount(
        { ageRange: '19', taxpayerPaysNationalPension: true },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
    expect(
      getEffectiveFamilyNationalPensionAmount(
        {
          ageRange: '60to64',
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: 100_000,
        },
        TEST_INCOME_YEAR,
      ),
    ).toBe(0);
  });

  it('sums positive member contributions and omits zero or non-finite entries from breakdown', () => {
    const dependents = [
      makeSpouse({ id: 'spouse', ageRange: '20to39', taxpayerPaysNationalPension: true }),
      makeDependent({
        id: 'child-zero',
        ageRange: '20to22',
        taxpayerPaysNationalPension: true,
        nationalPensionCustomAmount: 0,
      }),
      makeDependent({
        id: 'child-nan',
        ageRange: '20to22',
        taxpayerPaysNationalPension: true,
        nationalPensionCustomAmount: Number.NaN,
      }),
    ];

    const result = calculateFamilyNationalPension(dependents, TEST_INCOME_YEAR);

    expect(result.total).toBe(213_810);
    expect(result.breakdown).toEqual([
      { id: 'spouse', relationship: 'spouse', amount: 213_810, isCustomAmount: false },
    ]);
  });
});
