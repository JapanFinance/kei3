// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  EMPTY_PERSONAL_CIRCUMSTANCES,
} from '../types/deductionsAndCredits';
import type { Dependent } from '../types/dependents';
import {
  DEFAULT_PROVIDER,
  NATIONAL_HEALTH_INSURANCE_ID,
  CUSTOM_PROVIDER_ID,
  DEPENDENT_COVERAGE_ID,
  LATTER_STAGE_ELDERLY_ID,
} from '../types/healthInsurance';
import type { TakeHomeInputs } from '../types/tax';
import { calculateNetIncomeComponents } from '../utils/incomeBreakdown';
import {
  calculateTaxes,
  calculateNationalIncomeTaxBasicDeduction,
  calculateNationalIncomeTax,
  totalSocialInsurancePaid,
} from '../utils/taxCalculations';
import { makeDependent, makeSpouse } from './fixtures/dependents';

describe('calculateTaxes', () => {
  // Test cases for different income brackets
  it('calculates taxes correctly for income below 1,950,000 yen', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 1_500_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo', // Default for Kyokai Kenpo in tests
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(13_200);
    expect(result.healthInsurance).toBe(75_734);
    expect(result.pensionPayments).toBe(138_348);
    // Employment insurance for calendar 2026 blends fiscal-year rates per month:
    // Jan–Mar at FY2025 (5.5‰), Apr–Dec at FY2026 (5.0‰).
    expect(result.employmentInsurance).toBe(7_686);
    expect(result.takeHomeIncome).toBe(1_265_032);
  });

  it('calculates taxes correctly for income between 1,950,000 and 3,300,000 yen', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 2_500_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.nationalIncomeTax).toBe(14_100);
    expect(result.residenceTax.totalResidenceTax).toBe(91_100);
    expect(result.healthInsurance).toBe(120_220);
    expect(result.pensionPayments).toBe(219_600);
    // Employment insurance for calendar 2026 blends fiscal-year rates per month:
    // Jan–Mar at FY2025 (5.5‰), Apr–Dec at FY2026 (5.0‰).
    expect(result.employmentInsurance).toBe(12_816);
    expect(result.takeHomeIncome).toBe(2_042_164);
  });

  it('calculates taxes correctly for income between 3,300,000 and 6,950,000 yen', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.nationalIncomeTax).toBe(91_700);
    expect(result.residenceTax.totalResidenceTax).toBe(243_100);
    expect(result.healthInsurance).toBe(246_449); // 410k SMR at the FY2026 employee rate
    expect(result.pensionPayments).toBe(450_180);
    // Employment insurance for calendar 2026 blends fiscal-year rates per month:
    // Jan–Mar at FY2025 (5.5‰), Apr–Dec at FY2026 (5.0‰).
    expect(result.employmentInsurance).toBe(25_623);
    expect(result.takeHomeIncome).toBe(3_942_948);
  });

  // Test cases for high income brackets
  it('calculates taxes correctly for income above 40,000,000 yen', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 50_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.nationalIncomeTax).toBe(16_350_000); // 50M − 1.95M employment deduction − social insurance − 0 basic deduction (income > 25M)
    expect(result.residenceTax.totalResidenceTax).toBe(4_629_300);
    expect(result.healthInsurance).toBe(835_527); // Capped at the FY2026 max monthly premium × 12
    expect(result.pensionPayments).toBe(713_700); // Capped at 59,475 * 12
    // Employment insurance for calendar 2026 blends fiscal-year rates per month:
    // Jan–Mar at FY2025 (5.5‰), Apr–Dec at FY2026 (5.0‰).
    expect(result.employmentInsurance).toBe(256_248);
    expect(result.takeHomeIncome).toBe(27_215_225);
  });

  // Test edge cases. Zero income is not special-cased: fixed charges under the selected
  // provider are still owed, so the result is consistent with any small positive income.
  it('computes real fixed charges at zero income (employee provider)', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 0, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs, { furusato: 'limitOnly' });

    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.residenceTax.nonTaxableStatus).toBe('incomeThreshold');
    expect(result.residenceTax.nonTaxableLimit).toBe(450_000);
    expect(result.residenceTax.basicDeduction).toBe(430_000);
    expect(result.residenceTaxBasicDeduction).toBe(430_000);
    // Kyokai Kenpo Tokyo, SMR grade 1 (58,000), calendar 2026 spans three rate periods:
    // Jan-Mar (FY2025) 3 × round(58,000 × 0.04955) = 3 × 2,874 = 8,622
    // Apr 58,000 × 0.04925 = 2,856.5 → halfTrunc → 2,856
    // May-Dec (adds 子ども・子育て支援金) 8 × round(58,000 × 0.0504) = 8 × 2,923 = 23,384
    expect(result.healthInsurance).toBe(34_862);
    // Employees' pension SMR grade 1 (88,000): 12 × round(88,000 × 0.183 / 2) = 12 × 8,052
    expect(result.pensionPayments).toBe(96_624);
    expect(result.employmentInsurance).toBe(0);
    expect(result.hasEmploymentIncome).toBe(false);
    expect(result.furusatoLimit).toBe(0);
    // Minimum-grade premiums are owed even with no salary; take-home is honestly negative
    expect(result.takeHomeIncome).toBe(-131_486);
  });

  it('populates statutory residence tax basic deduction for non-taxable incomes', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'business' as const, amount: 430_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.totalNetIncome).toBe(430_000);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.residenceTax.nonTaxableStatus).toBe('incomeThreshold');
    expect(result.residenceTax.nonTaxableLimit).toBe(450_000);
    expect(result.residenceTax.basicDeduction).toBe(430_000);
    expect(result.residenceTaxBasicDeduction).toBe(430_000);
  });

  it('assesses NHI on income above ¥430,000 even when net income is non-taxable for residence tax', () => {
    // At ¥436,000 of miscellaneous income, the taxpayer is non-taxable for residence tax
    // (≤ ¥450,000 perCapitaLimit in Tokyo), but NHI assesses on 基礎控除後の総所得金額等
    // (436,000 - 430,000 = 6,000).
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          type: 'miscellaneous' as const,
          amount: 436_000,
          frequency: 'annual' as const,
          id: 'test',
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.totalNetIncome).toBe(436_000);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.residenceTax.nonTaxableStatus).toBe('incomeThreshold');
    expect(result.residenceTax.nonTaxableLimit).toBe(450_000);
    expect(result.residenceTax.basicDeduction).toBe(430_000);
    expect(result.residenceTaxBasicDeduction).toBe(430_000);
    expect(result.nhiBreakdown?.medicalPortion).toBeGreaterThan(0);
  });

  it('treats negative salary income the same as zero salary income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: -1_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    // Salary is non-negative; negative salary amounts clamp to zero and produce the
    // same result as zero income.
    const result = calculateTaxes(inputs);

    expect(result.annualIncome).toBe(0);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.healthInsurance).toBe(34_862);
    expect(result.pensionPayments).toBe(96_624);
    expect(result.employmentInsurance).toBe(0);
    expect(result.takeHomeIncome).toBe(-131_486);
  });

  it('computes real fixed charges at zero income (NHI with and without pension exemption)', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 0, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // 7割軽減 in both fiscal years of the calendar-2026 blend (see the NHI reduction tests):
    // medical 14,253 + support 5,208 + child support 393 = 19,854
    expect(result.healthInsurance).toBe(19_854);
    expect(result.nhiBreakdown?.reductionRatios).toEqual({ prevFY: 0.7, currFY: 0.7 });
    expect(result.pensionPayments).toBe(213_810);
    expect(result.takeHomeIncome).toBe(-233_664);

    // With the full exemption requested, only the reduced NHI per-capita amounts remain
    const exempted = calculateTaxes({ ...inputs, nationalPensionExemption: true });

    expect(exempted.pensionPayments).toBe(0);
    expect(exempted.takeHomeIncome).toBe(-19_854);
  });

  it('keeps zero income at zero take-home under dependent coverage', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 0, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.healthInsurance).toBe(0);
    expect(result.pensionPayments).toBe(0);
    expect(result.employmentInsurance).toBe(0);
    expect(result.takeHomeIncome).toBe(0);
  });

  it('calculates taxes correctly for non-employment income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 5_000_000, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.nationalIncomeTax).toBe(292_100);
    expect(result.residenceTax.totalResidenceTax).toBe(383_200);
    expect(result.healthInsurance).toBe(547_219);
    expect(result.pensionPayments).toBe(213_810);
    expect(result.employmentInsurance).toBe(0);
    expect(result.takeHomeIncome).toBe(3_563_671);
  });

  it('applies the NHI low-income reduction for very low non-employment income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 100_000, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Net income 100,000 is within the 7割軽減 tier (≤ 430,000) for both FY2025 and FY2026.
    // 30% of per-capita amounts: (FY2025 19,230 × 0.3) + (FY2026 20,122 × 0.7) = 19,854
    expect(result.healthInsurance).toBe(19_854);
    expect(result.nhiBreakdown?.reductionRatios).toEqual({ prevFY: 0.7, currFY: 0.7 });

    // National pension for calendar 2026: 17,510 × 3 (FY2025) + 17,920 × 9 (FY2026) = 213,810
    expect(result.pensionPayments).toBe(213_810);

    // Net income ≤ 450,000 is below the residence tax non-taxation limit; income tax is zero
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.employmentInsurance).toBe(0);

    // Fixed charges still exceed the income: the pension has no exemption modeled here, so
    // take-home is honestly negative: 100,000 − (19,854 + 213,810) = −133,664
    expect(result.takeHomeIncome).toBe(-133_664);
  });

  it('applies the National Pension full exemption when requested and eligible', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 600_000, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: true,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Net income 600,000 ≤ threshold 670,000 ((0 + 1) × 350,000 + 320,000) → contribution 0
    expect(result.pensionPayments).toBe(0);
    expect(result.nationalPensionExemption).toEqual({
      requested: true,
      eligible: true,
      applied: true,
      incomeThreshold: 670_000,
    });
  });

  it('charges the full National Pension when the exemption is requested above the threshold', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 700_000, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: true,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Net income 700,000 > 670,000: the stale request is a no-op, the full amount applies
    expect(result.pensionPayments).toBe(213_810);
    expect(result.nationalPensionExemption).toEqual({
      requested: true,
      eligible: false,
      applied: false,
      incomeThreshold: 670_000,
    });
  });

  it('raises the exemption threshold with a dependent', () => {
    const spouse = makeSpouse({
      id: 'spouse',
      ageRange: '20to39',
      isSameHousehold: true,
    });
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 1_000_000, id: 'test' }],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: true,
      region: 'Tokyo',
      dependents: [spouse],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // One dependent: threshold (1 + 1) × 350,000 + 320,000 = 1,020,000 ≥ net income 1,000,000
    expect(result.pensionPayments).toBe(0);
    expect(result.nationalPensionExemption).toEqual({
      requested: true,
      eligible: true,
      applied: true,
      incomeThreshold: 1_020_000,
    });
  });

  it('does not report exemption status outside the National Pension path', () => {
    const employeeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      nationalPensionExemption: true,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const employeeResult = calculateTaxes(employeeInputs);

    // Employees' pension is unaffected by the National Pension exemption request
    expect(employeeResult.pensionPayments).toBe(450_180);
    expect(employeeResult.nationalPensionExemption).toBeUndefined();

    const dependentInputs = {
      ...employeeInputs,
      incomeStreams: [
        { type: 'salary' as const, amount: 1_200_000, frequency: 'annual' as const, id: 'test' },
      ],
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
    };
    const dependentResult = calculateTaxes(dependentInputs);

    // Dependent coverage already pays no pension; the exemption surface stays undefined
    expect(dependentResult.pensionPayments).toBe(0);
    expect(dependentResult.nationalPensionExemption).toBeUndefined();
  });

  it('calculates taxes correctly for employment income with NHI', () => {
    // Test case for employees who work for small employers or are part-time/low income
    // and are therefore enrolled in National Health Insurance instead of employee insurance
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo', // For NHI
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Should pay employment insurance (since it's employment income)
    expect(result.employmentInsurance).toBe(25_623);

    // Should pay NHI premiums (not employee health insurance)
    // NHI should be calculated on net employment income (3,560,000) not gross (5,000,000)
    expect(result.healthInsurance).toBe(395_645);

    // Should pay national pension (not employee pension, since they're on NHI)
    expect(result.pensionPayments).toBe(213_810);

    // Tax calculations should use employment income deduction
    expect(result.netEmploymentIncome).toBe(3_560_000);
    expect(result.nationalIncomeTax).toBe(96_100);
    expect(result.residenceTax.totalResidenceTax).toBe(251_800);

    // Total take-home should reflect employment income with NHI and National Pension
    // NHI calculated on net employment income results in lower premiums and higher take-home
    expect(result.takeHomeIncome).toBe(4_017_022);
  });

  it('calculates taxes correctly with DC plan contributions', () => {
    // Test without DC plan contributions
    const inputsWithoutDcPlan = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const resultWithoutIdeco = calculateTaxes(inputsWithoutDcPlan);

    // Test with 240,000 yen annual iDeCo contributions (20,000 yen monthly)
    const inputsWithIdeco = {
      ...inputsWithoutDcPlan,
      dcPlanContributions: 240_000,
    };
    const resultWithIdeco = calculateTaxes(inputsWithIdeco);

    // iDeCo contributions should reduce taxes
    expect(resultWithIdeco.nationalIncomeTax).toBeLessThan(resultWithoutIdeco.nationalIncomeTax);
    expect(resultWithIdeco.residenceTax.totalResidenceTax).toBeLessThan(
      resultWithoutIdeco.residenceTax.totalResidenceTax,
    );

    // Take-home pay should be higher with iDeCo contributions
    // This is because the tax savings offset part of the contribution
    expect(resultWithIdeco.takeHomeIncome).toBeGreaterThan(resultWithoutIdeco.takeHomeIncome);

    // Verify that the tax savings are calculated correctly
    const incomeTaxSavings =
      resultWithoutIdeco.nationalIncomeTax - resultWithIdeco.nationalIncomeTax;
    const residenceTaxSavings =
      resultWithoutIdeco.residenceTax.totalResidenceTax -
      resultWithIdeco.residenceTax.totalResidenceTax;

    // With 240,000 yen contribution at ~5% marginal tax rate (basic deduction increase reduces taxable income into lower bracket)
    // and around 24,000 yen in residence tax savings (10% rate)
    expect(incomeTaxSavings).equals(12_300);
    expect(residenceTaxSavings).equals(24_000);
  });

  it('calculates taxes correctly with Blue-Filer deduction for business income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          id: '1',
          type: 'business' as const,
          amount: 5_000_000,
        },
      ],
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Net Business Income = 5,000,000 - 650,000 = 4,350,000
    // NHI and Tax should be calculated based on 4,350,000

    // For comparison, let's look at business income of 4,350,000 without deduction
    const inputsReference = {
      ...inputs,
      blueFilerDeduction: 0,
      incomeStreams: [
        {
          id: '1',
          type: 'business' as const,
          amount: 4_350_000,
        },
      ],
    };
    const resultReference = calculateTaxes(inputsReference);

    expect(result.nationalIncomeTax).toBe(resultReference.nationalIncomeTax);
    expect(result.healthInsurance).toBe(resultReference.healthInsurance);
    expect(result.residenceTax.totalResidenceTax).toBe(
      resultReference.residenceTax.totalResidenceTax,
    );

    expect(result.annualIncome).toBe(5_000_000);
    expect(resultReference.annualIncome).toBe(4_350_000);

    // Take Home Income should be higher by the deduction amount (since it's not a real expense)
    // 5M - Tax == 4.35M - Tax + 650k
    expect(result.takeHomeIncome).toBe(resultReference.takeHomeIncome + 650_000);

    // Verify Blue-Filer deduction is returned
    expect(result.businessBlueFilerDeduction).toBe(650_000);
  });
});

