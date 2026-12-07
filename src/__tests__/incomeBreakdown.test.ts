// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  EMPTY_PERSONAL_CIRCUMSTANCES,
} from '../types/deductionsAndCredits';
import { DEFAULT_PROVIDER } from '../types/healthInsurance';
import { DEFAULT_REPORTED_DIVIDENDS_TAXATION } from '../types/incomeStreams';
import { calculateNetIncomeComponents, foreignPensionSourceIncome } from '../utils/incomeBreakdown';
import { calculateTotalNetIncome } from '../utils/netIncomeComponents';
import { calculateTaxes } from '../utils/taxCalculations';

describe('calculateTotalNetIncome (所法2条1項30号)', () => {
  it('sums aggregate and separate income when aggregate is positive', () => {
    expect(calculateTotalNetIncome(3_000_000, 1_000_000)).toBe(4_000_000);
  });

  it('floors aggregate income to zero when aggregate has a net loss', () => {
    expect(calculateTotalNetIncome(-1_000_000, 2_000_000)).toBe(2_000_000);
    expect(calculateTotalNetIncome(-500_000, 0)).toBe(0);
  });
});

describe('calculateNetIncomeComponents totalNetIncome', () => {
  it('calculates total net income correctly for salary only', () => {
    // Salary 5M -> Net Employment Income (R8: floor(5M * 0.8) - 440k = 4M - 440k = 3.56M)
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
    ];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).totalNetIncome,
    ).toBe(3_560_000);
  });

  it('calculates total net income correctly for business only', () => {
    // Business 5M, Deduction 650k -> Taxable Business Income = 4.35M
    const incomeStreams = [{ type: 'business' as const, amount: 5_000_000, id: 'test' }];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
        DEFAULT_REPORTED_DIVIDENDS_TAXATION,
        650_000,
      ).totalNetIncome,
    ).toBe(4_350_000);
  });

  it('calculates total net income correctly for mixed income', () => {
    // Salary 3M -> Net Employment (R8: floor(3M * 0.7) - 80k = 2.1M - 80k = 2.02M)
    // Business 1M -> Taxable Business = 1M
    // Total = 3.02M
    const incomeStreams = [
      { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
      { type: 'business' as const, amount: 1_000_000, id: 'b1' },
    ];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
        DEFAULT_REPORTED_DIVIDENDS_TAXATION,
        0,
      ).totalNetIncome,
    ).toBe(3_020_000);
  });

  it('handles business income less than blue-filer deduction and misc income', () => {
    // Salary 3M -> Net Employment (R8: floor(3M * 0.7) - 80k = 2.02M)
    // Business 200k, Deduction 650k -> Net Business = 0 (Deduction limited to 200k)
    // Misc 100k -> Net Misc = 100k (Deduction does NOT apply to Misc)
    // Total Net = 2.02M + 0 + 100k = 2.12M
    const incomeStreams = [
      { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
      { type: 'business' as const, amount: 200_000, id: 'b1' },
      { type: 'miscellaneous' as const, amount: 100_000, id: 'm1' },
    ];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
        DEFAULT_REPORTED_DIVIDENDS_TAXATION,
        650_000,
      ).totalNetIncome,
    ).toBe(2_120_000);
  });

  it('reports net business and miscellaneous income separately from the other components', () => {
    // Business 2M, Deduction 100k -> 1.9M; Misc 100k; pension stays in its own component.
    const incomeStreams = [
      { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
      { type: 'business' as const, amount: 2_000_000, id: 'b1' },
      { type: 'miscellaneous' as const, amount: 100_000, id: 'm1' },
      {
        type: 'publicPension' as const,
        payerDomicile: 'domestic' as const,
        foreignTax: 0,
        amount: 2_400_000,
        id: 'p1',
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age65to69',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      DEFAULT_REPORTED_DIVIDENDS_TAXATION,
      100_000,
    );

    expect(components.totalNetIncome).toBe(
      components.netEmploymentIncome + 2_000_000 + components.netPublicPensionIncome,
    );
    expect(
      calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams,
        blueFilerDeduction: 100_000,
        ageRange: 'age65to69',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        region: 'Tokyo',
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      }).netBusinessAndMiscIncome,
    ).toBe(2_000_000);
  });
});

describe('calculateNetIncomeComponents with public pension income', () => {
  const streams = [
    {
      type: 'publicPension' as const,
      payerDomicile: 'domestic' as const,
      foreignTax: 0,
      amount: 3_000_000,
      id: 'p1',
    },
  ];

  it('uses the 65+ minimum deduction when the taxpayer is 65 or older', () => {
    expect(
      calculateNetIncomeComponents(streams, 2026, 'age65to69', [], EMPTY_PERSONAL_CIRCUMSTANCES)
        .totalNetIncome,
    ).toBe(1_900_000);
  });

  it('uses the under-65 deduction otherwise', () => {
    // Deduction 400,000 + 25% × (3,000,000 − 500,000) = 1,025,000
    expect(
      calculateNetIncomeComponents(streams, 2026, 'age60to64', [], EMPTY_PERSONAL_CIRCUMSTANCES)
        .totalNetIncome,
    ).toBe(1_975_000);
  });
});

describe('foreignPensionSourceIncome', () => {
  it('computes net income of the foreign pension under its own deduction', () => {
    // 2,000,000 at age 65-69: 1,100,000 minimum deduction -> 900,000
    expect(foreignPensionSourceIncome(2_000_000, 'age65to69', 0, 2026)).toBe(900_000);
    // Under 65: 400,000 + 25% × 1,500,000 = 775,000 deduction -> 1,225,000
    expect(foreignPensionSourceIncome(2_000_000, 'age60to64', 0, 2026)).toBe(1_225_000);
  });

  it('is 0 when gross is 0 or under the deduction', () => {
    expect(foreignPensionSourceIncome(0, 'age65to69', 0, 2026)).toBe(0);
    expect(foreignPensionSourceIncome(1_000_000, 'age65to69', 0, 2026)).toBe(0);
  });

  it('judges the band by other foreign-source income', () => {
    // Other foreign-source income over 10,000,000: 1,000,000 minimum deduction at 65+ -> 1,000,000
    expect(foreignPensionSourceIncome(2_000_000, 'age65to69', 11_000_000, 2026)).toBe(1_000_000);
  });
});
