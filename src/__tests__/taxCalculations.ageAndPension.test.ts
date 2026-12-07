// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import { getNationalPensionAnnualTotal } from '../data/nationalPensionContribution';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import {
  DEFAULT_PROVIDER,
  NATIONAL_HEALTH_INSURANCE_ID,
  LATTER_STAGE_ELDERLY_ID,
} from '../types/healthInsurance';
import type { TaxpayerAgeRange } from '../types/taxpayerAge';
import { calculateTaxes } from '../utils/taxCalculations';
import { makeSpouse } from './fixtures/dependents';

describe('calculateTaxes age-range rules', () => {
  const employeeInputs = (ageRange: TaxpayerAgeRange) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      { type: 'bonus' as const, amount: 1_000_000, month: 5, id: 'bonus' },
    ],
    ageRange,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  const nhiInputs = (ageRange: TaxpayerAgeRange) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ type: 'miscellaneous' as const, amount: 4_000_000, id: 'test' }],
    ageRange,
    healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    region: 'Tokyo-Shinjuku',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  it('charges employee pension below age 20 (no lower enrollment bound)', () => {
    const under18 = calculateTaxes(employeeInputs('under18'));
    const at20to39 = calculateTaxes(employeeInputs('age20to39'));

    expect(under18.pensionPayments).toBe(at20to39.pensionPayments);
    expect(under18.pensionPayments).toBeGreaterThan(0);
  });

  describe('National Pension covers ages 20-59', () => {
    it.each(['age20to39', 'age40to59'] as const)('charges the fixed amount at %s', ageRange => {
      const result = calculateTaxes(nhiInputs(ageRange));

      expect(result.pensionPayments).toBe(getNationalPensionAnnualTotal(2026));
    });

    it.each(['under18', 'age18to19', 'age60to64'] as const)('charges nothing at %s', ageRange => {
      const result = calculateTaxes(nhiInputs(ageRange));

      expect(result.pensionPayments).toBe(0);
      // NHI premiums themselves still apply.
      expect(result.healthInsurance).toBeGreaterThan(0);
    });
  });

  describe('long-term care premium ages 40-64', () => {
    it('matches the 40-59 premium at 60-64 and exceeds the 20-39 premium', () => {
      expect(calculateTaxes(employeeInputs('age60to64')).healthInsurance).toBe(
        calculateTaxes(employeeInputs('age40to59')).healthInsurance,
      );
      expect(calculateTaxes(employeeInputs('age40to59')).healthInsurance).toBeGreaterThan(
        calculateTaxes(employeeInputs('age20to39')).healthInsurance,
      );
    });
  });

  describe('minor (未成年者) residence-tax non-taxation', () => {
    const minorInputs = (ageRange: TaxpayerAgeRange, amount: number) => ({
      ...nhiInputs(ageRange),
      incomeStreams: [{ type: 'miscellaneous' as const, amount, id: 'test' }],
    });

    it('exempts residence tax entirely for a minor with 合計所得金額 at or below 1.35M', () => {
      // Miscellaneous income counts at face value, so 合計所得金額 = 1,350,000 exactly.
      const result = calculateTaxes(minorInputs('under18', 1_350_000), { furusato: 'limitOnly' });

      expect(result.residenceTax.totalResidenceTax).toBe(0);
      expect(result.residenceTax.perCapitaTax).toBe(0);
      expect(result.residenceTax.nonTaxableStatus).toBe('minor');
      expect(result.furusatoLimit).toBe(0);
    });

    it('taxes a minor normally above the 1.35M limit', () => {
      const result = calculateTaxes(minorInputs('under18', 1_350_001));

      expect(result.residenceTax.totalResidenceTax).toBeGreaterThan(0);
    });

    it('does not exempt an 18-19 year old at the same income', () => {
      const minor = calculateTaxes(minorInputs('under18', 1_350_000));
      const adult = calculateTaxes(minorInputs('age18to19', 1_350_000));

      expect(minor.residenceTax.totalResidenceTax).toBe(0);
      expect(adult.residenceTax.totalResidenceTax).toBeGreaterThan(0);
    });
  });

  it('echoes the age range into the results for cap detection', () => {
    expect(calculateTaxes(employeeInputs('age60to64')).ageRange).toBe('age60to64');
  });
});