describe('calculateNationalIncomeTaxBasicDeduction', () => {
  describe('2026 tiers (R8: 62万 base + temporary additions via Art. 41-16-2)', () => {
    it('returns 1,040,000 yen for income up to 1,320,000 yen (62万 base + 42万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(0, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(1_000_000, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(1_320_000, 2026)).toBe(1_040_000);
    });

    it('returns 1,040,000 yen for income between 1,320,001 and 3,360,000 yen (62万 base + 42万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(1_320_001, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(2_000_000, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(3_360_000, 2026)).toBe(1_040_000);
    });

    it('returns 1,040,000 yen for income between 3,360,001 and 4,890,000 yen (62万 base + 42万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(3_360_001, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(4_000_000, 2026)).toBe(1_040_000);
      expect(calculateNationalIncomeTaxBasicDeduction(4_890_000, 2026)).toBe(1_040_000);
    });

    it('returns 670,000 yen for income between 4,890,001 and 6,550,000 yen (62万 base + 5万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(4_890_001, 2026)).toBe(670_000);
      expect(calculateNationalIncomeTaxBasicDeduction(5_000_000, 2026)).toBe(670_000);
      expect(calculateNationalIncomeTaxBasicDeduction(6_550_000, 2026)).toBe(670_000);
    });

    it('returns 620,000 yen for income between 6,550,001 and 23,500,000 yen (62万 base)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(6_550_001, 2026)).toBe(620_000);
      expect(calculateNationalIncomeTaxBasicDeduction(10_000_000, 2026)).toBe(620_000);
      expect(calculateNationalIncomeTaxBasicDeduction(23_500_000, 2026)).toBe(620_000);
    });

    it('returns 480,000 yen for income between 23,500,001 and 24,000,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(23_500_001, 2026)).toBe(480_000);
      expect(calculateNationalIncomeTaxBasicDeduction(24_000_000, 2026)).toBe(480_000);
    });

    it('returns 320,000 yen for income between 24,000,001 and 24,500,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(24_000_001, 2026)).toBe(320_000);
      expect(calculateNationalIncomeTaxBasicDeduction(24_500_000, 2026)).toBe(320_000);
    });

    it('returns 160,000 yen for income between 24,500,001 and 25,000,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(24_500_001, 2026)).toBe(160_000);
      expect(calculateNationalIncomeTaxBasicDeduction(25_000_000, 2026)).toBe(160_000);
    });

    it('returns 0 yen for income above 25,000,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(25_000_001, 2026)).toBe(0);
      expect(calculateNationalIncomeTaxBasicDeduction(30_000_000, 2026)).toBe(0);
    });

    it('handles negative income correctly', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(-1_000_000, 2026)).toBe(1_040_000);
    });
  });

  describe('2025 tiers (R7: 58万 base + temporary additions via Art. 41-16-2)', () => {
    it('returns 950,000 yen for income up to 1,320,000 yen (58万 base + 37万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(0, 2025)).toBe(950_000);
      expect(calculateNationalIncomeTaxBasicDeduction(1_000_000, 2025)).toBe(950_000);
      expect(calculateNationalIncomeTaxBasicDeduction(1_320_000, 2025)).toBe(950_000);
    });

    it('returns 880,000 yen for income between 1,320,001 and 3,360,000 yen (58万 base + 30万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(1_320_001, 2025)).toBe(880_000);
      expect(calculateNationalIncomeTaxBasicDeduction(2_000_000, 2025)).toBe(880_000);
      expect(calculateNationalIncomeTaxBasicDeduction(3_360_000, 2025)).toBe(880_000);
    });

    it('returns 680,000 yen for income between 3,360,001 and 4,890,000 yen (58万 base + 10万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(3_360_001, 2025)).toBe(680_000);
      expect(calculateNationalIncomeTaxBasicDeduction(4_000_000, 2025)).toBe(680_000);
      expect(calculateNationalIncomeTaxBasicDeduction(4_890_000, 2025)).toBe(680_000);
    });

    it('returns 630,000 yen for income between 4,890,001 and 6,550,000 yen (58万 base + 5万 temp)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(4_890_001, 2025)).toBe(630_000);
      expect(calculateNationalIncomeTaxBasicDeduction(5_000_000, 2025)).toBe(630_000);
      expect(calculateNationalIncomeTaxBasicDeduction(6_550_000, 2025)).toBe(630_000);
    });

    it('returns 580,000 yen for income between 6,550,001 and 23,500,000 yen (58万 base)', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(6_550_001, 2025)).toBe(580_000);
      expect(calculateNationalIncomeTaxBasicDeduction(10_000_000, 2025)).toBe(580_000);
      expect(calculateNationalIncomeTaxBasicDeduction(23_500_000, 2025)).toBe(580_000);
    });

    it('returns 480,000 yen for income between 23,500,001 and 24,000,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(23_500_001, 2025)).toBe(480_000);
      expect(calculateNationalIncomeTaxBasicDeduction(24_000_000, 2025)).toBe(480_000);
    });

    it('returns 0 yen for income above 25,000,000 yen', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(25_000_001, 2025)).toBe(0);
    });

    it('handles negative income correctly', () => {
      expect(calculateNationalIncomeTaxBasicDeduction(-1_000_000, 2025)).toBe(950_000);
    });
  });
});

