// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { NATIONAL_DONATION_INCOME_CEILING_RATE } from '../data/furusatoNozei';
import { getNationalBasicDeductionTiers } from '../data/nationalBasicDeduction';
import {
  NATIONAL_INCOME_TAX_BRACKETS,
  RECONSTRUCTION_SURTAX_RATE,
} from '../data/nationalIncomeTaxBrackets';
import { summarizeTemporaryIncome } from '../data/temporaryIncome';
import type {
  ForeignTaxCreditResult,
  HighIncomeMinimumTaxResult,
  HomeLoanTaxCreditResult,
} from '../types/deductionsAndCredits';
import type { FurusatoNozeiDetails, FurusatoNozeiPlan } from '../types/furusatoNozei';
import {
  CUSTOM_PROVIDER_ID,
  DEPENDENT_COVERAGE_ID,
  isEmployeeHealthProvider,
  type LatterStageElderlyBreakdown,
  LATTER_STAGE_ELDERLY_ID,
  type LongTermCareCategory1Estimate,
  NATIONAL_HEALTH_INSURANCE_ID,
  type NHIHouseholdSummary,
} from '../types/healthInsurance';
import {
  DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  type SeparateNetIncome,
} from '../types/incomeStreams';
import {
  NO_RESIDENCE_TAX_CREDITS,
  type ResidenceTaxCredits,
  type ResidenceTaxDetails,
} from '../types/residenceTax';
import type {
  FamilyNationalPensionItem,
  TakeHomeInputs,
  TakeHomeResults,
  TakeHomeResultsWithFurusato,
  TakeHomeResultsWithFurusatoLimit,
} from '../types/tax';
import {
  isLongTermCareCategory1Insured,
  isLongTermCareCategory2Insured,
  isSubjectToEmployeesPension,
  isSubjectToNationalPension,
} from '../types/taxpayerAge';
import { calculateAdditionalDeductions } from './additionalDeductions';
import { calculateDependentDeductions } from './dependentDeductions';
import { calculateEmploymentInsuranceBreakdown } from './employmentInsuranceCalculator';
import { calculateForeignTaxCredit } from './foreignTaxCredit';
import {
  calculateFurusatoLimit,
  calculateFurusatoResidenceCredit,
  calculateNationalDonationDeduction,
  evaluateFurusatoNozeiPlan,
  type FurusatoLimitDetails,
  type FurusatoResidenceCreditDetails,
  type FurusatoSimulationContext,
  type FurusatoTaxSnapshot,
} from './furusatoNozei';
import {
  calculateHealthInsuranceBreakdown,
  calculateHouseholdNHIBreakdown,
  calculateLatterStageElderlyPremium,
} from './healthInsuranceCalculator';
import {
  calculateHighIncomeBaselineIncome,
  calculateHighIncomeMinimumTax,
  isHighIncomeMinimumTaxApplicable,
} from './highIncomeMinimumTax';
import { applyHomeLoanTaxCredit } from './homeLoanTaxCredit';
import {
  calculateIncomeBreakdown,
  composeTaxpayerNetIncomeComponents,
  foreignPensionSourceIncome,
} from './incomeBreakdown';
import {
  applyDeductionSpillover,
  calculateSeparateNationalIncomeTaxBase,
  calculateWithheldInvestmentTax,
  floorTaxableIncome,
  hasSeparateTaxationReportedInvestmentIncome,
  type IncomeClassAmounts,
} from './investmentIncome';
import { withAllInvestmentReported } from './investmentReporting';
import {
  estimateLongTermCareCategory1Premium,
  type LongTermCareCategory1TierInputs,
} from './longTermCareCategory1';
import { calculateTotalNetIncome } from './netIncomeComponents';
import { composeNHIHousehold } from './nhiHousehold';
import {
  calculateFamilyNationalPension,
  calculateNationalPensionFullExemptionThreshold,
  calculatePensionBreakdown,
} from './pensionCalculator';
import { calculatePersonalDeductions } from './personalDeductions';
import {
  applyResidenceTaxCredits,
  calculateResidenceTax,
  isDependentResidenceTaxable,
  isResidenceTaxExempt,
} from './residenceTax';

/**
 * The 所得段階 judgment's view of the taxpayer and their household: the income measures the
 * statute tests, plus who in the household is 住民税課税. The residence-tax exemption check is
 * evaluated here directly because the premium is settled during the social-insurance stage,
 * before residence tax is computed.
 */
const longTermCareCategory1TierInputs = (
  inputs: TakeHomeInputs,
  income: { netIncome: number; grossPublicPensionIncome: number; netPublicPensionIncome: number },
  qualifiedDependentsCount: number,
): LongTermCareCategory1TierInputs => ({
  totalNetIncome: income.netIncome,
  grossPublicPensionIncome: income.grossPublicPensionIncome,
  netPublicPensionIncome: income.netPublicPensionIncome,
  taxpayerIsTaxable: !isResidenceTaxExempt(
    income.netIncome,
    qualifiedDependentsCount,
    inputs.ageRange,
    inputs.personalCircumstances,
  ),
  householdHasOtherTaxableMember: inputs.dependents.some(
    dependent =>
      dependent.isSameHousehold && isDependentResidenceTaxable(dependent, inputs.incomeYear),
  ),
});

/**
 * Total social insurance premiums paid by the taxpayer:
 * Health insurance + Pension + Employment insurance + LTC Category 1 + Household NHI (as 擬制世帯主)
 * + Family National Pension (所法第74条第2項第1号),
 * or the manually entered override amount when manual mode is active.
 * Single source of truth across calculations, charts, and reporting.
 */
export function totalSocialInsurancePaid(results: {
  healthInsurance: number;
  pensionPayments: number;
  employmentInsurance?: number | undefined;
  longTermCareCategory1Premium?: number | undefined;
  householdNHIPremiumPaidByTaxpayer?: number | undefined;
  familyNationalPension?: number | undefined;
  socialInsuranceOverride?: number | undefined;
}): number {
  if (results.socialInsuranceOverride !== undefined) {
    return results.socialInsuranceOverride;
  }
  return (
    results.healthInsurance +
    results.pensionPayments +
    (results.employmentInsurance ?? 0) +
    (results.longTermCareCategory1Premium ?? 0) +
    (results.householdNHIPremiumPaidByTaxpayer ?? 0) +
    (results.familyNationalPension ?? 0)
  );
}

/**
 * Calculates the basic deduction (基礎控除) for national income tax based on income and year.
 * Source: National Tax Agency https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm
 *
 * @param netIncome Taxpayer's net income (合計所得金額) in yen
 * @param year Income year (calendar year the income was earned); defaults to current year
 */
export const calculateNationalIncomeTaxBasicDeduction = (
  netIncome: number,
  year: number,
): number => {
  for (const { maxIncomeInclusive, deduction } of getNationalBasicDeductionTiers(year)) {
    if (netIncome <= maxIncomeInclusive) return deduction;
  }
  return 0;
};