describe('calculateTaxes at ages 65 and over', () => {
  const employeeInputs65 = (ageRange: TaxpayerAgeRange) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'test' },
      { type: 'bonus' as const, amount: 1_000_000, month: 5, id: 'bonus' },
    ],
    ageRange,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  describe("Employees' Pension enrollment ends at age 70", () => {
    it('charges no employee pension at 70-74, including on bonuses', () => {
      const result = calculateTaxes(employeeInputs65('age70to74'));

      expect(result.pensionPayments).toBe(0);
      expect(result.pensionOnBonus).toBe(0);
      // Health and employment insurance still apply.
      expect(result.healthInsurance).toBeGreaterThan(0);
      expect(result.employmentInsurance).toBeGreaterThan(0);
    });

    it('charges the same employee pension at 65-69 as at 20-39', () => {
      const at65to69 = calculateTaxes(employeeInputs65('age65to69'));
      const at20to39 = calculateTaxes(employeeInputs65('age20to39'));

      expect(at65to69.pensionPayments).toBe(at20to39.pensionPayments);
      expect(at65to69.pensionPayments).toBeGreaterThan(0);
      // No long-term care premium via health insurance at 65-69.
      expect(at65to69.healthInsurance).toBe(at20to39.healthInsurance);
    });
  });

  describe('no long-term care premium via health insurance from age 65', () => {
    // From 65 the person is a 介護保険第1号被保険者 and the municipality bills the premium,
    // so the employer-deducted premium and NHI no longer include the 介護保険料率 / 介護分.
    it.each(['age65to69', 'age70to74'] as const)(
      'charges the employee premium at %s without the 介護保険料率',
      ageRange => {
        const premium = calculateTaxes(employeeInputs65(ageRange)).healthInsurance;

        expect(premium).toBe(calculateTaxes(employeeInputs65('age20to39')).healthInsurance);
        expect(premium).toBeLessThan(calculateTaxes(employeeInputs65('age60to64')).healthInsurance);
      },
    );

    it('matches the Kyokai Kenpo Tokyo health-only rates at 65-69', () => {
      // Salary 5,000,000 → 416,667 per month → SMR 410,000. Employee rates in 2026:
      // Jan-Mar 4.955% (FY2025), Apr 4.925%, May-Dec 5.04% (incl. 子ども・子育て支援金).
      // Monthly premiums round 50銭以下切り捨て: 410,000 × 4.955% = 20,315.5 → 20,315;
      // × 4.925% = 20,192.5 → 20,192; × 5.04% = 20,664.
      // Salary: 20,315 × 3 + 20,192 + 20,664 × 8 = 246,449. Bonus 1,000,000 in June at
      // 5.04% = 50,400. Total 296,849, with no 介護保険料率 applied in any month.
      expect(calculateTaxes(employeeInputs65('age65to69')).healthInsurance).toBe(296_849);
    });

    it('charges NHI without the 介護分 at 65-69', () => {
      const nhiInputs65 = (ageRange: TaxpayerAgeRange) => ({
        ...employeeInputs65(ageRange),
        incomeStreams: [{ type: 'miscellaneous' as const, amount: 4_000_000, id: 'test' }],
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
        region: 'Tokyo-Shinjuku',
      });
      const at65to69 = calculateTaxes(nhiInputs65('age65to69'));

      expect(at65to69.nhiBreakdown?.longTermCarePortion ?? 0).toBe(0);
      expect(at65to69.healthInsurance).toBeLessThan(
        calculateTaxes(nhiInputs65('age60to64')).healthInsurance,
      );
    });
  });

  describe('介護保険第1号 premium input (ages 65+)', () => {
    it('adds the entered annual amount to social insurance and the deduction', () => {
      const without = calculateTaxes({
        ...employeeInputs65('age65to69'),
        longTermCareCategory1ManualEntry: true,
      });
      const withPremium = calculateTaxes({
        ...employeeInputs65('age65to69'),
        longTermCareCategory1ManualEntry: true,
        longTermCareCategory1Premium: 120_000,
      });

      expect(withPremium.longTermCareCategory1Premium).toBe(120_000);
      // The 社会保険料控除 grows by exactly the premium, so taxable income falls by exactly
      // that amount (a multiple of 1,000, so the 課税所得 rounding does not interfere).
      expect(
        without.taxableIncomeForNationalIncomeTax! - withPremium.taxableIncomeForNationalIncomeTax!,
      ).toBe(120_000);
      // Both taxable incomes (2,450,000 → 2,330,000) sit in the 10% national bracket:
      // income tax falls by 12,000 × 1.021 = 12,252 → 12,200 after rounding to ¥100, and
      // residence tax by 10% = 12,000, so take-home falls by 120,000 − 12,200 − 12,000.
      expect(without.nationalIncomeTax - withPremium.nationalIncomeTax).toBe(12_200);
      expect(
        without.residenceTax.totalResidenceTax - withPremium.residenceTax.totalResidenceTax,
      ).toBe(12_000);
      expect(without.takeHomeIncome - withPremium.takeHomeIncome).toBe(95_800);
      // Health insurance itself is unchanged; the premium is its own component.
      expect(withPremium.healthInsurance).toBe(without.healthInsurance);
    });

    it('ignores the entered amount below age 65', () => {
      for (const ageRange of ['age40to59', 'age60to64'] as const) {
        const result = calculateTaxes({
          ...employeeInputs65(ageRange),
          longTermCareCategory1ManualEntry: true,
          longTermCareCategory1Premium: 120_000,
        });

        expect(result.longTermCareCategory1Premium, ageRange).toBeUndefined();
      }
    });

    it('treats a negative entered amount as nothing entered', () => {
      const without = calculateTaxes({
        ...employeeInputs65('age65to69'),
        longTermCareCategory1ManualEntry: true,
      });
      const negative = calculateTaxes({
        ...employeeInputs65('age65to69'),
        longTermCareCategory1ManualEntry: true,
        longTermCareCategory1Premium: -5_000,
      });

      expect(negative.longTermCareCategory1Premium).toBeUndefined();
      expect(negative.takeHomeIncome).toBe(without.takeHomeIncome);
    });

    it('ignores the entered amount under manual social insurance entry', () => {
      const result = calculateTaxes({
        ...employeeInputs65('age65to69'),
        longTermCareCategory1ManualEntry: true,
        longTermCareCategory1Premium: 120_000,
        manualSocialInsuranceEntry: true,
        manualSocialInsuranceAmount: 500_000,
      });

      expect(result.longTermCareCategory1Premium).toBeUndefined();
      expect(result.socialInsuranceOverride).toBe(500_000);
    });

    it('estimates nothing under manual social insurance entry', () => {
      // The estimate is the default, so this is the case that would leak a premium into the
      // results alongside socialInsuranceOverride if it were ever computed outside the
      // automatic branch. Asserting it from manual entry instead would pass vacuously.
      const result = calculateTaxes({
        ...employeeInputs65('age65to69'),
        manualSocialInsuranceEntry: true,
        manualSocialInsuranceAmount: 500_000,
      });

      expect(result.longTermCareCategory1Estimate).toBeUndefined();
      expect(result.longTermCareCategory1Premium).toBeUndefined();
      expect(result.socialInsuranceOverride).toBe(500_000);
    });
  });

  describe('介護保険第1号 estimate (ages 65+)', () => {
    const nhiPensionInputs = (pensionAmount: number) => ({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: pensionAmount,
          id: 'p1',
        },
      ],
      ageRange: 'age65to69' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    it('estimates the premium from the tier judgment by default', () => {
      // 2,400,000 pension → 雑所得 1,300,000 = 合計所得金額 → 住民税課税, tier 7
      // (120万-210万) → Tokyo 基準額 6,320 × 12 = 75,840 × 1.3 = 98,592 → 98,500.
      const result = calculateTaxes(nhiPensionInputs(2_400_000));

      expect(result.longTermCareCategory1Estimate).toEqual({
        currentFiscalYear: { tier: 7, multiplier: 1.3, annualBase: 75_840, premium: 98_500 },
        baseScope: 'Tokyo',
        total: 98_500,
      });
      expect(result.longTermCareCategory1Premium).toBe(98_500);
    });

    it('moves from tiers 1-3 to 4-5 when an entered dependent is 住民税課税', () => {
      // 1,500,000 pension → 雑所得 400,000, within the 均等割 limit → 本人非課税;
      // 年金収入等 1,500,000 exceeds 120万.
      // Alone: 世帯全員非課税 → tier 3 → 75,840 × 0.685 = 51,950.4 → 51,900.
      const alone = calculateTaxes(nhiPensionInputs(1_500_000));

      expect(alone.longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(3);
      expect(alone.longTermCareCategory1Premium).toBe(51_900);

      // With a spouse whose own 合計所得金額 500,000 exceeds the 45万 均等割 limit:
      // 世帯に課税者がいる → tier 5 → 75,840 × 1.0 = 75,800.
      const withTaxableSpouse = calculateTaxes({
        ...nhiPensionInputs(1_500_000),
        dependents: [
          makeSpouse({
            id: 'spouse-1',
            ageRange: '20to39',
            income: {
              grossEmploymentIncome: 0,
              grossPublicPensionIncome: 0,
              otherNetIncome: 500_000,
            },
          }),
        ],
      });

      expect(withTaxableSpouse.longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(5);
      expect(withTaxableSpouse.longTermCareCategory1Premium).toBe(75_800);

      // When the taxable dependent lives in a separate municipal household (isSameHousehold: false),
      // they do not affect the taxpayer's municipal household non-taxable status, keeping taxpayer in Tier 3.
      const withLivingSeparatelyTaxableSpouse = calculateTaxes({
        ...nhiPensionInputs(1_500_000),
        dependents: [
          makeSpouse({
            id: 'spouse-1',
            ageRange: '20to39',
            isSameHousehold: false,
            income: {
              grossEmploymentIncome: 0,
              grossPublicPensionIncome: 0,
              otherNetIncome: 500_000,
            },
          }),
        ],
      });

      expect(
        withLivingSeparatelyTaxableSpouse.longTermCareCategory1Estimate?.currentFiscalYear.tier,
      ).toBe(3);
      expect(withLivingSeparatelyTaxableSpouse.longTermCareCategory1Premium).toBe(51_900);
    });

    // The 均等割 limit the tier judgment tests the taxpayer against takes a dependent count and
    // the taxpayer's own circumstances. Both are positional arguments carrying no unit, so a
    // dropped or transposed one would move the taxpayer several tiers with nothing else failing.
    // 1,700,000 of pension leaves 合計所得金額 600,000: above the 450,000 limit alone, below the
    // 1,010,000 limit one qualified dependent buys, and below the 1,350,000 status limit.
    const taxableAlone = () => calculateTaxes(nhiPensionInputs(1_700_000));

    it('raises the taxpayer’s 均等割 limit by the qualified dependent count', () => {
      expect(taxableAlone().longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(6);
      expect(taxableAlone().longTermCareCategory1Premium).toBe(91_000);

      const withDependent = calculateTaxes({
        ...nhiPensionInputs(1_700_000),
        dependents: [
          makeSpouse({
            id: 'spouse-1',
            ageRange: '20to39',
          }),
        ],
      });

      // Now 非課税, and the spouse has no income of their own, so the whole 世帯 is untaxed.
      expect(withDependent.longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(3);
      expect(withDependent.longTermCareCategory1Premium).toBe(51_900);
    });

    it('applies the taxpayer’s own 地方税法295条1項2号 status to the same limit', () => {
      const withDisability = calculateTaxes({
        ...nhiPensionInputs(1_700_000),
        personalCircumstances: { disability: 'regular', widowOrSingleParent: 'none' },
      });

      expect(withDisability.longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(3);
      expect(withDisability.longTermCareCategory1Premium).toBe(51_900);
    });
  });

  describe('後期高齢者医療制度 (ages 75+)', () => {
    const latterStageInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ type: 'miscellaneous' as const, amount: 4_000_000, id: 'test' }],
      ageRange: 'age75plus' as const,
      healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    it('uses the Tokyo premium table and pays no pension', () => {
      const result = calculateTaxes(latterStageInputs);

      // Matches calculateLatterStageElderlyPremium(4,000,000, 2026, 'Tokyo'):
      // blended medical 401,500 + child support 7,000.
      expect(result.latterStageBreakdown?.medicalPortion).toBe(401_500);
      expect(result.latterStageBreakdown?.childSupportPortion).toBe(7_000);
      expect(result.healthInsurance).toBe(408_500);
      expect(result.pensionPayments).toBe(0);
    });

    it('still charges employment insurance on salary income at 75+', () => {
      const result = calculateTaxes({
        ...latterStageInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 4_000_000, frequency: 'annual' as const, id: 's' },
        ],
      });

      expect(result.employmentInsurance).toBeGreaterThan(0);
      expect(result.pensionPayments).toBe(0);
      expect(result.healthInsurance).toBeGreaterThan(0);
    });

    it('charges employment insurance but no health or pension premium on a bonus at 75+', () => {
      const result = calculateTaxes({
        ...latterStageInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 4_000_000, frequency: 'annual' as const, id: 's' },
          { type: 'bonus' as const, amount: 1_000_000, month: 5, id: 'b' },
        ],
      });

      // Gross employment income 5,000,000 → net 3,560,000 → base 3,130,000.
      // FY2025: floor100(47,300 + 3,130,000 × 9.67%) = 349,900
      // FY2026: floor100(53,300 + 3,130,000 × 9.88%) = 362,500; child floor100(1,300 +
      //         3,130,000 × 0.26%) = 9,400
      // Blend:  medical round(349,900/3 + 362,500×2/3) = 358,300; child round(9,400×2/3) = 6,267
      expect(result.latterStageBreakdown?.medicalPortion).toBe(358_300);
      expect(result.latterStageBreakdown?.childSupportPortion).toBe(6_267);
      expect(result.healthInsurance).toBe(364_567);
      expect(result.healthInsuranceOnBonus ?? 0).toBe(0);
      // Employment insurance at the 0.5% rate in force from April 2026.
      expect(result.employmentInsuranceOnBonus).toBe(5_000);
      expect(result.pensionOnBonus ?? 0).toBe(0);
      expect(result.pensionPayments).toBe(0);
    });

    it('combines the latter-stage premium with the entered 第1号 amount', () => {
      const result = calculateTaxes({
        ...latterStageInputs,
        longTermCareCategory1ManualEntry: true,
        longTermCareCategory1Premium: 150_000,
      });

      expect(result.longTermCareCategory1Premium).toBe(150_000);
      expect(result.healthInsurance).toBe(408_500);
    });

    it('estimates the 第1号 amount by default at 75+', () => {
      // 合計所得金額 4,000,000 → 課税, tier 9 (320万-420万) → Tokyo 75,840 × 1.7 =
      // 128,928 → 128,900, its own component beside the latter-stage premium.
      const result = calculateTaxes(latterStageInputs);

      expect(result.longTermCareCategory1Estimate?.currentFiscalYear.tier).toBe(9);
      expect(result.longTermCareCategory1Premium).toBe(128_900);
      expect(result.healthInsurance).toBe(408_500);
    });
  });
});

