// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { percentTo } from '../data/rate';
import { calculateResidenceTaxBasicDeduction } from '../data/residenceTaxBasicDeduction';
import type { DependentDeductionResults, Dependent } from '../types/dependents';
import { calculateDependentDeductions } from '../utils/dependentDeductions';
import {
  calculateFurusatoAdjustedTaxableIncome,
  calculateResidenceTax,
  CITY_RESIDENCE_TAX_RATE,
  CITY_TAX_PROPORTION,
  getSpecialDeductionMultiplier,
  NON_TAXABLE_STATUS_INCOME_LIMIT,
  NON_TAXABLE_RESIDENCE_TAX_DETAIL,
  PREFECTURAL_RESIDENCE_TAX_RATE,
  PREFECTURAL_TAX_PROPORTION,
  RESIDENCE_TAX_RATE,
} from '../utils/residenceTax';
import { makeDependent, makeSpouse } from './fixtures/dependents';

const TEST_INCOME_YEAR = 2026;

/**
 * An empty dependent deduction result object with all values set to zero.
 * Useful for initialization or when no dependents exist.
 */
const EMPTY_DEPENDENT_DEDUCTIONS: DependentDeductionResults = {
  nationalTax: {
    dependentDeduction: 0,
    spouseDeduction: 0,
    spouseSpecialDeduction: 0,
    specificRelativeDeduction: 0,
    disabilityDeduction: 0,
    total: 0,
  },
  residenceTax: {
    dependentDeduction: 0,
    spouseDeduction: 0,
    spouseSpecialDeduction: 0,
    specificRelativeDeduction: 0,
    disabilityDeduction: 0,
    total: 0,
  },
  breakdown: [],
};

describe('calculateResidenceTaxBasicDeduction', () => {
  it('returns 430,000 yen for income up to 24,000,000 yen', () => {
    expect(calculateResidenceTaxBasicDeduction(0)).toBe(430_000);
    expect(calculateResidenceTaxBasicDeduction(10_000_000)).toBe(430_000);
    expect(calculateResidenceTaxBasicDeduction(24_000_000)).toBe(430_000);
  });

  it('returns 290,000 yen for income between 24,000,001 and 24,500,000 yen', () => {
    expect(calculateResidenceTaxBasicDeduction(24_000_001)).toBe(290_000);
    expect(calculateResidenceTaxBasicDeduction(24_500_000)).toBe(290_000);
  });

  it('returns 150,000 yen for income between 24,500,001 and 25,000,000 yen', () => {
    expect(calculateResidenceTaxBasicDeduction(24_500_001)).toBe(150_000);
    expect(calculateResidenceTaxBasicDeduction(25_000_000)).toBe(150_000);
  });

  it('returns 0 yen for income above 25,000,000 yen', () => {
    expect(calculateResidenceTaxBasicDeduction(25_000_001)).toBe(0);
    expect(calculateResidenceTaxBasicDeduction(30_000_000)).toBe(0);
  });

  it('handles negative income correctly', () => {
    expect(calculateResidenceTaxBasicDeduction(-1_000_000)).toBe(430_000);
  });
});