/**
 * Calculates the base national income tax (before reconstruction surtax) from taxable income, using
 * the shared {@link NATIONAL_INCOME_TAX_BRACKETS} speed table (net tax = income × rate − deduction).
 * Keeping the brackets as data lets the tooltip table and its row highlight reuse the exact same
 * bounds and amounts.
 * Source: National Tax Agency tax brackets — https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm
 */
const calculateNationalIncomeTaxBase = (taxableIncome: number): number => {
  // Clamp taxable income to 0 if negative
  const clampedTaxableIncome = Math.max(0, taxableIncome);

  for (const bracket of NATIONAL_INCOME_TAX_BRACKETS) {
    if (clampedTaxableIncome <= bracket.maxTaxableIncomeInclusive) {
      return bracket.rate.taxOn(clampedTaxableIncome) - bracket.deduction;
    }
  }

  return 0; // Unreachable: the final bracket's bound is Infinity
};

/**
 * Calculates national income tax based on taxable income, including the 2.1% reconstruction surtax
 * Source: National Tax Agency tax brackets for 2025
 * https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm
 * Note: Result is rounded down to the nearest 100 yen
 */
export const calculateNationalIncomeTax = (taxableIncome: number): number => {
  const baseTax = calculateNationalIncomeTaxBase(taxableIncome);
  const reconstructionSurtax = RECONSTRUCTION_SURTAX_RATE.taxOn(baseTax);

  // Round down to the nearest 100 yen (total tax)
  return Math.floor((baseTax + reconstructionSurtax) / 100) * 100;
};

interface PostDeductionTaxContext {
  incomeYear: number;
  netIncome: number;
  aggregateNetIncome: number;
  separateNetIncome: SeparateNetIncome;
  listedWithholdingBase: number;
  baselineIncome: number;
  preFurusatoNationalDeductions: number;
  nationalIncomeTaxBasicDeduction: number;
  nationalDonationIncomeCeiling: number;
  preCreditResidenceTax: ResidenceTaxDetails;
  preCreditResidenceIncomeBased: number;
  homeLoanTaxCreditInput: TakeHomeInputs['homeLoanTaxCredit'];
  foreignTax: number;
  manualForeignTax: number;
  foreignSourceIncome: number;
}

interface PostDeductionTaxResult {
  nationalTaxableClasses: IncomeClassAmounts;
  taxableIncomeForNationalIncomeTax: number;
  taxableSeparateIncome: SeparateNetIncome;
  nationalIncomeTaxBase: number;
  separateNationalIncomeTaxBase: number;
  hasNationalIncomeTaxBase: boolean;
  homeLoanTaxCreditResult: HomeLoanTaxCreditResult | undefined;
  highIncomeMinimumTax: HighIncomeMinimumTaxResult | undefined;
  shouldProbeFullReporting: boolean;
  reconstructionSurtax: number;
  nationalIncomeTax: number;
  residenceTax: ResidenceTaxDetails;
  foreignTaxCredit: ForeignTaxCreditResult | undefined;
}

/**
 * Evaluates post-deduction national income tax, credits, High-Income Minimum Tax check, and
 * post-credit residence tax for a given `furusatoDonationAmount`.
 *
 * Shared by both the baseline pass (`options.furusatoDonation`) and the Furusato Nozei simulation
 * pass (`withFurusato`), avoiding recomputing income breakdown, social insurance, household NHI,
 * income deductions, and pre-credit residence tax when only the donation amount changes.
 */