describe('calculateNationalIncomeTax', () => {
  it('calculates tax correctly for income below 1,950,000 yen', () => {
    expect(calculateNationalIncomeTax(1_500_000)).toBe(76_500); // 1.5M * 5% = 75K, + 2.1% = 76.575K, rounded down to 76.5K
    expect(calculateNationalIncomeTax(1_949_000)).toBe(99_400); // 1.949M * 5% = 97.45K, + 2.1% = 99.497K, rounded down to 99.4K
  });

  it('calculates tax correctly for income between 1,950,000 and 3,300,000 yen', () => {
    expect(calculateNationalIncomeTax(1_950_000)).toBe(99_500); // 1.95M * 10% - 97.5K = 97.5K, + 2.1% = 99.548K, rounded down to 99.5K
    expect(calculateNationalIncomeTax(3_299_000)).toBe(237_200); // 3.299M * 10% - 97.5K = 232.4K, + 2.1% = 237.280K, rounded down to 237.2K
  });

  it('calculates tax correctly for income between 3,300,000 and 6,950,000 yen', () => {
    expect(calculateNationalIncomeTax(3_300_000)).toBe(237_300); // 3.3M * 20% - 427.5K = 232.5K, + 2.1% = 237.383K, rounded down to 237.3K
    expect(calculateNationalIncomeTax(6_949_000)).toBe(982_500); // 6.949M * 20% - 427.5K = 962.3K, + 2.1% = 982.508K, rounded down to 982.5K
  });

  it('calculates tax correctly for income between 6,950,000 and 9,000,000 yen', () => {
    expect(calculateNationalIncomeTax(6_950_000)).toBe(982_700); // 6.95M * 23% - 636K = 962.5K, + 2.1% = 982.713K, rounded down to 982.7K
    expect(calculateNationalIncomeTax(8_999_000)).toBe(1_463_800); // 8.999M * 23% - 636K = 1.43377M, + 2.1% = 1.46388M, rounded down to 1.4638M
  });

  it('calculates tax correctly for income between 9,000,000 and 18,000,000 yen', () => {
    expect(calculateNationalIncomeTax(9_000_000)).toBe(1_464_100); // 9M * 33% - 1.536M = 1.434M, + 2.1% = 1.46414M, rounded down to 1.4641M
    expect(calculateNationalIncomeTax(17_999_000)).toBe(4_496_100); // 17.999M * 33% - 1.536M = 4.40367M, + 2.1% = 4.49615M, rounded down to 4.4961M
  });

  it('calculates tax correctly for income between 18,000,000 and 40,000,000 yen', () => {
    expect(calculateNationalIncomeTax(18_000_000)).toBe(4_496_400); // 18M * 40% - 2.796M = 4.404M, + 2.1% = 4.49648M, rounded down to 4.4964M
    expect(calculateNationalIncomeTax(39_999_000)).toBe(13_480_800); // 39.999M * 40% - 2.796M = 13.2036M, + 2.1% = 13.48088M, rounded down to 13.4808M
  });

  it('calculates tax correctly for income above 40,000,000 yen', () => {
    expect(calculateNationalIncomeTax(40_000_000)).toBe(13_481_200); // 40M * 45% - 4.796M = 13.204M, + 2.1% = 13.48128M, rounded down to 13.4812M
    expect(calculateNationalIncomeTax(50_000_000)).toBe(18_075_700); // 50M * 45% - 4.796M = 17.704M, + 2.1% = 18.07578M, rounded down to 18.0757M
  });

  it('handles zero income correctly', () => {
    expect(calculateNationalIncomeTax(0)).toBe(0);
  });

  it('handles negative income correctly', () => {
    expect(calculateNationalIncomeTax(-1_000_000)).toBe(0); // Negative income is clamped to 0
  });
});

describe('calculateTaxes with Dependent Coverage', () => {
  it('calculates taxes correctly with dependent coverage below threshold', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 1_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // With dependent coverage, no health insurance or pension premiums
    expect(result.healthInsurance).toBe(0);
    expect(result.pensionPayments).toBe(0);

    // Employment insurance is still calculated (FY-blended across calendar 2026:
    // Jan–Mar at FY2025 5.5‰, Apr–Dec at FY2026 5.0‰).
    expect(result.employmentInsurance).toBe(5_127);

    // Income tax and residence tax should still be calculated normally
    // Net income: 1,000,000 - 740,000 = 260,000 (R8 minimum deduction)
    // Social insurance deduction: 0 + 0 + 5,127 = 5,127
    // Taxable income: 260,000 - 5,127 - 1,040,000 = negative, so 0
    expect(result.nationalIncomeTax).toBe(0);
  });

  it('calculates taxes correctly with dependent coverage at threshold', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 1_299_999, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // With dependent coverage, no health insurance or pension premiums
    expect(result.healthInsurance).toBe(0);
    expect(result.pensionPayments).toBe(0);

    // Employment insurance is still calculated (FY-blended across calendar 2026:
    // Jan–Mar at FY2025 5.5‰, Apr–Dec at FY2026 5.0‰).
    expect(result.employmentInsurance).toBe(6_666);
  });

  it('calculates taxes correctly with dependent coverage and long-term care premium eligibility', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 1_200_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age40to59' as const, // Should not matter for dependent coverage
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    // Even with LTC eligibility, dependent coverage has no premiums
    expect(result.healthInsurance).toBe(0);
    expect(result.pensionPayments).toBe(0);
  });

  it('calculates taxes correctly with Custom Provider', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age40to59' as const,
      healthInsuranceProvider: CUSTOM_PROVIDER_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
      customEHIRates: {
        healthInsuranceRate: 5, // 5%
        longTermCareRate: 1, // 1%
      },
    };
    const result = calculateTaxes(inputs);

    // SMR for 5M is 410,000.
    // Health Insurance: 410,000 * 0.05 * 12 = 246,000
    // Long Term Care: 410,000 * 0.01 * 12 = 49,200
    expect(result.healthInsurance).toBe(246_000 + 49_200);
  });

  it('uses manual social insurance amount when enabled', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 500_000,
      incomeYear: 2026,
    };
    const result = calculateTaxes(inputs);

    expect(result.healthInsurance).toBe(0);
    expect(result.pensionPayments).toBe(0);
    expect(result.employmentInsurance).toBe(0);
    expect(result.socialInsuranceOverride).toBe(500_000);

    // Verify take home calculation uses the manual amount
    expect(result.takeHomeIncome).toBe(
      5_000_000 - (result.nationalIncomeTax + result.residenceTax.totalResidenceTax + 500_000),
    );
  });

  it('caps Blue-Filer deduction at the amount of business income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
      blueFilerDeduction: 650_000,
      incomeStreams: [
        {
          id: '1',
          type: 'business' as const,
          amount: 300_000,
        },
      ],
    };
    const result = calculateTaxes(inputs);

    // Deduction (650k) > Income (300k) => Effective deduction should be 300k
    expect(result.businessBlueFilerDeduction).toBe(300_000);

    // Taxable income should be 0
    expect(result.annualIncome).toBe(300_000);
    expect(result.taxableIncomeForNationalIncomeTax).toBe(0);
    expect(result.taxableIncomeForResidenceTax).toBe(0);
    expect(result.nationalIncomeTax).toBe(0);
  });

  it('calculates NHI base correctly with Employment AND Miscellaneous income', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: '1', type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const },
        { id: '2', type: 'miscellaneous' as const, amount: 1_000_000 },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. Validate Total Annual Income: 3M + 1M = 4M
    expect(result.annualIncome).toBe(4_000_000);

    // 2. Validate Net Employment Income
    // Deduction for 3M (R8): floor(3M * 0.7) - 80k = 2.1M - 80k = 2.02M
    expect(result.netEmploymentIncome).toBe(2_020_000);

    // 3. Validate Total Net Income (The base for NHI)
    // Total Net = Net Employment (2.02M) + Misc (1M) = 3.02M
    expect(result.totalNetIncome).toBe(3_020_000);

    // 4. Validate NHI Premium is calculated broadly correctly (non-zero)
    // Base = 3.02M - 430k = 2.59M
    // Rough calc: 2.59M * ~10% = ~260k.
    expect(result.healthInsurance).toBeGreaterThan(200_000);
  });
});

