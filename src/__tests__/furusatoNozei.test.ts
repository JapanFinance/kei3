// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { DECLARATION_SPECIAL_CREDIT_RATIOS } from '../data/furusatoNozei';
import {
  EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  type HighIncomeMinimumTaxResult,
  type HomeLoanTaxCreditResult,
} from '../types/deductionsAndCredits';
import {
  DEFAULT_PROVIDER,
  DEPENDENT_COVERAGE_ID,
  LATTER_STAGE_ELDERLY_ID,
  NATIONAL_HEALTH_INSURANCE_ID,
} from '../types/healthInsurance';
import { DEFAULT_INCOME_YEAR, type TakeHomeInputs } from '../types/tax';
import { calculateDependentDeductions } from '../utils/dependentDeductions';
import {
  calculateFurusatoTemporaryIncome,
  evaluateOneStopIneligibilityReasons,
  getFurusatoOneStopOutOfPocketCost,
  getFurusatoOutOfPocketCost,
  isHighOutOfPocketCost,
  type OneStopEligibilityDerived,
} from '../utils/furusatoNozei';
import { calculateResidenceTax } from '../utils/residenceTax';
import {
  calculateTaxes,
  simulateFurusatoNozei,
  totalSocialInsurancePaid,
} from '../utils/taxCalculations';
import { makeFurusatoNozeiDetails } from './fixtures/takeHomeResults';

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

describe('getFurusatoOutOfPocketCost and isHighOutOfPocketCost', () => {
  it('computes total out-of-pocket cost including temporaryIncomeEffect', () => {
    const furusatoNozei = makeFurusatoNozeiDetails({
      limit: 2_101_000,
      incomeTaxReduction: 964_300,
      residenceTaxReduction: 1_134_600,
      temporaryIncomeEffect: { nationalIncomeTax: 40_400, residenceTax: 8_800, total: 49_200 },
    });

    expect(getFurusatoOutOfPocketCost(furusatoNozei)).toBe(51_300);
    expect(isHighOutOfPocketCost(getFurusatoOutOfPocketCost(furusatoNozei))).toBe(true);
  });

  it('flags costs above the ¥2,200 rounding margin', () => {
    const nominal = makeFurusatoNozeiDetails({
      limit: 77_000,
      incomeTaxReduction: 7_600,
      residenceTaxReduction: 67_300,
    });
    const highDonation = makeFurusatoNozeiDetails({
      limit: 98_000,
      incomeTaxReduction: 9_800,
      residenceTaxReduction: 76_400,
    });

    expect(isHighOutOfPocketCost(2_200)).toBe(false);
    expect(isHighOutOfPocketCost(2_201)).toBe(true);
    expect(isHighOutOfPocketCost(getFurusatoOutOfPocketCost(nominal))).toBe(false);
    expect(isHighOutOfPocketCost(getFurusatoOutOfPocketCost(highDonation))).toBe(true);
  });

  it('derives One-Stop out-of-pocket cost and high-cost warning when eligible', () => {
    const eligibleNominal = makeFurusatoNozeiDetails({
      limit: 98_000,
      incomeTaxReduction: 9_800,
      residenceTaxReduction: 76_400,
      oneStop: {
        eligible: true,
        declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[2]!.ratio,
        residenceTaxDeclarationSpecialCredit: 19_605,
        municipalTaxCredit: 57_602,
        prefecturalTaxCredit: 38_401,
        residenceTaxReduction: 96_000,
      },
    });
    const eligibleHigh = makeFurusatoNozeiDetails({
      limit: 50_000,
      oneStop: {
        eligible: true,
        declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[1]!.ratio,
        residenceTaxDeclarationSpecialCredit: 5_000,
        municipalTaxCredit: 28_800,
        prefecturalTaxCredit: 19_200,
        residenceTaxReduction: 40_000,
      },
    });
    const ineligible = makeFurusatoNozeiDetails({
      limit: 98_000,
      oneStop: { eligible: false, ineligibleReasons: ['medicalExpensesDeduction'] },
    });

    expect(getFurusatoOneStopOutOfPocketCost(eligibleNominal)).toBe(2_000);
    expect(isHighOutOfPocketCost(getFurusatoOneStopOutOfPocketCost(eligibleNominal)!)).toBe(false);
    expect(getFurusatoOneStopOutOfPocketCost(eligibleHigh)).toBe(10_000);
    expect(isHighOutOfPocketCost(getFurusatoOneStopOutOfPocketCost(eligibleHigh)!)).toBe(true);
    expect(getFurusatoOneStopOutOfPocketCost(ineligible)).toBeUndefined();
  });
});