function evaluatePostDeductionTaxes(
  ctx: PostDeductionTaxContext,
  furusatoDonationAmount: number,
  precomputedFurusatoCredit?: FurusatoResidenceCreditDetails,
): PostDeductionTaxResult {
  const furusatoDonationDeduction = calculateNationalDonationDeduction(
    furusatoDonationAmount,
    ctx.nationalDonationIncomeCeiling,
  );

  // The 所得控除 come off 総所得金額 first, and what they cannot absorb off the 申告分離課税
  // classes (措法8条の4③三, 37条の10⑥五 as 37条の11⑥ applies it). Each class is floored to
  // ¥1,000 on its own. Furusato uses the pre-rounding figures (it rounds after subtracting the
  // donation deduction), so it shares these classes and can't drift apart if the deduction set
  // changes.
  const nationalTaxableClasses = applyDeductionSpillover(
    {
      aggregate: ctx.aggregateNetIncome,
      dividends: ctx.separateNetIncome.dividends,
      capitalGains: ctx.separateNetIncome.capitalGains,
    },
    ctx.preFurusatoNationalDeductions + furusatoDonationDeduction,
  );
  const taxableIncomeForNationalIncomeTax = floorTaxableIncome(nationalTaxableClasses.aggregate);
  const taxableSeparateIncome = {
    dividends: floorTaxableIncome(nationalTaxableClasses.dividends),
    capitalGains: floorTaxableIncome(nationalTaxableClasses.capitalGains),
  };

  // Base national income tax (所得税額) before tax credits and the reconstruction surtax: the
  // brackets on 課税総所得金額, and 15% on the reported investment income.
  const nationalIncomeTaxBase = calculateNationalIncomeTaxBase(taxableIncomeForNationalIncomeTax);
  const separateNationalIncomeTaxBase = calculateSeparateNationalIncomeTaxBase(
    taxableSeparateIncome,
    ctx.incomeYear,
  );
  const hasNationalIncomeTaxBase =
    taxableIncomeForNationalIncomeTax > 0 ||
    taxableSeparateIncome.dividends + taxableSeparateIncome.capitalGains > 0;

  const homeLoanTaxCreditResult = ctx.homeLoanTaxCreditInput
    ? applyHomeLoanTaxCredit(
        ctx.homeLoanTaxCreditInput,
        ctx.netIncome,
        // The credit comes off the whole 所得税額, the 15% on reported investment income
        // included.
        nationalIncomeTaxBase + separateNationalIncomeTaxBase,
        // The spillover cap uses the INCOME-TAX taxable income (所得税の課税総所得金額等) —
        // 課税総所得金額 alone, not the 申告分離課税 classes (地方税法附則第5条の4第1項) — and
        // NOT the residence-tax taxable income.
        taxableIncomeForNationalIncomeTax,
        ctx.preCreditResidenceIncomeBased,
      )
    : undefined;

  // 所得税額 after the home loan credit (B): the base the 復興特別所得税 and the foreign tax credit
  // limits are measured on. The bracket arithmetic is float, so it is rounded to the whole yen it
  // stands for.
  let incomeTaxAfterHomeLoanCredit = Math.round(
    Math.max(
      0,
      nationalIncomeTaxBase +
        separateNationalIncomeTaxBase -
        (homeLoanTaxCreditResult?.appliedToIncomeTax ?? 0),
    ),
  );

  let highIncomeMinimumTax: HighIncomeMinimumTaxResult | undefined;
  let shouldProbeFullReporting = false;

  if (ctx.listedWithholdingBase > 0) {
    shouldProbeFullReporting = isHighIncomeMinimumTaxApplicable(
      ctx.baselineIncome,
      ctx.incomeYear,
      incomeTaxAfterHomeLoanCredit,
      ctx.listedWithholdingBase,
    );
  } else {
    highIncomeMinimumTax = calculateHighIncomeMinimumTax(
      ctx.baselineIncome,
      ctx.incomeYear,
      incomeTaxAfterHomeLoanCredit,
    );

    if (highIncomeMinimumTax) {
      incomeTaxAfterHomeLoanCredit += highIncomeMinimumTax.additionalIncomeTax;
    }
  }

  // 復興特別所得税 (R): surtax on B (including minimum tax addition when applicable),
  // before the foreign tax credit (復興財確法10条①一, 13条), floored to the yen as on the return.
  const reconstructionSurtax = RECONSTRUCTION_SURTAX_RATE.taxOn(incomeTaxAfterHomeLoanCredit);

  const statutoryForeignTaxCredit = calculateForeignTaxCredit({
    incomeTax: incomeTaxAfterHomeLoanCredit,
    reconstructionSurtax,
    totalIncome: ctx.netIncome,
    foreignSourceIncome: ctx.foreignSourceIncome,
    foreignTax: ctx.foreignTax,
  });
  const nationalIncomeTax =
    Math.floor(
      (incomeTaxAfterHomeLoanCredit +
        reconstructionSurtax -
        (statutoryForeignTaxCredit?.credit.incomeTax ?? 0) -
        (statutoryForeignTaxCredit?.credit.reconstructionSurtax ?? 0)) /
        100,
    ) * 100;

  // A home loan spillover means the home loan credit took all of B, which leaves no foreign tax
  // credit limit and so no residence foreign tax credit: at most one of the two is ever passed
  // here, and the residence tax is never computed a third time.
  const homeLoanResidenceCredit = homeLoanTaxCreditResult?.appliedToResidenceTax ?? 0;
  const foreignResidenceCredit =
    statutoryForeignTaxCredit &&
    (statutoryForeignTaxCredit.credit.city > 0 || statutoryForeignTaxCredit.credit.prefecture > 0)
      ? {
          city: statutoryForeignTaxCredit.credit.city,
          prefecture: statutoryForeignTaxCredit.credit.prefecture,
        }
      : undefined;
  const furusatoResidenceCredit =
    precomputedFurusatoCredit ??
    (furusatoDonationAmount > 0
      ? calculateFurusatoResidenceCredit(
          furusatoDonationAmount,
          ctx.preCreditResidenceTax,
          ctx.incomeYear,
          ctx.nationalIncomeTaxBasicDeduction,
          ctx.netIncome,
        )
      : undefined);
  const furusatoCreditsApplicable =
    furusatoResidenceCredit &&
    (furusatoResidenceCredit.city > 0 || furusatoResidenceCredit.prefecture > 0)
      ? {
          city: furusatoResidenceCredit.city,
          prefecture: furusatoResidenceCredit.prefecture,
        }
      : undefined;
  const residenceTaxCredits: ResidenceTaxCredits | undefined =
    homeLoanResidenceCredit > 0 || foreignResidenceCredit || furusatoCreditsApplicable
      ? {
          homeLoan: homeLoanResidenceCredit,
          ...(foreignResidenceCredit && { foreignTax: foreignResidenceCredit }),
          ...(furusatoCreditsApplicable && { furusato: furusatoCreditsApplicable }),
        }
      : undefined;
  const residenceTax = residenceTaxCredits
    ? applyResidenceTaxCredits(ctx.preCreditResidenceTax, residenceTaxCredits)
    : ctx.preCreditResidenceTax;

  // Residence FTC unabsorbed when the income-based portion (所得割) is smaller than the limit
  // (地方税法施行令7条の19⑧, 48条の9の2⑨) also carries forward in law. Together with statutory
  // excess over limits (所法95条①②), it forms the total uncredited foreign tax (uncreditedTax).
  const unabsorbedResidenceCredit = statutoryForeignTaxCredit
    ? statutoryForeignTaxCredit.credit.prefecture -
      (residenceTax.foreignTaxCredit?.prefecture ?? 0) +
      (statutoryForeignTaxCredit.credit.city - (residenceTax.foreignTaxCredit?.city ?? 0))
    : 0;
  const foreignTaxCredit: ForeignTaxCreditResult | undefined = statutoryForeignTaxCredit
    ? {
        ...statutoryForeignTaxCredit,
        ...(ctx.manualForeignTax > 0 && { manualForeignTax: ctx.manualForeignTax }),
        unabsorbedResidenceCredit,
        uncreditedTax: statutoryForeignTaxCredit.statutoryExcess + unabsorbedResidenceCredit,
      }
    : undefined;

  return {
    nationalTaxableClasses,
    taxableIncomeForNationalIncomeTax,
    taxableSeparateIncome,
    nationalIncomeTaxBase,
    separateNationalIncomeTaxBase,
    hasNationalIncomeTaxBase,
    homeLoanTaxCreditResult,
    highIncomeMinimumTax,
    shouldProbeFullReporting,
    reconstructionSurtax,
    nationalIncomeTax,
    residenceTax,
    foreignTaxCredit,
  };
}

/**
 * Builds the {@link FurusatoSimulationContext} from a baseline {@link TakeHomeResults} snapshot.
 *
 * Shared by both `calculateTaxes(..., { furusato: 'full' })` (which passes its already-built
 * `preCreditResidenceTax` and `postDeductionTaxContext`) and `simulateFurusatoNozei` (which
 * reconstructs them directly from `baseline` without re-running income breakdown, social
 * insurance, household NHI, or dependent deductions).
 */