describe('Commuting Allowance', () => {
  it('is non-taxable up to 150,000 JPY/month but subject to social insurance', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 300_000, frequency: 'monthly' as const, id: 's1' },
        {
          type: 'commutingAllowance' as const,
          amount: 150_000,
          frequency: 'monthly' as const,
          id: 'c1',
        }, // at the cap: wholly non-taxable
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. Social Insurance Base
    // Salary 300k + Commuting 150k = 450k
    // Compare with 450k salary
    const inputsComparison = {
      ...inputs,
      incomeStreams: [
        { type: 'salary' as const, amount: 450_000, frequency: 'monthly' as const, id: 's2' },
      ],
    };
    const resultComparison = calculateTaxes(inputsComparison);

    expect(result.healthInsurance).toBe(resultComparison.healthInsurance);
    expect(result.pensionPayments).toBe(resultComparison.pensionPayments);

    // 2. Income Tax Base
    // 給与等の収入金額 is the 300k salary alone, so 給与所得 matches a salary-only filer's
    const inputsTaxableEquivalent = {
      ...inputs,
      incomeStreams: [
        { type: 'salary' as const, amount: 300_000, frequency: 'monthly' as const, id: 's3' },
      ],
    };
    const resultTaxableEquivalent = calculateTaxes(inputsTaxableEquivalent);

    expect(result.netEmploymentIncome).toBe(resultTaxableEquivalent.netEmploymentIncome);

    // Same 給与所得 as that filer, but social insurance on the 450k base gives a larger
    // 社会保険料控除, so the tax is lower.
    expect(result.nationalIncomeTax).toBeLessThan(resultTaxableEquivalent.nationalIncomeTax);

    expect(result.commutingAllowance).toBe(150_000 * 12);
  });

  it('rejects an allowance above the non-taxable cap, which belongs in salary', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 300_000, frequency: 'monthly' as const, id: 's1' },
        {
          type: 'commutingAllowance' as const,
          amount: 200_000,
          frequency: 'monthly' as const,
          id: 'c1',
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    expect(() => calculateTaxes(inputs)).toThrow(/non-taxable cap/);
  });

  it('handles 6-month pass correctly', () => {
    // 6-month pass costs 120,000 (20,000/month equivalent).
    // Should be fully non-taxable.
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 300_000, frequency: 'monthly' as const, id: 's1' },
        {
          type: 'commutingAllowance' as const,
          amount: 120_000,
          frequency: '6-months' as const,
          id: 'c1',
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // Annual Commuting: 120,000 * 2 = 240,000, wholly non-taxable at 20k/month
    expect(result.commutingAllowance).toBe(240_000);
  });
});

describe('Additional income deductions (life, earthquake, medical, other)', () => {
  const baseSalaryInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary' as const, amount: 8_000_000, frequency: 'annual' as const, id: 's1' },
    ],
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  };

  it('subtracts insurance deductions from both taxable incomes without touching 調整控除', () => {
    const base = calculateTaxes(baseSalaryInputs);
    const withDeductions = calculateTaxes({
      ...baseSalaryInputs,
      lifeInsurance: { generalNew: 100_000, medicalCareNew: 0, pensionNew: 100_000 },
      earthquakeInsurance: { earthquake: 50_000, longTermOld: 0 },
    });

    // life 80k/56k + earthquake 50k/25k = 130k national, 81k residence
    expect(withDeductions.additionalDeductions.national).toBe(130_000);
    expect(withDeductions.additionalDeductions.residence).toBe(81_000);
    expect(withDeductions.additionalDeductions.items.map(i => i.key)).toEqual([
      'lifeInsurance',
      'earthquakeInsurance',
    ]);

    // Both taxable incomes drop by exactly the per-tax total (the amounts are multiples of 1,000).
    expect(
      base.taxableIncomeForNationalIncomeTax! - withDeductions.taxableIncomeForNationalIncomeTax!,
    ).toBe(130_000);
    expect(base.taxableIncomeForResidenceTax! - withDeductions.taxableIncomeForResidenceTax!).toBe(
      81_000,
    );

    // These are 物的控除, so the residence 調整控除 (personal deduction difference) is unchanged.
    expect(withDeductions.residenceTax.personalDeductionDifference).toBe(
      base.residenceTax.personalDeductionDifference,
    );

    expect(withDeductions.nationalIncomeTax).toBeLessThan(base.nationalIncomeTax);
    expect(withDeductions.residenceTax.totalResidenceTax).toBeLessThan(
      base.residenceTax.totalResidenceTax,
    );
  });

  it('applies the medical expense income floor and reduces both taxes equally', () => {
    const base = calculateTaxes(baseSalaryInputs);
    const withMedical = calculateTaxes({
      ...baseSalaryInputs,
      medicalExpenses: { paid: 350_000, reimbursed: 100_000 },
    });

    // netIncome 6,100,000 → floor min(¥100k, 5% × 6.1M = ¥305k) = ¥100k → 250k − 100k = ¥150k.
    expect(withMedical.additionalDeductions.national).toBe(150_000);
    expect(withMedical.additionalDeductions.residence).toBe(150_000);
    expect(withMedical.additionalDeductions.items).toHaveLength(1);
    expect(withMedical.additionalDeductions.items[0]!.key).toBe('medical');

    expect(
      base.taxableIncomeForNationalIncomeTax! - withMedical.taxableIncomeForNationalIncomeTax!,
    ).toBe(150_000);
    expect(base.taxableIncomeForResidenceTax! - withMedical.taxableIncomeForResidenceTax!).toBe(
      150_000,
    );
  });

  it('lowers the furusato nozei limit when residence tax falls', () => {
    const base = calculateTaxes(baseSalaryInputs, { furusato: 'limitOnly' });
    const withDeductions = calculateTaxes(
      {
        ...baseSalaryInputs,
        lifeInsurance: { generalNew: 100_000, medicalCareNew: 80_000, pensionNew: 100_000 },
        earthquakeInsurance: { earthquake: 50_000, longTermOld: 0 },
      },
      { furusato: 'limitOnly' },
    );

    expect(withDeductions.furusatoLimit).toBeLessThan(base.furusatoLimit);
  });

  it('subtracts deductions before the home loan credit, shifting it toward the residence spillover', () => {
    // A credit larger than the income tax pins appliedToIncomeTax to the income-tax base. Adding
    // 物的控除 lowers that base, so appliedToIncomeTax must strictly fall and the residence spillover
    // must not decrease — which can only happen if the deductions are applied before the credit.
    const creditOnly = calculateTaxes({
      ...baseSalaryInputs,
      homeLoanTaxCredit: { creditAmount: 800_000, moveInYear: 2024 },
    });
    const withDeductions = calculateTaxes({
      ...baseSalaryInputs,
      homeLoanTaxCredit: { creditAmount: 800_000, moveInYear: 2024 },
      lifeInsurance: { generalNew: 100_000, medicalCareNew: 80_000, pensionNew: 100_000 },
      earthquakeInsurance: { earthquake: 50_000, longTermOld: 0 },
      medicalExpenses: { paid: 600_000, reimbursed: 0 },
    });

    expect(creditOnly.homeLoanTaxCredit).toBeDefined();
    expect(withDeductions.homeLoanTaxCredit!.appliedToIncomeTax).toBeLessThan(
      creditOnly.homeLoanTaxCredit!.appliedToIncomeTax,
    );
    expect(withDeductions.homeLoanTaxCredit!.appliedToResidenceTax).toBeGreaterThanOrEqual(
      creditOnly.homeLoanTaxCredit!.appliedToResidenceTax,
    );
  });

  it('raises the 一般 life-insurance income-tax cap to ¥60,000 for a 2026 household with a <23 dependent', () => {
    const withChild = {
      ...baseSalaryInputs,
      dependents: [
        makeDependent({
          id: 'c1',
          ageRange: '20to22',
          isSameHousehold: true,
        }),
      ],
      lifeInsurance: { generalNew: 120_000, medicalCareNew: 0, pensionNew: 0 },
    };
    const lifeNational = (inp: typeof withChild) =>
      calculateTaxes(inp).additionalDeductions.items.find(i => i.key === 'lifeInsurance')!.national;

    // With a <23 dependent in 2026 the 一般 (new) income-tax cap is ¥60,000; without it, ¥40,000.
    expect(lifeNational(withChild)).toBe(60_000);
    expect(lifeNational({ ...withChild, dependents: [] })).toBe(40_000);
    // Residence tax is never affected by the measure.
    expect(
      calculateTaxes(withChild).additionalDeductions.items.find(i => i.key === 'lifeInsurance')!
        .residence,
    ).toBe(28_000);
  });
});