describe('calculateTaxes with public pension income', () => {
  const pensionInputs = (ageRange: TaxpayerAgeRange) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      {
        type: 'publicPension' as const,
        payerDomicile: 'domestic' as const,
        foreignTax: 0,
        amount: 2_400_000,
        id: 'p1',
      },
    ],
    ageRange,
    healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  it('applies the 65+ minimum deduction from the age range (公的年金等控除)', () => {
    const result = calculateTaxes(pensionInputs('age65to69'));

    // 2,400,000 gross − 1,100,000 minimum deduction (65+, band 1)
    expect(result.grossPublicPensionIncome).toBe(2_400_000);
    expect(result.netPublicPensionIncome).toBe(1_300_000);
    expect(result.totalNetIncome).toBe(1_300_000);
    expect(result.annualIncome).toBe(2_400_000);
    // Pension income is not employment income.
    expect(result.hasEmploymentIncome).toBe(false);
    expect(result.grossEmploymentIncome).toBe(0);
    expect(result.employmentInsurance).toBe(0);
  });

  it('applies the under-65 deduction below age 65', () => {
    const result = calculateTaxes(pensionInputs('age60to64'));

    // Deduction 400,000 + 25% × (2,400,000 − 500,000) = 875,000 (above the 600,000 minimum)
    expect(result.netPublicPensionIncome).toBe(1_525_000);
    expect(result.totalNetIncome).toBe(1_525_000);
  });

  it('applies the deduction once to the combined gross of multiple pension streams', () => {
    const result = calculateTaxes({
      ...pensionInputs('age65to69'),
      incomeStreams: [
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 1_200_000,
          id: 'p1',
        },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 1_200_000,
          id: 'p2',
        },
      ],
    });

    expect(result.grossPublicPensionIncome).toBe(2_400_000);
    expect(result.netPublicPensionIncome).toBe(1_300_000);
  });

  it('bases NHI premiums on the net pension income', () => {
    const pension = calculateTaxes(pensionInputs('age65to69'), { furusato: 'limitOnly' });
    const equivalentMisc = calculateTaxes(
      {
        ...pensionInputs('age65to69'),
        incomeStreams: [{ type: 'miscellaneous' as const, amount: 1_300_000, id: 'm1' }],
      },
      { furusato: 'limitOnly' },
    );

    expect(pension.healthInsurance).toBe(equivalentMisc.healthInsurance);
    expect(pension.healthInsurance).toBeGreaterThan(0);
    // 所法22② and 地法32①: both taxes are levied on the 合計所得金額, which the 公的年金等控除
    // brings to the same 1,300,000 either way, and the social insurance deduction (所法74) is the
    // same premium, so every downstream figure matches.
    expect(pension.nationalIncomeTax).toBe(equivalentMisc.nationalIncomeTax);
    expect(pension.residenceTax.totalResidenceTax).toBe(
      equivalentMisc.residenceTax.totalResidenceTax,
    );
    expect(pension.furusatoLimit).toBe(equivalentMisc.furusatoLimit);
    expect(pension.nationalIncomeTax).toBeGreaterThan(0);
    // No National Pension contributions at 65-69, and no employment insurance,
    // so take-home is income minus taxes, the health premium, and the estimated
    // 介護保険第1号 premium (identical on both sides, so every comparison above holds).
    expect(pension.pensionPayments).toBe(0);
    // Pinned positive so the equivalence below cannot be satisfied by both sides being absent.
    expect(pension.longTermCareCategory1Premium).toBeGreaterThan(0);
    expect(pension.longTermCareCategory1Premium).toBe(equivalentMisc.longTermCareCategory1Premium);
    expect(pension.takeHomeIncome).toBe(
      pension.annualIncome -
        pension.nationalIncomeTax -
        pension.residenceTax.totalResidenceTax -
        pension.healthInsurance -
        (pension.longTermCareCategory1Premium ?? 0),
    );
  });

  it('bases the 後期高齢者医療 premium on the net pension income at 75+', () => {
    const pension = calculateTaxes(
      {
        ...pensionInputs('age75plus'),
        healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
      },
      { furusato: 'limitOnly' },
    );
    const equivalentMisc = calculateTaxes(
      {
        ...pensionInputs('age75plus'),
        healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
        incomeStreams: [{ type: 'miscellaneous' as const, amount: 1_300_000, id: 'm1' }],
      },
      { furusato: 'limitOnly' },
    );

    expect(pension.healthInsurance).toBe(equivalentMisc.healthInsurance);
    // Same 合計所得金額 and same premium, so the taxes computed on them agree too.
    expect(pension.nationalIncomeTax).toBe(equivalentMisc.nationalIncomeTax);
    expect(pension.residenceTax.totalResidenceTax).toBe(
      equivalentMisc.residenceTax.totalResidenceTax,
    );
    expect(pension.furusatoLimit).toBe(equivalentMisc.furusatoLimit);
  });

  it('reduces the deduction band when other net income exceeds ¥10,000,000', () => {
    const result = calculateTaxes({
      ...pensionInputs('age60to64'),
      incomeStreams: [
        { type: 'miscellaneous' as const, amount: 10_000_001, id: 'm1' },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 3_000_000,
          id: 'p1',
        },
      ],
    });

    // Band 2 deduction: 300,000 + 25% × (3,000,000 − 500,000) = 925,000
    expect(result.netPublicPensionIncome).toBe(2_075_000);
    expect(result.totalNetIncome).toBe(12_075_001);
  });

  it('applies the 65+ band-2 minimum when other net income exceeds ¥10,000,000', () => {
    const result = calculateTaxes({
      ...pensionInputs('age65to69'),
      incomeStreams: [
        { type: 'miscellaneous' as const, amount: 10_000_001, id: 'm1' },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 2_400_000,
          id: 'p1',
        },
      ],
    });

    // 所法35④二: band 2 gives 300,000 + 25% × (2,400,000 − 500,000) = 775,000, but 措法41の15の3
    // guarantees 1,000,000 for a recipient 65 or older, so the minimum governs.
    expect(result.netPublicPensionIncome).toBe(1_400_000);
    expect(result.totalNetIncome).toBe(11_400_001);
  });

  it('applies the band-3 deduction when other net income exceeds ¥20,000,000', () => {
    const result = calculateTaxes({
      ...pensionInputs('age60to64'),
      incomeStreams: [
        { type: 'miscellaneous' as const, amount: 20_000_001, id: 'm1' },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 3_000_000,
          id: 'p1',
        },
      ],
    });

    // 所法35④三: band 3 gives 200,000 + 25% × (3,000,000 − 500,000) = 825,000, above the band's
    // 400,000 under-65 minimum, so the computed amount governs.
    expect(result.netPublicPensionIncome).toBe(2_175_000);
    expect(result.totalNetIncome).toBe(22_175_001);
  });

  it('omits the pension fields entirely when there is no pension stream', () => {
    const result = calculateTaxes({
      ...pensionInputs('age65to69'),
      incomeStreams: [
        { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 's1' },
      ],
    });

    expect(result.grossPublicPensionIncome).toBeUndefined();
    expect(result.netPublicPensionIncome).toBeUndefined();
    expect(result.pensionIncomeAdjustmentDeduction).toBeUndefined();
  });

  it('omits the 双方 adjustment for pension-only income', () => {
    // 措法41の3の11①一 requires both 給与所得 and 年金雑所得, so pension alone never qualifies.
    const result = calculateTaxes(pensionInputs('age65to69'));

    expect(result.pensionIncomeAdjustmentDeduction).toBeUndefined();
  });

  it('judges the deduction band on net employment income, not the gross salary', () => {
    const result = calculateTaxes({
      ...pensionInputs('age65to69'),
      incomeStreams: [
        { type: 'salary' as const, amount: 11_000_000, frequency: 'annual' as const, id: 's1' },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 2_400_000,
          id: 'p1',
        },
      ],
    });

    // 給与所得 11,000,000 − 1,950,000 = 9,050,000 stays in band 1 (≤ ¥10,000,000) even though the
    // gross salary exceeds it, so the 65+ minimum deduction of 1,100,000 applies.
    expect(result.netPublicPensionIncome).toBe(1_300_000);
    expect(result.pensionIncomeAdjustmentDeduction).toBe(100_000);
    expect(result.netEmploymentIncome).toBe(8_950_000);
    expect(result.totalNetIncome).toBe(10_250_000);
  });

  describe('所得金額調整控除（給与所得と年金所得の双方を有する者）', () => {
    const salaryAndPensionInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
        {
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 2_400_000,
          id: 'p1',
        },
      ],
      ageRange: 'age65to69' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    it('deducts the full ¥100,000 from net employment income when both exceed the cap', () => {
      const result = calculateTaxes(salaryAndPensionInputs);

      expect(result.pensionIncomeAdjustmentDeduction).toBe(100_000);
      // 給与所得 2,020,000 − 100,000 adjustment
      expect(result.netEmploymentIncome).toBe(1_920_000);
      expect(result.netPublicPensionIncome).toBe(1_300_000);
      expect(result.totalNetIncome).toBe(3_220_000);
    });

    it('caps the adjustment at the net employment income when it is below ¥100,000', () => {
      const result = calculateTaxes({
        ...salaryAndPensionInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 800_000, frequency: 'annual' as const, id: 's1' },
          {
            type: 'publicPension' as const,
            payerDomicile: 'domestic' as const,
            foreignTax: 0,
            amount: 2_000_000,
            id: 'p1',
          },
        ],
      });

      // 給与所得 60,000: adjustment = 60,000 + 100,000 − 100,000, zeroing employment income
      expect(result.pensionIncomeAdjustmentDeduction).toBe(60_000);
      expect(result.netEmploymentIncome).toBe(0);
      expect(result.netPublicPensionIncome).toBe(900_000);
      expect(result.totalNetIncome).toBe(900_000);
    });

    it('caps the adjustment at the net pension income when it is below ¥100,000', () => {
      const result = calculateTaxes({
        ...salaryAndPensionInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
          {
            type: 'publicPension' as const,
            payerDomicile: 'domestic' as const,
            foreignTax: 0,
            amount: 1_150_000,
            id: 'p1',
          },
        ],
      });

      // 雑所得 1,150,000 − 1,100,000 = 50,000: adjustment = 100,000 + 50,000 − 100,000
      expect(result.netPublicPensionIncome).toBe(50_000);
      expect(result.pensionIncomeAdjustmentDeduction).toBe(50_000);
      expect(result.netEmploymentIncome).toBe(1_970_000);
      expect(result.totalNetIncome).toBe(2_020_000);
    });

    it('sums the shortfalls when both incomes are below ¥100,000', () => {
      const result = calculateTaxes({
        ...salaryAndPensionInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 800_000, frequency: 'annual' as const, id: 's1' },
          {
            type: 'publicPension' as const,
            payerDomicile: 'domestic' as const,
            foreignTax: 0,
            amount: 1_150_000,
            id: 'p1',
          },
        ],
      });

      // 給与所得 60,000 and 雑所得 50,000: adjustment = 60,000 + 50,000 − 100,000
      expect(result.pensionIncomeAdjustmentDeduction).toBe(10_000);
      expect(result.netEmploymentIncome).toBe(50_000);
      expect(result.netPublicPensionIncome).toBe(50_000);
      expect(result.totalNetIncome).toBe(100_000);
    });

    it('does not apply when the pension deduction already zeroes the pension income', () => {
      const result = calculateTaxes({
        ...salaryAndPensionInputs,
        incomeStreams: [
          { type: 'salary' as const, amount: 3_000_000, frequency: 'annual' as const, id: 's1' },
          {
            type: 'publicPension' as const,
            payerDomicile: 'domestic' as const,
            foreignTax: 0,
            amount: 1_100_000,
            id: 'p1',
          },
        ],
      });

      expect(result.pensionIncomeAdjustmentDeduction).toBeUndefined();
      expect(result.grossPublicPensionIncome).toBe(1_100_000);
      expect(result.netPublicPensionIncome).toBe(0);
      expect(result.netEmploymentIncome).toBe(2_020_000);
      expect(result.totalNetIncome).toBe(2_020_000);
    });
  });
});
