// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import { DEFAULT_PROVIDER, NATIONAL_HEALTH_INSURANCE_ID } from '../types/healthInsurance';
import { DEFAULT_INCOME_YEAR } from '../types/tax';
import { taxpayerAgeRangeBounds } from '../types/taxpayerAge';
import { composeNetIncomeComponents } from '../utils/netIncomeComponents';
import { calculateTaxes } from '../utils/taxCalculations';

const baseInputs = {
  ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  incomeStreams: [
    { id: 's1', type: 'salary' as const, amount: 6_000_000, frequency: 'annual' as const },
  ],
  ageRange: 'age20to39' as const,
  region: 'Tokyo',
  healthInsuranceProvider: DEFAULT_PROVIDER,
  dependents: [],
  dcPlanContributions: 0,
  manualSocialInsuranceEntry: false,
  manualSocialInsuranceAmount: 0,
  incomeYear: DEFAULT_INCOME_YEAR,
};

describe('Temporary Income (一時所得)', () => {
  it('leaves temporaryIncome undefined on results when no temporary stream is entered', () => {
    const results = calculateTaxes(baseInputs);

    expect(results.temporaryIncome).toBeUndefined();
  });

  it('leaves taxes unchanged when temporary income gain is at or below ¥500,000', () => {
    const baseline = calculateTaxes(baseInputs);
    const withExemptTemp = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        { id: 't1', type: 'temporary', grossReceipts: 500_000, directExpenses: 0 },
      ],
    });

    expect(withExemptTemp.annualIncome).toBe(baseline.annualIncome + 500_000);
    expect(withExemptTemp.totalNetIncome).toBe(baseline.totalNetIncome);
    expect(withExemptTemp.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
    expect(withExemptTemp.residenceTax.totalResidenceTax).toBe(
      baseline.residenceTax.totalResidenceTax,
    );
    expect(withExemptTemp.temporaryIncome).toEqual({
      grossReceipts: 500_000,
      directExpenses: 0,
      netBeforeDeduction: 500_000,
      specialDeduction: 500_000,
      netIncome: 0,
      taxableAmount: 0,
    });
  });

  it('subtracts direct expenses before applying the ¥500,000 special deduction and ½ inclusion', () => {
    const baseline = calculateTaxes(baseInputs);
    const withTemp = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        { id: 't1', type: 'temporary', grossReceipts: 5_000_001, directExpenses: 3_500_000 },
      ],
    });

    // net = 1,500,001; after special deduction = 1,000,001; floor(net / 2) = 500,000
    expect(withTemp.annualIncome).toBe(baseline.annualIncome + 1_500_001);
    expect(withTemp.totalNetIncome).toBe(baseline.totalNetIncome + 500_000);
    expect(withTemp.taxableIncomeForNationalIncomeTax).toBe(
      baseline.taxableIncomeForNationalIncomeTax! + 500_000,
    );
    expect(withTemp.residenceTax.taxableIncome).toBe(baseline.residenceTax.taxableIncome + 500_000);
    expect(withTemp.nationalIncomeTax).toBeGreaterThan(baseline.nationalIncomeTax);
    expect(withTemp.residenceTax.totalResidenceTax).toBeGreaterThan(
      baseline.residenceTax.totalResidenceTax,
    );
    expect(withTemp.temporaryIncome).toEqual({
      grossReceipts: 5_000_001,
      directExpenses: 3_500_000,
      netBeforeDeduction: 1_500_001,
      specialDeduction: 500_000,
      netIncome: 1_000_001,
      taxableAmount: 500_000,
    });
  });

  it('pools multiple temporary income entries for internal offsetting (内部通算)', () => {
    const baseline = calculateTaxes(baseInputs);
    const withMultiple = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        // Insurance B maturity: +8,000,000 gain
        { id: 't1', type: 'temporary', grossReceipts: 20_000_000, directExpenses: 12_000_000 },
        // Insurance A surrender: -1,000,000 loss
        { id: 't2', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 2_000_000 },
      ],
    });

    // Pooled: 21,000,000 - 14,000,000 = 7,000,000; minus 500,000 = 6,500,000; ½ = 3,250,000
    expect(withMultiple.annualIncome).toBe(baseline.annualIncome + 7_000_000);
    expect(withMultiple.totalNetIncome).toBe(baseline.totalNetIncome + 3_250_000);
    expect(withMultiple.temporaryIncome).toEqual({
      grossReceipts: 21_000_000,
      directExpenses: 14_000_000,
      netBeforeDeduction: 7_000_000,
      specialDeduction: 500_000,
      netIncome: 6_500_000,
      taxableAmount: 3_250_000,
    });
  });

  it('does not allow overall temporary income losses to offset other income categories', () => {
    const baseline = calculateTaxes(baseInputs);
    const withNetLoss = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        { id: 't1', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 2_000_000 },
      ],
    });

    expect(withNetLoss.annualIncome).toBe(baseline.annualIncome - 1_000_000);
    expect(withNetLoss.totalNetIncome).toBe(baseline.totalNetIncome);
    expect(withNetLoss.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
    expect(withNetLoss.residenceTax.totalResidenceTax).toBe(
      baseline.residenceTax.totalResidenceTax,
    );
    expect(withNetLoss.temporaryIncome).toEqual({
      grossReceipts: 1_000_000,
      directExpenses: 2_000_000,
      netBeforeDeduction: -1_000_000,
      specialDeduction: 0,
      netIncome: 0,
      taxableAmount: 0,
    });
  });

  it('throws validation error when directExpenses > 0 with ¥0 grossReceipts', () => {
    expect(() =>
      calculateTaxes({
        ...baseInputs,
        incomeStreams: [
          ...baseInputs.incomeStreams,
          { id: 't1', type: 'temporary', grossReceipts: 0, directExpenses: 100_000 },
        ],
      }),
    ).toThrow(/Gross receipts are ¥0|gross receipts are ¥0/i);
  });

  it('offsets ordinary operating losses against temporary income before ½ inclusion', () => {
    const results = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        { id: 'b1', type: 'business', amount: -400_000 },
        { id: 't1', type: 'temporary', grossReceipts: 1_200_000, directExpenses: 0 },
      ],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    // Net temporary income = 700,000; loss-netted before halving = 700,000 - 400,000 = 300,000;
    // ½ inclusion -> 150,000 (not floor(700,000 / 2) - 400,000 = 0).
    expect(results.totalNetIncome).toBe(150_000);
    expect(results.temporaryIncome).toEqual({
      grossReceipts: 1_200_000,
      directExpenses: 0,
      netBeforeDeduction: 1_200_000,
      specialDeduction: 500_000,
      netIncome: 700_000,
      lossOffsetBeforeHalving: 400_000,
      taxableAmount: 150_000,
    });
  });

  it('keeps negative temporary income out of aggregate net income when business income is also negative', () => {
    const components = composeNetIncomeComponents({
      grossEmploymentIncome: 0,
      incomeAdjustmentDeduction: 0,
      grossPublicPensionIncome: 0,
      recipientAgeRange: taxpayerAgeRangeBounds('age20to39'),
      otherNetIncome: -1_000_000,
      grossTemporaryIncome: -500_000,
      year: DEFAULT_INCOME_YEAR,
    });

    expect(components.aggregateNetIncome).toBe(-1_000_000);
    expect(components.temporaryIncomeLossOffsetBeforeHalving).toBe(0);
    expect(components.totalNetIncome).toBe(0);

    const results = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        { id: 'b1', type: 'business', amount: -1_000_000 },
        { id: 't1', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 1_500_000 },
      ],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    expect(results.totalNetIncome).toBe(0);
    expect(results.temporaryIncome).toEqual({
      grossReceipts: 1_000_000,
      directExpenses: 1_500_000,
      netBeforeDeduction: -500_000,
      specialDeduction: 0,
      netIncome: 0,
      taxableAmount: 0,
    });
  });

  it('does not halve remaining ordinary operating loss when business loss exceeds net temporary income', () => {
    const components = composeNetIncomeComponents({
      grossEmploymentIncome: 0,
      incomeAdjustmentDeduction: 0,
      grossPublicPensionIncome: 0,
      recipientAgeRange: taxpayerAgeRangeBounds('age20to39'),
      otherNetIncome: -1_000_000,
      grossTemporaryIncome: 1_200_000,
      year: DEFAULT_INCOME_YEAR,
    });

    expect(components.temporaryIncomeLossOffsetBeforeHalving).toBe(700_000);
    expect(components.aggregateNetIncome).toBe(-300_000);
    expect(components.totalNetIncome).toBe(0);

    const results = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        { id: 'b1', type: 'business', amount: -1_000_000 },
        { id: 't1', type: 'temporary', grossReceipts: 1_200_000, directExpenses: 0 },
      ],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    expect(results.totalNetIncome).toBe(0);
    expect(results.temporaryIncome).toEqual({
      grossReceipts: 1_200_000,
      directExpenses: 0,
      netBeforeDeduction: 1_200_000,
      specialDeduction: 500_000,
      netIncome: 700_000,
      lossOffsetBeforeHalving: 700_000,
      taxableAmount: 0,
    });
  });

  it('raises NHI premiums when taxable temporary income pushes net income higher below the cap', () => {
    const nhiBase = {
      ...baseInputs,
      incomeStreams: [{ id: 'b1', type: 'business' as const, amount: 3_000_000 }],
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    };
    const baseline = calculateTaxes(nhiBase);
    const withTemp = calculateTaxes({
      ...nhiBase,
      incomeStreams: [
        ...nhiBase.incomeStreams,
        { id: 't1', type: 'temporary' as const, grossReceipts: 2_500_000, directExpenses: 0 },
      ],
    });

    // Taxable temporary income = (2,500,000 - 500,000) / 2 = 1,000,000
    expect(withTemp.totalNetIncome).toBe(baseline.totalNetIncome + 1_000_000);
    expect(withTemp.healthInsurance).toBeGreaterThan(baseline.healthInsurance);
  });

  it('includes taxable temporary income in National Pension full exemption income check and High-Income Minimum Tax', () => {
    const nhiLowIncome = {
      ...baseInputs,
      incomeStreams: [{ id: 'b1', type: 'business' as const, amount: 400_000 }],
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: true,
    };
    const eligible = calculateTaxes(nhiLowIncome);
    const disqualified = calculateTaxes({
      ...nhiLowIncome,
      incomeStreams: [
        ...nhiLowIncome.incomeStreams,
        { id: 't1', type: 'temporary' as const, grossReceipts: 1_500_000, directExpenses: 0 },
      ],
    });

    expect(eligible.nationalPensionExemption?.eligible).toBe(true);
    expect(eligible.pensionPayments).toBe(0);
    expect(disqualified.nationalPensionExemption?.eligible).toBe(false);
    expect(disqualified.pensionPayments).toBeGreaterThan(0);

    const highTemp = calculateTaxes({
      ...baseInputs,
      incomeStreams: [
        {
          id: 'cg1',
          type: 'capitalGains' as const,
          amount: 1_500_000_000,
          shareType: 'listed' as const,
          account: 'domesticNoWithholding' as const,
        },
        { id: 't1', type: 'temporary' as const, grossReceipts: 20_500_000, directExpenses: 0 },
      ],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    expect(highTemp.totalNetIncome).toBe(1_510_000_000);
    expect(highTemp.highIncomeMinimumTax?.baselineIncome).toBe(1_510_000_000);
  });
});