function buildFurusatoSimulationContext(
  inputs: TakeHomeInputs,
  baseline: TakeHomeResults,
  furusatoLimit: FurusatoLimitDetails,
  nationalDonationIncomeCeiling: number,
  precomputed?: {
    preCreditResidenceTax: ResidenceTaxDetails;
    postDeductionTaxContext: PostDeductionTaxContext;
  },
): FurusatoSimulationContext {
  const socialInsuranceDeduction = totalSocialInsurancePaid(baseline);
  const netIncome = baseline.totalNetIncome;
  const separateNetIncome: SeparateNetIncome = baseline.investmentIncome?.reported?.separate
    ?.netIncome ?? { dividends: 0, capitalGains: 0 };

  let preCreditResidenceTax: ResidenceTaxDetails;
  let postDeductionTaxContext: PostDeductionTaxContext;
  const foreignTax = baseline.foreignTaxCredit?.foreignTax ?? 0;

  if (precomputed) {
    ({ preCreditResidenceTax, postDeductionTaxContext } = precomputed);
  } else {
    const aggregateNetIncome =
      netIncome - separateNetIncome.dividends - separateNetIncome.capitalGains;
    const listedWithholdingBase =
      (baseline.investmentIncome?.withheld?.taxedAmount ?? 0) -
      (baseline.investmentIncome?.withheld?.interest ?? 0);
    const nationalIncomeTaxBasicDeduction = baseline.nationalIncomeTaxBasicDeduction ?? 0;
    const hasResidenceCredits =
      (baseline.homeLoanTaxCredit?.appliedToResidenceTax ?? 0) > 0 ||
      baseline.residenceTax.foreignTaxCredit !== undefined;

    preCreditResidenceTax = hasResidenceCredits
      ? calculateResidenceTax(
          netIncome,
          socialInsuranceDeduction +
            baseline.dcPlanContributions +
            baseline.additionalDeductions.residence,
          baseline.dependentDeductions,
          inputs.incomeYear,
          inputs.ageRange,
          inputs.personalCircumstances,
          NO_RESIDENCE_TAX_CREDITS,
          separateNetIncome,
        )
      : baseline.residenceTax;

    postDeductionTaxContext = {
      incomeYear: inputs.incomeYear,
      netIncome,
      aggregateNetIncome,
      separateNetIncome,
      listedWithholdingBase,
      baselineIncome: calculateHighIncomeBaselineIncome(
        aggregateNetIncome,
        separateNetIncome,
        listedWithholdingBase,
      ),
      preFurusatoNationalDeductions:
        socialInsuranceDeduction +
        baseline.dcPlanContributions +
        baseline.additionalDeductions.national +
        (baseline.personalDeductions?.national ?? 0) +
        nationalIncomeTaxBasicDeduction +
        baseline.dependentDeductions.nationalTax.total,
      nationalIncomeTaxBasicDeduction,
      nationalDonationIncomeCeiling,
      preCreditResidenceTax,
      preCreditResidenceIncomeBased:
        preCreditResidenceTax.city.cityIncomeTax +
        preCreditResidenceTax.prefecture.prefecturalIncomeTax,
      homeLoanTaxCreditInput: inputs.homeLoanTaxCredit,
      foreignTax,
      manualForeignTax: inputs.foreignTaxCredit?.foreignTaxOnTaxReturn ?? 0,
      foreignSourceIncome: baseline.foreignTaxCredit?.foreignSourceIncome ?? 0,
    };
  }

  const foreignResidenceCredit =
    baseline.foreignTaxCredit &&
    (baseline.foreignTaxCredit.credit.city > 0 || baseline.foreignTaxCredit.credit.prefecture > 0)
      ? {
          city: baseline.foreignTaxCredit.credit.city,
          prefecture: baseline.foreignTaxCredit.credit.prefecture,
        }
      : undefined;

  return {
    inputs,
    furusatoLimit,
    nationalDonationIncomeCeiling,
    preCreditResidenceTax,
    baseline: {
      nationalIncomeTax: baseline.nationalIncomeTax,
      residenceTaxTotal: baseline.residenceTax.totalResidenceTax,
      socialInsurance: socialInsuranceDeduction,
    },
    existingTemporaryIncome: baseline.temporaryIncome?.netBeforeDeduction ?? 0,
    homeLoanResidenceCredit: baseline.homeLoanTaxCredit?.appliedToResidenceTax ?? 0,
    ...(foreignResidenceCredit && { foreignResidenceCredit }),
    oneStopEligibilityBase: {
      taxableTemporaryIncome: baseline.temporaryIncome?.taxableAmount ?? 0,
      hasEmploymentIncome: baseline.hasEmploymentIncome,
      grossEmploymentIncome: baseline.grossEmploymentIncome,
      netEmploymentIncome: baseline.netEmploymentIncome ?? 0,
      grossPublicPensionIncome: baseline.grossPublicPensionIncome ?? 0,
      netPublicPensionIncome: baseline.netPublicPensionIncome ?? 0,
      netBusinessAndMiscIncome: baseline.netBusinessAndMiscIncome,
      businessBlueFilerDeduction: baseline.businessBlueFilerDeduction ?? 0,
      hasSeparateReportedInvestment: baseline.investmentIncome?.reported?.separate !== undefined,
      aggregateDividends: baseline.investmentIncome?.reported?.aggregate?.dividends ?? 0,
      aggregateInterest: baseline.investmentIncome?.reported?.aggregate?.interest ?? 0,
      additionalDeductions: baseline.additionalDeductions,
      familyNationalPension: baseline.familyNationalPension,
      homeLoanTaxCredit: baseline.homeLoanTaxCredit,
      foreignTax,
      highIncomeMinimumTax: baseline.highIncomeMinimumTax,
    },
    evaluateWithDonation: (donationAmount, taxReturnCredits): FurusatoTaxSnapshot => {
      const postTax = evaluatePostDeductionTaxes(
        postDeductionTaxContext,
        donationAmount,
        taxReturnCredits,
      );
      if (postTax.shouldProbeFullReporting) {
        const fullReported = calculateTaxes(
          {
            ...inputs,
            incomeStreams: inputs.incomeStreams.map(withAllInvestmentReported),
          },
          { furusato: 'none', furusatoDonation: donationAmount },
        );
        if (fullReported.highIncomeMinimumTax !== undefined) {
          return {
            nationalIncomeTax: fullReported.nationalIncomeTax,
            residenceTaxTotal: fullReported.residenceTax.totalResidenceTax,
            socialInsurance: totalSocialInsurancePaid(fullReported),
          };
        }
      }
      return {
        nationalIncomeTax: postTax.nationalIncomeTax,
        residenceTaxTotal: postTax.residenceTax.totalResidenceTax,
        socialInsurance: socialInsuranceDeduction,
      };
    },
    evaluateWithDonationAndGiftTempIncome: (
      donationAmount,
      giftEconomicBenefit,
    ): FurusatoTaxSnapshot => {
      const withTempIncome = calculateTaxes(
        {
          ...inputs,
          incomeStreams: [
            ...inputs.incomeStreams,
            {
              id: 'furusato-gift-temporary-income',
              type: 'temporary',
              grossReceipts: giftEconomicBenefit,
              directExpenses: 0,
            },
          ],
        },
        { furusato: 'none', furusatoDonation: donationAmount },
      );
      return {
        nationalIncomeTax: withTempIncome.nationalIncomeTax,
        residenceTaxTotal: withTempIncome.residenceTax.totalResidenceTax,
        socialInsurance: totalSocialInsurancePaid(withTempIncome),
      };
    },
  };
}

/**
 * Controls how much Furusato Nozei work {@link calculateTaxes} performs:
 * - `'none'` (default): Computes baseline taxes, social insurance, and take-home pay in a single
 *   pass without any Furusato Nozei limit or simulation work. Optionally accepts a direct
 *   `furusatoDonation` amount to apply to the assessed taxes.
 * - `'limitOnly'`: Adds the closed-form optimal `furusatoLimit` in the same single pass without
 *   running post-donation simulations.
 * - `'full'`: Computes full `furusatoNozei` simulation details at the optimal limit (tax-return
 *   reductions, return-gift temporary income effect, and One-Stop comparison).
 */