describe('calculateResidenceTax', () => {
  it('calculates tax correctly for income with full deductions', () => {
    // Example: 5M income, 1M social insurance
    // Taxable: (5M - 1M - 430K) = 3,570,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Adjustment credit: max((50K - (3.57M - 2M)) * 0.05, 50K * 0.05) = 2,500
    // Tax: 3,570,000 * 0.1 - 2,500 + 5,000 = 359,500
    expect(
      calculateResidenceTax(
        5_000_000,
        1_000_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(359_500);
  });

  it('calculates tax correctly for income with partial basic deduction', () => {
    // Example: 24.2M income, 1M social insurance
    // Taxable: (24.2M - 1M - 290K) = 22,910,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Adjustment credit: max((50K - (22.91M - 2M)) * 0.05, 50K * 0.05) = 2,500
    // Tax: 22,910,000 * 0.1 - 2,500 + 5,000 = 2,293,500
    expect(
      calculateResidenceTax(
        24_200_000,
        1_000_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(2_293_500);
  });

  it('calculates tax correctly for income with minimum basic deduction', () => {
    // Example: 24.7M income, 1M social insurance
    // Taxable: (24.7M - 1M - 150K) = 23,550,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Adjustment credit: max((50K - (23.55M - 2M)) * 0.05, 50K * 0.05) = 2,500
    // Tax: 23,550,000 * 0.1 - 2,500 + 5,000 = 2,357,500
    expect(
      calculateResidenceTax(
        24_700_000,
        1_000_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(2_357_500);
  });

  it('calculates tax correctly for income with no basic deduction', () => {
    // Example: 26M income, 1M social insurance
    expect(
      calculateResidenceTax(
        26_000_000,
        1_000_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(2_505_000); // (26M - 1M - 0) * 0.1 + 5000
  });

  it('returns minimum tax amount when deductions exceed net income', () => {
    // Example: 1M income, 2M social insurance
    expect(
      calculateResidenceTax(
        1_000_000,
        2_000_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(5_000); // Only 5000 yen 均等割 when taxable income is 0
  });

  it('returns 0 yen when net income is 450,000 yen or less due to 非課税制度', () => {
    expect(
      calculateResidenceTax(449_999, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'age20to39')
        .totalResidenceTax,
    ).toBe(0);
    expect(
      calculateResidenceTax(450_000, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'age20to39')
        .totalResidenceTax,
    ).toBe(0);
  });

  it('returns 5000 yen 均等割 when taxable income is 0', () => {
    expect(
      calculateResidenceTax(
        450_001,
        20_001,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(5_000);
    expect(
      calculateResidenceTax(
        1_000_000,
        600_000,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(5_000);
  });

  it('handles zero income correctly', () => {
    expect(
      calculateResidenceTax(0, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'age20to39')
        .totalResidenceTax,
    ).toBe(0);
  });

  it('handles negative income correctly', () => {
    expect(
      calculateResidenceTax(
        -1_000_000,
        0,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
      ).totalResidenceTax,
    ).toBe(0);
  });
});

describe('calculateResidenceTax - 調整控除額 (Adjustment Credit)', () => {
  it('calculates adjustment credit correctly for taxable income <= 2M yen', () => {
    // Net income: 2,020,000, Social insurance: 450,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Taxable income: 2,020,000 - 450,000 - 430,000 = 1,140,000
    // Adjustment credit: Math.min(50,000 * 0.05, 1,140,000 * 0.05) = Math.min(2,500, 57,000) = 2,500
    const result = calculateResidenceTax(
      2_020_000,
      450_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.city.cityAdjustmentCredit).toBe(2_500 * 0.6); // 1,500
    expect(result.prefecture.prefecturalAdjustmentCredit).toBe(2_500 * 0.4); // 1,000
  });

  it('calculates adjustment credit correctly for taxable income > 2M yen', () => {
    // Net income: 3,640,000, Social insurance: ~700,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Taxable income: 3,640,000 - 700,000 - 430,000 = 2,510,000
    // Adjustment credit: Math.max((50,000 - (2,510,000 - 2,000,000)) * 0.05, 50,000 * 0.05)
    //                  = Math.max((50,000 - 510,000) * 0.05, 2,500)
    //                  = Math.max(-23,000, 2,500) = 2,500
    const result = calculateResidenceTax(
      3_640_000,
      700_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.city.cityAdjustmentCredit).toBe(2_500 * 0.6); // 1,500
    expect(result.prefecture.prefecturalAdjustmentCredit).toBe(2_500 * 0.4); // 1,000
  });

  it('calculates adjustment credit as zero for netIncome > 25M yen', () => {
    // Net income: 28,050,000, Social insurance: 2,000,000
    // Should have zero adjustment credit because netIncome > 25M (no basic deduction)
    const result = calculateResidenceTax(
      28_050_000,
      2_000_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.city.cityAdjustmentCredit).toBe(0);
    expect(result.prefecture.prefecturalAdjustmentCredit).toBe(0);
  });

  it('calculates adjustment credit correctly at the 2M taxable income boundary', () => {
    // Net income: 2,860,000, Social insurance: 430,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Taxable income: 2,860,000 - 430,000 - 430,000 = 2,000,000 (exactly at boundary)
    // Adjustment credit: Math.min(50,000 * 0.05, 2,000,000 * 0.05) = Math.min(2,500, 100,000) = 2,500
    const result = calculateResidenceTax(
      2_860_000,
      430_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.city.cityAdjustmentCredit).toBe(2_500 * 0.6); // 1,500
    expect(result.prefecture.prefecturalAdjustmentCredit).toBe(2_500 * 0.4); // 1,000
  });

  it('calculates adjustment credit correctly just over 2M taxable income', () => {
    // Net income: 2,861,000, Social insurance: 430,000
    // Per Article 314-6: Basic deduction difference = 50,000 (fixed for income ≤ 25M)
    // Taxable income: 2,861,000 - 430,000 - 430,000 = 2,001,000 (just over boundary, rounded to 2,001,000)
    // Adjustment credit: Math.max((50,000 - (2,001,000 - 2,000,000)) * 0.05, 50,000 * 0.05)
    //                  = Math.max((50,000 - 1,000) * 0.05, 2,500)
    //                  = Math.max(2,450, 2,500) = 2,500
    const result = calculateResidenceTax(
      2_861_000,
      430_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.city.cityAdjustmentCredit).toBe(2_500 * 0.6); // 1,500
    expect(result.prefecture.prefecturalAdjustmentCredit).toBe(2_500 * 0.4); // 1,000
  });
});

describe('Residence Tax - Non-Taxable Limit', () => {
  it('should be non-taxable for single person with income <= 450,000', () => {
    const result = calculateResidenceTax(
      450_000,
      0,
      calculateDependentDeductions([], TEST_INCOME_YEAR),
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 450_000,
    });
  });

  it('should be taxable for single person with income > 450,000', () => {
    const result = calculateResidenceTax(
      450_001,
      0,
      calculateDependentDeductions([], TEST_INCOME_YEAR),
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result).not.toEqual(NON_TAXABLE_RESIDENCE_TAX_DETAIL);
  });

  it('should be non-taxable for person with 1 dependent (spouse) with income <= 1,010,000', () => {
    // Limit = 350k * (1+1) + 100k + 210k = 700k + 310k = 1,010,000
    const spouse: Dependent = makeSpouse({ id: '1', ageRange: '20to39' });
    const dependents = calculateDependentDeductions([spouse], TEST_INCOME_YEAR);

    const result = calculateResidenceTax(1_010_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 1_010_000,
    });
  });

  it('should be taxable for person with 1 dependent (spouse) with income > 1,010,000', () => {
    const spouse: Dependent = makeSpouse({ id: '1', ageRange: '20to39' });
    const dependents = calculateDependentDeductions([spouse], TEST_INCOME_YEAR);

    const result = calculateResidenceTax(1_010_001, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).not.toEqual(NON_TAXABLE_RESIDENCE_TAX_DETAIL);
  });

  it('should count under 16 dependent for non-taxable limit', () => {
    // Limit = 350k * (1+1) + 100k + 210k = 1,010,000
    const child: Dependent = makeDependent({ id: '1', ageRange: '6to15' });
    const dependents = calculateDependentDeductions([child], TEST_INCOME_YEAR);

    const result = calculateResidenceTax(1_010_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 1_010_000,
    });
  });

  it('should be non-taxable for person with spouse and under 16 dependent (2 dependents) with income <= 1,360,000', () => {
    // Limit = 350k * (2+1) + 100k + 210k = 1,050k + 310k = 1,360,000
    const spouse: Dependent = makeSpouse({ id: '1', ageRange: '20to39' });
    const child: Dependent = makeDependent({ id: '2', ageRange: '6to15' });
    const dependents = calculateDependentDeductions([spouse, child], TEST_INCOME_YEAR);

    const result = calculateResidenceTax(1_360_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 1_360_000,
    });
  });

  it('should be taxable for person with spouse and under 16 dependent (2 dependents) with income > 1,360,000', () => {
    const spouse: Dependent = makeSpouse({ id: '1', ageRange: '20to39' });
    const child: Dependent = makeDependent({ id: '2', ageRange: '6to15' });
    const dependents = calculateDependentDeductions([spouse, child], TEST_INCOME_YEAR);

    const result = calculateResidenceTax(1_360_001, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).not.toEqual(NON_TAXABLE_RESIDENCE_TAX_DETAIL);
  });

  it('should NOT count spouse with income > 580,000 (Spouse Special Deduction) for non-taxable limit', () => {
    // Spouse with 1,000,000 income qualifies for Spouse Special Deduction but is NOT a "Same Livelihood Spouse"
    // So qualifiedDependentsCount should be 0.
    // Limit for single person = 450,000
    const spouse: Dependent = makeSpouse({
      id: '1',
      ageRange: '20to39',
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 1_000_000 },
    });
    const dependents = calculateDependentDeductions([spouse], TEST_INCOME_YEAR);

    // If spouse counted: Limit would be 350k*(1+1)+310k = 1,010,000 -> 500,000 would be non-taxable
    // If spouse NOT counted: Limit is 450,000 -> 500,000 is taxable

    const result = calculateResidenceTax(500_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).not.toEqual(NON_TAXABLE_RESIDENCE_TAX_DETAIL);
  });

  it('should count under 16 dependent even though deduction amount is 0', () => {
    // Under 16 dependent has 0 deduction, but counts for non-taxable limit
    // Limit = 350k*(1+1)+310k = 1,010,000
    const child: Dependent = makeDependent({ id: '1', ageRange: '6to15' });
    const dependents = calculateDependentDeductions([child], TEST_INCOME_YEAR);

    // Verify deduction is actually 0 first
    expect(dependents.residenceTax.dependentDeduction).toBe(0);

    // Should be non-taxable at 1,000,000
    const result = calculateResidenceTax(1_000_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 1_010_000,
    });
  });

  it('should apply only per capita tax when income is between Per Capita Limit and Income Portion Limit', () => {
    // 1 dependent (spouse)
    // Per Capita Limit: 350k*(2)+100k+210k = 1,010,000
    // Income Levy Limit: 350k*(2)+100k+320k = 1,120,000

    const spouse: Dependent = makeSpouse({ id: '1', ageRange: '20to39' });
    const dependents = calculateDependentDeductions([spouse], TEST_INCOME_YEAR);

    // Test income: 1,050,000 (Between 1,010,000 and 1,120,000)
    const result = calculateResidenceTax(1_050_000, 0, dependents, TEST_INCOME_YEAR, 'age20to39');

    // Should have 0 income tax
    expect(result.city.cityIncomeTax).toBe(0);
    expect(result.prefecture.prefecturalIncomeTax).toBe(0);

    // But should have per capita tax (5,000 yen)
    expect(result.perCapitaTax).toBe(5_000);
    expect(result.totalResidenceTax).toBe(5_000);

    // And should NOT be the non-taxable object
    expect(result).not.toEqual(NON_TAXABLE_RESIDENCE_TAX_DETAIL);
  });
});

describe('calculateResidenceTax - Personal Deduction Difference', () => {
  it('returns correct personal deduction difference for income <= 25M', () => {
    const result = calculateResidenceTax(
      25_000_000,
      1_000_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.personalDeductionDifference).toBe(50_000);
  });

  it('returns correct personal deduction difference for income > 25M', () => {
    const result = calculateResidenceTax(
      26_000_000,
      1_000_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
    );

    expect(result.personalDeductionDifference).toBe(50_000);
  });
});

describe('calculateResidenceTax 障害者・寡婦・ひとり親 non-taxation', () => {
  it.each([
    [{ disability: 'regular', widowOrSingleParent: 'none' }, 'disability'],
    [{ disability: 'none', widowOrSingleParent: 'widowBereaved' }, 'widow'],
    [{ disability: 'none', widowOrSingleParent: 'singleParentFather' }, 'singleParent'],
  ] as const)('exempts %o at 合計所得金額 1,350,000', (circumstances, status) => {
    expect(
      calculateResidenceTax(
        1_350_000,
        0,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
        circumstances,
      ),
    ).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: status,
      nonTaxableLimit: NON_TAXABLE_STATUS_INCOME_LIMIT,
    });
  });

  it('reports the minor exemption first when a status also applies', () => {
    const result = calculateResidenceTax(
      1_350_000,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'under18',
      { disability: 'special', widowOrSingleParent: 'widowBereaved' },
    );

    expect(result.nonTaxableStatus).toBe('minor');
  });

  it('reports disability first when a 寡婦 status also applies', () => {
    // Any one status exempts; the order only picks which reason the display names.
    const result = calculateResidenceTax(
      1_350_000,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      { disability: 'regular', widowOrSingleParent: 'widowBereaved' },
    );

    expect(result.nonTaxableStatus).toBe('disability');
  });

  it('taxes a 寡婦 normally above the limit', () => {
    const result = calculateResidenceTax(
      1_350_001,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      { disability: 'none', widowOrSingleParent: 'widowBereaved' },
    );

    expect(result.totalResidenceTax).toBeGreaterThan(0);
  });
});

describe('calculateResidenceTax personal deductions (人的控除)', () => {
  it('deducts the 人的控除 and adds its statutory difference to the 調整控除 base', () => {
    const args = [3_000_000, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'age20to39'] as const;
    const base = calculateResidenceTax(...args);
    const withDeduction = calculateResidenceTax(...args, {
      disability: 'special',
      widowOrSingleParent: 'none',
    });

    expect(base.taxableIncome - withDeduction.taxableIncome).toBe(300_000);
    expect(withDeduction.personalDeductionDifference).toBe(
      base.personalDeductionDifference + 100_000,
    );
    expect(withDeduction.totalResidenceTax).toBeLessThan(base.totalResidenceTax);
  });

  it('ignores a 寡婦/ひとり親 selection above the ¥5,000,000 ceiling', () => {
    const args = [6_000_000, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'age20to39'] as const;

    expect(
      calculateResidenceTax(...args, { disability: 'none', widowOrSingleParent: 'widowBereaved' }),
    ).toEqual(calculateResidenceTax(...args));
  });
});

describe('calculateResidenceTax foreign tax credit (地方税法37条の3, 314条の8)', () => {
  const NO_STATUS = { disability: 'none', widowOrSingleParent: 'none' } as const;

  it('takes each side its own credit after the 調整控除, before the ¥100 floor', () => {
    // 5,000,000 − 1,000,000 − 430,000 = 3,570,000: 市 214,200 − 1,500 = 212,700, − 9,467 =
    // 203,233 → 203,200; 県 142,800 − 1,000 = 141,800, − 6,311 = 135,489 → 135,400; + 5,000.
    const result = calculateResidenceTax(
      5_000_000,
      1_000_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      NO_STATUS,
      { homeLoan: 0, foreignTax: { city: 9_467, prefecture: 6_311 } },
    );

    expect(result.city.cityIncomeTax).toBe(203_200);
    expect(result.prefecture.prefecturalIncomeTax).toBe(135_400);
    expect(result.totalResidenceTax).toBe(343_600);
    expect(result.foreignTaxCredit).toEqual({ city: 9_467, prefecture: 6_311 });
  });

  it("caps each side's credit at its own 所得割 and moves nothing to the other side", () => {
    // 1,000,000 − 430,000 = 570,000: 市 34,200 − 1,500 = 32,700 absorbs 32,700 of the 50,000;
    // 県 22,800 − 1,000 = 21,800 − 10,000 = 11,800. The 17,300 the city could not use does not
    // reach the prefecture, which had room for it.
    const result = calculateResidenceTax(
      1_000_000,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      NO_STATUS,
      { homeLoan: 0, foreignTax: { city: 50_000, prefecture: 10_000 } },
    );

    expect(result.city.cityIncomeTax).toBe(0);
    expect(result.prefecture.prefecturalIncomeTax).toBe(11_800);
    expect(result.totalResidenceTax).toBe(16_800);
    expect(result.foreignTaxCredit).toEqual({ city: 32_700, prefecture: 10_000 });
  });

  it('takes the home loan credit first and caps the foreign tax credit at what it leaves', () => {
    // The 20,000 spillover splits 12,000 / 8,000: 市 32,700 − 12,000 = 20,700, all of it absorbed
    // by the 25,000 credit; 県 21,800 − 8,000 = 13,800 − 5,000 = 8,800.
    const result = calculateResidenceTax(
      1_000_000,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      NO_STATUS,
      { homeLoan: 20_000, foreignTax: { city: 25_000, prefecture: 5_000 } },
    );

    expect(result.city.cityIncomeTax).toBe(0);
    expect(result.prefecture.prefecturalIncomeTax).toBe(8_800);
    expect(result.totalResidenceTax).toBe(13_800);
    expect(result.foreignTaxCredit).toEqual({ city: 20_700, prefecture: 5_000 });
  });

  it('applies no credit when no 所得割 is levied', () => {
    const credits = { homeLoan: 0, foreignTax: { city: 1_000, prefecture: 1_000 } };

    // At or below the 450,000 均等割 limit: nothing is levied at all.
    expect(
      calculateResidenceTax(
        450_000,
        0,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
        NO_STATUS,
        credits,
      ),
    ).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 450_000,
    });
    // A 地方税法295条1項2号 status at 1,350,000.
    expect(
      calculateResidenceTax(
        1_350_000,
        0,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        'age20to39',
        { disability: 'regular', widowOrSingleParent: 'none' },
        credits,
      ),
    ).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'disability',
      nonTaxableLimit: NON_TAXABLE_STATUS_INCOME_LIMIT,
    });

    // Deductions leave no 課税総所得金額, so the 所得割 is 0 and only the 均等割 remains.
    const noTaxableIncome = calculateResidenceTax(
      1_000_000,
      600_000,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'age20to39',
      NO_STATUS,
      credits,
    );

    expect(noTaxableIncome.totalResidenceTax).toBe(5_000);
    expect(noTaxableIncome.foreignTaxCredit).toBeUndefined();
  });
});

describe('calculateResidenceTax minor (未成年者) non-taxation', () => {
  it('returns the non-taxable detail, marked as the minor exemption, at 合計所得金額 1,350,000', () => {
    expect(
      calculateResidenceTax(1_350_000, 0, EMPTY_DEPENDENT_DEDUCTIONS, TEST_INCOME_YEAR, 'under18'),
    ).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'minor',
      nonTaxableLimit: NON_TAXABLE_STATUS_INCOME_LIMIT,
    });
    expect(NON_TAXABLE_STATUS_INCOME_LIMIT).toBe(1_350_000);
  });

  it('taxes a minor normally above the limit', () => {
    const result = calculateResidenceTax(
      1_350_001,
      0,
      EMPTY_DEPENDENT_DEDUCTIONS,
      TEST_INCOME_YEAR,
      'under18',
    );

    expect(result.totalResidenceTax).toBeGreaterThan(0);
  });

  it.each(['age18to19', 'age20to39'] as const)(
    'taxes a non-minor (%s) normally at the same income',
    ageRange => {
      const result = calculateResidenceTax(
        1_350_000,
        0,
        EMPTY_DEPENDENT_DEDUCTIONS,
        TEST_INCOME_YEAR,
        ageRange,
      );

      expect(result.totalResidenceTax).toBeGreaterThan(0);
    },
  );

  it('still applies the general non-taxable limits to a minor above the minor limit', () => {
    // A minor above 1.35M with enough dependents can still be non-taxable under the
    // dependent-count limits (2 dependents → per-capita limit 1,360,000).
    const dependents: Dependent[] = [
      makeDependent({ id: 'd1', ageRange: '6to15' }),
      makeDependent({ id: 'd2', ageRange: '6to15' }),
    ];
    const deductions = calculateDependentDeductions(dependents, TEST_INCOME_YEAR, 1_355_000);
    const result = calculateResidenceTax(1_355_000, 0, deductions, TEST_INCOME_YEAR, 'under18');

    // The general non-taxable limit (with 2 dependents) applies even when income exceeds the minor limit.
    expect(result).toEqual({
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: 1_360_000,
    });
  });
});