describe('RSU (Restricted Stock Unit) income', () => {
  it('calculates foreign RSU income only correctly', () => {
    // RSU foreign income of 2M should be subject to employment income deduction
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 2_000_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. RSU is employment income, so it goes through employment income deduction
    // Gross EI = 2M (below 2.2M): Net = 2M - 740k = 1.26M
    expect(result.netEmploymentIncome).toBe(1_260_000);

    // 2. RSU should be included in total net income
    expect(result.totalNetIncome).toBe(1_260_000);

    // 3. RSU should NOT be in social insurance bases (no salary/bonus/commuting allowance)
    // With 0 salary income, health insurance base for SMR is 0
    // Foreign RSU does NOT contribute to social insurance premium base
    expect(result.healthInsurance).toBeLessThan(40_000); // Minimal premium for 0 salary base

    // 4. Pension should also not include RSU in its base
    expect(result.pensionPayments).toBeLessThan(110_000);

    // 5. Employment insurance requires employment via salary/bonus
    expect(result.employmentInsurance).toBe(0);

    // 6. Income tax should apply
    expect(result.nationalIncomeTax).toBeGreaterThan(0);
  });

  it('calculates salary + RSU foreign income correctly', () => {
    // Salary 3M + RSU 2M should both go through employment income deduction
    // But RSU should NOT be in social insurance base
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const },
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 2_000_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. Total annual income: 3M + 2M = 5M
    expect(result.annualIncome).toBe(5_000_000);

    // 2. Gross employment income: 3M + 2M = 5M (for employment income deduction)
    // 5M is in 3.6M-6.6M range: Net = 5M * 0.8 - 440k = 3.56M
    expect(result.netEmploymentIncome).toBe(3_560_000);

    // 3. Total net income should include both
    expect(result.totalNetIncome).toBe(3_560_000);

    // 4. Social insurance should be based on SALARY ONLY (3M)
    // Not on salary + RSU
    // SMR for 3M / 12 = 250k: should be Grade 27 (SMR 500k bracket)
    // Monthly premium: 500k * rates, approx 118,920
    expect(result.healthInsurance).toBeLessThan(170_000); // Less than if using 5M base

    // 5. Pension should also be based on salary only
    // Monthly: 500k * 18.3% * 0.5 = 45,750 per month
    expect(result.pensionPayments).toBeLessThan(300_000);

    // 6. Employment insurance should be based on salary only
    // 3M salary base, FY-blended 2026 employment insurance (≈ 15.4k)
    expect(result.employmentInsurance).toBe(15_375);

    // 7. Income tax should be applied to full net income
    expect(result.nationalIncomeTax).toBeGreaterThan(0);
  });

  it('calculates salary + bonus + RSU foreign income correctly', () => {
    // Salary 2M + Bonus 1M + RSU 1.5M
    // All three should go through employment income deduction
    // But only salary/bonus in social insurance base
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 2_000_000, frequency: 'annual' as const },
        { id: 'b1', type: 'bonus' as const, amount: 1_000_000, month: 5 },
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 1_500_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. Total annual income: 2M + 1M + 1.5M = 4.5M
    expect(result.annualIncome).toBe(4_500_000);

    // 2. Gross employment income for deduction: 2M + 1M + 1.5M = 4.5M
    // 4.5M is in 3.6M-6.6M range: Net = 4.5M * 0.8 - 440k = 3.16M
    expect(result.netEmploymentIncome).toBe(3_160_000);

    // 3. Social insurance base should be 2M + 1M = 3M (NO RSU)
    // SMR for 3M / 12 ≈ 250k
    expect(result.healthInsurance).toBeGreaterThan(100_000);
    expect(result.healthInsurance).toBeLessThan(240_000);

    // 4. Pension also based on 3M salary + bonus
    expect(result.pensionPayments).toBeGreaterThan(200_000);
    expect(result.pensionPayments).toBeLessThan(350_000);
  });

  it('RSU foreign income with NHI includes RSU in net income base', () => {
    // With NHI, RSU should be included in the net income that forms the NHI base
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 2_000_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // 1. Total net income: RSU 2M below 2.2M: Net = 2M - 740k = 1.26M
    expect(result.totalNetIncome).toBe(1_260_000);

    // 2. NHI is based on total net income (including RSU)
    expect(result.healthInsurance).toBeGreaterThan(0);

    // 3. Pension is National Pension (3 months FY2025 + 9 months FY2026)
    expect(result.pensionPayments).toBe(213_810);

    // 4. No employment insurance for NHI (NHI people don't have employment insurance)
    expect(result.employmentInsurance).toBe(0);
  });

  it('calculateNetIncomeComponents includes RSU in employment income deduction', () => {
    // RSU 2M should receive employment income deduction
    // 2M below 2.2M: Net = 2M - 740k = 1.26M
    const incomeStreams = [
      {
        type: 'stockCompensation' as const,
        amount: 2_000_000,
        issuerDomicile: 'foreign' as const,
        id: 'rsu1',
      },
    ];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).totalNetIncome,
    ).toBe(1_260_000);
  });

  it('calculateNetIncomeComponents includes RSU with salary correctly', () => {
    // Salary 3M + RSU 2M
    // Gross EI: 5M, 5M in 3.6M-6.6M range: Net = 5M * 0.8 - 440k = 3.56M
    const incomeStreams = [
      { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
      {
        type: 'stockCompensation' as const,
        amount: 2_000_000,
        issuerDomicile: 'foreign' as const,
        id: 'rsu1',
      },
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

  it('supports multiple stock compensation streams and sums them in tax calculations', () => {
    const inputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const },
        {
          id: 'sc1',
          type: 'stockCompensation' as const,
          amount: 1_200_000,
          issuerDomicile: 'foreign' as const,
        },
        {
          id: 'sc2',
          type: 'stockCompensation' as const,
          amount: 800_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const result = calculateTaxes(inputs);

    // Annual total includes both stock compensation streams
    expect(result.annualIncome).toBe(5_000_000);

    // Net employment income is based on salary + stock compensation (5M total)
    // 5M in 3.6M-6.6M range: Net = 5M * 0.8 - 440k = 3.56M
    expect(result.netEmploymentIncome).toBe(3_560_000);
    expect(result.totalNetIncome).toBe(3_560_000);

    // Social insurance should still be based on salary-only remuneration base
    expect(result.healthInsurance).toBeLessThan(240_000);
    expect(result.pensionPayments).toBeLessThan(550_000);
  });

  it('calculateNetIncomeComponents sums multiple stock compensation streams', () => {
    const incomeStreams = [
      {
        type: 'stockCompensation' as const,
        amount: 1_200_000,
        issuerDomicile: 'foreign' as const,
        id: 'sc1',
      },
      {
        type: 'stockCompensation' as const,
        amount: 800_000,
        issuerDomicile: 'foreign' as const,
        id: 'sc2',
      },
    ];

    // Combined 2M below 2.2M: net = 2M - 740k = 1.26M
    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).totalNetIncome,
    ).toBe(1_260_000);
  });
});