export type FurusatoCalculationScope = 'none' | 'limitOnly' | 'full';

export type CalculateTaxesOptions =
  | {
      furusato?: 'none';
      /**
       * Annual Furusato Nozei donation amount (ふるさと納税の寄附金額) in yen. When positive, the
       * engine derives and applies both the national income tax donation deduction (寄附金控除) and
       * the residence tax donation credit (寄附金税額控除: 基本控除 + 特例控除). Absent or 0 means
       * no donation.
       */
      furusatoDonation?: number | undefined;
    }
  | { furusato: 'limitOnly' }
  | { furusato: 'full' };

export function calculateTaxes(
  inputs: TakeHomeInputs,
  options?: { furusato?: 'none'; furusatoDonation?: number | undefined },
): TakeHomeResults;
export function calculateTaxes(
  inputs: TakeHomeInputs,
  options: { furusato: 'limitOnly' },
): TakeHomeResultsWithFurusatoLimit;
export function calculateTaxes(
  inputs: TakeHomeInputs,
  options: { furusato: 'full' },
): TakeHomeResultsWithFurusato;
export function calculateTaxes(
  inputs: TakeHomeInputs,
  options?: CalculateTaxesOptions,
): TakeHomeResults | TakeHomeResultsWithFurusatoLimit | TakeHomeResultsWithFurusato;
export function calculateTaxes(
  inputs: TakeHomeInputs,
  options: CalculateTaxesOptions = {},
): TakeHomeResults | TakeHomeResultsWithFurusatoLimit | TakeHomeResultsWithFurusato {
  const incomeBreakdown = calculateIncomeBreakdown(
    inputs.incomeStreams,
    inputs.reportedDividendsTaxation ?? DEFAULT_REPORTED_DIVIDENDS_TAXATION,
    inputs.blueFilerDeduction,
  );
  const {
    bonusIncome,
    totalBonusIncome,
    grossEmploymentIncome,
    salaryIncome,
    netBusinessAndMiscIncome,
    netRealEstateIncome,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    nonInvestmentAnnualIncome,
    commutingAllowance,
    stockCompensationIncome,
    grossPublicPensionIncome,
    listedWithholdingBase,
    withheldBase,
    separateBase,
    aggregateDividends,
    aggregateInterest,
    grossForeignPublicPensionIncome,
    creditableForeignTax,
    withheldForeignTax,
  } = incomeBreakdown;

  const hasWithheldInvestment =
    withheldBase.accounts.length > 0 || withheldBase.dividends > 0 || withheldBase.interest > 0;
  const hasSeparateReportedInvestment = hasSeparateTaxationReportedInvestmentIncome(
    separateBase.gross,
  );

  // Annual income (see TakeHomeResults.annualIncome): non-investment income plus every investment
  // amount as entered, whether settled by withholding or reported under 申告分離課税 or 総合課税,
  // matching totalAnnualIncomeFromStreams on the input side. Computed from the streams rather
  // than read from inputs.annualIncome for consistency.
  const annualIncome =
    nonInvestmentAnnualIncome +
    withheldBase.received +
    separateBase.gross.capitalGains +
    separateBase.gross.dividends +
    aggregateDividends +
    aggregateInterest;

  // Whether the person is employed at all, which a commuting allowance alone attests to even
  // though none of it is 給与等の収入金額 — social insurance is charged on it either way.
  const hasEmploymentIncome =
    salaryIncome > 0 ||
    bonusIncome.some(b => b.amount > 0) ||
    commutingAllowance > 0 ||
    stockCompensationIncome > 0;

  const incomeYear = inputs.incomeYear;

  const {
    netEmploymentIncome,
    incomeAdjustmentDeduction,
    pensionIncomeAdjustmentDeduction,
    netPublicPensionIncome,
    aggregateNetIncome,
    separateNetIncome,
    temporaryIncomeLossOffsetBeforeHalving,
    totalNetIncome: netIncome,
  } = composeTaxpayerNetIncomeComponents(
    incomeBreakdown,
    incomeYear,
    inputs.ageRange,
    inputs.dependents,
    inputs.personalCircumstances,
  );

  const dependentDeductions = calculateDependentDeductions(
    inputs.dependents,
    incomeYear,
    netIncome,
  );

  let healthInsurance = 0;
  let pensionPayments = 0;
  let employmentInsurance = 0;
  let longTermCareCategory1Premium = 0;
  let longTermCareCategory1Estimate: LongTermCareCategory1Estimate | null = null;
  let socialInsuranceDeduction: number;
  let nhiBreakdown = null;
  let latterStageBreakdown: LatterStageElderlyBreakdown | null = null;
  let nationalPensionExemption: TakeHomeResults['nationalPensionExemption'];
  let householdNHIPremiumPaidByTaxpayer: number | undefined;
  let nhiHouseholdSummary: NHIHouseholdSummary | undefined;
  let familyNationalPension: number | undefined;
  let familyNationalPensionBreakdown: FamilyNationalPensionItem[] | undefined;

  // Bonus breakdown variables
  let healthInsuranceOnBonus = 0;
  let pensionOnBonus = 0;
  let employmentInsuranceOnBonus = 0;

  if (inputs.manualSocialInsuranceEntry) {
    socialInsuranceDeduction = inputs.manualSocialInsuranceAmount;
  } else {
    // For health insurance calculation, we need to use the appropriate income:
    // - Employee health insurance: based on standard monthly remuneration
    // - National Health Insurance: based on net income

    const subjectToLongTermCarePremium = isLongTermCareCategory2Insured(inputs.ageRange);

    const nhiHouseholdComposition = composeNHIHousehold({
      taxpayer: {
        netIncome,
        grossEmploymentIncome,
        netPublicPensionIncome,
        ageRange: inputs.ageRange,
        provider: inputs.healthInsuranceProvider,
        region: inputs.region,
      },
      dependents: inputs.dependents,
      incomeYear,
      paymentAttribution: inputs.nhiPaymentAttribution,
      nhiHouseholdRegion: inputs.nhiHouseholdRegion,
    });

    if (inputs.healthInsuranceProvider === LATTER_STAGE_ELDERLY_ID) {
      latterStageBreakdown = calculateLatterStageElderlyPremium(
        netIncome,
        incomeYear,
        inputs.region,
      );
      healthInsurance = latterStageBreakdown.total;

      if (nhiHouseholdComposition.insuredCount > 0) {
        const householdResult = calculateHouseholdNHIBreakdown(nhiHouseholdComposition, incomeYear);
        householdNHIPremiumPaidByTaxpayer = householdResult.taxpayerBreakdown.total;
        nhiHouseholdSummary = householdResult.summary;
      }
    } else if (inputs.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID) {
      const householdResult = calculateHouseholdNHIBreakdown(nhiHouseholdComposition, incomeYear);
      nhiBreakdown = householdResult.taxpayerBreakdown;
      healthInsurance = nhiBreakdown.total;
      nhiHouseholdSummary = householdResult.summary;
    } else {
      // Employee Health Insurance
      // For Employee Health Insurance, the premiums are based on standard monthly remuneration,
      // which INCLUDES the full commuting allowance (taxable + non-taxable).
      const hiResult = calculateHealthInsuranceBreakdown(
        salaryIncome + commutingAllowance,
        subjectToLongTermCarePremium,
        inputs.healthInsuranceProvider,
        incomeYear,
        inputs.region,
        inputs.healthInsuranceProvider === CUSTOM_PROVIDER_ID ? inputs.customEHIRates : undefined,
        bonusIncome,
      );
      healthInsurance = hiResult.total;
      healthInsuranceOnBonus = hiResult.bonusPortion;

      if (nhiHouseholdComposition.insuredCount > 0) {
        const householdResult = calculateHouseholdNHIBreakdown(nhiHouseholdComposition, incomeYear);
        householdNHIPremiumPaidByTaxpayer = householdResult.taxpayerBreakdown.total;
        nhiHouseholdSummary = householdResult.summary;
      }
    }

    // Calculate pension based on health insurance type
    // People on National Health Insurance are in the National Pension system (contributions
    // due only for ages 20-59)
    // People on employee health insurance are in Employee Pension system
    // People covered as dependents do not pay pension premiums
    const isInEmployeePensionSystem =
      isEmployeeHealthProvider(inputs.healthInsuranceProvider) ||
      inputs.healthInsuranceProvider === CUSTOM_PROVIDER_ID;

    if (inputs.healthInsuranceProvider === DEPENDENT_COVERAGE_ID) {
      pensionPayments = 0;
    } else if (isInEmployeePensionSystem) {
      // Employees' Pension enrollment ends at age 70, so 70-74 pays nothing.
      if (isSubjectToEmployeesPension(inputs.ageRange)) {
        // Pension also includes full commuting allowance in SMR
        const pensionResult = calculatePensionBreakdown(
          isInEmployeePensionSystem,
          (salaryIncome + commutingAllowance) / 12,
          true,
          bonusIncome,
          incomeYear,
        );
        pensionPayments = pensionResult.total;
        pensionOnBonus = pensionResult.bonusPortion;
      }
    } else if (isSubjectToNationalPension(inputs.ageRange)) {
      // National Pension: contributions are due only for ages 20-59.
      // The full exemption (全額免除) zeroes the contribution when requested and the income
      // test passes; the statutory test is on 前年所得, applied here to the current year's
      // 合計所得金額 (steady-state single-year model).
      const incomeThreshold = calculateNationalPensionFullExemptionThreshold(
        dependentDeductions.qualifiedDependentsCount,
      );
      const requested = inputs.nationalPensionExemption ?? false;
      const eligible = netIncome <= incomeThreshold;
      const applied = requested && eligible;
      nationalPensionExemption = { requested, eligible, applied, incomeThreshold };

      if (applied) {
        pensionPayments = 0;
        pensionOnBonus = 0;
      } else {
        const pensionResult = calculatePensionBreakdown(
          isInEmployeePensionSystem,
          0,
          true,
          [],
          incomeYear,
        );
        pensionPayments = pensionResult.total;
        pensionOnBonus = pensionResult.bonusPortion;
      }
    }

    // Employment Insurance also includes full commuting allowance
    const eiResult = calculateEmploymentInsuranceBreakdown(
      salaryIncome + commutingAllowance,
      bonusIncome,
      incomeYear,
    );
    employmentInsurance = eiResult.total;
    employmentInsuranceOnBonus = eiResult.bonusPortion;

    if (isLongTermCareCategory1Insured(inputs.ageRange)) {
      if (inputs.longTermCareCategory1ManualEntry) {
        longTermCareCategory1Premium = Math.max(0, inputs.longTermCareCategory1Premium || 0);
      } else {
        longTermCareCategory1Estimate = estimateLongTermCareCategory1Premium(
          longTermCareCategory1TierInputs(
            inputs,
            {
              netIncome,
              grossPublicPensionIncome,
              netPublicPensionIncome,
            },
            dependentDeductions.qualifiedDependentsCount,
          ),
          incomeYear,
          inputs.region,
        );
        longTermCareCategory1Premium = longTermCareCategory1Estimate.total;
      }
    }

    const familyPensionResult = calculateFamilyNationalPension(inputs.dependents, incomeYear);
    if (familyPensionResult.total > 0) {
      familyNationalPension = familyPensionResult.total;
      familyNationalPensionBreakdown = familyPensionResult.breakdown;
    }

    socialInsuranceDeduction = totalSocialInsurancePaid({
      healthInsurance,
      pensionPayments,
      employmentInsurance,
      longTermCareCategory1Premium,
      householdNHIPremiumPaidByTaxpayer,
      familyNationalPension,
    });
  }

  // iDeCo, corporate DC, and 小規模企業共済 contributions are all deductible in full as
  // 小規模企業共済等掛金控除 (所法75条); the input holds their combined total.
  const idecoDeduction = Math.max(0, inputs.dcPlanContributions || 0);

  // Additional income deductions (生命保険料控除, 地震保険料控除, 医療費控除) entered in the modal.
  // The national and residence amounts differ for the insurance deductions; none of these are
  // 人的控除, so none affect the residence-tax 調整控除. The medical floor needs 合計所得金額.
  const additionalDeductions = calculateAdditionalDeductions(inputs, netIncome);

  // 障害者控除・寡婦控除・ひとり親控除 for the taxpayer themselves. These are 人的控除, so they also
  // feed the residence-tax 調整控除 via their 人的控除額の差 — which calculateResidenceTax reads
  // from inputs.personalCircumstances itself, so only the national side is taken from here.
  const personalDeductions = calculatePersonalDeductions(inputs.personalCircumstances, netIncome);

  const nationalIncomeTaxBasicDeduction = calculateNationalIncomeTaxBasicDeduction(
    netIncome,
    incomeYear,
  );

  const directFurusatoDonation =
    options.furusato === undefined || options.furusato === 'none'
      ? (options.furusatoDonation ?? 0)
      : 0;
  const furusatoDonationAmount = Math.max(0, directFurusatoDonation);
  const nationalDonationIncomeCeiling = NATIONAL_DONATION_INCOME_CEILING_RATE.taxOn(netIncome);

  // Calling residence tax with no credits first gives us the pre-credit residence tax, needed
  // for the furusato 20% special-deduction cap, basic deduction, and taxable income.
  const preCreditResidenceTax = calculateResidenceTax(
    netIncome,
    socialInsuranceDeduction + idecoDeduction + additionalDeductions.residence,
    dependentDeductions,
    incomeYear,
    inputs.ageRange,
    inputs.personalCircumstances,
    NO_RESIDENCE_TAX_CREDITS,
    separateNetIncome,
  );
  const residenceTaxBasicDeduction = preCreditResidenceTax.basicDeduction;
  const taxableIncomeForResidenceTax = preCreditResidenceTax.taxableIncome;

  // 所得割 levied before the credit — both the spillover's ceiling and the figure the Taxes tab
  // shows as the pre-spillover income-based portion.
  const preCreditResidenceIncomeBased =
    preCreditResidenceTax.city.cityIncomeTax +
    preCreditResidenceTax.prefecture.prefecturalIncomeTax;

  const baselineIncome = calculateHighIncomeBaselineIncome(
    aggregateNetIncome,
    separateNetIncome,
    listedWithholdingBase,
  );

  const manualForeignTax = inputs.foreignTaxCredit?.foreignTaxOnTaxReturn ?? 0;
  if (manualForeignTax < 0) {
    throw new Error('Foreign tax cannot be negative.');
  }
  const foreignTax = creditableForeignTax + manualForeignTax;
  const netForeignPension = foreignPensionSourceIncome(
    grossForeignPublicPensionIncome,
    inputs.ageRange,
    incomeBreakdown.foreignSourceIncome,
    incomeYear,
  );
  const foreignSourceIncome = calculateTotalNetIncome(
    incomeBreakdown.aggregateForeignSourceIncome + netForeignPension,
    incomeBreakdown.separateForeignSourceIncome,
  );

  const postDeductionTaxContext: PostDeductionTaxContext = {
    incomeYear,
    netIncome,
    aggregateNetIncome,
    separateNetIncome,
    listedWithholdingBase,
    baselineIncome,
    preFurusatoNationalDeductions:
      socialInsuranceDeduction +
      idecoDeduction +
      additionalDeductions.national +
      personalDeductions.national +
      nationalIncomeTaxBasicDeduction +
      dependentDeductions.nationalTax.total,
    nationalIncomeTaxBasicDeduction,
    nationalDonationIncomeCeiling,
    preCreditResidenceTax,
    preCreditResidenceIncomeBased,
    homeLoanTaxCreditInput: inputs.homeLoanTaxCredit,
    foreignTax,
    manualForeignTax,
    foreignSourceIncome,
  };

  const baselinePostTax = evaluatePostDeductionTaxes(
    postDeductionTaxContext,
    furusatoDonationAmount,
  );

  if (baselinePostTax.shouldProbeFullReporting) {
    // Special Tax Measures Act Art. 41-19 disallows 確定申告不要制度 when the minimum tax applies.
    // However, under 措法通達41の19-2 (https://www.nta.go.jp/law/tsutatsu/kobetsu/shotoku/sochiho/801226/sinkoku/57/41/20.htm),
    // if the minimum tax does not result in additional tax when all investment income is reported
    // (box ㉓ ≤ 0), the measure does not apply and the election not to report remains effective.
    const fullReportedResult = calculateTaxes(
      {
        ...inputs,
        incomeStreams: inputs.incomeStreams.map(withAllInvestmentReported),
      },
      options,
    );
    if (fullReportedResult.highIncomeMinimumTax !== undefined) {
      return fullReportedResult;
    }
  }

  const {
    nationalTaxableClasses,
    taxableIncomeForNationalIncomeTax,
    taxableSeparateIncome,
    nationalIncomeTaxBase,
    separateNationalIncomeTaxBase,
    hasNationalIncomeTaxBase,
    homeLoanTaxCreditResult,
    highIncomeMinimumTax,
    reconstructionSurtax,
    nationalIncomeTax,
    residenceTax,
    foreignTaxCredit,
  } = baselinePostTax;

  // Calculate totals
  const withheldInvestmentTax = calculateWithheldInvestmentTax(
    { listed: listedWithholdingBase, interest: withheldBase.interest },
    incomeYear,
  );
  // The foreign tax is taken as paid in the year: withheld abroad on the entries, and paid with a
  // foreign tax return filed in the year.
  const foreignTaxPaid = foreignTax + withheldForeignTax;
  const totalSocialsAndTax =
    nationalIncomeTax +
    residenceTax.totalResidenceTax +
    withheldInvestmentTax.total +
    foreignTaxPaid +
    socialInsuranceDeduction;
  // Take-home is what is left of the income after social insurance and every tax on it, whether
  // assessed through the return, withheld at source or paid abroad: investment income is inside
  // annualIncome gross, and the tax withheld on it comes off here like any other tax.
  const takeHomeIncome = annualIncome - totalSocialsAndTax;

  const temporarySummary = incomeBreakdown.hasTemporaryIncomeStream
    ? summarizeTemporaryIncome(
        incomeBreakdown.temporaryNetBeforeDeduction,
        temporaryIncomeLossOffsetBeforeHalving,
      )
    : undefined;

  const furusatoScope: FurusatoCalculationScope = options.furusato ?? 'none';

  const baseResults: TakeHomeResults = {
    annualIncome,
    hasEmploymentIncome,
    nationalIncomeTax,
    residenceTax,
    healthInsurance,
    pensionPayments,
    employmentInsurance,
    takeHomeIncome,
    socialInsuranceOverride: inputs.manualSocialInsuranceEntry
      ? inputs.manualSocialInsuranceAmount
      : undefined,
    commutingAllowance,
    // Bonus breakdown
    healthInsuranceOnBonus,
    pensionOnBonus,
    employmentInsuranceOnBonus,
    netEmploymentIncome: hasEmploymentIncome ? netEmploymentIncome : undefined,
    grossEmploymentIncome,
    incomeAdjustmentDeduction,
    ...(pensionIncomeAdjustmentDeduction > 0 && { pensionIncomeAdjustmentDeduction }),
    netBusinessAndMiscIncome,
    ...(temporarySummary && {
      temporaryIncome: {
        grossReceipts: incomeBreakdown.temporaryGrossReceipts,
        directExpenses: incomeBreakdown.temporaryDirectExpenses,
        netBeforeDeduction: incomeBreakdown.temporaryNetBeforeDeduction,
        specialDeduction: temporarySummary.specialDeduction,
        netIncome: temporarySummary.netIncome,
        ...(temporarySummary.lossOffsetBeforeHalving > 0 && {
          lossOffsetBeforeHalving: temporarySummary.lossOffsetBeforeHalving,
        }),
        taxableAmount: temporarySummary.taxableAmount,
      },
    }),
    ...(inputs.incomeStreams.some(s => s.type === 'realEstate') && {
      realEstate: {
        netIncome: netRealEstateIncome,
        blueFilerDeduction: realEstateBlueFilerDeduction,
        ...(realEstateDisallowedLandDebtInterest > 0 && {
          disallowedLandDebtInterest: realEstateDisallowedLandDebtInterest,
        }),
        ...(disallowedForeignDepreciationLoss > 0 && {
          disallowedForeignDepreciationLoss,
        }),
      },
    }),
    ...((inputs.incomeStreams.some(s => s.type === 'business') ||
      businessBlueFilerDeduction > 0) && {
      businessBlueFilerDeduction,
    }),
    ...(grossPublicPensionIncome > 0 && {
      grossPublicPensionIncome,
      netPublicPensionIncome,
    }),
    ...((hasWithheldInvestment ||
      hasSeparateReportedInvestment ||
      aggregateDividends > 0 ||
      aggregateInterest > 0) && {
      investmentIncome: {
        ...(hasWithheldInvestment && {
          withheld: {
            ...withheldBase,
            tax: withheldInvestmentTax,
          },
        }),
        ...((hasSeparateReportedInvestment || aggregateDividends > 0 || aggregateInterest > 0) && {
          reported: {
            ...(hasSeparateReportedInvestment && {
              separate: {
                ...separateBase,
                taxable: taxableSeparateIncome,
                nationalIncomeTaxBase: separateNationalIncomeTaxBase,
              },
            }),
            ...((aggregateDividends > 0 || aggregateInterest > 0) && {
              aggregate: { dividends: aggregateDividends, interest: aggregateInterest },
            }),
          },
        }),
      },
    }),
    totalNetIncome: netIncome,
    nationalIncomeTaxBasicDeduction,
    taxableIncomeForNationalIncomeTax,
    residenceTaxBasicDeduction,
    taxableIncomeForResidenceTax,
    ...(homeLoanTaxCreditResult && { homeLoanTaxCredit: homeLoanTaxCreditResult }),
    ...(highIncomeMinimumTax && { highIncomeMinimumTax }),
    ...(foreignTaxCredit && { foreignTaxCredit }),
    ...(foreignTaxPaid > 0 && { foreignTaxPaid }),
    additionalDeductions,
    ...(personalDeductions.items.length > 0 && { personalDeductions }),
    // Residence income-based portion (所得割) BEFORE the home loan spillover, so the
    // Taxes tab can show the spillover as its own line and have the rows sum.
    ...(homeLoanTaxCreditResult &&
      homeLoanTaxCreditResult.appliedToResidenceTax > 0 && {
        residenceTaxIncomeBasedBeforeHomeLoanCredit: preCreditResidenceIncomeBased,
      }),
    // The same for the foreign tax credit. It never meets a home loan spillover (see above), so
    // the 所得割 before it is the pre-credit one.
    ...(residenceTax.foreignTaxCredit && {
      residenceTaxIncomeBasedBeforeForeignTaxCredit:
        preCreditResidenceTax.city.cityIncomeTax +
        preCreditResidenceTax.prefecture.prefecturalIncomeTax,
    }),
    dcPlanContributions: inputs.dcPlanContributions,
    // Income tax breakdown
    nationalIncomeTaxBase:
      taxableIncomeForNationalIncomeTax > 0 ? nationalIncomeTaxBase : undefined,
    reconstructionSurtax: hasNationalIncomeTaxBase ? reconstructionSurtax : undefined,
    ...(nhiBreakdown && { nhiBreakdown }),
    nationalPensionExemption,
    ...(latterStageBreakdown && { latterStageBreakdown }),
    longTermCareCategory1Premium:
      longTermCareCategory1Premium > 0 ? longTermCareCategory1Premium : undefined,
    ...(longTermCareCategory1Estimate && { longTermCareCategory1Estimate }),
    ...(householdNHIPremiumPaidByTaxpayer !== undefined && { householdNHIPremiumPaidByTaxpayer }),
    ...(nhiHouseholdSummary && { nhiHousehold: nhiHouseholdSummary }),
    ...(familyNationalPension !== undefined && {
      familyNationalPension,
      familyNationalPensionBreakdown,
    }),
    // Context needed for cap detection
    salaryIncome,
    bonusIncome: totalBonusIncome,
    healthInsuranceProvider: inputs.healthInsuranceProvider,
    region: inputs.region,
    ageRange: inputs.ageRange,
    customEHIRates: inputs.customEHIRates,
    // Dependent deductions (always include, even if zero)
    dependentDeductions,
  };

  if (furusatoScope === 'none') {
    return baseResults;
  }

  const furusatoLimit = calculateFurusatoLimit(
    nationalTaxableClasses.aggregate,
    preCreditResidenceTax,
    incomeYear,
    nationalIncomeTaxBasicDeduction,
    netIncome,
    hasSeparateReportedInvestment
      ? {
          dividends: nationalTaxableClasses.dividends,
          capitalGains: nationalTaxableClasses.capitalGains,
        }
      : undefined,
  );

  if (furusatoScope === 'limitOnly') {
    return Object.assign(baseResults, {
      furusatoLimit: furusatoLimit.finalLimit,
    });
  }

  const furusatoNozei = evaluateFurusatoNozeiPlan(
    buildFurusatoSimulationContext(
      inputs,
      baseResults,
      furusatoLimit,
      nationalDonationIncomeCeiling,
      { preCreditResidenceTax, postDeductionTaxContext },
    ),
  );

  return Object.assign(baseResults, { furusatoNozei });
}