describe('Standard residence tax rates and proportions', () => {
  const percent3 = percentTo(3);

  it('defines 6% city and 4% prefectural tax summing to 10% total', () => {
    expect(CITY_RESIDENCE_TAX_RATE.equals(percent3(6))).toBe(true);
    expect(PREFECTURAL_RESIDENCE_TAX_RATE.equals(percent3(4))).toBe(true);
    expect(RESIDENCE_TAX_RATE.equals(percent3(10))).toBe(true);
    expect(
      CITY_RESIDENCE_TAX_RATE.plus(PREFECTURAL_RESIDENCE_TAX_RATE).equals(RESIDENCE_TAX_RATE),
    ).toBe(true);
  });

  it('defines 60% city and 40% prefectural proportions summing to 100%', () => {
    expect(CITY_TAX_PROPORTION.equals(percent3(60))).toBe(true);
    expect(PREFECTURAL_TAX_PROPORTION.equals(percent3(40))).toBe(true);
    expect(CITY_TAX_PROPORTION.plus(PREFECTURAL_TAX_PROPORTION).equals(percent3(100))).toBe(true);
  });
});

describe('getSpecialDeductionMultiplier (特例控除割合)', () => {
  const percent3 = percentTo(3);

  it('calculates the 地方税法附則第5条の6 statutory ratio for each income band', () => {
    // 195万円以下: 90% - 5% * 1.021 = 84.895% (100分の84.895)
    expect(getSpecialDeductionMultiplier(1_950_000, 0, undefined).equals(percent3(84.895))).toBe(
      true,
    );

    // 330万円以下: 90% - 10% * 1.021 = 79.79% (100分の79.79)
    expect(getSpecialDeductionMultiplier(3_300_000, 0, undefined).equals(percent3(79.79))).toBe(
      true,
    );

    // 695万円以下: 90% - 20% * 1.021 = 69.58% (100分の69.58)
    expect(getSpecialDeductionMultiplier(6_950_000, 0, undefined).equals(percent3(69.58))).toBe(
      true,
    );

    // 900万円以下: 90% - 23% * 1.021 = 66.517% (100分の66.517)
    expect(getSpecialDeductionMultiplier(9_000_000, 0, undefined).equals(percent3(66.517))).toBe(
      true,
    );

    // 1800万円以下: 90% - 33% * 1.021 = 56.307% (100分の56.307)
    expect(getSpecialDeductionMultiplier(18_000_000, 0, undefined).equals(percent3(56.307))).toBe(
      true,
    );

    // 4000万円以下: 90% - 40% * 1.021 = 49.16% (100分の49.16)
    expect(getSpecialDeductionMultiplier(40_000_000, 0, undefined).equals(percent3(49.16))).toBe(
      true,
    );

    // 4000万円超: 90% - 45% * 1.021 = 44.055% (100分の44.055)
    expect(getSpecialDeductionMultiplier(50_000_000, 0, undefined).equals(percent3(44.055))).toBe(
      true,
    );
  });

  it('uses separateNationalRate (15%) when taxable income is 0 or less', () => {
    // 附則第5条の5第1項第5号: 90% - 15% * 1.021 = 74.685% (100分の74.685)
    const separateNationalRate = percent3(15);

    expect(getSpecialDeductionMultiplier(0, 0, separateNationalRate).equals(percent3(74.685))).toBe(
      true,
    );
    expect(
      getSpecialDeductionMultiplier(100_000, 150_000, separateNationalRate).equals(
        percent3(74.685),
      ),
    ).toBe(true);
  });

  it('switches to separateNationalRate when basic deduction adjustment pushes adjusted taxable income negative', () => {
    // taxableIncome 200,000 − (50,000 + (1,040,000 − 480,000)) = −410,000 < 0
    const separateNationalRate = percent3(15);

    expect(
      getSpecialDeductionMultiplier(200_000, 50_000, separateNationalRate, 1_040_000).equals(
        percent3(74.685),
      ),
    ).toBe(true);
  });

  it('matches the Kawasaki City FY2026 official worked example (5% band after basic deduction adjustment)', () => {
    // Kawasaki City PDF (寄附金税額控除の計算方法（令和8年度以降）, p. 3):
    // 課税総所得金額 2,065,000 − 人的控除額差額 100,000 − (680,000 − 480,000) = 1,765,000 (5% band → 84.895%)
    const adjusted = calculateFurusatoAdjustedTaxableIncome(2_065_000, 100_000, 680_000);
    const ratio = getSpecialDeductionMultiplier(2_065_000, 100_000, undefined, 680_000);

    expect(adjusted).toBe(1_765_000);
    expect(ratio.equals(percent3(84.895))).toBe(true);
    // Without the basic deduction adjustment, 2,065,000 − 100,000 = 1,965,000 would sit in the 10% band.
    expect(
      getSpecialDeductionMultiplier(2_065_000, 100_000, undefined).equals(percent3(79.79)),
    ).toBe(true);
  });

  it('matches the Hiroshima City official worked example (人的控除差調整額 = 250,000)', () => {
    // Hiroshima City guidance: 給与収入700万円 couple (2025 basic deduction 630,000),
    // 課税総所得金額 4,440,000, 人的控除額差額 100,000 (50k basic + 50k spouse),
    // 人的控除差調整額 = 100,000 + (630,000 − 480,000) = 250,000 → 4,440,000 − 250,000 = 4,190,000 (20% band → 69.58%)
    const adjusted = calculateFurusatoAdjustedTaxableIncome(4_440_000, 100_000, 630_000);
    const ratio = getSpecialDeductionMultiplier(4_440_000, 100_000, undefined, 630_000);

    expect(adjusted).toBe(4_190_000);
    expect(ratio.equals(percent3(69.58))).toBe(true);
  });

  it('applies the 2026 ¥1,040,000 national basic deduction adjustment at ¥5M salary', () => {
    // Single 2026 Tokyo salaried earner at ¥5,000,000:
    // 課税総所得金額 2,407,000 − (50,000 + (1,040,000 − 480,000)) = 1,797,000 (5% band → 84.895%)
    const adjusted = calculateFurusatoAdjustedTaxableIncome(2_407_000, 50_000, 1_040_000);
    const ratio = getSpecialDeductionMultiplier(2_407_000, 50_000, undefined, 1_040_000);

    expect(adjusted).toBe(1_797_000);
    expect(ratio.equals(percent3(84.895))).toBe(true);
  });

  it('clamps basic deduction adjustment at zero when nationalBasicDeduction is 480,000 or less', () => {
    // High-income phase-down tiers (48万 / 32万 / 16万 / 0) never produce a negative adjustment.
    for (const nationalBasicDeduction of [480_000, 320_000, 160_000, 0]) {
      expect(
        calculateFurusatoAdjustedTaxableIncome(20_000_000, 50_000, nationalBasicDeduction),
      ).toBe(19_950_000);
    }
  });
});