describe('所得金額調整控除 (income amount adjustment deduction) integration', () => {
  const childUnder23: Dependent = makeDependent({
    id: 'c1',
    relationship: 'child',
    ageRange: '20to22',
    isSameHousehold: false,
  });
  const adultChild: Dependent = makeDependent({
    id: 'c2',
    relationship: 'child',
    ageRange: '23to39',
    isSameHousehold: false,
  });

  const baseInputs = (dependents: Dependent[]) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { id: 's1', type: 'salary' as const, amount: 22_000_000, frequency: 'annual' as const },
    ],
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents,
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  it('reduces 給与所得 / 合計所得金額 by the adjustment for the worked example (¥22M salary, child under 23)', () => {
    const result = calculateTaxes(baseInputs([childUnder23]));

    // 給与所得控除: 22M - 1.95M = 20.05M; 所得金額調整控除: (10M - 8.5M) × 10% = 150k
    expect(result.incomeAdjustmentDeduction).toBe(150_000);
    expect(result.netEmploymentIncome).toBe(19_900_000);
    expect(result.totalNetIncome).toBe(19_900_000);
  });

  it('does NOT apply at or below ¥8,500,000 of salary even with a qualifying dependent', () => {
    const inputs = baseInputs([childUnder23]);
    const result = calculateTaxes({
      ...inputs,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 8_400_000, frequency: 'annual' as const },
      ],
    });

    expect(result.incomeAdjustmentDeduction).toBe(0);
  });

  it('does NOT apply when the only dependent is 23 or older without special disability', () => {
    const result = calculateTaxes(baseInputs([adultChild]));

    expect(result.incomeAdjustmentDeduction).toBe(0);
    expect(result.netEmploymentIncome).toBe(20_050_000);
    expect(result.totalNetIncome).toBe(20_050_000);
  });

  it('does NOT apply with no dependents', () => {
    const result = calculateTaxes(baseInputs([]));

    expect(result.incomeAdjustmentDeduction).toBe(0);
    expect(result.totalNetIncome).toBe(20_050_000);
  });

  it('lets the adjustment bring 合計所得金額 under the ¥20M home-loan-credit limit (the bug in #344)', () => {
    // With the qualifying child, 合計所得金額 = 19.9M ≤ 20M, so the credit applies.
    const eligible = calculateTaxes({
      ...baseInputs([childUnder23]),
      homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 200_000 },
    });

    expect(eligible.totalNetIncome).toBe(19_900_000);
    expect(eligible.homeLoanTaxCredit?.availableCredit).toBe(200_000);
    expect(eligible.homeLoanTaxCredit?.appliedToIncomeTax).toBe(200_000);

    // Without a qualifying dependent, 合計所得金額 = 20.05M > 20M, so the credit is denied.
    const denied = calculateTaxes({
      ...baseInputs([adultChild]),
      homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 200_000 },
    });

    expect(denied.totalNetIncome).toBe(20_050_000);
    expect(denied.homeLoanTaxCredit?.availableCredit).toBe(0);
    expect(denied.homeLoanTaxCredit?.warnings[0]).toContain('eligibility limit');
  });

  it('calculateNetIncomeComponents applies the adjustment when given qualifying dependents', () => {
    const incomeStreams = [
      { id: 's1', type: 'salary' as const, amount: 22_000_000, frequency: 'annual' as const },
    ];

    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [childUnder23],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).totalNetIncome,
    ).toBe(19_900_000);
    // No dependents argument → no adjustment (backward compatible).
    expect(
      calculateNetIncomeComponents(
        incomeStreams,
        2026,
        'age20to39',
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).totalNetIncome,
    ).toBe(20_050_000);
  });
});

describe('grossEmploymentIncome (canonical gross for the Net Employment Income tooltip)', () => {
  const baseInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    ageRange: 'age20to39' as const,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  };

  it('sums salary, bonus and stock compensation, leaving out the commuting allowance', () => {
    const result = calculateTaxes({
      ...baseInputs,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 6_000_000, frequency: 'annual' as const },
        // At the non-taxable cap, so none of it is 給与等の収入金額
        {
          id: 'c1',
          type: 'commutingAllowance' as const,
          amount: 150_000,
          frequency: 'monthly' as const,
        },
        { id: 'b1', type: 'bonus' as const, amount: 1_000_000, month: 5 },
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 4_000_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
    });

    // 6,000,000 + 1,000,000 + 4,000,000 = 11,000,000
    expect(result.grossEmploymentIncome).toBe(11_000_000);
    expect(result.salaryIncome).toBe(6_000_000);
    expect(result.bonusIncome).toBe(1_000_000);

    // The tooltip derives 給与所得控除 as gross − net − adjustment. With the canonical gross this is
    // the real (capped) deduction and is never negative.
    const employmentIncomeDeduction =
      result.grossEmploymentIncome -
      (result.netEmploymentIncome ?? 0) -
      (result.incomeAdjustmentDeduction ?? 0);

    expect(employmentIncomeDeduction).toBe(1_950_000);
    expect(employmentIncomeDeduction).toBeGreaterThanOrEqual(0);
  });

  it('includes stock compensation so the RSU + NHI scenario has no negative deduction', () => {
    // Pre-fix, the Social Insurance tab omitted stock compensation from its gross, so the derived
    // deduction (gross − net) went negative for large RSUs (6M gross < 8.05M net).
    const result = calculateTaxes({
      ...baseInputs,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 6_000_000, frequency: 'annual' as const },
        {
          id: 'rsu1',
          type: 'stockCompensation' as const,
          amount: 4_000_000,
          issuerDomicile: 'foreign' as const,
        },
      ],
    });

    expect(result.grossEmploymentIncome).toBe(10_000_000); // 6M salary + 4M RSU (NOT 6M)
    expect(result.netEmploymentIncome).toBe(8_050_000); // 10M − 1.95M cap
    expect(result.grossEmploymentIncome - (result.netEmploymentIncome ?? 0)).toBe(1_950_000);
  });

  it('is 0 when there is no employment income', () => {
    const result = calculateTaxes({
      ...baseInputs,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      incomeStreams: [{ id: 'm1', type: 'miscellaneous' as const, amount: 3_000_000 }],
    });

    expect(result.grossEmploymentIncome).toBe(0);
  });
});

describe('home loan credit spillover vs. a residence tax that levies no 所得割', () => {
  // The spillover is deducted from the residence-tax 所得割 (地方税法附則第5条の4の2), so a year
  // with no 所得割 absorbs none of it. Both 非課税 paths in calculateResidenceTax are covered:
  // 所得割・均等割とも非課税, and 均等割のみ課税 (所得割が非課税).
  const underSixteen = (id: string): Dependent =>
    makeDependent({
      id,
      ageRange: '6to15',
      healthInsurance: 'non_nhi',
    });

  const householdWithSalary = (amount: number) =>
    calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 's1', type: 'salary' as const, amount, frequency: 'annual' as const }],
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [underSixteen('d1'), underSixteen('d2'), underSixteen('d3')],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
      homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 300_000 },
    });

  it('applies no spillover when residence tax is fully 非課税', () => {
    // 合計所得金額 1,670,000 ≤ the 1,710,000 均等割 exemption limit for three qualified
    // dependents, so no residence tax at all is levied.
    const result = householdWithSalary(2_400_000);

    expect(result.residenceTax.totalResidenceTax).toBe(0);

    const credit = result.homeLoanTaxCredit!;

    // The rate cap still has ¥7,200 of statutory headroom (5% × the ¥144,000 income-tax taxable
    // total income), but no 所得割 exists for the spillover to reduce.
    expect(credit.residenceTaxSpilloverCap?.incomeRateCap).toBe(7_200);
    expect(credit.residenceTaxSpilloverCap?.residenceIncomeBasedCap).toBe(0);
    expect(credit.appliedToResidenceTax).toBe(0);
    expect(credit.appliedToIncomeTax).toBe(7_200);
    expect(credit.unusedCredit).toBe(292_800); // the whole credit bar the ¥7,200 of income tax
    expect(credit.warnings[0]).toContain('所得割');
    // No spillover means no pre-credit 所得割 row for the Taxes tab to show.
    expect(result.residenceTaxIncomeBasedBeforeHomeLoanCredit).toBeUndefined();
  });

  it('applies no spillover when only the 均等割 is levied', () => {
    // 合計所得金額 1,740,000 is above the ¥1,710,000 均等割 limit but at or below the ¥1,820,000
    // 所得割 limit, so residence tax is the ¥5,000 per-capita portion alone.
    const result = householdWithSalary(2_600_000);

    expect(result.residenceTax.totalResidenceTax).toBe(5_000);
    expect(result.residenceTax.perCapitaTax).toBe(5_000);
    expect(
      result.residenceTax.city.cityIncomeTax + result.residenceTax.prefecture.prefecturalIncomeTax,
    ).toBe(0);

    const credit = result.homeLoanTaxCredit!;

    expect(credit.residenceTaxSpilloverCap?.incomeRateCap).toBe(13_400);
    expect(credit.residenceTaxSpilloverCap?.residenceIncomeBasedCap).toBe(0);
    // The credit must not reach the 均等割: residence tax stays at the full ¥5,000.
    expect(credit.appliedToResidenceTax).toBe(0);
    expect(credit.unusedCredit).toBe(300_000 - credit.appliedToIncomeTax);
  });

  it('still spills over once a 所得割 is actually levied', () => {
    // One step up in salary crosses the 所得割 limit, and the spillover resumes — the clamp is
    // driven by the 所得割 levied, not by the presence of a home loan credit.
    const result = householdWithSalary(2_750_000);
    const incomeBased =
      result.residenceTax.city.cityIncomeTax + result.residenceTax.prefecture.prefecturalIncomeTax;
    const credit = result.homeLoanTaxCredit!;

    expect(credit.residenceTaxSpilloverCap!.residenceIncomeBasedCap).toBeGreaterThan(0);
    expect(credit.appliedToResidenceTax).toBe(18_000); // the ¥18,000 rate cap binds, not the 所得割
    // The pre-credit 所得割 row reconciles with the post-credit portion shown in the Taxes tab.
    expect(result.residenceTaxIncomeBasedBeforeHomeLoanCredit! - incomeBased).toBe(
      credit.appliedToResidenceTax,
    );
  });

  it('applies no spillover when residence tax is fully 非課税 via 未成年者 exemption', () => {
    // A minor (under 18) with 合計所得金額 ≤ 1,350,000 (salary ¥2,050,000 − ¥740,000 deduction =
    // ¥1,310,000) is exempt from residence tax (地方税法第295条第1項第2号). Income tax is still levied
    // on the ¥100,000 taxable income (absorbing ¥5,000 of credit), and the rate cap has ¥5,000 of
    // statutory headroom, but residence tax 所得割 is ¥0.
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 2_050_000, frequency: 'annual' as const },
      ],
      ageRange: 'under18',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
      homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 300_000 },
    });

    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.residenceTax.nonTaxableStatus).toBe('minor');

    const credit = result.homeLoanTaxCredit!;

    expect(credit.appliedToIncomeTax).toBe(5_050);
    expect(credit.residenceTaxSpilloverCap?.incomeRateCap).toBe(5_050);
    expect(credit.residenceTaxSpilloverCap?.residenceIncomeBasedCap).toBe(0);
    expect(credit.appliedToResidenceTax).toBe(0);
    expect(credit.unusedCredit).toBe(294_950);
    expect(credit.warnings[0]).toContain('所得割');
    expect(result.residenceTaxIncomeBasedBeforeHomeLoanCredit).toBeUndefined();
  });
});