/**
 * Simulates Furusato Nozei tax reductions, residence tax credits, gift temporary income effects,
 * and One-Stop vs. Tax Return comparison for an arbitrary donation plan against an already-computed
 * baseline result, avoiding re-running the full baseline tax and social-insurance calculation.
 */
export const simulateFurusatoNozei = (
  inputs: TakeHomeInputs,
  baseline: TakeHomeResultsWithFurusato,
  plan: FurusatoNozeiPlan = {},
): FurusatoNozeiDetails =>
  evaluateFurusatoNozeiPlan(
    buildFurusatoSimulationContext(
      inputs,
      baseline,
      {
        finalLimit: baseline.furusatoNozei.limit,
        calculationBreakdown: baseline.furusatoNozei.calculationBreakdown,
      },
      baseline.furusatoNozei.nationalDonationIncomeCeiling,
    ),
    plan,
  );

/**
 * All the income tax paid for the year: the 所得税 and 復興特別所得税 the return assesses, the
 * 所得税 withheld on investment income left to withholding, and the foreign tax paid
 * ({@link TakeHomeResults.foreignTaxPaid}), which the foreign tax credit already took off the
 * assessed figure as far as its limits allow.
 */
export const incomeTaxPaid = (results: TakeHomeResults): number =>
  results.nationalIncomeTax +
  (results.investmentIncome?.withheld?.tax.national ?? 0) +
  (results.foreignTaxPaid ?? 0);

/** All the residence tax paid for the year: assessed, and withheld on investment income. */
export const residenceTaxPaid = (results: TakeHomeResults): number =>
  results.residenceTax.totalResidenceTax + (results.investmentIncome?.withheld?.tax.residence ?? 0);