describe('calculateFurusatoTemporaryIncome', () => {
  it('returns zeros for gift benefit and taxable income when donation amount is zero or negative', () => {
    expect(calculateFurusatoTemporaryIncome(0)).toEqual({
      isEstimated: true,
      giftsValue: 0,
      shippingCost: 0,
      economicBenefit: 0,
      specialDeduction: 500_000,
      remainingDeductionAllowance: 500_000,
      netTemporaryIncome: 0,
      taxableTemporaryIncome: 0,
    });
    expect(calculateFurusatoTemporaryIncome(-10_000)).toEqual({
      isEstimated: true,
      giftsValue: 0,
      shippingCost: 0,
      economicBenefit: 0,
      specialDeduction: 500_000,
      remainingDeductionAllowance: 500_000,
      netTemporaryIncome: 0,
      taxableTemporaryIncome: 0,
    });
  });

  it('uses custom economic benefit directly without shipping split when provided', () => {
    const zeroBenefit = calculateFurusatoTemporaryIncome(2_000_000, 0, 0);
    const taxableBenefit = calculateFurusatoTemporaryIncome(2_000_000, 0, 620_000);
    const sharedAllowance = calculateFurusatoTemporaryIncome(100_000, 450_000, 100_000);

    expect(zeroBenefit).toEqual({
      isEstimated: false,
      giftsValue: 0,
      shippingCost: 0,
      economicBenefit: 0,
      specialDeduction: 500_000,
      remainingDeductionAllowance: 500_000,
      netTemporaryIncome: 0,
      taxableTemporaryIncome: 0,
    });
    expect(taxableBenefit).toEqual({
      isEstimated: false,
      giftsValue: 620_000,
      shippingCost: 0,
      economicBenefit: 620_000,
      specialDeduction: 500_000,
      remainingDeductionAllowance: 0,
      netTemporaryIncome: 120_000,
      taxableTemporaryIncome: 60_000,
    });
    expect(sharedAllowance).toEqual({
      isEstimated: false,
      priorTemporaryIncome: 450_000,
      giftsValue: 100_000,
      shippingCost: 0,
      economicBenefit: 100_000,
      specialDeduction: 500_000,
      remainingDeductionAllowance: 0,
      netTemporaryIncome: 50_000,
      taxableTemporaryIncome: 25_000,
    });
  });

  it('estimates gifts (26.5%) and shipping (5.7%), reconciles benefit, and tracks remaining allowance below ¥500,000', () => {
    const estimate = calculateFurusatoTemporaryIncome(60_000);

    expect(estimate.giftsValue).toBe(15_900);
    expect(estimate.shippingCost).toBe(3_420);
    expect(estimate.economicBenefit).toBe(19_320);
    expect(estimate.giftsValue + estimate.shippingCost).toBe(estimate.economicBenefit);
    expect(estimate.remainingDeductionAllowance).toBe(480_680);
    expect(estimate.netTemporaryIncome).toBe(0);
    expect(estimate.taxableTemporaryIncome).toBe(0);
  });

  it('matches the ¥500,000 benefit threshold in the tax engine', () => {
    const below = calculateFurusatoTemporaryIncome(1_552_000);
    const above = calculateFurusatoTemporaryIncome(1_553_000);

    expect(below.economicBenefit).toBe(499_744);
    expect(below.netTemporaryIncome).toBe(0);
    expect(above.economicBenefit).toBe(500_066);
    expect(above.netTemporaryIncome).toBe(66);
  });

  it('floors ½ taxable temporary income to whole yen above ¥500,000', () => {
    const estimate = calculateFurusatoTemporaryIncome(1_553_005);

    expect(estimate.economicBenefit).toBe(500_067);
    expect(estimate.remainingDeductionAllowance).toBe(0);
    expect(estimate.netTemporaryIncome).toBe(67);
    expect(estimate.taxableTemporaryIncome).toBe(33);
  });

  it('computes incremental net and ½ taxable temporary income when prior temporary income shares the ¥500,000 deduction', () => {
    const straddling = calculateFurusatoTemporaryIncome(60_000, 490_000);
    const alreadyAbove = calculateFurusatoTemporaryIncome(60_000, 500_001);

    // 490,000 + 19,320 = 509,320 -> net = 9,320; ½ = 4,660
    expect(straddling.remainingDeductionAllowance).toBe(0);
    expect(straddling.netTemporaryIncome).toBe(9_320);
    expect(straddling.taxableTemporaryIncome).toBe(4_660);

    // Prior net = 1 (floor(1/2) = 0); with gifts net = 19,321 (floor(19,321/2) = 9,660)
    expect(alreadyAbove.netTemporaryIncome).toBe(19_320);
    expect(alreadyAbove.taxableTemporaryIncome).toBe(9_660);
  });
});