describe('totalSocialInsurancePaid', () => {
  it('sums all social insurance components including household NHI paid by taxpayer', () => {
    const total = totalSocialInsurancePaid({
      healthInsurance: 300_000,
      pensionPayments: 400_000,
      employmentInsurance: 30_000,
      longTermCareCategory1Premium: 50_000,
      householdNHIPremiumPaidByTaxpayer: 120_000,
    });

    expect(total).toBe(900_000);
  });

  it('handles undefined optional components gracefully', () => {
    const total = totalSocialInsurancePaid({
      healthInsurance: 200_000,
      pensionPayments: 200_000,
    });

    expect(total).toBe(400_000);
  });

  it('returns socialInsuranceOverride when present, ignoring individual premium components', () => {
    const total = totalSocialInsurancePaid({
      healthInsurance: 0,
      pensionPayments: 0,
      employmentInsurance: 0,
      longTermCareCategory1Premium: 0,
      householdNHIPremiumPaidByTaxpayer: 0,
      socialInsuranceOverride: 500_000,
    });

    expect(total).toBe(500_000);
  });

  it('returns socialInsuranceOverride even when calculated components are non-zero', () => {
    const total = totalSocialInsurancePaid({
      healthInsurance: 300_000,
      pensionPayments: 400_000,
      socialInsuranceOverride: 600_000,
    });

    expect(total).toBe(600_000);
  });
});

describe('household NHI integration in calculateTaxes', () => {
  const baseInputs: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ id: 'salary', type: 'salary', amount: 6_000_000, frequency: 'annual' }],
    ageRange: 'age40to59',
    healthInsuranceProvider: DEFAULT_PROVIDER, // Kyokai Kenpo
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  };

  it('assesses household NHI for EHI employee as deemed head and deducts under 所法74条②一', () => {
    // Cohabiting spouse enrolled in NHI with ¥0 income
    const spouse: Dependent = makeSpouse({
      id: 'spouse',
      ageRange: '40to59',
      isClaimedAsDependent: false, // Not claimed as tax dependent
      healthInsurance: 'nhi',
    });

    const withoutHouseholdNHI = calculateTaxes(baseInputs);

    const withHouseholdNHI = calculateTaxes({
      ...baseInputs,
      dependents: [spouse],
      nhiPaymentAttribution: 'fullHousehold',
    });

    // 1. householdNHIPremiumPaidByTaxpayer should be populated
    expect(withHouseholdNHI.householdNHIPremiumPaidByTaxpayer).toBeGreaterThan(0);

    const nhiPremium = withHouseholdNHI.householdNHIPremiumPaidByTaxpayer!;

    // 2. Summary should record household composition
    expect(withHouseholdNHI.nhiHousehold).toBeDefined();
    expect(withHouseholdNHI.nhiHousehold!.isDeemedHead).toBe(true);
    expect(withHouseholdNHI.nhiHousehold!.insuredCount).toBe(1);

    // 3. totalSocialInsurancePaid must increase by exactly the household NHI premium
    expect(totalSocialInsurancePaid(withHouseholdNHI)).toBe(
      totalSocialInsurancePaid(withoutHouseholdNHI) + nhiPremium,
    );

    // 4. Taxable base decreases, lowering national income tax, residence tax, and take-home pay
    expect(withHouseholdNHI.nationalIncomeTaxBase).toBeLessThan(
      withoutHouseholdNHI.nationalIncomeTaxBase!,
    );
    expect(withHouseholdNHI.nationalIncomeTax).toBeLessThan(withoutHouseholdNHI.nationalIncomeTax);
    expect(withHouseholdNHI.residenceTax.totalResidenceTax).toBeLessThan(
      withoutHouseholdNHI.residenceTax.totalResidenceTax,
    );
    expect(withHouseholdNHI.takeHomeIncome).toBeLessThan(withoutHouseholdNHI.takeHomeIncome);
  });

  it('allows EHI deemed head to attribute none of spouse NHI to taxpayer return', () => {
    const spouse: Dependent = makeSpouse({
      id: 'spouse',
      ageRange: '40to59',
      isClaimedAsDependent: false,
      healthInsurance: 'nhi',
    });

    const withoutHouseholdNHI = calculateTaxes(baseInputs);

    const withNoAttribution = calculateTaxes({
      ...baseInputs,
      dependents: [spouse],
      nhiPaymentAttribution: 'none',
    });

    // Taxpayer pays 0 of the spouse's NHI, leaving social insurance and take-home pay unchanged
    expect(withNoAttribution.householdNHIPremiumPaidByTaxpayer).toBe(0);
    expect(withNoAttribution.nhiHousehold!.householdTotal).toBeGreaterThan(0);
    expect(totalSocialInsurancePaid(withNoAttribution)).toBe(
      totalSocialInsurancePaid(withoutHouseholdNHI),
    );
    expect(withNoAttribution.takeHomeIncome).toBe(withoutHouseholdNHI.takeHomeIncome);
  });

  it('assesses household NHI for 75+ Latter-Stage Elderly taxpayer as deemed head', () => {
    const elderlyInputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          id: 'pension',
          type: 'publicPension',
          amount: 2_500_000,
          payerDomicile: 'domestic',
          foreignTax: 0,
        },
      ],
      ageRange: 'age75plus',
      healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
      region: 'Tokyo',
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '70to74',
          isClaimedAsDependent: false,
          healthInsurance: 'nhi',
        }),
      ],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const results = calculateTaxes(elderlyInputs);

    // Taxpayer is on Latter-Stage Elderly, but household NHI is levied for spouse
    expect(results.healthInsurance).toBeGreaterThan(0); // Latter-Stage Elderly premium
    expect(results.householdNHIPremiumPaidByTaxpayer).toBeGreaterThan(0); // Household NHI for spouse
    expect(totalSocialInsurancePaid(results)).toBe(
      results.healthInsurance +
        results.householdNHIPremiumPaidByTaxpayer! +
        results.pensionPayments +
        (results.longTermCareCategory1Premium ?? 0),
    );
  });

  it('respects fullHousehold and none attributions for NHI-enrolled taxpayer', () => {
    const nhiBaseInputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'biz', type: 'business', amount: 5_000_000 }],
      ageRange: 'age40to59',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo-Setagaya',
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '40to59',
          // Net employment income 450,000 (1,190,000 - 740,000)
          income: {
            grossEmploymentIncome: 1_190_000,
            grossPublicPensionIncome: 0,
            otherNetIncome: 0,
          },
          isClaimedAsDependent: false,
          healthInsurance: 'nhi',
        }),
      ],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const resFull = calculateTaxes({ ...nhiBaseInputs, nhiPaymentAttribution: 'fullHousehold' });
    const resNone = calculateTaxes({ ...nhiBaseInputs, nhiPaymentAttribution: 'none' });

    // Household totals should be identical
    expect(resFull.nhiHousehold!.householdTotal).toBe(resNone.nhiHousehold!.householdTotal);

    // fullHousehold: taxpayer pays 100% of household total
    expect(resFull.healthInsurance).toBe(resFull.nhiHousehold!.householdTotal);

    // none: taxpayer pays 0
    expect(resNone.healthInsurance).toBe(0);
  });
});

