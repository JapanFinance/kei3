// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  EMPTY_PERSONAL_CIRCUMSTANCES,
} from '../types/deductionsAndCredits';
import { DEFAULT_PROVIDER, NATIONAL_HEALTH_INSURANCE_ID } from '../types/healthInsurance';
import { DEFAULT_REPORTED_DIVIDENDS_TAXATION } from '../types/incomeStreams';
import { calculateNetIncomeComponents } from '../utils/incomeBreakdown';
import { calculateTaxes } from '../utils/taxCalculations';

describe('Business Income Losses (事業所得の損失・損益通算)', () => {
  it('nets business loss against employment income across 総合課税 (所法69条①)', () => {
    // Salary 5M -> Net Employment = 3.56M
    // Business loss -1M with blue-filer deduction 650k
    // Blue-filer deduction is capped at positive net business income (Math.min(Math.max(0, -1M), 650k) = 0)
    // Net Business = -1M
    // Total Net Income = 3.56M - 1M = 2.56M
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      { type: 'business' as const, amount: -1_000_000, id: 'b1' },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      DEFAULT_REPORTED_DIVIDENDS_TAXATION,
      650_000,
    );

    expect(components.netEmploymentIncome).toBe(3_560_000);
    expect(components.aggregateNetIncome).toBe(2_560_000);
    expect(components.totalNetIncome).toBe(2_560_000);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.businessBlueFilerDeduction).toBe(0);
    expect(result.netBusinessAndMiscIncome).toBe(-1_000_000);
    expect(result.annualIncome).toBe(4_000_000);
    expect(result.totalNetIncome).toBe(2_560_000);
    expect(result.taxableIncomeForNationalIncomeTax).toBeLessThan(2_560_000);
    expect(result.nationalIncomeTax).toBeGreaterThan(0);
  });

  it('handles business loss exceeding employment income (aggregate net income <= 0)', () => {
    // Salary 3M -> Net Employment = 2.02M
    // Business loss -4M
    // Aggregate net income = 2.02M - 4M = -1.98M <= 0
    // Total net income = Math.max(0, -1.98M) = 0
    const incomeStreams = [
      { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
      { type: 'business' as const, amount: -4_000_000, blueFilerDeduction: 0, id: 'b1' },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
    );

    expect(components.netEmploymentIncome).toBe(2_020_000);
    expect(components.aggregateNetIncome).toBe(-1_980_000);
    expect(components.totalNetIncome).toBe(0);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.annualIncome).toBe(-1_000_000);
    expect(result.totalNetIncome).toBe(0);
    expect(result.taxableIncomeForNationalIncomeTax).toBe(0);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    // Social insurance is assessed on the 3M employment income
    expect(result.healthInsurance).toBeGreaterThan(0);
    expect(result.pensionPayments).toBeGreaterThan(0);
    expect(result.employmentInsurance).toBeGreaterThan(0);
    expect(result.takeHomeIncome).toBe(
      -1_000_000 -
        (result.healthInsurance + result.pensionPayments + (result.employmentInsurance ?? 0)),
    );
  });

  it('isolates aggregate business loss from separated investment income (所法2条1項30号, 措法37条の11)', () => {
    // Business loss -1M
    // Listed share capital gains 2M (reported under 申告分離課税)
    // Business loss cannot offset separate capital gains.
    // Total net income = Math.max(0, -1M) + 2M = 2M.
    const incomeStreams = [
      { type: 'business' as const, amount: -1_000_000, blueFilerDeduction: 0, id: 'b1' },
      {
        type: 'capitalGains' as const,
        shareType: 'listed' as const,
        account: 'domesticNoWithholding' as const,
        amount: 2_000_000,
        id: 'cg1',
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
    );

    expect(components.aggregateNetIncome).toBe(-1_000_000);
    expect(components.totalNetIncome).toBe(2_000_000);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Basic deduction of 1,040,000 in 2026 spills over onto separate capital gains: 2M - 1,040,000 = 960k taxable
    // 15% separate tax base = 144,000 + 2.1% reconstruction = 147,024 -> 147,000
    expect(result.nationalIncomeTax).toBe(147_000);
    expect(result.totalNetIncome).toBe(2_000_000);
  });

  it('calculates NHI premium correctly with business loss', () => {
    // Sole proprietor with -1M business loss and NHI
    const incomeStreams = [
      { type: 'business' as const, amount: -1_000_000, blueFilerDeduction: 0, id: 'b1' },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2025,
    });

    expect(result.annualIncome).toBe(-1_000_000);
    expect(result.totalNetIncome).toBe(0);
    // Income-based portion (所得割) is 0, flat per-capita portions remain due with 7割軽減 applied
    // (47,300 × 0.3 = 14,190 medical + 16,800 × 0.3 = 5,040 support = 19,230 for FY2025 without LTC)
    expect(result.healthInsurance).toBe(19_230);
    expect(result.nhiBreakdown?.medicalPortion).toBe(14_190);
    expect(result.nhiBreakdown?.elderlySupportPortion).toBe(5_040);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
  });
});

