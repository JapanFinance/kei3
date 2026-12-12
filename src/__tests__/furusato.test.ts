// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import { getFurusatoSpecialDeductionFixedCap } from '../data/furusatoNozei';
import { percentTo } from '../data/rate';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import type { FurusatoNozeiDetails } from '../types/furusatoNozei';
import { DEFAULT_PROVIDER } from '../types/healthInsurance';
import type { TakeHomeInputs } from '../types/tax';
import {
  calculateFurusatoAdjustedTaxableIncome,
  calculateFurusatoOneStopResidenceCreditFromBreakdown,
  calculateFurusatoResidenceCredit,
  calculateFurusatoTemporaryIncome,
  getDeclarationSpecialCreditRatio,
  getFurusatoOneStopOutOfPocketCost,
  getFurusatoOutOfPocketCost,
  getSpecialDeductionMultiplier,
  isFurusatoFixedCapBinding,
} from '../utils/furusatoNozei';
import { calculateTaxes as calculateBaselineTaxes } from '../utils/taxCalculations';
import { makeDependent, makeSpouse } from './fixtures/dependents';

const calculateTaxes = (inputs: TakeHomeInputs) =>
  calculateBaselineTaxes(inputs, { furusato: 'full' });

describe('calculateFurusatoNozeiLimit', () => {
  it('calculates furusato nozei for the default salary', () => {
    const fn = calculateFNForIncome(5_000_000);

    expect(fn.limit).toBe(58_000);
    expect(getFurusatoOutOfPocketCost(fn)).toBe(2_000);
    expect(fn.incomeTaxReduction).toBe(2_900);
    expect(fn.residenceTaxReduction).toBe(53_100);
  });

  it('calculates furusato nozei for the salary with lower out-of-pocket cost', () => {
    const fn = calculateFNForIncome(6_000_000);

    expect(fn.limit).toBe(77_000);
    expect(getFurusatoOutOfPocketCost(fn)).toBe(2_100);
    expect(fn.incomeTaxReduction).toBe(7_600);
    expect(fn.residenceTaxReduction).toBe(67_300);
  });

  it('calculates furusato nozei for the salary with slightly higher out-of-pocket cost', () => {
    const fn = calculateFNForIncome(8_800_000);

    expect(fn.limit).toBe(151_000);
    expect(getFurusatoOutOfPocketCost(fn)).toBe(1_800);
    expect(fn.incomeTaxReduction).toBe(30_500);
    expect(fn.residenceTaxReduction).toBe(118_700);
  });

  it('high-income salary matches 23% bracket with basic deduction adjustment', () => {
    const fn = calculateFNForIncome(13_000_000);

    expect(getFurusatoOutOfPocketCost(fn)).toBe(1_900);
    expect(fn.limit).toBe(277_000);
    expect(fn.incomeTaxReduction).toBe(64_600);
    expect(fn.residenceTaxReduction).toBe(210_500);
  });

  it('mid range salary matches 10% bracket with basic deduction adjustment', () => {
    const fn = calculateFNForIncome(6_500_000);

    expect(fn.limit).toBe(86_000);
    expect(getFurusatoOutOfPocketCost(fn)).toBe(2_000);
    expect(fn.incomeTaxReduction).toBe(8_600);
    expect(fn.residenceTaxReduction).toBe(75_400);
  });

  it('returns 0 for zero or negative taxable income', () => {
    expect(calculateFNForIncome(0).limit).toBe(0);
    expect(calculateFNForIncome(-1000).limit).toBe(0);
  });

  it('furusato nozei limit is reduced by DC plan contributions', () => {
    const fn = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 240_000, // 20,000 yen per month
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    }).furusatoNozei;

    const fnWithoutDC = calculateFNForIncome(5_000_000);

    expect(fn.limit).toBeLessThan(fnWithoutDC.limit);
    expect(fn.limit).toBe(52_000);
    expect(getFurusatoOutOfPocketCost(fn)).toBe(2_100);
  });

  describe('home loan tax credit (住宅ローン控除) interactions', () => {
    const baseInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 'test', type: 'salary' as const, amount: 7_000_000, frequency: 'annual' as const },
      ],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    it('reduces income tax by the credit plus the recomputed surtax (correct surtax ordering)', () => {
      const baseline = calculateTaxes(baseInputs);
      const withCredit = calculateTaxes({
        ...baseInputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 100_000 },
      });

      expect(withCredit.homeLoanTaxCredit?.appliedToIncomeTax).toBe(100_000);
      expect(withCredit.homeLoanTaxCredit?.appliedToResidenceTax).toBe(0);

      // The credit reduces the base income tax, then the 2.1% surtax recomputes on the
      // smaller base — so the total income tax falls by exactly 100,000 × 1.021 = 102,100,
      // NOT a flat 100,000 (which the buggy ordering would give).
      const reduction = baseline.nationalIncomeTax - withCredit.nationalIncomeTax;

      expect(reduction).toBe(102_100);
    });

    it('20% furusato cap is calculated against pre-credit residence tax (limit unchanged when no spillover)', () => {
      const baseline = calculateTaxes(baseInputs);
      const withCredit = calculateTaxes({
        ...baseInputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 100_000 }, // small credit, all absorbed by income tax
      });

      // Residence tax unchanged because no spillover happens
      expect(withCredit.residenceTax.totalResidenceTax).toBe(
        baseline.residenceTax.totalResidenceTax,
      );
      // Furusato limit unchanged: 20% cap uses pre-credit residence tax (== current residence tax here)
      expect(withCredit.furusatoNozei.limit).toBe(baseline.furusatoNozei.limit);
      // Income tax refund portion unchanged: remaining income tax is still well above it
      expect(withCredit.furusatoNozei.incomeTaxReduction).toBe(
        baseline.furusatoNozei.incomeTaxReduction,
      );
    });

    it('spillover into residence tax reduces actual residence tax without shrinking furusato limit', () => {
      // Large credit relative to income tax → spillover triggers
      const baseline = calculateTaxes(baseInputs);
      const withCredit = calculateTaxes({
        ...baseInputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: baseline.nationalIncomeTax + 50_000 },
      });

      expect(withCredit.nationalIncomeTax).toBe(0);
      expect(withCredit.homeLoanTaxCredit?.appliedToResidenceTax).toBeGreaterThan(0);
      expect(withCredit.residenceTax.totalResidenceTax).toBeLessThan(
        baseline.residenceTax.totalResidenceTax,
      );
      // Furusato limit is still based on pre-credit 所得割 → unchanged.
      expect(withCredit.furusatoNozei.limit).toBe(baseline.furusatoNozei.limit);
    });

    it('caps income-tax refund portion at remaining income tax after home loan credit', () => {
      const baseline = calculateTaxes(baseInputs);
      const withCredit = calculateTaxes({
        ...baseInputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: baseline.nationalIncomeTax + 100_000 }, // wipes out income tax
      });

      // With remaining income tax = 0, the income-tax refund portion of furusato must be 0.
      expect(withCredit.nationalIncomeTax).toBe(0);
      expect(withCredit.furusatoNozei.incomeTaxReduction).toBe(0);
    });

    it('returns warnings when net income exceeds the cohort limit', () => {
      const withCredit = calculateTaxes({
        ...baseInputs,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 30_000_000, frequency: 'annual' as const },
        ],
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 200_000 },
      });
      const credit = withCredit.homeLoanTaxCredit!;

      expect(credit.appliedToIncomeTax).toBe(0);
      expect(credit.availableCredit).toBe(0);
      // Specifically the income-eligibility warning (it names the exceeded net income and the
      // ¥20,000,000 limit), not just any warning that happens to contain "eligibility limit".
      expect(
        credit.warnings.some(w => w.includes('net income exceeds') && w.includes('20,000,000')),
      ).toBe(true);
    });

    it('bases the residence-tax spillover cap on income-tax taxable income (所得税の課税総所得金額等), not residence taxable income', () => {
      // At ¥3.5M the residence-tax taxable income is well above the income-tax taxable
      // income (the income-tax basic deduction is larger), so the two cap bases diverge.
      const inputs = {
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 3_500_000, frequency: 'annual' as const },
        ],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      };
      // A credit large enough that the spillover saturates the cap.
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 300_000 },
      });
      const incomeTaxTaxable = withCredit.taxableIncomeForNationalIncomeTax!;
      const residenceTaxable = withCredit.taxableIncomeForResidenceTax!;

      expect(residenceTaxable).toBeGreaterThan(incomeTaxTaxable); // the two bases really differ here

      // Cap = 5% of the INCOME-TAX taxable income (under the ¥97,500 flat cap at this income).
      const expectedCap = Math.floor(incomeTaxTaxable * 0.05);

      expect(withCredit.homeLoanTaxCredit?.appliedToResidenceTax).toBe(expectedCap);
      // Guard against the old bug, which used the (larger) residence taxable income.
      expect(withCredit.homeLoanTaxCredit?.appliedToResidenceTax).toBeLessThan(
        Math.floor(residenceTaxable * 0.05),
      );
    });

    // ----------------------------------------------------------------------
    // Furusato ⇄ Home Loan Tax Credit dynamic interaction.
    //
    // The top-level `TakeHomeResults.homeLoanTaxCredit` computes the credit on the
    // taxpayer's return before any furusato donation. When evaluating `furusatoNozei`,
    // `calculateTaxes` runs a second pass with the donation deduction applied:
    // the donation lowers base income tax, dynamically shifting any unabsorbed home loan
    // credit into the residence-tax spillover (up to the statutory cap).
    // ----------------------------------------------------------------------
    it('computes baseline home loan credit independently while furusato simulation models full credit interaction', () => {
      const inputs = {
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 3_500_000, frequency: 'annual' as const },
        ],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      };
      const baseline = calculateTaxes(inputs);
      const baseTax = baseline.nationalIncomeTaxBase!; // 所得税額 before surtax (~40,100)

      // There is a furusato income-tax portion at this income — i.e. a real donation would
      // interact with the home loan credit (the deferred feedback described above).
      expect(baseline.furusatoNozei.incomeTaxReduction).toBeGreaterThan(0);

      // Credit that absorbs the whole base income tax, leaving spillover under the cap.
      const creditAmount = Math.floor(baseTax) + 40_000;
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount },
      });
      const credit = withCredit.homeLoanTaxCredit!;

      expect(withCredit.nationalIncomeTax).toBe(0); // income tax fully wiped
      expect(credit.appliedToIncomeTax).toBe(baseTax); // whole base absorbed
      expect(credit.unusedCredit).toBe(0); // spillover under the cap
      expect(credit.appliedToResidenceTax).toBe(credit.availableCredit - credit.appliedToIncomeTax);
      // Furusato limit is unaffected (it is based on the pre-credit 所得割)...
      expect(withCredit.furusatoNozei.limit).toBe(baseline.furusatoNozei.limit);
      // ...but the income-tax refund portion is lost once the credit wipes income tax to 0
      // (a 確定申告 filer can't refund tax that is no longer owed), so the out-of-pocket cost
      // rises above the baseline by that lost refund.
      expect(credit.appliedToIncomeTax).toBeGreaterThan(0); // there WAS income tax to lose
      expect(baseline.furusatoNozei.incomeTaxReduction).toBeGreaterThan(0);
      expect(withCredit.furusatoNozei.incomeTaxReduction).toBe(0);
      expect(getFurusatoOutOfPocketCost(withCredit.furusatoNozei)).toBeGreaterThan(
        getFurusatoOutOfPocketCost(baseline.furusatoNozei),
      );
    });

    it('shifts unabsorbed home loan credit into residence tax spillover when donation lowers base income tax', () => {
      const inputs = {
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 4_500_000, frequency: 'annual' as const },
        ],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      };
      const baseline = calculateTaxes(inputs);
      const baseTax = baseline.nationalIncomeTaxBase!;
      // Credit exactly matches base income tax: 100% absorbed by income tax at baseline, 0 spillover
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: baseTax },
      });

      expect(withCredit.homeLoanTaxCredit?.appliedToIncomeTax).toBe(baseTax);
      expect(withCredit.homeLoanTaxCredit?.appliedToResidenceTax).toBe(0);

      // When simulating the donation, base income tax falls, freeing up credit to spill into residence tax.
      // Therefore, the residence tax reduction is greater than the furusato donation credits alone.
      const furusatoBasic = withCredit.furusatoNozei.residenceTaxDonationBasicDeduction;
      const furusatoSpecial = withCredit.furusatoNozei.residenceTaxSpecialDeduction;

      expect(withCredit.furusatoNozei.residenceTaxReduction).toBeGreaterThan(
        furusatoBasic + furusatoSpecial,
      );
    });

    it('exposes the pre-home-loan income-based residence portion so the breakdown reconciles', () => {
      const inputs = {
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 3_500_000, frequency: 'annual' as const },
        ],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      };
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 120_000 },
      });
      const pre = withCredit.residenceTaxIncomeBasedBeforeHomeLoanCredit!;
      const post =
        withCredit.residenceTax.city.cityIncomeTax +
        withCredit.residenceTax.prefecture.prefecturalIncomeTax;

      expect(pre).toBeGreaterThan(post); // the spillover reduced the income-based portion
      // Income-based (post) + per-capita reconciles to the total residence tax.
      expect(post + withCredit.residenceTax.perCapitaTax).toBe(
        withCredit.residenceTax.totalResidenceTax,
      );

      // `pre` must be exactly the income-based portion computed with NO home loan credit.
      // (We assert against an independent no-credit run rather than the applied spillover:
      // the spillover is split 60/40 across city/prefecture and each side is floored to
      // ¥100, so it only matches the displayed reduction up to rounding — but `pre` itself
      // is an exact figure.)
      const noCredit = calculateTaxes(inputs);

      expect(pre).toBe(
        noCredit.residenceTax.city.cityIncomeTax +
          noCredit.residenceTax.prefecture.prefecturalIncomeTax,
      );
    });

    it('caps the residence-tax spillover at the ¥97,500 flat cap end-to-end (2022+, mid income)', () => {
      const inputs = {
        ...baseInputs,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 5_500_000, frequency: 'annual' as const },
        ],
      };
      const baseline = calculateTaxes(inputs);
      // A credit larger than the income tax plus the cap. At ~¥2.7M income-tax taxable income,
      // 5% (~¥135k) exceeds ¥97,500, so the FLAT cap binds (not the rate cap).
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 350_000 },
      });
      const credit = withCredit.homeLoanTaxCredit!;

      expect(credit.appliedToIncomeTax).toBe(baseline.nationalIncomeTaxBase); // whole base income tax absorbed
      expect(credit.residenceTaxSpilloverCap?.flatCap).toBe(97_500);
      expect(credit.appliedToResidenceTax).toBe(97_500); // flat cap binds
      expect(credit.unusedCredit).toBeGreaterThan(0); // credit exceeds income tax + cap
      expect(withCredit.residenceTax.totalResidenceTax).toBeLessThan(
        baseline.residenceTax.totalResidenceTax,
      );
    });

    it('uses the 7% / ¥136,500 residence cap end-to-end for a 2014-2021 move-in', () => {
      const inputs = {
        ...baseInputs,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 5_500_000, frequency: 'annual' as const },
        ],
      };
      const withCredit = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2020, creditAmount: 350_000 },
      });
      const credit = withCredit.homeLoanTaxCredit!;

      expect(credit.residenceTaxSpilloverCap?.flatCap).toBe(136_500); // 2014-2021 cohort uses the higher cap
      expect(credit.appliedToResidenceTax).toBe(136_500); // flat cap binds
      expect(credit.unusedCredit).toBeGreaterThan(0);
    });

    it('applies the lower 5% / ¥97,500 residence cap for a non-特定取得 2014-2021 move-in', () => {
      // Same scenario as the 特定取得 test above, but the 2020 purchase was non-特定取得 (no
      // consumption tax — e.g. bought from a private individual): the residence cap drops to
      // ¥97,500, so the credit reduces residence tax by ¥39,000 less and leaves more unused.
      const inputs = {
        ...baseInputs,
        incomeStreams: [
          { id: 'test', type: 'salary' as const, amount: 5_500_000, frequency: 'annual' as const },
        ],
      };
      const tokutei = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2020, creditAmount: 350_000, isTokuteiShutoku: true },
      });
      const nonTokutei = calculateTaxes({
        ...inputs,
        homeLoanTaxCredit: { moveInYear: 2020, creditAmount: 350_000, isTokuteiShutoku: false },
      });

      const nonTokuteiCredit = nonTokutei.homeLoanTaxCredit!;

      expect(nonTokuteiCredit.residenceTaxSpilloverCap?.flatCap).toBe(97_500); // non-特定取得 cap
      expect(nonTokuteiCredit.appliedToResidenceTax).toBe(97_500); // flat cap binds

      // non-特定取得 spills ¥39,000 less to residence tax than 特定取得 (¥136,500 − ¥97,500),
      // so residence tax ends up higher and the income tax is unchanged.
      expect(
        tokutei.homeLoanTaxCredit!.appliedToResidenceTax - nonTokuteiCredit.appliedToResidenceTax,
      ).toBe(39_000);
      expect(nonTokutei.residenceTax.totalResidenceTax).toBeGreaterThan(
        tokutei.residenceTax.totalResidenceTax,
      );
      expect(nonTokutei.nationalIncomeTax).toBe(tokutei.nationalIncomeTax);
    });

    it('flows dependent deductions through to the credit (lowers the income tax it offsets)', () => {
      const incomeStreams = [
        { id: 'test', type: 'salary' as const, amount: 6_000_000, frequency: 'annual' as const },
      ];
      const homeLoanTaxCredit = { moveInYear: 2024, creditAmount: 280_000 };
      const single = calculateTaxes({ ...baseInputs, incomeStreams, homeLoanTaxCredit });
      const withDeps = calculateTaxes({
        ...baseInputs,
        incomeStreams,
        dependents: [
          makeSpouse({ id: 'spouse', ageRange: '20to39' }),
          makeDependent({ id: 'child', ageRange: '16to18' }),
        ],
        homeLoanTaxCredit,
      });

      // The dependent deductions lower the income-tax base, so the same credit offsets less
      // income tax with dependents (the remainder spills to residence tax, or — once income is
      // low enough that the spillover cap binds — goes unused).
      expect(withDeps.nationalIncomeTaxBase!).toBeLessThan(single.nationalIncomeTaxBase!);
      expect(withDeps.homeLoanTaxCredit!.appliedToIncomeTax).toBeLessThan(
        single.homeLoanTaxCredit!.appliedToIncomeTax,
      );
    });
  });

  describe('foreign tax credit (外国税額控除) interactions', () => {
    const baseInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 'test', type: 'salary' as const, amount: 6_000_000, frequency: 'annual' as const },
      ],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    it('wipes out income-tax refund portion when foreign tax credit reduces income tax to 0', () => {
      const withCredit = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          {
            id: 'foreign-div',
            type: 'dividends' as const,
            shareType: 'listed' as const,
            paymentChannel: 'domestic' as const,
            isReported: true,
            issuerDomicile: 'foreign' as const,
            amount: 5_000_000,
            foreignTax: 1_000_000,
          },
        ],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: true,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      expect(withCredit.nationalIncomeTax).toBe(0);
      expect(withCredit.foreignTaxCredit?.credit.incomeTax).toBeGreaterThan(0);
      // Because national income tax is ¥0, donation deduction cannot refund any national income tax
      expect(withCredit.furusatoNozei.incomeTaxReduction).toBe(0);
      // Out of pocket cost is higher than nominal ¥2,000
      expect(getFurusatoOutOfPocketCost(withCredit.furusatoNozei)).toBeGreaterThan(2_200);
    });

    it('simulates accurate FTC limit reduction when foreign tax credit is partial', () => {
      // Partial foreign tax credit where Japanese income tax is not reduced to 0
      const withPartialCredit = calculateTaxes({
        ...baseInputs,
        incomeStreams: [
          ...baseInputs.incomeStreams,
          {
            id: 'foreign-div',
            type: 'dividends' as const,
            shareType: 'listed' as const,
            paymentChannel: 'domestic' as const,
            isReported: true,
            issuerDomicile: 'foreign' as const,
            amount: 1_000_000,
            foreignTax: 30_000,
          },
        ],
      });

      expect(withPartialCredit.nationalIncomeTax).toBeGreaterThan(0);
      expect(withPartialCredit.furusatoNozei.incomeTaxReduction).toBeGreaterThan(0);
      expect(withPartialCredit.furusatoNozei.residenceTaxReduction).toBeGreaterThan(0);
      expect(getFurusatoOutOfPocketCost(withPartialCredit.furusatoNozei)).toBe(2_000);
    });
  });

  it('furusato nozei limit is affected by manual social insurance override', () => {
    // Standard calculation for 5M income has limit of 58,000
    // If we increase social insurance deduction manually, taxable income decreases, so limit should decrease
    const fnWithHighSocialInsurance = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 1_000_000, // Higher than standard ~722k
      incomeYear: 2026,
    }).furusatoNozei;

    expect(fnWithHighSocialInsurance.limit).toBeLessThan(58_000);

    // If we decrease social insurance deduction manually, taxable income increases, so limit should increase
    const fnWithLowSocialInsurance = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 500_000, // Lower than standard ~722k
      incomeYear: 2026,
    }).furusatoNozei;

    expect(fnWithLowSocialInsurance.limit).toBeGreaterThan(58_000);
  });

  describe('direct furusatoDonation option in calculateTaxes', () => {
    const baseInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 'test', type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const },
      ],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    it('matches the simulated tax reductions when donating at the calculated limit', () => {
      const baseline = calculateTaxes(baseInputs);
      const withDonation = calculateBaselineTaxes(baseInputs, {
        furusatoDonation: baseline.furusatoNozei.limit,
      });

      expect(baseline.nationalIncomeTax - withDonation.nationalIncomeTax).toBe(
        baseline.furusatoNozei.incomeTaxReduction,
      );
      expect(
        baseline.residenceTax.totalResidenceTax - withDonation.residenceTax.totalResidenceTax,
      ).toBe(baseline.furusatoNozei.residenceTaxReduction);
    });

    it('produces no tax reductions when donation is at or below the 2,000 yen out-of-pocket threshold', () => {
      const baseline = calculateTaxes(baseInputs);
      const withThreshold = calculateBaselineTaxes(baseInputs, {
        furusatoDonation: 2_000,
      });

      expect(withThreshold.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
      expect(withThreshold.residenceTax.totalResidenceTax).toBe(
        baseline.residenceTax.totalResidenceTax,
      );
    });

    it('produces identical taxes when furusatoDonation is 0', () => {
      const baseline = calculateTaxes(baseInputs);
      const withZero = calculateBaselineTaxes(baseInputs, {
        furusatoDonation: 0,
      });

      expect(withZero.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
      expect(withZero.residenceTax.totalResidenceTax).toBe(baseline.residenceTax.totalResidenceTax);
    });

    it('caps the special deduction at 20% of 所得割 when donation exceeds the optimal limit', () => {
      const baseline = calculateTaxes(baseInputs);
      // Donate 100,000 yen, exceeding the optimal limit (58,000 yen) where the 20% cap binds
      const withExcessDonation = calculateBaselineTaxes(baseInputs, {
        furusatoDonation: 100_000,
      });

      // 所得割 = 243,100 - 5,000 = 238,100. 20% cap = 47,620 yen.
      // Basic deduction = (100,000 - 2,000) * 10% = 9,800 yen.
      // Total residence credit = 47,620 + 9,800 = 57,420 yen (city: 34,452, prefecture: 22,968).
      // Pre-credit: city 142,920, prefecture 95,280.
      // Post-credit floored to 100 yen: city 108,400, prefecture 72,300.
      // Residence tax reduction = 243,100 - (108,400 + 72,300 + 5,000) = 57,400 yen.
      expect(
        baseline.residenceTax.totalResidenceTax - withExcessDonation.residenceTax.totalResidenceTax,
      ).toBe(57_400);
    });
  });

  describe('calculateFurusatoResidenceCredit', () => {
    it('returns zero credits for donation <= 2000', () => {
      const baseline = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      const credits = calculateFurusatoResidenceCredit(
        2000,
        baseline.residenceTax,
        2026,
        baseline.nationalIncomeTaxBasicDeduction!,
        baseline.totalNetIncome,
      );

      expect(credits).toEqual({
        residenceTaxDonationBasicDeduction: 0,
        residenceTaxSpecialDeduction: 0,
        city: 0,
        prefecture: 0,
      });
    });

    it('calculates correct credits for a 50,000 yen donation', () => {
      const baseline = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      const credits = calculateFurusatoResidenceCredit(
        50_000,
        baseline.residenceTax,
        2026,
        baseline.nationalIncomeTaxBasicDeduction!,
        baseline.totalNetIncome,
      );

      // Basic deduction is 10% of (50,000 - 2,000) = 4,800 yen
      // Special deduction is 84.895% of 48,000 = 40,749.6 yen (city ceil 24,450 + pref ceil 16,300 = 40,750)
      expect(credits.residenceTaxDonationBasicDeduction).toBe(4_800);
      expect(credits.residenceTaxSpecialDeduction).toBe(40_750);
      expect(credits.city).toBe(27_330);
      expect(credits.prefecture).toBe(18_220);
    });

    it('caps special deduction at 20% of pre-credit 所得割 for donations above limit', () => {
      const baseline = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      // 所得割 = 243,100 - 5,000 = 238,100. 20% cap = 47,620 yen.
      const credits = calculateFurusatoResidenceCredit(
        100_000,
        baseline.residenceTax,
        2026,
        baseline.nationalIncomeTaxBasicDeduction!,
        baseline.totalNetIncome,
      );

      expect(credits.residenceTaxSpecialDeduction).toBe(47_620);
      expect(credits.residenceTaxDonationBasicDeduction).toBe(9_800);
      expect(credits.city).toBe(34_452);
      expect(credits.prefecture).toBe(22_968);
    });

    it('caps eligible donations at 30% of 総所得金額等 (totalNetIncome), not 課税総所得金額', () => {
      const baseline = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
        ageRange: 'age20to39' as const,
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      // totalNetIncome = ¥3,560,000 (30% ceiling = ¥1,068,000) vs taxableIncome = ¥2,406,000 (30% = ¥721,800)
      const ceiling = Math.floor(baseline.totalNetIncome * 0.3);
      const credits = calculateFurusatoResidenceCredit(
        2_000_000,
        baseline.residenceTax,
        2026,
        baseline.nationalIncomeTaxBasicDeduction!,
        baseline.totalNetIncome,
      );

      expect(ceiling).toBeGreaterThan(Math.floor(baseline.residenceTax.taxableIncome * 0.3));
      expect(credits.residenceTaxDonationBasicDeduction).toBe(
        Math.ceil((ceiling - 2_000) * 0.06) + Math.ceil((ceiling - 2_000) * 0.04),
      );
    });
  });

  describe('One-Stop Exception (ワンストップ特例制度)', () => {
    const baseSalaryInputs = (amount: number) => ({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { id: 'test', type: 'salary' as const, amount, frequency: 'annual' as const },
      ],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: DEFAULT_PROVIDER,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    it('selects the statutory 申告特例控除割合 across all 5 income tiers', () => {
      const ratioFor = (taxableIncome: number, personalDeductionDiff: number, basic: number) =>
        getDeclarationSpecialCreditRatio(
          calculateFurusatoAdjustedTaxableIncome(taxableIncome, personalDeductionDiff, basic),
        );

      expect(ratioFor(2_000_000, 50_000, 480_000).toDecimal()).toBeCloseTo(5.105 / 84.895, 10);
      expect(ratioFor(2_000_001, 50_000, 480_000).toDecimal()).toBeCloseTo(10.21 / 79.79, 10);
      expect(ratioFor(3_350_000, 50_000, 480_000).toDecimal()).toBeCloseTo(10.21 / 79.79, 10);
      expect(ratioFor(3_350_001, 50_000, 480_000).toDecimal()).toBeCloseTo(20.42 / 69.58, 10);
      expect(ratioFor(7_000_000, 50_000, 480_000).toDecimal()).toBeCloseTo(20.42 / 69.58, 10);
      expect(ratioFor(7_000_001, 50_000, 480_000).toDecimal()).toBeCloseTo(23.483 / 66.517, 10);
      expect(ratioFor(9_050_000, 50_000, 480_000).toDecimal()).toBeCloseTo(23.483 / 66.517, 10);
      expect(ratioFor(9_050_001, 50_000, 480_000).toDecimal()).toBeCloseTo(33.693 / 56.307, 10);
      expect(ratioFor(50_000_000, 50_000, 480_000).toDecimal()).toBeCloseTo(33.693 / 56.307, 10);
    });

    it('calculates per-side One-Stop residence credits reconciling basic, special, and declaration credits', () => {
      const baseline = calculateTaxes(baseSalaryInputs(6_500_000));
      const oneStopCredits = calculateFurusatoOneStopResidenceCreditFromBreakdown(
        baseline.furusatoNozei.limit,
        baseline.residenceTax,
        baseline.furusatoNozei.calculationBreakdown,
      );

      expect(oneStopCredits.residenceTaxDonationBasicDeduction).toBe(
        baseline.furusatoNozei.residenceTaxDonationBasicDeduction,
      );
      expect(oneStopCredits.residenceTaxSpecialDeduction).toBe(
        baseline.furusatoNozei.residenceTaxSpecialDeduction,
      );
      expect(oneStopCredits.declarationSpecialCredit).toBeGreaterThan(0);
      expect(oneStopCredits.declarationSpecialCreditRatio.toDecimal()).toBeCloseTo(
        10.21 / 79.79,
        10,
      );
      expect(oneStopCredits.city + oneStopCredits.prefecture).toBe(
        oneStopCredits.residenceTaxDonationBasicDeduction +
          oneStopCredits.residenceTaxSpecialDeduction +
          oneStopCredits.declarationSpecialCredit,
      );

      // Non-round donation (deductible = 8,010): ceil(8,010 * 6%) = 481, ceil(8,010 * 4%) = 321 -> 802
      const oddDonationCredits = calculateFurusatoOneStopResidenceCreditFromBreakdown(
        10_010,
        baseline.residenceTax,
        baseline.furusatoNozei.calculationBreakdown,
      );

      expect(oddDonationCredits.residenceTaxDonationBasicDeduction).toBe(802);
      expect(oddDonationCredits.city + oddDonationCredits.prefecture).toBe(
        oddDonationCredits.residenceTaxDonationBasicDeduction +
          oddDonationCredits.residenceTaxSpecialDeduction +
          oddDonationCredits.declarationSpecialCredit,
      );
    });

    it('uses the basic deduction adjustment in getDeclarationSpecialCreditRatio', () => {
      // At 課税総所得金額 2,407,000 with 人的控除差 50,000, subtracting only 50,000 yields
      // 2,357,000 (10% tier: 10.21 / 79.79). With the 2026 ¥1,040,000 basic deduction
      // (adding 560,000 to 人的控除差調整額), adjusted income is 1,797,000 (5% tier: 5.105 / 84.895).
      expect(
        getDeclarationSpecialCreditRatio(
          calculateFurusatoAdjustedTaxableIncome(2_407_000, 50_000, 480_000),
        ).toDecimal(),
      ).toBeCloseTo(10.21 / 79.79, 10);
      expect(
        getDeclarationSpecialCreditRatio(
          calculateFurusatoAdjustedTaxableIncome(2_407_000, 50_000, 1_040_000),
        ).toDecimal(),
      ).toBeCloseTo(5.105 / 84.895, 10);
    });

    it('avoids bracket-shift out-of-pocket spikes for eligible salaried taxpayers', () => {
      for (const income of [5_300_000, 6_800_000, 13_100_000]) {
        const fn = calculateFNForIncome(income);

        expect(fn.oneStop?.eligible).toBe(true);

        const oneStopCost = getFurusatoOneStopOutOfPocketCost(fn)!;

        expect(oneStopCost).toBeLessThanOrEqual(2_200);
        expect(oneStopCost).toBeGreaterThanOrEqual(1_800);
        expect(oneStopCost).toBeLessThan(getFurusatoOutOfPocketCost(fn));
      }
    });

    it('marks Year 1 home loan tax credit ineligible and preserves Year 2+ credit under One-Stop', () => {
      const year1 = calculateTaxes({
        ...baseSalaryInputs(6_000_000),
        homeLoanTaxCredit: { moveInYear: 2026, creditAmount: 300_000 },
      });

      expect(year1.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['homeLoanFirstYear'],
      });

      const year3 = calculateTaxes({
        ...baseSalaryInputs(3_500_000),
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 100_000 },
      });

      expect(year3.furusatoNozei.oneStop?.eligible).toBe(true);
      expect(getFurusatoOneStopOutOfPocketCost(year3.furusatoNozei)!).toBeLessThanOrEqual(2_200);
      expect(getFurusatoOneStopOutOfPocketCost(year3.furusatoNozei)!).toBeLessThan(
        getFurusatoOutOfPocketCost(year3.furusatoNozei),
      );
    });

    it('preserves full One-Stop credit even when a large Year 2+ mortgage spillover saturates the statutory cap', () => {
      const largeMortgage = calculateTaxes({
        ...baseSalaryInputs(3_500_000),
        homeLoanTaxCredit: { moveInYear: 2024, creditAmount: 500_000 },
      });

      expect(largeMortgage.furusatoNozei.oneStop?.eligible).toBe(true);
      // Tax Return loses the income-tax portion because mortgage wiped national income tax to ¥0
      expect(getFurusatoOutOfPocketCost(largeMortgage.furusatoNozei)).toBeGreaterThan(2_200);
      // Statutory 5% / ¥97,500 spillover cap leaves enough 所得割 for One-Stop to achieve ≈ ¥2,000
      expect(getFurusatoOneStopOutOfPocketCost(largeMortgage.furusatoNozei)!).toBeLessThanOrEqual(
        2_200,
      );
    });

    it('keeps withholding-only investments and standalone domestic pensions ≤ ¥4M eligible while flagging unwithheld deductions', () => {
      const withheldOnly = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          {
            id: 'wa1',
            type: 'withholdingAccount',
            capitalGains: 500_000,
            dividends: 100_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: false,
            reportsDividends: false,
          },
        ],
      });

      expect(withheldOnly.furusatoNozei.oneStop?.eligible).toBe(true);

      const pensionOnly = calculateTaxes({
        ...baseSalaryInputs(0),
        incomeStreams: [
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 3_500_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
      });

      expect(pensionOnly.furusatoNozei.oneStop?.eligible).toBe(true);

      const pensionWithIdeco = calculateTaxes({
        ...baseSalaryInputs(0),
        incomeStreams: [
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 3_500_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
        dcPlanContributions: 120_000,
      });

      expect(pensionWithIdeco.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['pensionerUnwithheldDeductions'],
      });
    });

    it('marks foreign stock compensation, foreign pension, combined salary+pension, and high-income minimum tax ineligible', () => {
      const foreignStock = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          { id: 'sc1', type: 'stockCompensation', amount: 1_000_000, issuerDomicile: 'foreign' },
        ],
      });

      expect(foreignStock.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['foreignStockCompensation'],
      });

      const salaryAndPension = calculateTaxes({
        ...baseSalaryInputs(3_000_000),
        incomeStreams: [
          ...baseSalaryInputs(3_000_000).incomeStreams,
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 2_000_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
      });

      expect(salaryAndPension.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['employmentAndPublicPension'],
      });

      const salaryWithZeroNetPension = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          {
            id: 'pp-zero-net',
            type: 'publicPension',
            amount: 1_000_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
      });

      expect(salaryWithZeroNetPension.furusatoNozei.oneStop?.eligible).toBe(true);

      const salaryWithSmallNetPension = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          {
            id: 'pp-small-net',
            type: 'publicPension',
            amount: 1_200_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
      });

      expect(salaryWithSmallNetPension.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['employmentAndPublicPension'],
      });

      const foreignPension = calculateTaxes({
        ...baseSalaryInputs(0),
        incomeStreams: [
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 3_500_000,
            payerDomicile: 'foreign',
            treatyCredit: 'unavailable',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
      });

      expect(foreignPension.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['foreignPublicPension'],
      });

      const minTax = calculateTaxes({
        ...baseSalaryInputs(0),
        incomeStreams: [
          {
            id: 'cg1',
            type: 'capitalGains',
            amount: 1_500_000_000,
            shareType: 'listed',
            account: 'domesticNoWithholding',
          },
        ],
        manualSocialInsuranceEntry: true,
        manualSocialInsuranceAmount: 0,
      });

      expect(minTax.furusatoNozei.oneStop?.eligible).toBe(false);

      if (minTax.furusatoNozei.oneStop && !minTax.furusatoNozei.oneStop.eligible) {
        expect(minTax.furusatoNozei.oneStop.ineligibleReasons).toContain('highIncomeMinimumTax');
      }
    });

    it('ignores rejected home loan credits, zero-amount real estate streams, and 1-yen temporary income rounding to ¥0', () => {
      const pensionWithUnsupportedHomeLoan = calculateTaxes({
        ...baseSalaryInputs(0),
        incomeStreams: [
          {
            id: 'pp1',
            type: 'publicPension',
            amount: 3_500_000,
            payerDomicile: 'domestic',
            foreignTax: 0,
          },
        ],
        ageRange: 'age65to69',
        homeLoanTaxCredit: { moveInYear: 2010, creditAmount: 200_000 },
      });

      expect(pensionWithUnsupportedHomeLoan.furusatoNozei.oneStop?.eligible).toBe(true);

      const overCohortLimitYear1HomeLoan = calculateTaxes({
        ...baseSalaryInputs(25_000_000),
        homeLoanTaxCredit: { moveInYear: 2026, creditAmount: 300_000 },
      });

      expect(overCohortLimitYear1HomeLoan.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['employmentIncomeOverThreshold'],
      });

      const zeroRealEstate = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          { id: 're-zero', type: 'realEstate', amount: 0, location: 'domestic', foreignTax: 0 },
        ],
      });

      expect(zeroRealEstate.furusatoNozei.oneStop?.eligible).toBe(true);

      const offsettingRealEstate = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          {
            id: 're-pos',
            type: 'realEstate',
            amount: 500_000,
            location: 'domestic',
            foreignTax: 0,
          },
          {
            id: 're-neg',
            type: 'realEstate',
            amount: -500_000,
            location: 'domestic',
            foreignTax: 0,
          },
        ],
      });

      expect(offsettingRealEstate.furusatoNozei.oneStop).toEqual({
        eligible: false,
        ineligibleReasons: ['realEstateIncome'],
      });

      const baseline = calculateTaxes(baseSalaryInputs(5_000_000));
      const giftBenefit = calculateFurusatoTemporaryIncome(
        baseline.furusatoNozei.limit,
      ).economicBenefit;
      const oneYenNetTempIncome = calculateTaxes({
        ...baseSalaryInputs(5_000_000),
        incomeStreams: [
          ...baseSalaryInputs(5_000_000).incomeStreams,
          { id: 't1', type: 'temporary', grossReceipts: 500_001 - giftBenefit, directExpenses: 0 },
        ],
      });

      expect(oneYenNetTempIncome.furusatoNozei.oneStop?.eligible).toBe(true);
    });
  });

  describe('calculationBreakdown', () => {
    it('populates adjusted taxable income, basic deduction adjustment, rate, and caps', () => {
      const result = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [{ id: 'test', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
        ageRange: 'age20to39',
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      const breakdown = result.furusatoNozei.calculationBreakdown;

      expect(breakdown.residenceTaxableIncome).toBe(result.residenceTax.taxableIncome);
      expect(breakdown.personalDeductionDifference).toBe(
        result.residenceTax.personalDeductionDifference,
      );
      // 2026 national basic deduction at ¥5M salary is ¥670,000 -> adjustment = 670,000 - 480,000 = 190,000
      expect(breakdown.basicDeductionAdjustment).toBe(
        result.nationalIncomeTaxBasicDeduction! - 480_000,
      );
      expect(breakdown.adjustedTaxableIncome).toBe(
        breakdown.residenceTaxableIncome -
          breakdown.personalDeductionDifference -
          breakdown.basicDeductionAdjustment,
      );
      expect(breakdown.isSeparateTaxationRate).toBe(false);
      expect(breakdown.specialDeductionRate.toPercent(3)).toBe('84.895%');
      expect(breakdown.residenceTaxIncomeBasedForCap).toBe(
        result.residenceTax.totalResidenceTax - result.residenceTax.perCapitaTax,
      );
      expect(breakdown.maxSpecialDeduction).toBe(
        Math.floor(breakdown.residenceTaxIncomeBasedForCap * 0.2),
      );
      expect(breakdown.donationIncomeCeiling).toBe(Math.floor(result.totalNetIncome * 0.3));
    });

    it('sets basicDeductionAdjustment to 0 when national basic deduction is at or below ¥480,000', () => {
      const highIncome = calculateFNForIncome(30_000_000);

      expect(highIncome.calculationBreakdown.basicDeductionAdjustment).toBe(0);
    });

    it('marks isSeparateTaxationRate when separate investment income fallback (74.685%) applies', () => {
      const result = calculateTaxes({
        ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
        incomeStreams: [
          {
            id: 'cap',
            type: 'capitalGains',
            amount: 5_000_000,
            shareType: 'listed',
            account: 'domesticNoWithholding',
          },
        ],
        ageRange: 'age20to39',
        region: 'Tokyo',
        healthInsuranceProvider: DEFAULT_PROVIDER,
        dependents: [],
        dcPlanContributions: 0,
        manualSocialInsuranceEntry: false,
        manualSocialInsuranceAmount: 0,
        incomeYear: 2026,
      });

      expect(result.furusatoNozei.calculationBreakdown.isSeparateTaxationRate).toBe(true);
      expect(result.furusatoNozei.calculationBreakdown.specialDeductionRate.toPercent(3)).toBe(
        '74.685%',
      );
    });
  });
});