describe('taxCalculations Furusato Nozei temporary income integration', () => {
  it('leaves furusatoNozei.temporaryIncomeEffect undefined for typical incomes', () => {
    const results = calculateTaxes(baseInputs, { furusato: 'full' });

    expect(results.furusatoNozei.temporaryIncomeEffect).toBeUndefined();
  });

  it('computes exact furusatoNozei.temporaryIncomeEffect via the engine for high-limit salaries', () => {
    const highInputs = {
      ...baseInputs,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 55_000_000, frequency: 'annual' as const },
      ],
    };

    const results = calculateTaxes(highInputs, { furusato: 'full' });
    const limit = results.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const withDonationOnly = calculateTaxes(highInputs, { furusatoDonation: limit });
    const withDonationAndTemp = calculateTaxes(
      {
        ...highInputs,
        incomeStreams: [
          ...highInputs.incomeStreams,
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );

    expect(benefit.economicBenefit).toBeGreaterThan(500_000);
    expect(results.furusatoNozei.temporaryIncomeEffect).toEqual({
      nationalIncomeTax: withDonationAndTemp.nationalIncomeTax - withDonationOnly.nationalIncomeTax,
      residenceTax:
        withDonationAndTemp.residenceTax.totalResidenceTax -
        withDonationOnly.residenceTax.totalResidenceTax,
      total:
        withDonationAndTemp.nationalIncomeTax -
        withDonationOnly.nationalIncomeTax +
        (withDonationAndTemp.residenceTax.totalResidenceTax -
          withDonationOnly.residenceTax.totalResidenceTax),
    });
    expect(results.furusatoNozei.temporaryIncomeEffect!.socialInsurance).toBeUndefined();
    expect(results.furusatoNozei.temporaryIncomeEffect!.total).toBeGreaterThan(0);
  });

  it('satisfies exact telescoping out-of-pocket identity across bracket shifts with temporary income', () => {
    const bracketShiftInputs = {
      ...baseInputs,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 44_000_000, frequency: 'annual' as const },
      ],
    };

    const baseline = calculateTaxes(bracketShiftInputs, { furusato: 'full' });
    const limit = baseline.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const joint = calculateTaxes(
      {
        ...bracketShiftInputs,
        incomeStreams: [
          ...bracketShiftInputs.incomeStreams,
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );

    const exactJointOutOfPocket =
      limit +
      (joint.nationalIncomeTax - baseline.nationalIncomeTax) +
      (joint.residenceTax.totalResidenceTax - baseline.residenceTax.totalResidenceTax) +
      (totalSocialInsurancePaid(joint) - totalSocialInsurancePaid(baseline));

    expect(getFurusatoOutOfPocketCost(baseline.furusatoNozei)).toBe(exactJointOutOfPocket);
  });

  it('triggers temporaryIncomeEffect when pre-existing temporaryIncome and gift benefit together exceed ¥500,000', () => {
    // At ¥6M salary, limit is small (~¥77k, gift benefit ~¥25k < ¥500k alone), so ¥490k prior
    // temporary income straddles the shared ¥500,000 deduction (Income Tax Act Art. 34(3)).
    const straddlingInputs = {
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        { id: 't1', type: 'temporary' as const, grossReceipts: 490_000, directExpenses: 0 },
      ],
    };
    const aboveThresholdInputs = {
      ...baseInputs,
      incomeStreams: [
        ...baseInputs.incomeStreams,
        { id: 't1', type: 'temporary' as const, grossReceipts: 600_000, directExpenses: 0 },
      ],
    };

    const straddling = calculateTaxes(straddlingInputs, { furusato: 'full' });
    const above = calculateTaxes(aboveThresholdInputs, { furusato: 'full' });

    for (const [inputs, results, priorAmount] of [
      [straddlingInputs, straddling, 490_000],
      [aboveThresholdInputs, above, 600_000],
    ] as const) {
      const limit = results.furusatoNozei.limit;
      const benefit = calculateFurusatoTemporaryIncome(limit);

      expect(benefit.economicBenefit).toBeLessThan(500_000);
      expect(priorAmount + benefit.economicBenefit).toBeGreaterThan(500_000);

      const withDonationOnly = calculateTaxes(inputs, { furusatoDonation: limit });
      const withDonationAndTemp = calculateTaxes(
        {
          ...inputs,
          incomeStreams: [
            ...baseInputs.incomeStreams,
            {
              id: 't1',
              type: 'temporary' as const,
              grossReceipts: priorAmount + benefit.economicBenefit,
              directExpenses: 0,
            },
          ],
        },
        { furusatoDonation: limit },
      );

      const nationalDelta =
        withDonationAndTemp.nationalIncomeTax - withDonationOnly.nationalIncomeTax;
      const residenceDelta =
        withDonationAndTemp.residenceTax.totalResidenceTax -
        withDonationOnly.residenceTax.totalResidenceTax;
      const siDelta =
        totalSocialInsurancePaid(withDonationAndTemp) - totalSocialInsurancePaid(withDonationOnly);

      expect(results.furusatoNozei.temporaryIncomeEffect).toEqual({
        nationalIncomeTax: nationalDelta,
        residenceTax: residenceDelta,
        ...(siDelta !== 0 && { socialInsurance: siDelta }),
        total: nationalDelta + residenceDelta + siDelta,
      });
      expect(results.furusatoNozei.temporaryIncomeEffect!.total).toBeGreaterThan(0);
    }
  });

  it('internally offsets negative user temporary income against Furusato return gifts before applying ¥500,000 deduction', () => {
    // Salary ¥55M has limit ~¥2.2M (gift benefit ~¥708k > ¥500k alone), so a -¥300k temporary
    // income loss offsets gift benefit down to ¥408k (<= ¥500k), eliminating taxable gift temp income.
    const highInputs = {
      ...baseInputs,
      incomeStreams: [
        { id: 's1', type: 'salary' as const, amount: 55_000_000, frequency: 'annual' as const },
        { id: 't1', type: 'temporary' as const, grossReceipts: 100_000, directExpenses: 400_000 },
      ],
    };

    const results = calculateTaxes(highInputs, { furusato: 'full' });

    expect(results.furusatoNozei.giftTemporaryIncome.priorTemporaryIncome).toBe(-300_000);
    expect(results.furusatoNozei.giftTemporaryIncome.netTemporaryIncome).toBe(0);
    expect(results.furusatoNozei.giftTemporaryIncome.taxableTemporaryIncome).toBe(0);
    expect(results.furusatoNozei.temporaryIncomeEffect).toBeUndefined();
  });

  it('includes NHI social insurance increase and preserves exact telescoping identity below NHI cap', () => {
    const nhiInputs = {
      ...baseInputs,
      incomeStreams: [
        { id: 'b1', type: 'business' as const, amount: 4_000_000 },
        { id: 't1', type: 'temporary' as const, grossReceipts: 500_000, directExpenses: 0 },
      ],
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    };

    const baseline = calculateTaxes(nhiInputs, { furusato: 'full' });
    const limit = baseline.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const withDonationOnly = calculateTaxes(nhiInputs, { furusatoDonation: limit });
    const withDonationAndTemp = calculateTaxes(
      {
        ...nhiInputs,
        incomeStreams: [
          { id: 'b1', type: 'business' as const, amount: 4_000_000 },
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: 500_000 + benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );

    const siDelta =
      totalSocialInsurancePaid(withDonationAndTemp) - totalSocialInsurancePaid(withDonationOnly);

    expect(siDelta).toBeGreaterThan(0);
    expect(baseline.furusatoNozei.temporaryIncomeEffect?.socialInsurance).toBe(siDelta);

    const exactJointOutOfPocket =
      limit +
      (withDonationAndTemp.nationalIncomeTax - baseline.nationalIncomeTax) +
      (withDonationAndTemp.residenceTax.totalResidenceTax -
        baseline.residenceTax.totalResidenceTax) +
      (totalSocialInsurancePaid(withDonationAndTemp) - totalSocialInsurancePaid(baseline));

    expect(getFurusatoOutOfPocketCost(baseline.furusatoNozei)).toBe(exactJointOutOfPocket);
  });

  it('includes Latter-Stage Elderly (75+) and LTC Category 1 social insurance increase below cap', () => {
    const elderlyInputs = {
      ...baseInputs,
      ageRange: 'age75plus' as const,
      incomeStreams: [
        {
          id: 'p1',
          type: 'publicPension' as const,
          amount: 4_500_000,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
        },
        { id: 't1', type: 'temporary' as const, grossReceipts: 500_000, directExpenses: 0 },
      ],
      healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
    };

    const baseline = calculateTaxes(elderlyInputs, { furusato: 'full' });
    const limit = baseline.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const withDonationOnly = calculateTaxes(elderlyInputs, { furusatoDonation: limit });
    const withDonationAndTemp = calculateTaxes(
      {
        ...elderlyInputs,
        incomeStreams: [
          elderlyInputs.incomeStreams[0]!,
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: 500_000 + benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );

    const siDelta =
      totalSocialInsurancePaid(withDonationAndTemp) - totalSocialInsurancePaid(withDonationOnly);

    expect(siDelta).toBeGreaterThan(0);
    expect(baseline.furusatoNozei.temporaryIncomeEffect?.socialInsurance).toBe(siDelta);

    const exactJointOutOfPocket =
      limit +
      (withDonationAndTemp.nationalIncomeTax - baseline.nationalIncomeTax) +
      (withDonationAndTemp.residenceTax.totalResidenceTax -
        baseline.residenceTax.totalResidenceTax) +
      (totalSocialInsurancePaid(withDonationAndTemp) - totalSocialInsurancePaid(baseline));

    expect(getFurusatoOutOfPocketCost(baseline.furusatoNozei)).toBe(exactJointOutOfPocket);
  });

  it('preserves negative tax deltas without clamping at a 65+ LTC Category 1 tier cliff', () => {
    // Business net income ¥5,199,500 sits ¥500 below the LTC Category 1 Tier 11 bound (¥5,200,000).
    // With ¥460,000 prior temporary income, the gift benefit (~¥48k) nudges total temporary income
    // just past ¥500,000 (~¥4k taxable), crossing into Tier 11 (¥17,900 Osaka premium jump),
    // which exceeds the taxable income increase and lowers both income and residence tax.
    const ltcCliffInputs = {
      ...baseInputs,
      ageRange: 'age65to69' as const,
      region: 'Osaka',
      incomeStreams: [
        { id: 'b1', type: 'business' as const, amount: 5_199_500 },
        { id: 't1', type: 'temporary' as const, grossReceipts: 460_000, directExpenses: 0 },
      ],
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
    };

    const baseline = calculateTaxes(ltcCliffInputs, { furusato: 'full' });
    const limit = baseline.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const joint = calculateTaxes(
      {
        ...ltcCliffInputs,
        incomeStreams: [
          { id: 'b1', type: 'business' as const, amount: 5_199_500 },
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: 460_000 + benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );
    const effect = baseline.furusatoNozei.temporaryIncomeEffect;

    expect(effect).toBeDefined();
    expect(effect!.socialInsurance).toBeGreaterThan(0);
    expect(effect!.nationalIncomeTax).toBeLessThan(0);
    expect(effect!.residenceTax).toBeLessThan(0);
    expect(effect!.total).toBe(
      effect!.nationalIncomeTax + effect!.residenceTax + (effect!.socialInsurance ?? 0),
    );

    const exactJointOutOfPocket =
      limit +
      (joint.nationalIncomeTax - baseline.nationalIncomeTax) +
      (joint.residenceTax.totalResidenceTax - baseline.residenceTax.totalResidenceTax) +
      (totalSocialInsurancePaid(joint) - totalSocialInsurancePaid(baseline));

    expect(getFurusatoOutOfPocketCost(baseline.furusatoNozei)).toBe(exactJointOutOfPocket);
  });

  it('computes exact furusatoNozei.temporaryIncomeEffect when high-income minimum tax applies', () => {
    const minTaxInputs = {
      ...baseInputs,
      incomeStreams: [
        {
          id: 'cg1',
          type: 'capitalGains' as const,
          amount: 1_500_000_000,
          shareType: 'listed' as const,
          account: 'domesticNoWithholding' as const,
        },
      ],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    };

    const results = calculateTaxes(minTaxInputs, { furusato: 'full' });
    const limit = results.furusatoNozei.limit;
    const benefit = calculateFurusatoTemporaryIncome(limit);
    const withDonationOnly = calculateTaxes(minTaxInputs, { furusatoDonation: limit });
    const withDonationAndTemp = calculateTaxes(
      {
        ...minTaxInputs,
        incomeStreams: [
          ...minTaxInputs.incomeStreams,
          {
            id: 't1',
            type: 'temporary' as const,
            grossReceipts: benefit.economicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: limit },
    );

    expect(results.highIncomeMinimumTax).toBeDefined();
    expect(results.furusatoNozei.temporaryIncomeEffect).toEqual({
      nationalIncomeTax: withDonationAndTemp.nationalIncomeTax - withDonationOnly.nationalIncomeTax,
      residenceTax:
        withDonationAndTemp.residenceTax.totalResidenceTax -
        withDonationOnly.residenceTax.totalResidenceTax,
      total:
        withDonationAndTemp.nationalIncomeTax -
        withDonationOnly.nationalIncomeTax +
        (withDonationAndTemp.residenceTax.totalResidenceTax -
          withDonationOnly.residenceTax.totalResidenceTax),
    });
  });
});

describe('evaluateOneStopIneligibilityReasons', () => {
  const baseEligibilityInputs: Pick<
    TakeHomeInputs,
    'incomeStreams' | 'dcPlanContributions' | 'homeLoanTaxCredit' | 'incomeYear'
  > = {
    incomeStreams: [{ id: 's1', type: 'salary', amount: 6_000_000, frequency: 'annual' }],
    dcPlanContributions: 0,
    incomeYear: 2026,
  };

  const baseDerived: OneStopEligibilityDerived = {
    taxableTemporaryIncome: 0,
    giftTemporaryIncome: calculateFurusatoTemporaryIncome(60_000),
    hasEmploymentIncome: true,
    grossEmploymentIncome: 6_000_000,
    netEmploymentIncome: 4_360_000,
    grossPublicPensionIncome: 0,
    netPublicPensionIncome: 0,
    netBusinessAndMiscIncome: 0,
    businessBlueFilerDeduction: 0,
    hasSeparateReportedInvestment: false,
    aggregateDividends: 0,
    aggregateInterest: 0,
    additionalDeductions: { national: 0, residence: 0, items: [] },
    familyNationalPension: undefined,
    homeLoanTaxCredit: undefined,
    foreignTax: 0,
    highIncomeMinimumTax: undefined,
  };

  const appliedHomeLoanResult: HomeLoanTaxCreditResult = {
    availableCredit: 200_000,
    appliedToIncomeTax: 200_000,
    appliedToResidenceTax: 0,
    unusedCredit: 0,
    warnings: [],
  };

  const rejectedHomeLoanResult: HomeLoanTaxCreditResult = {
    availableCredit: 0,
    appliedToIncomeTax: 0,
    appliedToResidenceTax: 0,
    unusedCredit: 0,
    warnings: ['rejected'],
  };

  it('returns empty array for an ordinary salary earner with non-taxable gift benefit', () => {
    expect(evaluateOneStopIneligibilityReasons(baseEligibilityInputs, baseDerived)).toEqual([]);
  });

  it('enforces exact statutory thresholds for salary, pension, and combined net income', () => {
    const atThresholds = evaluateOneStopIneligibilityReasons(baseEligibilityInputs, {
      ...baseDerived,
      grossEmploymentIncome: 20_000_000,
      netEmploymentIncome: 18_050_000,
      grossPublicPensionIncome: 4_000_000,
      netPublicPensionIncome: 0,
    });
    const overThresholds = evaluateOneStopIneligibilityReasons(baseEligibilityInputs, {
      ...baseDerived,
      grossEmploymentIncome: 20_000_001,
      netEmploymentIncome: 18_050_001,
      grossPublicPensionIncome: 4_000_001,
      netPublicPensionIncome: 1,
    });

    expect(atThresholds).toEqual([]);
    expect(overThresholds).toEqual([
      'employmentIncomeOverThreshold',
      'publicPensionOverThreshold',
      'employmentAndPublicPension',
    ]);
  });

  it('detects all statutory income, deduction, and tax credit disqualifiers', () => {
    const reasons = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        incomeStreams: [
          { id: 're1', type: 'realEstate', amount: 250_000, location: 'domestic', foreignTax: 0 },
          { id: 'sc1', type: 'stockCompensation', amount: 1_000_000, issuerDomicile: 'foreign' },
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 1_500_000,
            payerDomicile: 'foreign',
            treatyCredit: 'unavailable',
            foreignTax: 0,
          },
        ],
        homeLoanTaxCredit: { moveInYear: 2026, creditAmount: 200_000 },
      },
      {
        ...baseDerived,
        taxableTemporaryIncome: 100_000,
        giftTemporaryIncome: {
          ...baseDerived.giftTemporaryIncome,
          netTemporaryIncome: 100_000,
          taxableTemporaryIncome: 50_000,
        },
        netBusinessAndMiscIncome: -100_000,
        businessBlueFilerDeduction: 100_000,
        hasSeparateReportedInvestment: true,
        additionalDeductions: {
          national: 50_000,
          residence: 50_000,
          items: [{ key: 'medical', national: 50_000, residence: 50_000 }],
        },
        homeLoanTaxCredit: appliedHomeLoanResult,
        foreignTax: 10_000,
        highIncomeMinimumTax: {} as HighIncomeMinimumTaxResult,
      },
    );

    expect(reasons).toEqual([
      'temporaryIncome',
      'businessOrMiscIncome',
      'realEstateIncome',
      'foreignStockCompensation',
      'foreignPublicPension',
      'reportedInvestmentIncome',
      'medicalExpensesDeduction',
      'homeLoanFirstYear',
      'foreignTaxCredit',
      'highIncomeMinimumTax',
    ]);

    const giftOnlyTemporaryReasons = evaluateOneStopIneligibilityReasons(baseEligibilityInputs, {
      ...baseDerived,
      taxableTemporaryIncome: 0,
      giftTemporaryIncome: {
        ...baseDerived.giftTemporaryIncome,
        netTemporaryIncome: 100_000,
        taxableTemporaryIncome: 50_000,
      },
    });

    expect(giftOnlyTemporaryReasons).toEqual(['furusatoGiftTemporaryIncome']);
  });

  it('flags pensioner unwithheld deductions when not employed and ignores Year 2+ home loan', () => {
    const pensionerWithIdeco = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        dcPlanContributions: 120_000,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 200_000 },
      },
      {
        ...baseDerived,
        hasEmploymentIncome: false,
        grossEmploymentIncome: 0,
        netEmploymentIncome: 0,
        grossPublicPensionIncome: 3_500_000,
        netPublicPensionIncome: 2_400_000,
        homeLoanTaxCredit: appliedHomeLoanResult,
      },
    );
    const salaryYear2HomeLoan = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 200_000 },
      },
      {
        ...baseDerived,
        homeLoanTaxCredit: appliedHomeLoanResult,
      },
    );

    expect(pensionerWithIdeco).toEqual(['pensionerUnwithheldDeductions']);
    expect(salaryYear2HomeLoan).toEqual([]);
  });

  it('ignores zero-amount real estate streams, rejected home loan credits, and 1-yen temporary income rounding to ¥0', () => {
    const zeroRealEstate = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        incomeStreams: [
          ...baseEligibilityInputs.incomeStreams,
          { id: 're-zero', type: 'realEstate', amount: 0, location: 'domestic', foreignTax: 0 },
        ],
      },
      baseDerived,
    );
    const nonzeroRealEstateWithForeignTaxOnly = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        incomeStreams: [
          ...baseEligibilityInputs.incomeStreams,
          { id: 're-ft', type: 'realEstate', amount: 0, location: 'foreign', foreignTax: 5_000 },
        ],
      },
      baseDerived,
    );
    const rejectedYear1HomeLoan = evaluateOneStopIneligibilityReasons(
      {
        ...baseEligibilityInputs,
        homeLoanTaxCredit: { moveInYear: 2026, creditAmount: 200_000 },
      },
      {
        ...baseDerived,
        homeLoanTaxCredit: rejectedHomeLoanResult,
      },
    );
    const oneYenNetTempIncome = evaluateOneStopIneligibilityReasons(baseEligibilityInputs, {
      ...baseDerived,
      giftTemporaryIncome: {
        ...baseDerived.giftTemporaryIncome,
        netTemporaryIncome: 1,
        taxableTemporaryIncome: 0,
      },
    });

    expect(zeroRealEstate).toEqual([]);
    expect(nonzeroRealEstateWithForeignTaxOnly).toEqual(['realEstateIncome']);
    expect(rejectedYear1HomeLoan).toEqual([]);
    expect(oneYenNetTempIncome).toEqual([]);
  });
});