describe('Real Estate Income (不動産所得)', () => {
  it('calculates taxes correctly with blue-filer deduction for real estate income', () => {
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: 3_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(2_350_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.totalNetIncome).toBe(2_350_000);
  });

  it('allocates shared blue-filer deduction to real estate first, then business (措法25条の2②)', () => {
    // Real Estate: 300k, Business: 1M
    // Blue-filer deduction pool: 650k
    // Real estate takes min(300k, 650k) = 300k -> netRealEstate = 0
    // Business takes min(1M, 650k - 300k = 350k) = 350k -> netBusiness = 650k
    // Total blue deduction = 650k, Total Net Income = 650k
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: 300_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 'b1',
        type: 'business' as const,
        amount: 1_000_000,
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'separate',
      650_000,
    );

    expect(components.aggregateNetIncome).toBe(650_000);
    expect(components.totalNetIncome).toBe(650_000);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(0);
    expect(result.realEstate?.blueFilerDeduction).toBe(300_000);
    expect(result.businessBlueFilerDeduction).toBe(350_000);
    expect(result.netBusinessAndMiscIncome).toBe(650_000);
    expect(result.totalNetIncome).toBe(650_000);
  });

  it('nets real estate loss against employment income across 総合課税 (所法69条①)', () => {
    // Salary 5M -> Net Employment = 3.56M
    // Real estate loss -1M
    // Total Net Income = 3.56M - 1M = 2.56M
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'separate',
      650_000,
    );

    expect(components.netEmploymentIncome).toBe(3_560_000);
    expect(components.aggregateNetIncome).toBe(2_560_000);
    expect(components.totalNetIncome).toBe(2_560_000);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(-1_000_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(0);
    expect(result.totalNetIncome).toBe(2_560_000);
  });

  it('restricts real estate loss netting by land debt interest (措法41条の4)', () => {
    // Salary 5M -> Net Employment = 3.56M
    // Real estate loss: -1,000,000
    // Land loan interest: 400,000 (disallowed from loss netting)
    // Allowable loss = -1,000,000 - (-400,000) = -600,000
    // Total Net Income = 3.56M - 600k = 2.96M
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 400_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(-600_000);
    expect(result.totalNetIncome).toBe(2_960_000);
  });

  it('caps land debt interest disallowance at the total real estate loss', () => {
    // Real estate loss: -500,000
    // Land debt interest: 800,000 (exceeds total loss)
    // Entire loss is disallowed -> allowable loss = 0
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -500_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 800_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(0);
    expect(result.totalNetIncome).toBe(3_560_000);
  });

  it('restricts foreign real estate loss by land debt interest and foreign used building depreciation (措法41条の4 & 措法41条の4の3)', () => {
    // Salary 5M -> Net Employment = 3.56M
    // Foreign real estate loss: -2,000,000
    // Land debt interest: 300,000
    // Foreign used building disallowed depreciation: 700,000
    // Total disallowed = 1,000,000 -> Allowable loss = -1,000,000
    // Total Net Income = 3.56M - 1.0M = 2.56M
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -2_000_000,
        location: 'foreign' as const,
        foreignTax: 0,
        landDebtInterest: 300_000,
        foreignUsedBuildingDepreciation: 700_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(-1_000_000);
    expect(result.totalNetIncome).toBe(2_560_000);
  });

  it('credits foreign income tax paid on foreign real estate income', () => {
    // Salary 5M (net 3.56M), Foreign real estate 2M (positive)
    // Foreign tax paid: 200,000
    // Total Net Income = 3.56M + 2.0M = 5.56M
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: 2_000_000,
        location: 'foreign' as const,
        foreignTax: 200_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(2_000_000);
    expect(result.totalNetIncome).toBe(5_560_000);
    expect(result.foreignTaxPaid).toBe(200_000);
    expect(result.foreignTaxCredit).toBeDefined();
    expect(result.foreignTaxCredit?.credit.incomeTax).toBeGreaterThan(0);
    expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(2_000_000);
  });

  it('handles multiple profitable properties (domestic + foreign) with pro-rata blue-filer allocation for foreign source income', () => {
    const incomeStreams = [
      {
        id: 're-dom',
        type: 'realEstate' as const,
        amount: 3_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: 2_000_000,
        location: 'foreign' as const,
        foreignTax: 100_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Total gross = 5M. Blue filer = 650k. Net real estate = 4.35M.
    expect(result.realEstate?.netIncome).toBe(4_350_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.foreignTaxPaid).toBe(100_000);
    // Foreign blue-filer pro-rata: 650k * (2M / 5M) = 260k. Foreign source income: 2M - 260k = 1.74M.
    expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(1_740_000);
  });

  it('disallows foreign used building depreciation from offsetting domestic real estate income (措法41条の4の3)', () => {
    const incomeStreams = [
      {
        id: 're-dom',
        type: 'realEstate' as const,
        amount: 2_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'foreign' as const,
        foreignTax: 0,
        foreignUsedBuildingDepreciation: 600_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Foreign loss is 1M, but 600k depreciation is disallowed under 41-4-3 ("生じなかったものとみなす").
    // Remaining allowable foreign loss = 400k.
    // Net before blue-filer = 2M - 400k = 1.6M.
    // Blue-filer deduction = 650k. Net real estate = 1.6M - 650k = 950k.
    expect(result.realEstate?.netIncome).toBe(950_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.realEstate?.disallowedForeignDepreciationLoss).toBe(600_000);
  });

  it('permits internal netting between domestic profit and loss with land debt interest (措法41条の4)', () => {
    const incomeStreams = [
      {
        id: 're-dom1',
        type: 'realEstate' as const,
        amount: 3_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 're-dom2',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 400_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Overall real estate is 3M - 1M = 2M (positive).
    // Land debt interest restriction (Art. 41-4) only applies when overall real estate income is negative.
    // So 1M loss is fully absorbed internally; blue-filer deduction = 650k; net = 2M - 650k = 1.35M.
    expect(result.realEstate?.netIncome).toBe(1_350_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.realEstate?.disallowedLandDebtInterest).toBeUndefined();
  });

  it('nets multiple foreign properties internally before capping Art. 41-4-3 disallowed depreciation', () => {
    const incomeStreams = [
      {
        id: 're-for1',
        type: 'realEstate' as const,
        amount: 1_000_000,
        location: 'foreign' as const,
        foreignTax: 0,
      },
      {
        id: 're-for2',
        type: 'realEstate' as const,
        amount: -1_500_000,
        location: 'foreign' as const,
        foreignTax: 0,
        foreignUsedBuildingDepreciation: 800_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 0,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Foreign gross = 1M - 1.5M = -500k.
    // Art. 41-4-3 disallowed depreciation is capped at the net foreign loss: min(500k, 800k) = 500k.
    // Allowable foreign loss = 500k - 500k = 0. Net real estate income = 0.
    expect(result.realEstate?.netIncome).toBe(0);
    expect(result.realEstate?.disallowedForeignDepreciationLoss).toBe(500_000);
  });

  it('disallows land debt interest across multiple loss-making properties when overall real estate is negative', () => {
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -600_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 200_000,
      },
      {
        id: 're2',
        type: 'realEstate' as const,
        amount: -400_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 100_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 0,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Overall loss = 1M. Total land debt interest = 200k + 100k = 300k.
    // Disallowed = min(1M, 300k) = 300k. Allowable loss = 1M - 300k = 700k.
    expect(result.realEstate?.netIncome).toBe(-700_000);
    expect(result.realEstate?.disallowedLandDebtInterest).toBe(300_000);
  });

  it('handles real estate loss with business profit and blue-filer deduction', () => {
    // Real estate: -400k (loss), Business: +1M (profit)
    // Blue-filer deduction: 650k
    // Real estate is in loss -> 0 blue-filer deduction (措法25条の2② cannot create/increase loss)
    // Business takes min(1M, 650k) = 650k -> net business = 350k
    // Aggregate income = 350k - 400k = -50k -> totalNetIncome = 0
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -400_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 'b1',
        type: 'business' as const,
        amount: 1_000_000,
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'separate',
      650_000,
    );

    expect(components.aggregateNetIncome).toBe(-50_000);
    expect(components.totalNetIncome).toBe(0);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(-400_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(0);
    expect(result.businessBlueFilerDeduction).toBe(650_000);
    expect(result.netBusinessAndMiscIncome).toBe(350_000);
    expect(result.totalNetIncome).toBe(0);
  });

  it('handles real estate profit with business loss and blue-filer deduction', () => {
    // Real estate: +800k (profit), Business: -300k (loss)
    // Blue-filer deduction: 650k
    // Real estate takes min(800k, 650k) = 650k -> net real estate = 150k
    // Business is negative -> takes 0 blue-filer deduction
    // Aggregate income = 150k - 300k = -150k -> totalNetIncome = 0
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: 800_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 'b1',
        type: 'business' as const,
        amount: -300_000,
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'separate',
      650_000,
    );

    expect(components.aggregateNetIncome).toBe(-150_000);
    expect(components.totalNetIncome).toBe(0);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(150_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.businessBlueFilerDeduction).toBe(0);
    expect(result.netBusinessAndMiscIncome).toBe(-300_000);
    expect(result.totalNetIncome).toBe(0);
  });

  it('caps foreign source income and calculates foreign tax credit when domestic real estate is in deficit', () => {
    // Salary 5M (net 3.56M), Domestic real estate: -500k, Foreign real estate: +2M
    // Foreign income tax: 150k
    // Combined real estate before blue-filer: 1.5M. Blue-filer: 650k -> Net real estate: 850k.
    // Total Net Income = 3.56M + 850k = 4.41M.
    // Domestic had no positive income, so all net real estate (850k) is foreign source income.
    const incomeStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're-dom',
        type: 'realEstate' as const,
        amount: -500_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: 2_000_000,
        location: 'foreign' as const,
        foreignTax: 150_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      blueFilerDeduction: 650_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(850_000);
    expect(result.realEstate?.blueFilerDeduction).toBe(650_000);
    expect(result.foreignTaxPaid).toBe(150_000);
    // Under 所令221条の6①, domestic real estate loss does not reduce foreign-source income (Finding 4).
    // Foreign real estate: 2,000,000 - 650,000 blue filer = 1,350,000 foreign-source income.
    expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(1_350_000);
    expect(result.foreignTaxCredit?.credit.incomeTax).toBeGreaterThan(0);
  });

  it('caps combined foreign shortened depreciation and land debt interest at total deficit', () => {
    // Foreign loss: -800,000
    // Shortened depreciation: 600,000
    // Land debt interest: 400,000
    // Sum of inputs = 1,000,000 > total loss 800,000
    // Sequence:
    // 1. Foreign shortened depreciation disallowed = min(800k, 600k) = 600k -> remaining loss = 200k
    // 2. Land debt interest disallowed = min(200k, 400k) = 200k -> remaining loss = 0
    // Total disallowed = 600k + 200k = 800k. Allowable loss = 0.
    const incomeStreams = [
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: -800_000,
        location: 'foreign' as const,
        foreignTax: 0,
        foreignUsedBuildingDepreciation: 600_000,
        landDebtInterest: 400_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(0);
    expect(result.realEstate?.disallowedForeignDepreciationLoss).toBe(600_000);
    expect(result.realEstate?.disallowedLandDebtInterest).toBe(200_000);
  });

  it('does not allow real estate loss to offset separate stock investment income (措法37条の10)', () => {
    // Real estate loss: -1,000,000
    // Separate capital gains: +2,000,000
    // Aggregate income is -1M, but totalNetIncome preserves 2M separate income.
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 'cg1',
        type: 'capitalGains' as const,
        shareType: 'listed' as const,
        account: 'domesticNoWithholding' as const,
        amount: 2_000_000,
      },
    ];
    const components = calculateNetIncomeComponents(
      incomeStreams,
      2026,
      'age20to39',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'separate',
      0,
    );

    expect(components.aggregateNetIncome).toBe(-1_000_000);
    expect(components.totalNetIncome).toBe(2_000_000);
    expect(components.separateNetIncome.capitalGains).toBe(2_000_000);

    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.netIncome).toBe(-1_000_000);
    expect(result.totalNetIncome).toBe(2_000_000);
    // Separate tax is still assessed on 2M capital gains (aggregate loss does not net against separate capital gains).
    // Note: Deductions from income (basic deduction + NHI) spill over to separate capital gains (地方税法附則第33条の2第5項).
    expect(result.investmentIncome?.reported?.separate).toBeDefined();
    expect(result.residenceTax.separate?.taxableCapitalGains).toBe(1_438_000);
    expect(result.nationalIncomeTax).toBeGreaterThan(0);
  });

  it('reduces National Health Insurance premiums when real estate has an allowable loss', () => {
    // Salary 5M alone vs Salary 5M + Real estate loss -1M
    const baselineStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
    ];
    const lossStreams = [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: -1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
    ];
    const baseline = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: baselineStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });
    const withLoss = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: lossStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Loss reduces net income from 3.56M to 2.56M, lowering NHI premium
    expect(withLoss.totalNetIncome).toBe(2_560_000);
    expect(baseline.totalNetIncome).toBe(3_560_000);
    expect(withLoss.healthInsurance).toBeLessThan(baseline.healthInsurance);
  });

  it('T1: multi-property 措法41条の4 disallows net loss up to total land debt interest across all properties', () => {
    // Property 1: +1,000,000 with 500,000 land debt interest
    // Property 2: -1,800,000 with 0 land debt interest
    // Combined real estate: -800,000
    // Total land debt interest across all properties: 500,000
    // Disallowed land debt interest: min(800,000, 500,000) = 500,000
    // Allowable loss: 800,000 - 500,000 = 300,000 (netRealEstateIncome: -300,000)
    const incomeStreams = [
      {
        id: 're1',
        type: 'realEstate' as const,
        amount: 1_000_000,
        location: 'domestic' as const,
        foreignTax: 0,
        landDebtInterest: 500_000,
      },
      {
        id: 're2',
        type: 'realEstate' as const,
        amount: -1_800_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.disallowedLandDebtInterest).toBe(500_000);
    expect(result.realEstate?.netIncome).toBe(-300_000);
  });

  it('T2: caps foreign shortened used building depreciation per building under 措法41条の4の3 (措令26条の6の3)', () => {
    // Building 1: -300,000 with 800,000 shortened depreciation -> capped at building 1's loss = 300,000
    // Building 2: -600,000 with 0 shortened depreciation -> 0
    // Total disallowed foreign depreciation: 300,000
    // Net foreign loss = 900,000 - 300,000 = 600,000 allowable loss (netRealEstateIncome: -600,000)
    const incomeStreams = [
      {
        id: 're-for-1',
        type: 'realEstate' as const,
        amount: -300_000,
        location: 'foreign' as const,
        foreignTax: 0,
        foreignUsedBuildingDepreciation: 800_000,
      },
      {
        id: 're-for-2',
        type: 'realEstate' as const,
        amount: -600_000,
        location: 'foreign' as const,
        foreignTax: 0,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.realEstate?.disallowedForeignDepreciationLoss).toBe(300_000);
    expect(result.realEstate?.netIncome).toBe(-600_000);
  });

  it('T3: domestic real estate loss does not reduce foreign-source income for Foreign Tax Credit (所令221条の6①)', () => {
    // Foreign real estate: +1,000,000, foreign tax: 150,000
    // Domestic real estate: -1,500,000
    // Salary: 10,000,000
    const incomeStreams = [
      { id: 's1', type: 'salary' as const, amount: 10_000_000, frequency: 'annual' as const },
      {
        id: 're-dom',
        type: 'realEstate' as const,
        amount: -1_500_000,
        location: 'domestic' as const,
        foreignTax: 0,
      },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: 1_000_000,
        location: 'foreign' as const,
        foreignTax: 150_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.foreignTaxPaid).toBe(150_000);
    expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(1_000_000);
    expect(result.foreignTaxCredit?.credit.incomeTax).toBeGreaterThan(0);
  });

  it('T4: allowable foreign real estate loss offsets aggregate foreign income but does not offset separate foreign dividends', () => {
    // Part A: Foreign real estate loss offsets foreign interest (both 総合課税)
    const streamsWithInterest = [
      { id: 's1', type: 'salary' as const, amount: 8_000_000, frequency: 'annual' as const },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: -400_000,
        location: 'foreign' as const,
        foreignTax: 0,
      },
      {
        id: 'int',
        type: 'interest' as const,
        amount: 1_000_000,
        payerDomicile: 'foreign' as const,
        foreignTax: 150_000,
      },
    ];
    const resultA = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: streamsWithInterest,
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // 1,000,000 foreign interest - 400,000 allowable loss = 600,000 foreign-source income
    expect(resultA.foreignTaxCredit?.foreignSourceIncome).toBe(600_000);

    // Part B: Foreign real estate loss cannot offset separate foreign dividends (申告分離課税, 措法8条の4①)
    const streamsWithDividends = [
      { id: 's1', type: 'salary' as const, amount: 8_000_000, frequency: 'annual' as const },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: -400_000,
        location: 'foreign' as const,
        foreignTax: 0,
      },
      {
        id: 'div',
        type: 'dividends' as const,
        amount: 1_000_000,
        shareType: 'listed' as const,
        paymentChannel: 'abroad' as const,
        issuerDomicile: 'foreign' as const,
        isReported: true,
        foreignTax: 100_000,
      },
    ];
    const resultB = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: streamsWithDividends,
      reportedDividendsTaxation: 'separate',
      ageRange: 'age20to39',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    // Separate foreign dividends stay at 1,000,000; aggregate loss is floored at 0 under 所令221条の2
    expect(resultB.foreignTaxCredit?.foreignSourceIncome).toBe(1_000_000);
  });

  it('T5: foreign real estate loss nets against gross foreign public pension in FTC numerator', () => {
    // Foreign real estate: -400,000
    // Foreign public pension: 2,000,000 (standard net pension at age 65-69 is 900,000)
    // Foreign-source income in FTC: 900,000 - 400,000 = 500,000
    const incomeStreams = [
      { id: 's1', type: 'salary' as const, amount: 8_000_000, frequency: 'annual' as const },
      {
        id: 're-for',
        type: 'realEstate' as const,
        amount: -400_000,
        location: 'foreign' as const,
        foreignTax: 0,
      },
      {
        id: 'pen',
        type: 'publicPension' as const,
        amount: 2_000_000,
        payerDomicile: 'foreign' as const,
        treatyCredit: 'available' as const,
        foreignTax: 50_000,
      },
    ];
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams,
      ageRange: 'age65to69',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(500_000);
  });

  it('T6: furusato donation limit reflects net real estate income and ignores disallowed losses', () => {
    const baseInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const baseResult = calculateTaxes(
      {
        ...baseInputs,
        incomeStreams: [{ id: 's1', type: 'salary', amount: 8_000_000, frequency: 'annual' }],
      },
      { furusato: 'limitOnly' },
    );

    // 1. Positive real estate increases furusato limit
    const positiveResult = calculateTaxes(
      {
        ...baseInputs,
        blueFilerDeduction: 650_000,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 8_000_000, frequency: 'annual' },
          { id: 're', type: 'realEstate', amount: 2_000_000, location: 'domestic', foreignTax: 0 },
        ],
      },
      { furusato: 'limitOnly' },
    );

    expect(positiveResult.furusatoLimit).toBeGreaterThan(baseResult.furusatoLimit);

    // 2. Allowable real estate loss reduces furusato limit
    const lossResult = calculateTaxes(
      {
        ...baseInputs,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 8_000_000, frequency: 'annual' },
          { id: 're', type: 'realEstate', amount: -1_000_000, location: 'domestic', foreignTax: 0 },
        ],
      },
      { furusato: 'limitOnly' },
    );

    expect(lossResult.furusatoLimit).toBeLessThan(baseResult.furusatoLimit);

    // 3. Fully disallowed real estate loss (all land debt interest) does not reduce furusato limit
    const disallowedResult = calculateTaxes(
      {
        ...baseInputs,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 8_000_000, frequency: 'annual' },
          {
            id: 're',
            type: 'realEstate',
            amount: -1_000_000,
            location: 'domestic',
            foreignTax: 0,
            landDebtInterest: 1_000_000,
          },
        ],
      },
      { furusato: 'limitOnly' },
    );

    expect(disallowedResult.furusatoLimit).toBe(baseResult.furusatoLimit);
  });

  it('applies the ¥750,000 blue-filer special deduction in 2027', () => {
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'b1', type: 'business', amount: 5_000_000 }],
      blueFilerDeduction: 750_000,
      ageRange: 'age20to39',
      healthInsuranceProvider: 'NationalHealthInsurance',
      region: 'Tokyo-Setagaya',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2027,
    });

    expect(result.businessBlueFilerDeduction).toBe(750_000);
    expect(result.netBusinessAndMiscIncome).toBe(4_250_000);
    expect(result.totalNetIncome).toBe(4_250_000);
  });
});