describe('Family National Pension (国民年金) payments and 社会保険料控除 (所法第74条第2項第1号)', () => {
  const baseSalariedParent: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ id: 'sal', type: 'salary', amount: 8_000_000, frequency: 'annual' }],
    ageRange: 'age40to59',
    healthInsuranceProvider: 'KyokaiKenpo',
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  };

  it('deducts statutory 2026 National Pension (¥213,810) paid for a non-cohabiting 20–22 university student child', () => {
    // 2026 statutory annual National Pension = 3 * 17,510 + 9 * 17,920 = 213,810
    const studentBase = makeDependent({
      id: 'student',
      relationship: 'child',
      ageRange: '20to22',
      isSameHousehold: false, // Living apart in another city for university
      isClaimedAsDependent: true,
    });

    const withoutPension = calculateTaxes(
      {
        ...baseSalariedParent,
        dependents: [{ ...studentBase, taxpayerPaysNationalPension: false }],
      },
      { furusato: 'limitOnly' },
    );
    const withPension = calculateTaxes(
      {
        ...baseSalariedParent,
        dependents: [{ ...studentBase, taxpayerPaysNationalPension: true }],
      },
      { furusato: 'limitOnly' },
    );

    expect(withoutPension.familyNationalPension).toBeUndefined();
    expect(withPension.familyNationalPension).toBe(213_810);
    expect(withPension.familyNationalPensionBreakdown).toEqual([
      { id: 'student', relationship: 'child', amount: 213_810, isCustomAmount: false },
    ]);

    // Taxpayer's own Employees' Pension is unchanged
    expect(withPension.pensionPayments).toBe(withoutPension.pensionPayments);

    // Social insurance total rises by exactly ¥213,810
    expect(totalSocialInsurancePaid(withPension)).toBe(
      totalSocialInsurancePaid(withoutPension) + 213_810,
    );

    // Taxable income drops, lowering both national income tax and residence tax, and Furusato limit
    expect(withPension.taxableIncomeForNationalIncomeTax!).toBeLessThan(
      withoutPension.taxableIncomeForNationalIncomeTax!,
    );
    expect(withPension.taxableIncomeForResidenceTax!).toBeLessThan(
      withoutPension.taxableIncomeForResidenceTax!,
    );
    expect(withPension.nationalIncomeTax).toBeLessThan(withoutPension.nationalIncomeTax);
    expect(withPension.residenceTax.totalResidenceTax).toBeLessThan(
      withoutPension.residenceTax.totalResidenceTax,
    );
    expect(withPension.furusatoLimit).toBeLessThan(withoutPension.furusatoLimit);

    // Take-home pay drops by less than ¥213,810 due to tax savings
    const taxSaved =
      withoutPension.nationalIncomeTax -
      withPension.nationalIncomeTax +
      (withoutPension.residenceTax.totalResidenceTax - withPension.residenceTax.totalResidenceTax);

    expect(taxSaved).toBeGreaterThan(0);
    expect(withoutPension.takeHomeIncome - withPension.takeHomeIncome).toBe(213_810 - taxSaved);
  });

  it('applies 社会保険料控除 even when the family member is neither claimed for 扶養控除 nor cohabiting', () => {
    const unclaimedStudent = makeDependent({
      id: 'student-unclaimed',
      relationship: 'child',
      ageRange: '20to22',
      isClaimedAsDependent: false, // e.g. claimed by the other parent
      isSameHousehold: false,
      taxpayerPaysNationalPension: true,
    });

    const baseline = calculateTaxes(baseSalariedParent);
    const withStudent = calculateTaxes({
      ...baseSalariedParent,
      dependents: [unclaimedStudent],
    });

    expect(withStudent.dependentDeductions.nationalTax.total).toBe(0);
    expect(withStudent.familyNationalPension).toBe(213_810);
    expect(withStudent.nationalIncomeTax).toBeLessThan(baseline.nationalIncomeTax);
    expect(withStudent.residenceTax.totalResidenceTax).toBeLessThan(
      baseline.residenceTax.totalResidenceTax,
    );
  });

  it('supports custom National Pension amounts (partial-year turning 20, 前納, 追納) and ignores ¥0 custom amount', () => {
    const partialYearChild = makeDependent({
      id: 'turning-20',
      relationship: 'child',
      ageRange: '20to22',
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 107_520, // 6 months * 17,920
    });
    const zeroCustomSpouse = makeSpouse({
      id: 'spouse-zero',
      ageRange: '20to39',
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 0,
    });

    const result = calculateTaxes({
      ...baseSalariedParent,
      dependents: [zeroCustomSpouse, partialYearChild],
    });

    expect(result.familyNationalPension).toBe(107_520);
    expect(result.familyNationalPensionBreakdown).toEqual([
      { id: 'turning-20', relationship: 'child', amount: 107_520, isCustomAmount: true },
    ]);
  });

  it('ignores stale taxpayerPaysNationalPension: true outside the 20–59 statutory band', () => {
    const result = calculateTaxes({
      ...baseSalariedParent,
      dependents: [
        makeSpouse({ id: 's-under20', ageRange: 'under20', taxpayerPaysNationalPension: true }),
        makeDependent({ id: 'd-19', ageRange: '19', taxpayerPaysNationalPension: true }),
        makeDependent({ id: 'd-60to64', ageRange: '60to64', taxpayerPaysNationalPension: true }),
        makeDependent({
          id: 'd-70to74',
          relationship: 'parent',
          ageRange: '70to74',
          taxpayerPaysNationalPension: true,
        }),
      ],
    });

    expect(result.familyNationalPension).toBeUndefined();
    expect(result.familyNationalPensionBreakdown).toBeUndefined();
  });

  it('keeps paid family National Pension deductible when an NHI taxpayer has 全額免除 on their own pension, and respects manual override', () => {
    const nhiTaxpayerInputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'biz', type: 'business', amount: 600_000 }],
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: true,
      region: 'Tokyo-Setagaya',
      dependents: [
        makeSpouse({
          id: 'spouse-np',
          ageRange: '20to39',
          taxpayerPaysNationalPension: true,
        }),
      ],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const res = calculateTaxes(nhiTaxpayerInputs);

    expect(res.nationalPensionExemption?.applied).toBe(true);
    expect(res.pensionPayments).toBe(0);
    expect(res.familyNationalPension).toBe(213_810);
    expect(totalSocialInsurancePaid(res)).toBe(res.healthInsurance + 213_810);

    // Manual social insurance entry overrides automatic family pension
    const manualRes = calculateTaxes({
      ...nhiTaxpayerInputs,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 150_000,
    });

    expect(manualRes.familyNationalPension).toBeUndefined();
    expect(totalSocialInsurancePaid(manualRes)).toBe(150_000);
  });
});

describe('calculateTaxes furusato scope options', () => {
  const baseInputs: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ id: 's1', type: 'salary', amount: 8_000_000, frequency: 'annual' }],
    ageRange: 'age40to59',
    healthInsuranceProvider: 'KyokaiKenpo',
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  };

  it('omits furusato fields by default and matches baseline fields across all scopes', () => {
    const noneDefault = calculateTaxes(baseInputs);
    const noneExplicit = calculateTaxes(baseInputs, { furusato: 'none' });
    const limitOnly = calculateTaxes(baseInputs, { furusato: 'limitOnly' });
    const full = calculateTaxes(baseInputs, { furusato: 'full' });

    expect('furusatoNozei' in noneDefault).toBe(false);
    expect('furusatoLimit' in noneDefault).toBe(false);
    expect(noneExplicit).toEqual(noneDefault);

    const { furusatoLimit, ...limitOnlyBaseline } = limitOnly;
    const { furusatoNozei, ...fullBaseline } = full;

    expect(limitOnlyBaseline).toEqual(noneDefault);
    expect(fullBaseline).toEqual(noneDefault);
    expect(furusatoLimit).toBeGreaterThan(0);
    expect(furusatoLimit).toBe(furusatoNozei.limit);
  });

  it('matches limitOnly and full furusato limits under High-Income Minimum Tax', () => {
    const highIncomeInputs: TakeHomeInputs = {
      ...baseInputs,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 20_000_000, frequency: 'annual' },
        {
          id: 'wa1',
          type: 'withholdingAccount',
          capitalGains: 1_500_000_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
      ],
    };

    const none = calculateTaxes(highIncomeInputs);
    const limitOnly = calculateTaxes(highIncomeInputs, { furusato: 'limitOnly' });
    const full = calculateTaxes(highIncomeInputs, { furusato: 'full' });

    expect(none.highIncomeMinimumTax).toBeDefined();
    expect(limitOnly.highIncomeMinimumTax).toEqual(none.highIncomeMinimumTax);
    expect(full.highIncomeMinimumTax).toEqual(none.highIncomeMinimumTax);
    expect(limitOnly.furusatoLimit).toBe(full.furusatoNozei.limit);
  });
});