describe('simulateFurusatoNozei with user-entered donation plans', () => {
  const salary5MInputs: TakeHomeInputs = {
    ...baseInputs,
    incomeStreams: [{ id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
  };

  it('matches default calculateTaxes furusatoNozei when no custom plan overrides are provided', () => {
    const baseline = calculateTaxes(salary5MInputs, { furusato: 'full' });
    const simulated = simulateFurusatoNozei(salary5MInputs);

    expect(simulated).toEqual(baseline.furusatoNozei);
    expect(simulated.donationAmount).toBe(simulated.limit);
  });

  it('produces zero reductions and exact out-of-pocket cost for donations at or below ¥2,000', () => {
    const zeroDonation = simulateFurusatoNozei(salary5MInputs, { donationAmount: 0 });
    const atThreshold = simulateFurusatoNozei(salary5MInputs, { donationAmount: 2_000 });

    expect(zeroDonation.donationAmount).toBe(0);
    expect(zeroDonation.incomeTaxReduction).toBe(0);
    expect(zeroDonation.residenceTaxReduction).toBe(0);
    expect(zeroDonation.municipalTaxCredit).toBe(0);
    expect(zeroDonation.prefecturalTaxCredit).toBe(0);
    expect(getFurusatoOutOfPocketCost(zeroDonation)).toBe(0);
    expect(getFurusatoOneStopOutOfPocketCost(zeroDonation)).toBe(0);

    expect(atThreshold.donationAmount).toBe(2_000);
    expect(atThreshold.nationalDonationDeduction).toBe(0);
    expect(atThreshold.residenceTaxDonationBasicDeduction).toBe(0);
    expect(atThreshold.residenceTaxSpecialDeduction).toBe(0);
    expect(getFurusatoOutOfPocketCost(atThreshold)).toBe(2_000);
    expect(getFurusatoOneStopOutOfPocketCost(atThreshold)).toBe(2_000);
  });

  it('computes exact under-limit deductions, per-side residence credits, and nominal cost', () => {
    const simulated = simulateFurusatoNozei(salary5MInputs, { donationAmount: 30_000 });

    expect(simulated.limit).toBe(58_000);
    expect(simulated.donationAmount).toBe(30_000);
    expect(simulated.nationalDonationDeduction).toBe(28_000);
    // Basic: 10% of 28,000 = 2,800 (city 1,680 + pref 1,120)
    // Special: 84.895% of 28,000 = 23,770.6 (city ceil 14,263 + pref ceil 9,509 = 23,772)
    expect(simulated.residenceTaxDonationBasicDeduction).toBe(2_800);
    expect(simulated.residenceTaxSpecialDeduction).toBe(23_772);
    expect(simulated.municipalTaxCredit).toBe(15_943);
    expect(simulated.prefecturalTaxCredit).toBe(10_629);
    expect(getFurusatoOutOfPocketCost(simulated)).toBeLessThanOrEqual(2_200);
    expect(getFurusatoOneStopOutOfPocketCost(simulated)).toBeLessThanOrEqual(2_200);
  });

  it('shows Tax Return beating One-Stop when donating above the limit because One-Stop caps Declaration Special Credit', () => {
    const simulated = simulateFurusatoNozei(salary5MInputs, { donationAmount: 100_000 });

    expect(simulated.limit).toBe(58_000);
    expect(simulated.donationAmount).toBe(100_000);
    expect(simulated.residenceTaxSpecialDeduction).toBe(
      simulated.calculationBreakdown.maxSpecialDeduction,
    );
    expect(simulated.oneStop?.eligible).toBe(true);

    const taxReturnCost = getFurusatoOutOfPocketCost(simulated);
    const oneStopCost = getFurusatoOneStopOutOfPocketCost(simulated)!;

    expect(taxReturnCost).toBeGreaterThan(2_200);
    expect(oneStopCost).toBeGreaterThan(taxReturnCost);
  });

  it('clamps deductions at both 30% residence ceiling and 40% national ceiling for very large donations', () => {
    const baseline = calculateTaxes(salary5MInputs, { furusato: 'full' });
    const hugeDonation = 3_000_000;
    const simulated = simulateFurusatoNozei(salary5MInputs, {
      donationAmount: hugeDonation,
    });

    const expectedNationalCeiling = Math.floor(baseline.totalNetIncome * 0.4);
    const expectedResidenceCeiling = Math.floor(baseline.totalNetIncome * 0.3);

    expect(simulated.nationalDonationIncomeCeiling).toBe(expectedNationalCeiling);
    expect(simulated.nationalDonationDeduction).toBe(expectedNationalCeiling - 2_000);
    expect(simulated.calculationBreakdown.donationIncomeCeiling).toBe(expectedResidenceCeiling);
    expect(simulated.residenceTaxDonationBasicDeduction).toBe(
      Math.ceil((expectedResidenceCeiling - 2_000) * 0.06) +
        Math.ceil((expectedResidenceCeiling - 2_000) * 0.04),
    );
  });

  it('handles ¥0 donation with custom giftEconomicBenefit above ¥500,000 (prior-year delivery) without recursion', () => {
    const baseline = calculateTaxes(salary5MInputs, { furusato: 'full' });
    const withTempOnly = calculateTaxes({
      ...salary5MInputs,
      incomeStreams: [
        ...salary5MInputs.incomeStreams,
        { id: 't1', type: 'temporary', grossReceipts: 600_000, directExpenses: 0 },
      ],
    });
    const simulated = simulateFurusatoNozei(salary5MInputs, {
      donationAmount: 0,
      giftEconomicBenefit: 600_000,
    });

    expect(simulated.giftTemporaryIncome.isEstimated).toBe(false);
    expect(simulated.giftTemporaryIncome.taxableTemporaryIncome).toBe(50_000);
    expect(simulated.temporaryIncomeEffect).toEqual({
      nationalIncomeTax: withTempOnly.nationalIncomeTax - baseline.nationalIncomeTax,
      residenceTax:
        withTempOnly.residenceTax.totalResidenceTax - baseline.residenceTax.totalResidenceTax,
      total:
        withTempOnly.nationalIncomeTax -
        baseline.nationalIncomeTax +
        (withTempOnly.residenceTax.totalResidenceTax - baseline.residenceTax.totalResidenceTax),
    });
    expect(simulated.oneStop).toEqual({
      eligible: false,
      ineligibleReasons: ['furusatoGiftTemporaryIncome'],
    });
  });

  it('eliminates temporaryIncomeEffect and furusatoGiftTemporaryIncome One-Stop disqualifier when custom gift benefit is ¥0', () => {
    // ¥15M salary is One-Stop eligible (<= ¥20M), but an excess ¥2M donation triggers estimated temp income (~¥644k).
    const salary15MInputs: TakeHomeInputs = {
      ...baseInputs,
      incomeStreams: [{ id: 's1', type: 'salary', amount: 15_000_000, frequency: 'annual' }],
    };

    const estimated = simulateFurusatoNozei(salary15MInputs, {
      donationAmount: 2_000_000,
    });
    const zeroGift = simulateFurusatoNozei(salary15MInputs, {
      donationAmount: 2_000_000,
      giftEconomicBenefit: 0,
    });

    expect(estimated.temporaryIncomeEffect).toBeDefined();
    expect(estimated.oneStop).toEqual({
      eligible: false,
      ineligibleReasons: ['furusatoGiftTemporaryIncome'],
    });
    expect(zeroGift.giftTemporaryIncome.isEstimated).toBe(false);
    expect(zeroGift.temporaryIncomeEffect).toBeUndefined();
    expect(zeroGift.oneStop?.eligible).toBe(true);
  });

  it('preserves exact telescoping out-of-pocket identity for custom donation and custom gift benefit', () => {
    const customDonation = 120_000;
    const customGiftBenefit = 700_000;
    const baseline = calculateTaxes(salary5MInputs, { furusato: 'full' });
    const simulated = simulateFurusatoNozei(salary5MInputs, {
      donationAmount: customDonation,
      giftEconomicBenefit: customGiftBenefit,
    });
    const joint = calculateTaxes(
      {
        ...salary5MInputs,
        incomeStreams: [
          ...salary5MInputs.incomeStreams,
          { id: 't1', type: 'temporary', grossReceipts: customGiftBenefit, directExpenses: 0 },
        ],
      },
      { furusatoDonation: customDonation },
    );

    const exactJointOutOfPocket =
      customDonation +
      (joint.nationalIncomeTax - baseline.nationalIncomeTax) +
      (joint.residenceTax.totalResidenceTax - baseline.residenceTax.totalResidenceTax) +
      (totalSocialInsurancePaid(joint) - totalSocialInsurancePaid(baseline));

    expect(getFurusatoOutOfPocketCost(simulated)).toBe(exactJointOutOfPocket);
  });

  it('matches direct furusatoDonation calculation across home loan, foreign tax credit, and minimum tax cliff', () => {
    const scenarios: Array<{ label: string; inputs: TakeHomeInputs }> = [
      {
        label: 'home loan spillover interaction',
        inputs: {
          ...salary5MInputs,
          homeLoanTaxCredit: {
            moveInYear: 2024,
            creditAmount: 200_000,
          },
        },
      },
      {
        label: 'foreign tax credit with reported separate dividends',
        inputs: {
          ...salary5MInputs,
          incomeStreams: [
            ...salary5MInputs.incomeStreams,
            {
              id: 'wa1',
              type: 'withholdingAccount',
              capitalGains: 0,
              dividends: 1_000_000,
              foreignDividends: 1_000_000,
              foreignTax: 100_000,
              reportsCapitalGains: false,
              reportsDividends: true,
            },
          ],
        },
      },
      {
        label: 'high-income minimum tax cliff crossed by furusato donation',
        inputs: {
          ...salary5MInputs,
          incomeStreams: [
            { id: 's1', type: 'salary', amount: 100_000_000, frequency: 'annual' },
            {
              id: 'wa1',
              type: 'withholdingAccount',
              capitalGains: 1_270_000_000,
              dividends: 0,
              foreignDividends: 0,
              foreignTax: 0,
              reportsCapitalGains: false,
              reportsDividends: false,
            },
          ],
        },
      },
    ];

    for (const scenario of scenarios) {
      const full = calculateTaxes(scenario.inputs, { furusato: 'full' });
      const direct = calculateTaxes(scenario.inputs, {
        furusatoDonation: full.furusatoNozei.limit,
      });
      const simulatedAtLimit = simulateFurusatoNozei(scenario.inputs);

      expect(simulatedAtLimit, scenario.label).toEqual(full.furusatoNozei);
      expect(full.furusatoNozei.incomeTaxReduction, scenario.label).toBe(
        Math.max(0, full.nationalIncomeTax - direct.nationalIncomeTax),
      );
      expect(full.furusatoNozei.residenceTaxReduction, scenario.label).toBe(
        Math.max(0, full.residenceTax.totalResidenceTax - direct.residenceTax.totalResidenceTax),
      );

      // Verify custom planned donation against direct furusatoDonation calculation as well
      const customDonation = Math.max(10_000, Math.round(full.furusatoNozei.limit / 2));
      const simulatedCustom = simulateFurusatoNozei(scenario.inputs, {
        donationAmount: customDonation,
      });
      const directCustom = calculateTaxes(scenario.inputs, { furusatoDonation: customDonation });

      expect(simulatedCustom.incomeTaxReduction, `${scenario.label} (custom)`).toBe(
        Math.max(0, full.nationalIncomeTax - directCustom.nationalIncomeTax),
      );
      expect(simulatedCustom.residenceTaxReduction, `${scenario.label} (custom)`).toBe(
        Math.max(
          0,
          full.residenceTax.totalResidenceTax - directCustom.residenceTax.totalResidenceTax,
        ),
      );

      if (scenario.label === 'high-income minimum tax cliff crossed by furusato donation') {
        expect(full.highIncomeMinimumTax).toBeUndefined();
        expect(direct.highIncomeMinimumTax).toBeDefined();
        expect(full.furusatoNozei.incomeTaxReduction).toBe(0);
        expect(full.furusatoNozei.residenceTaxReduction).toBe(0);
      }
    }
  });

  it('matches direct furusatoDonation calculation for an over-limit planned donation', () => {
    const baseline = calculateTaxes(salary5MInputs);
    const overLimitDonation = 150_000;
    const simulated = simulateFurusatoNozei(salary5MInputs, {
      donationAmount: overLimitDonation,
    });
    const direct = calculateTaxes(salary5MInputs, {
      furusatoDonation: overLimitDonation,
    });

    expect(overLimitDonation).toBeGreaterThan(simulated.limit);
    expect(simulated.incomeTaxReduction).toBe(
      Math.max(0, baseline.nationalIncomeTax - direct.nationalIncomeTax),
    );
    expect(simulated.residenceTaxReduction).toBe(
      Math.max(0, baseline.residenceTax.totalResidenceTax - direct.residenceTax.totalResidenceTax),
    );
  });

  it('matches direct calculateResidenceTax for One-Stop residenceTaxReduction including home loan spillover', () => {
    const scenarios: Array<{ label: string; inputs: TakeHomeInputs }> = [
      { label: 'standard salary', inputs: salary5MInputs },
      {
        label: 'Year 2+ home loan spillover',
        inputs: {
          ...salary5MInputs,
          homeLoanTaxCredit: {
            moveInYear: 2024,
            creditAmount: 200_000,
          },
        },
      },
    ];

    for (const scenario of scenarios) {
      const full = calculateTaxes(scenario.inputs, { furusato: 'full' });
      const oneStop = full.furusatoNozei.oneStop;

      expect(oneStop?.eligible, scenario.label).toBe(true);

      if (!oneStop?.eligible) continue;

      const dependentDeductions = calculateDependentDeductions(
        scenario.inputs.dependents,
        scenario.inputs.incomeYear,
        full.totalNetIncome,
      );
      const directOneStopResidenceTax = calculateResidenceTax(
        full.totalNetIncome,
        totalSocialInsurancePaid(full) +
          scenario.inputs.dcPlanContributions +
          full.additionalDeductions.residence,
        dependentDeductions,
        scenario.inputs.incomeYear,
        scenario.inputs.ageRange,
        scenario.inputs.personalCircumstances,
        {
          homeLoan: full.homeLoanTaxCredit?.appliedToResidenceTax ?? 0,
          furusato: {
            city: oneStop.municipalTaxCredit,
            prefecture: oneStop.prefecturalTaxCredit,
          },
        },
      );

      expect(oneStop.residenceTaxReduction, scenario.label).toBe(
        Math.max(
          0,
          full.residenceTax.totalResidenceTax - directOneStopResidenceTax.totalResidenceTax,
        ),
      );
    }
  });

  it('uses full-reported social insurance as the baseline for temporaryIncomeEffect on the minimum-tax fallback path', () => {
    // NHI taxpayer below the NHI cap at baseline (only ¥5M salary is reported while capital gains
    // remain unreported). A Furusato donation crosses the High-Income Minimum Tax cliff, forcing
    // full reporting and pushing NHI to the cap in both the with-Furusato and
    // with-Furusato-and-gift-temp-income passes.
    const inputs: TakeHomeInputs = {
      ...salary5MInputs,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' },
        {
          id: 'wa1',
          type: 'withholdingAccount',
          capitalGains: 1_023_900_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
      ],
    };

    const baseline = calculateTaxes(inputs);
    const donationAmount = 500_000;
    const giftEconomicBenefit = 600_000;
    const simulated = simulateFurusatoNozei(inputs, {
      donationAmount,
      giftEconomicBenefit,
    });
    const directWithFurusato = calculateTaxes(inputs, {
      furusatoDonation: donationAmount,
    });
    const directWithFurusatoAndGift = calculateTaxes(
      {
        ...inputs,
        incomeStreams: [
          ...inputs.incomeStreams,
          {
            id: 'gift',
            type: 'temporary',
            grossReceipts: giftEconomicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: donationAmount },
    );

    expect(baseline.highIncomeMinimumTax).toBeUndefined();
    expect(directWithFurusato.highIncomeMinimumTax).toBeDefined();
    expect(totalSocialInsurancePaid(directWithFurusato)).toBeGreaterThan(
      totalSocialInsurancePaid(baseline),
    );
    expect(simulated.temporaryIncomeEffect).toBeDefined();
    expect(simulated.temporaryIncomeEffect?.socialInsurance ?? 0).toBe(
      totalSocialInsurancePaid(directWithFurusatoAndGift) -
        totalSocialInsurancePaid(directWithFurusato),
    );
    expect(simulated.temporaryIncomeEffect?.nationalIncomeTax).toBe(
      directWithFurusatoAndGift.nationalIncomeTax - directWithFurusato.nationalIncomeTax,
    );
    expect(simulated.temporaryIncomeEffect?.residenceTax).toBe(
      directWithFurusatoAndGift.residenceTax.totalResidenceTax -
        directWithFurusato.residenceTax.totalResidenceTax,
    );
  });

  it('matches direct calculation when baseline already triggered full-reporting minimum tax and custom plan adds gift temporary income', () => {
    const inputs: TakeHomeInputs = {
      ...salary5MInputs,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 100_000_000, frequency: 'annual' },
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

    const baseline = calculateTaxes(inputs, { furusato: 'full' });
    const donationAmount = 2_000_000;
    const giftEconomicBenefit = 700_000;
    const simulated = simulateFurusatoNozei(inputs, {
      donationAmount,
      giftEconomicBenefit,
    });
    const directWithFurusato = calculateTaxes(inputs, { furusatoDonation: donationAmount });
    const directWithFurusatoAndGift = calculateTaxes(
      {
        ...inputs,
        incomeStreams: [
          ...inputs.incomeStreams,
          {
            id: 'gift',
            type: 'temporary',
            grossReceipts: giftEconomicBenefit,
            directExpenses: 0,
          },
        ],
      },
      { furusatoDonation: donationAmount },
    );

    expect(baseline.highIncomeMinimumTax).toBeDefined();
    expect(simulated.incomeTaxReduction).toBe(
      Math.max(0, baseline.nationalIncomeTax - directWithFurusato.nationalIncomeTax),
    );
    expect(simulated.residenceTaxReduction).toBe(
      Math.max(
        0,
        baseline.residenceTax.totalResidenceTax - directWithFurusato.residenceTax.totalResidenceTax,
      ),
    );
    expect(simulated.temporaryIncomeEffect).toEqual({
      nationalIncomeTax:
        directWithFurusatoAndGift.nationalIncomeTax - directWithFurusato.nationalIncomeTax,
      residenceTax:
        directWithFurusatoAndGift.residenceTax.totalResidenceTax -
        directWithFurusato.residenceTax.totalResidenceTax,
      total:
        directWithFurusatoAndGift.nationalIncomeTax -
        directWithFurusato.nationalIncomeTax +
        (directWithFurusatoAndGift.residenceTax.totalResidenceTax -
          directWithFurusato.residenceTax.totalResidenceTax),
    });
  });

  it('keeps full-reported basis on custom gift plan when baseline already triggered minimum tax near the cliff', () => {
    const inputs: TakeHomeInputs = {
      ...salary5MInputs,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 50_000_000, frequency: 'annual' },
        {
          id: 'wa1',
          type: 'withholdingAccount',
          capitalGains: 1_125_000_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
      ],
    };

    const baseline = calculateTaxes(inputs, { furusato: 'full' });
    const simulated = simulateFurusatoNozei(inputs, {
      donationAmount: 0,
      giftEconomicBenefit: 3_000_000,
    });

    expect(baseline.highIncomeMinimumTax).toBeDefined();
    expect(simulated.temporaryIncomeEffect?.total).toBeGreaterThan(0);
  });

  it('clamps negative dcPlanContributions and NaN furusatoDonation consistently with calculateTaxes', () => {
    const negDcInputs: TakeHomeInputs = { ...salary5MInputs, dcPlanContributions: -100_000 };
    const zeroDcInputs: TakeHomeInputs = { ...salary5MInputs, dcPlanContributions: 0 };

    const zeroBaseline = calculateTaxes(zeroDcInputs, { furusato: 'full' });
    const simulatedNeg = simulateFurusatoNozei(negDcInputs, {
      donationAmount: 50_000,
    });
    const simulatedZero = simulateFurusatoNozei(zeroDcInputs, {
      donationAmount: 50_000,
    });
    const nanDonation = calculateTaxes(salary5MInputs, { furusatoDonation: Number.NaN });

    expect(simulatedNeg).toEqual(simulatedZero);
    expect(nanDonation.nationalIncomeTax).toBe(zeroBaseline.nationalIncomeTax);
    expect(nanDonation.residenceTax.totalResidenceTax).toBe(
      zeroBaseline.residenceTax.totalResidenceTax,
    );
  });

  it('caps special deduction at ¥1,930,000 on over-limit 2027 donations while preserving basic and national deductions', () => {
    const inputs: TakeHomeInputs = {
      ...baseInputs,
      incomeYear: 2027,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
      incomeStreams: [{ id: 's1', type: 'salary', amount: 150_000_000, frequency: 'annual' }],
    };

    const atLimit = simulateFurusatoNozei(inputs, { giftEconomicBenefit: 0 });
    const overLimit = simulateFurusatoNozei(inputs, {
      donationAmount: 5_000_000,
      giftEconomicBenefit: 0,
    });

    expect(atLimit.limit).toBe(4_382_000);
    expect(overLimit.residenceTaxSpecialDeduction).toBe(1_930_000);
    expect(overLimit.residenceTaxDonationBasicDeduction).toBe(499_800);
    expect(overLimit.nationalDonationDeduction).toBe(4_998_000);
    expect(overLimit.incomeTaxReduction).toBeGreaterThan(atLimit.incomeTaxReduction);
    expect(getFurusatoOutOfPocketCost(overLimit)).toBeGreaterThan(
      getFurusatoOutOfPocketCost(atLimit),
    );
  });
});