function calculateFNForIncome(income: number): FurusatoNozeiDetails {
  return calculateTaxes({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ id: 'test', type: 'salary', amount: income, frequency: 'annual' }],
    ageRange: 'age20to39' as const,
    region: 'Tokyo',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  }).furusatoNozei;
}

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

describe('2027 Furusato Nozei fixed special deduction cap (特例控除額の上限: ¥1,930,000)', () => {
  const makeHighIncomeInputs = (
    incomeYear: number,
    incomeStreams: TakeHomeInputs['incomeStreams'],
  ): TakeHomeInputs => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams,
    ageRange: 'age20to39',
    region: 'Tokyo',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: true,
    manualSocialInsuranceAmount: 0,
    incomeYear,
  });

  it('returns undefined before 2027 and ¥1,930,000 from 2027 onward', () => {
    expect(getFurusatoSpecialDeductionFixedCap(2025)).toBeUndefined();
    expect(getFurusatoSpecialDeductionFixedCap(2026)).toBeUndefined();
    expect(getFurusatoSpecialDeductionFixedCap(2027)).toBe(1_930_000);
    expect(getFurusatoSpecialDeductionFixedCap(2028)).toBe(1_930_000);
  });

  it('caps the 2027 special deduction at ¥1,930,000 (¥1,158,000 municipal + ¥772,000 prefectural) and limits optimal donation to ¥4,382,000', () => {
    const streams: TakeHomeInputs['incomeStreams'] = [
      { id: 'sal', type: 'salary', amount: 150_000_000, frequency: 'annual' },
    ];

    const res2026 = calculateTaxes(makeHighIncomeInputs(2026, streams)).furusatoNozei;
    const res2027 = calculateTaxes(makeHighIncomeInputs(2027, streams)).furusatoNozei;

    expect(res2026.calculationBreakdown.specialDeductionFixedCap).toBeUndefined();
    expect(isFurusatoFixedCapBinding(res2026.calculationBreakdown)).toBe(false);
    expect(res2026.limit).toBeGreaterThan(6_000_000);

    expect(res2027.calculationBreakdown.specialDeductionFixedCap).toBe(1_930_000);
    expect(res2027.calculationBreakdown.maxSpecialDeduction).toBe(1_930_000);
    expect(isFurusatoFixedCapBinding(res2027.calculationBreakdown)).toBe(true);
    // floor((1,930,000 / 0.44055 + 2,000) / 1,000) * 1,000 = 4,382,000
    expect(res2027.limit).toBe(4_382_000);
    expect(res2027.residenceTaxSpecialDeduction).toBeLessThanOrEqual(1_930_000);

    // At a donation above the limit, special deduction hits exact ¥1,930,000 (¥1,158,000 + ¥772,000)
    const preCreditResTax = calculateTaxes(makeHighIncomeInputs(2027, streams)).residenceTax;
    const credit = calculateFurusatoResidenceCredit(
      5_000_000,
      preCreditResTax,
      2027,
      0,
      148_050_000,
    );

    expect(credit.residenceTaxSpecialDeduction).toBe(1_930_000);
    // Basic deduction on ¥5,000,000 = 10% of ¥4,998,000 = ¥499,800 (6% = ¥299,880, 4% = ¥199,920)
    expect(credit.city).toBe(299_880 + 1_158_000);
    expect(credit.prefecture).toBe(199_920 + 772_000);
  });

  it('keeps the 20% cap binding below the ¥9,650,000 income-based residence tax threshold in 2027', () => {
    const streams: TakeHomeInputs['incomeStreams'] = [
      { id: 'sal', type: 'salary', amount: 50_000_000, frequency: 'annual' },
    ];

    const res2026 = calculateTaxes(makeHighIncomeInputs(2026, streams)).furusatoNozei;
    const res2027 = calculateTaxes(makeHighIncomeInputs(2027, streams)).furusatoNozei;

    expect(res2027.calculationBreakdown.specialDeductionFixedCap).toBe(1_930_000);
    expect(isFurusatoFixedCapBinding(res2027.calculationBreakdown)).toBe(false);
    expect(res2027.calculationBreakdown.maxSpecialDeduction).toBeLessThan(1_930_000);
    expect(res2027.limit).toBe(res2026.limit);
  });

  it('treats the exact ¥9,650,000 income-based residence tax boundary as non-binding', () => {
    const breakdown = {
      ...calculateTaxes(
        makeHighIncomeInputs(2027, [
          { id: 'sal', type: 'salary', amount: 150_000_000, frequency: 'annual' },
        ]),
      ).furusatoNozei.calculationBreakdown,
      residenceTaxIncomeBasedForCap: 9_650_000,
      specialDeductionFixedCap: 1_930_000,
      maxSpecialDeduction: 1_930_000,
    };

    expect(isFurusatoFixedCapBinding(breakdown)).toBe(false);
  });

  it('applies the 2027 ¥1,930,000 fixed cap to separate-taxation investment income (74.685% rate)', () => {
    const streams: TakeHomeInputs['incomeStreams'] = [
      {
        id: 'cap',
        type: 'capitalGains',
        amount: 200_000_000,
        shareType: 'listed',
        account: 'domesticNoWithholding',
      },
    ];

    const res2026 = calculateTaxes(makeHighIncomeInputs(2026, streams)).furusatoNozei;
    const res2027 = calculateTaxes(makeHighIncomeInputs(2027, streams)).furusatoNozei;

    expect(res2026.calculationBreakdown.isSeparateTaxationRate).toBe(true);
    expect(res2026.calculationBreakdown.maxSpecialDeduction).toBe(2_000_000);
    expect(res2026.limit).toBe(2_679_000);

    expect(res2027.calculationBreakdown.isSeparateTaxationRate).toBe(true);
    expect(res2027.calculationBreakdown.maxSpecialDeduction).toBe(1_930_000);
    expect(isFurusatoFixedCapBinding(res2027.calculationBreakdown)).toBe(true);
    // floor((1,930,000 / 0.74685 + 2,000) / 1,000) * 1,000 = 2,586,000
    expect(res2027.limit).toBe(2_586_000);
  });

  it('caps One-Stop Declaration Special Credit proportionally when the 2027 fixed cap applies', () => {
    const results = calculateTaxes(
      makeHighIncomeInputs(2027, [
        { id: 'sal', type: 'salary', amount: 150_000_000, frequency: 'annual' },
      ]),
    );
    const breakdown = results.furusatoNozei.calculationBreakdown;
    const ratio = getDeclarationSpecialCreditRatio(breakdown.adjustedTaxableIncome);

    const oneStop = calculateFurusatoOneStopResidenceCreditFromBreakdown(
      5_000_000,
      results.residenceTax,
      breakdown,
    );

    expect(oneStop.residenceTaxSpecialDeduction).toBe(1_930_000);
    expect(oneStop.declarationSpecialCredit).toBe(ratio.ceilOn(1_158_000) + ratio.ceilOn(772_000));
  });
});
