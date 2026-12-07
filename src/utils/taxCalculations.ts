// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getEmploymentInsuranceRate } from '../data/employmentInsurance';
import { NATIONAL_DONATION_INCOME_CEILING_RATE } from '../data/furusatoNozei';
import { getNationalBasicDeductionTiers } from '../data/nationalBasicDeduction';
import {
  NATIONAL_INCOME_TAX_BRACKETS,
  RECONSTRUCTION_SURTAX_RATE,
} from '../data/nationalIncomeTaxBrackets';
import { calculateIncomeAdjustmentDeductionAmount } from '../data/netEmploymentIncome';
import { calculateNetPublicPensionIncome } from '../data/publicPensionDeduction';
import type { Rate } from '../data/rate';
import { summarizeTemporaryIncome } from '../data/temporaryIncome';
import type { Dependent } from '../types/dependents';
import {
  CUSTOM_PROVIDER_ID,
  DEPENDENT_COVERAGE_ID,
  isEmployeeHealthProvider,
  LATTER_STAGE_ELDERLY_ID,
  type LongTermCareCategory1Estimate,
  NATIONAL_HEALTH_INSURANCE_ID,
  type NHIHouseholdSummary,
} from '../types/healthInsurance';
import {
  type BonusIncomeStream,
  type BusinessIncomeStream,
  DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  type FamilyNationalPensionItem,
  type ForeignTaxCreditResult,
  type FurusatoNozeiDetails,
  type FurusatoNozeiPlan,
  type HighIncomeMinimumTaxResult,
  type HomeLoanTaxCreditResult,
  type IncomeStream,
  NO_RESIDENCE_TAX_CREDITS,
  type PersonalCircumstancesInput,
  type RealEstateIncomeStream,
  type ReportedDividendsTaxation,
  type ResidenceTaxCredits,
  type ResidenceTaxDetails,
  type SeparateNetIncome,
  type TakeHomeInputs,
  type TakeHomeResults,
  type TakeHomeResultsWithFurusato,
  type TakeHomeResultsWithFurusatoLimit,
  type WithholdingOnlyInvestmentIncome,
  ZERO_FURUSATO_NOZEI_DETAILS,
} from '../types/tax';
import {
  isLongTermCareCategory1Insured,
  isLongTermCareCategory2Insured,
  isSubjectToEmployeesPension,
  isSubjectToNationalPension,
  type TaxpayerAgeRange,
  taxpayerAgeRangeBounds,
} from '../types/taxpayerAge';
import { calculateAdditionalDeductions } from './additionalDeductions';
import {
  calculateDependentDeductions,
  countDependentsWithinEligibilityIncome,
  hasIncomeAdjustmentDeductionDependent,
} from './dependentDeductions';
import { calculateForeignTaxCredit } from './foreignTaxCredit';
import {
  calculateFurusatoLimit,
  calculateFurusatoOneStopResidenceCreditFromBreakdown,
  calculateFurusatoResidenceCredit,
  calculateFurusatoResidenceCreditFromBreakdown,
  calculateFurusatoTemporaryIncome,
  calculateNationalDonationDeduction,
  evaluateOneStopIneligibilityReasons,
  type FurusatoResidenceCreditDetails,
} from './furusatoNozei';
import {
  calculateHealthInsuranceBreakdown,
  calculateHouseholdNHIBreakdown,
  calculateLatterStageElderlyPremium,
  type LatterStageElderlyBreakdown,
} from './healthInsuranceCalculator';
import {
  calculateHighIncomeBaselineIncome,
  calculateHighIncomeMinimumTax,
  isHighIncomeMinimumTaxApplicable,
} from './highIncomeMinimumTax';
import { applyHomeLoanTaxCredit } from './homeLoanTaxCredit';
import { annualIncomeStreamAmount, validateIncomeStream } from './incomeStreams';
import {
  applyDeductionSpillover,
  calculateReportedSeparateInvestmentIncomeTaxationBase,
  calculateSeparateNationalIncomeTaxBase,
  calculateWithheldInvestmentTax,
  floorTaxableIncome,
  hasSeparateTaxationReportedInvestmentIncome,
  type IncomeClassAmounts,
  type ReportedSeparateTaxationBase,
  withholdingAccountBase,
} from './investmentIncome';
import { withAllInvestmentReported } from './investmentReporting';
import {
  estimateLongTermCareCategory1Premium,
  type LongTermCareCategory1TierInputs,
} from './longTermCareCategory1';
import {
  calculateTotalNetIncome,
  composeNetIncomeComponents,
  type NetIncomeComponents,
} from './netIncomeComponents';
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
 * Composes the taxpayer's 所得金額調整控除（子ども・特別障害者等を有する者等）: the salary-based
 * amount ({@link calculateIncomeAdjustmentDeductionAmount}), gated on eligibility. The statute
 * lists three qualifying conditions; イ is the taxpayer being a 特別障害者 themselves, and ロ and
 * ハ are about their dependents ({@link hasIncomeAdjustmentDeductionDependent}). Any one of them
 * suffices. Returns 0 when none applies.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm
 */
const calculateIncomeAdjustmentDeduction = (
  grossEmploymentIncome: number,
  dependents: Dependent[],
  year: number,
  personalCircumstances: PersonalCircumstancesInput,
): number =>
  personalCircumstances.disability === 'special' ||
  hasIncomeAdjustmentDeductionDependent(dependents, year)
    ? calculateIncomeAdjustmentDeductionAmount(grossEmploymentIncome)
    : 0;

/**
 * The 所得段階 judgment's view of the taxpayer and their household: the income measures the
 * statute tests, plus who in the household is 住民税課税. The residence-tax side is derived here
 * rather than reused from {@link calculateResidenceTax} because the premium is settled during the
 * social-insurance stage, before any dependent deductions exist.
 */
const longTermCareCategory1TierInputs = (
  inputs: TakeHomeInputs,
  income: { netIncome: number; grossPublicPensionIncome: number; netPublicPensionIncome: number },
): LongTermCareCategory1TierInputs => ({
  totalNetIncome: income.netIncome,
  grossPublicPensionIncome: income.grossPublicPensionIncome,
  netPublicPensionIncome: income.netPublicPensionIncome,
  taxpayerIsTaxable: !isResidenceTaxExempt(
    income.netIncome,
    countDependentsWithinEligibilityIncome(inputs.dependents, inputs.incomeYear),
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
 * Breakdown of Employment Insurance premium components
 */
export interface EmploymentInsuranceBreakdown {
  total: number;
  bonusPortion: number;
}

/**
 * The employee's employment insurance premium on one month's wage, which is modelled as one
 * twelfth of the annual wage. The division by twelve is given to the rate rather than taken on
 * the wage first, so an annual wage that is not twelve whole yen apiece still rounds from an
 * exact product.
 */
export const calculateMonthlyEmploymentInsurancePremium = (
  annualWage: number,
  rate: Rate,
): number => rate.premiumOn(annualWage, 12);

/**
 * Calculates employment insurance premiums breakdown based on income.
 * The rate may vary by month within a calendar year (fiscal year changes in April).
 */
const calculateEmploymentInsuranceBreakdown = (
  salaryIncome: number,
  bonuses: BonusIncomeStream[],
  year: number,
): EmploymentInsuranceBreakdown => {
  // If no employment income, no employment insurance is required
  if (salaryIncome <= 0 && !bonuses.some(b => b.amount > 0)) {
    return { total: 0, bonusPortion: 0 };
  }

  let annualPremium = 0;
  let bonusPortion = 0;

  // Calculate on regular monthly salary — the rate may change during the year, and every month
  // of one rate period shares the rate object the lookup returns, so the premium is computed once
  // per period.
  if (salaryIncome > 0) {
    let currentRate: Rate | undefined;
    let premium = 0;
    for (let month = 0; month < 12; month++) {
      const rate = getEmploymentInsuranceRate(year, month);
      if (rate !== currentRate) {
        premium = calculateMonthlyEmploymentInsurancePremium(salaryIncome, rate);
        currentRate = rate;
      }
      annualPremium += premium;
    }
  }

  // Calculate on bonuses — use the rate for the month the bonus is paid
  for (const bonus of bonuses) {
    const rate = getEmploymentInsuranceRate(year, bonus.month);
    const bonusPremium = rate.premiumOn(bonus.amount);

    bonusPortion += bonusPremium;
    annualPremium += bonusPremium;
  }

  return { total: Math.max(annualPremium, 0), bonusPortion };
};

/**
 * Calculates employment insurance premiums based on income
 * Source: Ministry of Health, Labour and Welfare (MHLW)
 * https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html
 * Note: Only calculates the employee portion of the premium.
 *
 * The premium is calculated monthly with special rounding rules:
 * - Rate is looked up per month from the time-series data (rate changes in April each fiscal year)
 * - Rounding:
 *   - If decimal is 0.50 yen or less → round down
 *   - If decimal is 0.51 yen or more → round up
 * - Annual total is the sum of 12 monthly premiums
 */
// Only exported for testing
export const calculateEmploymentInsurance = (
  salaryIncome: number,
  year: number,
  bonuses: BonusIncomeStream[] = [],
): number => {
  return calculateEmploymentInsuranceBreakdown(salaryIncome, bonuses, year).total;
};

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

/**
 * Intermediate breakdown of income streams for calculation
 */
interface IncomeBreakdown {
  salaryIncome: number;
  bonusIncome: BonusIncomeStream[];
  /** The amounts of {@link bonusIncome} added up. */
  totalBonusIncome: number;
  /**
   * 給与等の収入金額: salary, bonuses and stock compensation. A commuting allowance is wholly
   * non-taxable up to {@link COMMUTING_ALLOWANCE_NONTAXABLE_MONTHLY_CAP}, which is the most this
   * calculator accepts, so none of it is employment income.
   */
  grossEmploymentIncome: number;
  netBusinessAndMiscIncomeBeforeBlueFilerDeduction: number;
  netBusinessAndMiscIncome: number;
  netRealEstateIncomeBeforeBlueFilerDeduction: number;
  netRealEstateIncome: number;
  blueFilerDeduction: number;
  realEstateBlueFilerDeduction: number;
  businessBlueFilerDeduction: number;
  realEstateDisallowedLandDebtInterest: number;
  disallowedForeignDepreciationLoss: number;
  hasTemporaryIncomeStream: boolean;
  temporaryGrossReceipts: number;
  temporaryDirectExpenses: number;
  /** Pooled temporary income net receipts minus direct expenses (`grossReceipts - directExpenses`) before the ¥500k special deduction. */
  temporaryNetBeforeDeduction: number;
  /**
   * Annual income excluding investment income (employment + business/misc + real estate + temporary + public pension).
   * Investment income is gathered separately in {@link withheldBase}, {@link separateBase},
   * {@link aggregateDividends} and {@link aggregateInterest}; all of it joins this in
   * TakeHomeResults.annualIncome.
   */
  nonInvestmentAnnualIncome: number;
  commutingAllowance: number;
  stockCompensationIncome: number;
  grossPublicPensionIncome: number;
  /**
   * The base the listed-share withholding rate applies to: every withholding account's
   * {@link import("./investmentIncome").withholdingAccountBase}, plus the dividends withheld
   * outside such an account, all net of the foreign tax withheld on the dividends (措法9条の2③).
   */
  listedWithholdingBase: number;
  /**
   * Investment-income amounts settled by withholding, before that withholding, and what the
   * withholding was charged on entry by entry.
   */
  withheldBase: Omit<WithholdingOnlyInvestmentIncome, 'tax'>;
  /**
   * Foreign-source income (所法95条④六・七) on the reported entries: interest paid outside Japan
   * and dividends from foreign companies and funds, gross. A reported loss netted against the
   * dividends does not reduce it: the loss is not foreign-source, so it lowers 所得総額 instead.
   * The foreign pensions are apart, in {@link grossForeignPublicPensionIncome}.
   */
  foreignSourceIncome: number;
  /** Foreign-source income on reported aggregate (総合課税) entries, net of allowable foreign real estate losses. */
  aggregateForeignSourceIncome: number;
  /** Foreign-source income on reported separate (申告分離課税) entries. */
  separateForeignSourceIncome: number;
  /**
   * 公的年金等の収入金額 of the pensions under a foreign system, inside
   * {@link grossPublicPensionIncome}: foreign-source income (所法95条④十ロ), measured for the
   * credit limit by {@link foreignPensionSourceIncome}.
   */
  grossForeignPublicPensionIncome: number;
  /**
   * Foreign tax on the reported entries and the foreign pensions: what the foreign tax credit can
   * credit.
   */
  creditableForeignTax: number;
  /**
   * Foreign tax on the dividends left to withholding, in the accounts and outside them. The
   * Japanese withholding is charged on the dividends after it, and it is never credited
   * (措令4条の5⑫).
   */
  withheldForeignTax: number;
  /** Investment-income amounts reported under 申告分離課税 and how they net against each other. */
  separateBase: ReportedSeparateTaxationBase;
  /** 配当等 reported under 総合課税, as entered — the 配当所得 that joins 総所得金額. */
  aggregateDividends: number;
  /**
   * Interest paid outside Japan, as entered — the 利子所得 that joins 総所得金額 because no
   * Japanese withholding settled it (措法3条① reaches only the 一般利子等
   * 国内において支払を受けるべき).
   */
  aggregateInterest: number;
}

/**
 * Result of allocating real estate disallowances and the shared blue-filer deduction.
 */
export interface RealEstateAndBusinessAllocation {
  grossRealEstateIncome: number;
  realEstateDisallowedLandDebtInterest: number;
  disallowedForeignDepreciationLoss: number;
  combinedRealEstateAmount: number;
  netRealEstateBeforeDeduction: number;
  effectiveForeignRealEstateAmount: number;
  domesticRealEstateGrossAmount: number;
  grossBusinessIncome: number;
  realEstateBlueFilerDeduction: number;
  businessBlueFilerDeduction: number;
  totalBlueFilerDeduction: number;
  netRealEstateIncome: number;
  netBusinessIncome: number;
  perStreamRealEstateBlueFilerDeduction: Map<string, number>;
}

/**
 * Calculates statutory disallowances for real estate income (措法41条の4, 措法41条の4の3)
 * and allocates the shared blue-filer special deduction (青色申告特別控除, 措法25条の2) across
 * real estate and business income.
 *
 * Exported so both the calculation engine and UI components (e.g. IncomeDetailsModal)
 * share the exact same statutory allocation logic.
 */
export const calculateRealEstateAndBusinessAllocation = (
  incomeStreams: readonly IncomeStream[],
  blueFilerDeductionInput?: number,
): RealEstateAndBusinessAllocation => {
  const realEstateStreams = incomeStreams.filter(
    (s): s is RealEstateIncomeStream => s.type === 'realEstate',
  );
  const businessStream = incomeStreams.find(
    (s): s is BusinessIncomeStream => s.type === 'business',
  );

  let realEstateDisallowedLandDebtInterest = 0;
  let disallowedForeignDepreciationLoss = 0;
  let domesticRealEstateGrossAmount = 0;
  let effectiveForeignRealEstateAmount = 0;
  let combinedRealEstateAmount = 0;
  let netRealEstateBeforeDeduction = 0;
  let realEstateBlueFilerDeduction = 0;
  let netRealEstateIncome = 0;

  const grossRealEstateIncome = realEstateStreams.reduce((sum, s) => sum + s.amount, 0);

  if (realEstateStreams.length > 0) {
    const domesticRealEstateStreams = realEstateStreams.filter(s => s.location === 'domestic');
    const foreignRealEstateStreams = realEstateStreams.filter(s => s.location === 'foreign');

    // 1. Foreign real estate aggregation and 措法41条の4の3 (国外中古建物の減価償却費等の特例)
    // Loss attributable to foreign used building depreciation is deemed not to exist ("生じなかったものとみなす").
    // Under 措令26条の6の3, each foreign loss-making building's disallowed depreciation is capped at that
    // individual building's loss, and overall disallowed depreciation cannot exceed the net foreign loss.
    const foreignGrossAmount = foreignRealEstateStreams.reduce((sum, s) => sum + s.amount, 0);
    effectiveForeignRealEstateAmount = foreignGrossAmount;
    if (foreignGrossAmount < 0) {
      const foreignLoss = -foreignGrossAmount;
      const totalForeignDeprecDisallowed = foreignRealEstateStreams
        .filter(s => s.amount < 0)
        .reduce(
          (sum, s) =>
            sum + Math.min(-s.amount, Math.max(0, s.foreignUsedBuildingDepreciation ?? 0)),
          0,
        );
      disallowedForeignDepreciationLoss = Math.min(foreignLoss, totalForeignDeprecDisallowed);
      const allowableForeignLoss = foreignLoss - disallowedForeignDepreciationLoss;
      effectiveForeignRealEstateAmount = allowableForeignLoss === 0 ? 0 : -allowableForeignLoss;
    }

    // 2. Domestic real estate aggregation
    domesticRealEstateGrossAmount = domesticRealEstateStreams.reduce((sum, s) => sum + s.amount, 0);

    // 3. Combine domestic and allowable foreign real estate
    combinedRealEstateAmount = domesticRealEstateGrossAmount + effectiveForeignRealEstateAmount;

    // 4. 措法41条の4: 土地等を取得するために要した負債の利子の額
    // Unlike Art. 41-4-3, Art. 41-4 does NOT restrict internal netting within real estate income.
    // If combined real estate is positive, all land debt interest is fully deductible within the category.
    // When overall real estate income is negative, 措法41条の4① and 措令26条の6① disallow the portion of the net loss
    // up to the total interest on debt incurred to acquire land across ALL real estate properties (including profitable ones).
    netRealEstateBeforeDeduction = combinedRealEstateAmount;
    if (combinedRealEstateAmount < 0) {
      const overallLoss = -combinedRealEstateAmount;
      const totalLandDebtInterest = realEstateStreams.reduce(
        (sum, s) => sum + Math.max(0, s.landDebtInterest ?? 0),
        0,
      );
      realEstateDisallowedLandDebtInterest = Math.min(overallLoss, totalLandDebtInterest);
      const allowableOverallLoss = overallLoss - realEstateDisallowedLandDebtInterest;
      netRealEstateBeforeDeduction = allowableOverallLoss === 0 ? 0 : -allowableOverallLoss;
    }
  }

  // 5. Blue-filer special deduction (措法25条の2②):
  // Deducted first from real estate income, up to the net positive real estate income.
  // Any remaining deduction is applied to business income.
  let blueFilerPool = blueFilerDeductionInput ?? 0;
  if (netRealEstateBeforeDeduction > 0) {
    const deduction = Math.min(netRealEstateBeforeDeduction, blueFilerPool);
    realEstateBlueFilerDeduction = deduction;
    netRealEstateIncome = netRealEstateBeforeDeduction - deduction;
    blueFilerPool -= deduction;
  } else {
    realEstateBlueFilerDeduction = 0;
    netRealEstateIncome = netRealEstateBeforeDeduction;
  }

  // 6. Business income
  const grossBusinessIncome = businessStream?.amount ?? 0;
  let businessBlueFilerDeduction = 0;
  let netBusinessIncome = grossBusinessIncome;
  if (grossBusinessIncome > 0) {
    const deduction = Math.min(grossBusinessIncome, blueFilerPool);
    businessBlueFilerDeduction = deduction;
    netBusinessIncome = grossBusinessIncome - deduction;
    blueFilerPool -= deduction;
  }

  const totalBlueFilerDeduction = realEstateBlueFilerDeduction + businessBlueFilerDeduction;

  // 7. Per-stream allocation of real estate blue-filer deduction
  const perStreamRealEstateBlueFilerDeduction = new Map<string, number>();
  if (realEstateBlueFilerDeduction > 0) {
    const positiveStreams = realEstateStreams.filter(s => s.amount > 0);
    const positiveSum = positiveStreams.reduce((sum, s) => sum + s.amount, 0);
    let remainingToAllocate = realEstateBlueFilerDeduction;
    positiveStreams.forEach((s, idx) => {
      if (idx === positiveStreams.length - 1) {
        perStreamRealEstateBlueFilerDeduction.set(s.id, remainingToAllocate);
      } else {
        const share = Math.round(realEstateBlueFilerDeduction * (s.amount / positiveSum));
        perStreamRealEstateBlueFilerDeduction.set(s.id, share);
        remainingToAllocate -= share;
      }
    });
  }

  return {
    grossRealEstateIncome,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    combinedRealEstateAmount,
    netRealEstateBeforeDeduction,
    effectiveForeignRealEstateAmount,
    domesticRealEstateGrossAmount,
    grossBusinessIncome,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    totalBlueFilerDeduction,
    netRealEstateIncome,
    netBusinessIncome,
    perStreamRealEstateBlueFilerDeduction,
  };
};

/**
 * Processes income streams to categorize them and calculate totals.
 * This is used by both the main tax calculation and the net income calculation.
 *
 * @param reportedDividendsTaxation  The one election that taxes every reported dividend
 *   ({@link ReportedDividendsTaxation}): it decides whether a reported dividend joins the
 *   申告分離課税 classes or 総所得金額.
 */
const calculateIncomeBreakdown = (
  incomeStreams: IncomeStream[],
  reportedDividendsTaxation: ReportedDividendsTaxation,
  blueFilerDeductionInput?: number,
): IncomeBreakdown => {
  let salaryIncome = 0;
  const bonusIncome: BonusIncomeStream[] = [];
  let miscIncome = 0;
  let commutingAllowance = 0;
  let stockCompensationIncome = 0;
  let grossPublicPensionIncome = 0;
  let grossForeignPublicPensionIncome = 0;
  let capitalGains = 0;
  let dividends = 0;
  let withholdingOnlyInterest = 0;
  let listedWithholdingBase = 0;
  const withheldAccounts: WithholdingOnlyInvestmentIncome['accounts'] = [];
  let withheldDividendsOutsideAccounts = 0;
  let withheldDividendsForeignTax = 0;
  let withheldForeignTax = 0;
  let accountPosition = 0;
  let reportedCapitalGains = 0;
  let reportedQualifyingCapitalLosses = 0;
  let reportedSeparateDividends = 0;
  let aggregateDividends = 0;
  let aggregateInterest = 0;
  let separateForeignSourceIncome = 0;
  let aggregateForeignSourceIncome = 0;
  let creditableForeignTax = 0;
  let processedBusinessStream: BusinessIncomeStream | undefined;
  const realEstateStreams: RealEstateIncomeStream[] = [];
  let hasTemporaryIncomeStream = false;
  let temporaryGrossReceipts = 0;
  let temporaryDirectExpenses = 0;

  // 措法8条の4② makes the 申告分離課税/総合課税 election one for every reported dividend of the
  // year, whichever entry it came from — a plain dividend or a withholding account's.
  const addReportedDividends = (amount: number) => {
    switch (reportedDividendsTaxation) {
      case 'separate':
        reportedSeparateDividends += amount;
        break;
      case 'aggregate':
        // 配当所得 in 総所得金額 (所法22条②一), kept apart from reportedDividends: 措法37条の
        // 12の2① nets a loss only against the 配当所得等 that elected 措法8条の4.
        aggregateDividends += amount;
        break;
      default: {
        const unhandled: never = reportedDividendsTaxation;
        throw new Error(`Unhandled dividend election: ${JSON.stringify(unhandled)}`);
      }
    }
  };

  for (const income of incomeStreams) {
    const streamError = validateIncomeStream(income);
    if (streamError) {
      throw new Error(streamError);
    }
    switch (income.type) {
      case 'salary':
        // Salary is wages from employment, which is intrinsically non-negative under labor and tax
        // law. Floor to zero so a negative salary stream cannot distort employment figures or flow
        // into employee standard monthly remuneration (SMR) lookups.
        salaryIncome += Math.max(0, annualIncomeStreamAmount(income));
        break;
      case 'commutingAllowance':
        commutingAllowance += annualIncomeStreamAmount(income);
        break;
      case 'bonus':
        bonusIncome.push(income);
        break;
      case 'stockCompensation':
        stockCompensationIncome += income.amount;
        break;
      case 'business': {
        if (processedBusinessStream) {
          throw new Error('Only one business income stream is allowed.');
        }
        processedBusinessStream = income;
        break;
      }
      case 'realEstate': {
        realEstateStreams.push(income);
        break;
      }
      case 'miscellaneous':
        miscIncome += income.amount;
        break;
      case 'temporary':
        hasTemporaryIncomeStream = true;
        temporaryGrossReceipts += income.grossReceipts;
        temporaryDirectExpenses += income.directExpenses;
        break;
      case 'publicPension': {
        grossPublicPensionIncome += income.amount;
        const isForeignTaxable =
          income.payerDomicile === 'foreign' &&
          (income.treatyCredit === 'available' ||
            (income.treatyCredit === undefined && income.foreignTax > 0));
        if (isForeignTaxable) {
          grossForeignPublicPensionIncome += income.amount;
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'withholdingAccount': {
        // The part left to withholding: netted against each other in the account
        // (withholdingAccountBase), the way the broker nets them before withholding.
        const unreportedGains = income.reportsCapitalGains ? 0 : income.capitalGains;
        const unreportedDividends = income.reportsDividends ? 0 : income.dividends;
        const unreportedForeignTax = income.reportsDividends ? 0 : income.foreignTax;
        capitalGains += unreportedGains;
        dividends += unreportedDividends;
        withheldForeignTax += unreportedForeignTax;
        accountPosition++;
        const accountBase = withholdingAccountBase(
          unreportedGains,
          unreportedDividends,
          unreportedForeignTax,
        );
        listedWithholdingBase += accountBase;
        if (unreportedGains !== 0 || unreportedDividends !== 0) {
          withheldAccounts.push({
            position: accountPosition,
            capitalGains: unreportedGains,
            dividends: unreportedDividends,
            ...(unreportedForeignTax > 0 && { foreignTax: unreportedForeignTax }),
            base: accountBase,
          });
        }
        if (income.reportsCapitalGains) {
          reportedCapitalGains += income.capitalGains;
          // A 特定口座 is held at a licensed 金融商品取引業者, so its loss qualifies.
          if (income.capitalGains < 0) {
            reportedQualifyingCapitalLosses -= income.capitalGains;
          }
        }
        if (income.reportsDividends) {
          addReportedDividends(income.dividends);
          if (reportedDividendsTaxation === 'separate') {
            separateForeignSourceIncome += income.foreignDividends;
          } else {
            aggregateForeignSourceIncome += income.foreignDividends;
          }
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'capitalGains':
        // 措法37条の11の5① grants 申告不要 only to a 源泉徴収選択口座 (a
        // WithholdingAccountIncomeStream), so a sale here is always reported. Negative
        // (譲渡損失) is expected: see classifyReportedInvestmentIncome's 損益通算.
        reportedCapitalGains += income.amount;
        if (income.amount < 0 && income.account !== 'foreign') {
          reportedQualifyingCapitalLosses -= income.amount;
        }
        break;
      case 'dividends': {
        if (!income.isReported) {
          // The amount stays gross as received; the withholding is charged after the foreign
          // tax (措法9条の2③).
          dividends += income.amount;
          listedWithholdingBase += income.amount - income.foreignTax;
          withheldDividendsOutsideAccounts += income.amount;
          withheldDividendsForeignTax += income.foreignTax;
          withheldForeignTax += income.foreignTax;
          break;
        }
        addReportedDividends(income.amount);
        if (income.issuerDomicile === 'foreign') {
          if (reportedDividendsTaxation === 'separate') {
            separateForeignSourceIncome += income.amount;
          } else {
            aggregateForeignSourceIncome += income.amount;
          }
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'interest': {
        // 措法3条① applies 源泉分離課税 to the 一般利子等 国内において支払を受けるべき only, so
        // interest paid outside Japan with no Japanese payer or 支払の取扱者 (措法3条の3① covers
        // the handler case) has nothing withheld and stays under 所法22条②一 with the rest.
        if (income.payerDomicile === 'domestic') {
          withholdingOnlyInterest += income.amount;
        } else {
          aggregateInterest += income.amount;
          aggregateForeignSourceIncome += income.amount;
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      default: {
        const unhandled: never = income;
        throw new Error(`Unhandled income stream type: ${JSON.stringify(unhandled)}`);
      }
    }
  }

  // Calculate real estate disallowances and blue-filer special deduction allocations
  const realEstateAndBusiness = calculateRealEstateAndBusinessAllocation(
    incomeStreams,
    blueFilerDeductionInput,
  );

  const {
    grossRealEstateIncome,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    effectiveForeignRealEstateAmount,
    domesticRealEstateGrossAmount,
    grossBusinessIncome,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    totalBlueFilerDeduction: blueFilerDeduction,
    netRealEstateIncome,
    netBusinessIncome,
  } = realEstateAndBusiness;

  const netRealEstateIncomeBeforeBlueFilerDeduction = grossRealEstateIncome;
  const netBusinessIncomeBeforeBlueFilerDeduction = grossBusinessIncome;

  // Foreign real estate source income and creditable foreign tax (所法95条 / 所令221条の2〜222条)
  const foreignRealEstateStreams = realEstateStreams.filter(s => s.location === 'foreign');
  if (foreignRealEstateStreams.length > 0) {
    creditableForeignTax += foreignRealEstateStreams.reduce((sum, s) => sum + s.foreignTax, 0);

    let foreignRealEstateSourceIncome = 0;
    if (effectiveForeignRealEstateAmount > 0) {
      if (domesticRealEstateGrossAmount > 0) {
        // Both domestic and foreign are positive: allocate blue-filer deduction pro-rata under 所令222条
        const foreignBlueFiler = Math.round(
          realEstateBlueFilerDeduction *
            (effectiveForeignRealEstateAmount /
              (domesticRealEstateGrossAmount + effectiveForeignRealEstateAmount)),
        );
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - foreignBlueFiler,
        );
      } else {
        // Domestic was non-positive; entire real estate blue-filer deduction is absorbed by foreign
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - realEstateBlueFilerDeduction,
        );
      }
    } else if (effectiveForeignRealEstateAmount < 0) {
      // Under 所令221条の6① and 所法69条①, an allowable foreign real estate loss offsets other aggregate
      // foreign-source income (interest, aggregate dividends, foreign pension), but cannot offset separate
      // foreign dividends or take total foreign-source income below zero (所令221条の2).
      // Under 措法41条の4, the portion of the foreign loss attributable to foreign land debt interest is disallowed.
      const foreignLoss = -effectiveForeignRealEstateAmount;
      const foreignLandInterest = foreignRealEstateStreams.reduce(
        (sum, s) => sum + Math.max(0, s.landDebtInterest ?? 0),
        0,
      );
      const foreignDisallowedLandInterest = Math.min(foreignLoss, foreignLandInterest);
      const foreignAllowableLoss = foreignLoss - foreignDisallowedLandInterest;
      foreignRealEstateSourceIncome = foreignAllowableLoss === 0 ? 0 : -foreignAllowableLoss;
    }

    aggregateForeignSourceIncome += foreignRealEstateSourceIncome;
  }

  const foreignSourceIncome = calculateTotalNetIncome(
    aggregateForeignSourceIncome,
    separateForeignSourceIncome,
  );

  const netBusinessAndMiscIncomeBeforeBlueFilerDeduction =
    netBusinessIncomeBeforeBlueFilerDeduction + miscIncome;
  const netBusinessAndMiscIncome = netBusinessIncome + miscIncome;

  const temporaryNetBeforeDeduction = temporaryGrossReceipts - temporaryDirectExpenses;

  const totalBonusIncome = bonusIncome.reduce((sum, b) => sum + b.amount, 0);
  const grossEmploymentIncome = salaryIncome + totalBonusIncome + stockCompensationIncome;
  const nonInvestmentAnnualIncome =
    grossEmploymentIncome +
    netBusinessAndMiscIncomeBeforeBlueFilerDeduction +
    netRealEstateIncomeBeforeBlueFilerDeduction +
    temporaryNetBeforeDeduction +
    grossPublicPensionIncome;
  const reportedSeparateBase = calculateReportedSeparateInvestmentIncomeTaxationBase({
    capitalGains: reportedCapitalGains,
    qualifyingCapitalLosses: reportedQualifyingCapitalLosses,
    dividends: reportedSeparateDividends,
  });

  return {
    salaryIncome,
    bonusIncome,
    totalBonusIncome,
    grossEmploymentIncome,
    netBusinessAndMiscIncomeBeforeBlueFilerDeduction,
    netBusinessAndMiscIncome,
    netRealEstateIncomeBeforeBlueFilerDeduction,
    netRealEstateIncome,
    blueFilerDeduction,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    hasTemporaryIncomeStream,
    temporaryGrossReceipts,
    temporaryDirectExpenses,
    temporaryNetBeforeDeduction,
    nonInvestmentAnnualIncome,
    commutingAllowance,
    stockCompensationIncome,
    grossPublicPensionIncome,
    listedWithholdingBase,
    withheldBase: {
      accounts: withheldAccounts,
      dividends: withheldDividendsOutsideAccounts,
      ...(withheldDividendsForeignTax > 0 && { dividendsForeignTax: withheldDividendsForeignTax }),
      interest: withholdingOnlyInterest,
      received: capitalGains + dividends + withholdingOnlyInterest,
      ...(withheldForeignTax > 0 && { foreignTax: withheldForeignTax }),
      taxedAmount: listedWithholdingBase + withholdingOnlyInterest,
    },
    separateBase: reportedSeparateBase,
    aggregateDividends,
    aggregateInterest,
    foreignSourceIncome,
    aggregateForeignSourceIncome,
    separateForeignSourceIncome,
    grossForeignPublicPensionIncome,
    creditableForeignTax,
    withheldForeignTax,
  };
};

/**
 * The foreign-source income (国外所得金額) of the pensions under a foreign system. 所令221条の6①
 * measures it as if only the foreign-source income were taxed, so the 公的年金等控除 is computed on
 * the foreign pensions' gross alone, with the taxpayer's age, and its band is judged on the other
 * foreign-source income only, not on the whole 合計所得金額. There is no 所得金額調整控除 in it, as
 * there is no salary. A small foreign pension can therefore add nothing, even when the pensions
 * together have net income.
 *
 * @param grossForeignPension         公的年金等の収入金額 of the foreign pensions
 * @param ageRange                    The taxpayer's age range
 * @param otherForeignSourceIncome    The other foreign-source income, which sets the band
 * @param year                        Income year for the deduction table lookup
 * @see https://laws.e-gov.go.jp/law/340CO0000000096#Mp-Pa_2-Ch_3-At_221_6
 */
export const foreignPensionSourceIncome = (
  grossForeignPension: number,
  ageRange: TaxpayerAgeRange,
  otherForeignSourceIncome: number,
  year: number,
): number =>
  grossForeignPension > 0
    ? calculateNetPublicPensionIncome(
        grossForeignPension,
        taxpayerAgeRangeBounds(ageRange),
        otherForeignSourceIncome,
        year,
      )
    : 0;

/**
 * The taxpayer's net income (所得) components, from the categorized gross amounts. Everything the
 * 合計所得金額 is composed of is the same for the taxpayer as for a dependent, so only the
 * taxpayer's own 所得金額調整控除（子ども・特別障害者等）is decided here — which is why the
 * taxpayer's own 特別障害者 status (condition イ) is read here and not in the shared composition.
 */
const composeTaxpayerNetIncomeComponents = (
  breakdown: IncomeBreakdown,
  year: number,
  ageRange: TaxpayerAgeRange,
  dependents: Dependent[],
  personalCircumstances: PersonalCircumstancesInput,
  furusatoGiftTemporaryIncome: number = 0,
): NetIncomeComponents => {
  const {
    grossEmploymentIncome,
    netBusinessAndMiscIncome,
    netRealEstateIncome,
    grossPublicPensionIncome,
  } = breakdown;

  return composeNetIncomeComponents({
    grossEmploymentIncome,
    incomeAdjustmentDeduction: calculateIncomeAdjustmentDeduction(
      grossEmploymentIncome,
      dependents,
      year,
      personalCircumstances,
    ),
    grossPublicPensionIncome,
    recipientAgeRange: taxpayerAgeRangeBounds(ageRange),
    otherNetIncome: netBusinessAndMiscIncome + netRealEstateIncome,
    aggregateDividendIncome: breakdown.aggregateDividends,
    aggregateInterestIncome: breakdown.aggregateInterest,
    separateNetIncome: breakdown.separateBase.netIncome,
    grossTemporaryIncome: breakdown.temporaryNetBeforeDeduction + furusatoGiftTemporaryIncome,
    year,
  });
};

/**
 * The net income (所得) components of {@link calculateTaxes} on their own, without the rest of the
 * calculation — the input form previews 公的年金等に係る雑所得 from this so the 公的年金等控除 is
 * visible while entering the gross amount, and uses {@link NetIncomeComponents.totalNetIncome} for
 * the dependent eligibility checks.
 *
 * @param incomeStreams  Income streams to calculate net income for
 * @param year           Income year for the deduction table lookups
 * @param ageRange       The taxpayer's age range, passed on to the age-keyed net income rules for
 *                       them to read
 * @param dependents     The taxpayer's dependents, for the 所得金額調整控除 they may qualify the
 *                       taxpayer for
 * @param personalCircumstances  The taxpayer's own status, for the 特別障害者 condition of that
 *                       same deduction
 * @param reportedDividendsTaxation  The election that taxes every reported dividend; the
 *                       default when the caller has none
 * @param blueFilerDeduction  The return's blue-filer special deduction election
 */
export const calculateNetIncomeComponents = (
  incomeStreams: IncomeStream[],
  year: number,
  ageRange: TaxpayerAgeRange,
  dependents: Dependent[],
  personalCircumstances: PersonalCircumstancesInput,
  reportedDividendsTaxation: ReportedDividendsTaxation = DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  blueFilerDeduction?: number,
): NetIncomeComponents =>
  composeTaxpayerNetIncomeComponents(
    calculateIncomeBreakdown(incomeStreams, reportedDividendsTaxation, blueFilerDeduction),
    year,
    ageRange,
    dependents,
    personalCircumstances,
  );

interface PreFurusatoTaxContext {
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
  homeLoanResidenceCredit: number;
  highIncomeMinimumTax: HighIncomeMinimumTaxResult | undefined;
  shouldProbeFullReporting: boolean;
  reconstructionSurtax: number;
  foreignResidenceCredit: { city: number; prefecture: number } | undefined;
  nationalIncomeTax: number;
  residenceTax: ResidenceTaxDetails;
  foreignTaxCredit: ForeignTaxCreditResult | undefined;
}

/**
 * Evaluates post-deduction national income tax, credits, High-Income Minimum Tax check, and
 * post-credit residence tax for a given `furusatoDonationAmount`.
 *
 * Shared by both the baseline pass (`inputs.furusatoDonation`) and the Furusato Nozei simulation
 * pass (`withFurusato`), avoiding recomputing income breakdown, social insurance, household NHI,
 * income deductions, and pre-credit residence tax when only the donation amount changes.
 */
function evaluatePostDeductionTaxes(
  ctx: PreFurusatoTaxContext,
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
    homeLoanResidenceCredit,
    highIncomeMinimumTax,
    shouldProbeFullReporting,
    reconstructionSurtax,
    foreignResidenceCredit,
    nationalIncomeTax,
    residenceTax,
    foreignTaxCredit,
  };
}

/**
 * Controls how much Furusato Nozei work {@link calculateTaxes} performs:
 * - `'none'` (default): Computes baseline taxes, social insurance, and take-home pay in a single
 *   pass without any Furusato Nozei limit or simulation work.
 * - `'limitOnly'`: Adds the closed-form optimal `furusatoLimit` in the same single pass without
 *   running recursive post-donation simulations.
 * - `'full'`: Computes full `furusatoNozei` simulation details (tax-return reductions, return-gift
 *   temporary income effect, and One-Stop comparison).
 */
export type FurusatoCalculationScope = 'none' | 'limitOnly' | 'full';

export interface CalculateTaxesOptions {
  furusato?: FurusatoCalculationScope;
}

interface CalculateTaxesCoreOptions extends CalculateTaxesOptions {
  /** Optional custom Furusato Nozei donation/gift plan to evaluate instead of the default at-limit scenario. */
  furusatoPlan?: FurusatoNozeiPlan | undefined;
  /** Internal probe value for Furusato return-gift temporary income economic benefit (added to user-entered temporary income). */
  furusatoGiftTemporaryIncome?: number | undefined;
}

function calculateTaxesCore(
  inputs: TakeHomeInputs,
  options?: CalculateTaxesCoreOptions & { furusato?: 'none' },
): TakeHomeResults;
function calculateTaxesCore(
  inputs: TakeHomeInputs,
  options: CalculateTaxesCoreOptions & { furusato: 'limitOnly' },
): TakeHomeResultsWithFurusatoLimit;
function calculateTaxesCore(
  inputs: TakeHomeInputs,
  options: CalculateTaxesCoreOptions & { furusato: 'full' },
): TakeHomeResultsWithFurusato;
function calculateTaxesCore(
  inputs: TakeHomeInputs,
  options?: CalculateTaxesCoreOptions,
): TakeHomeResults | TakeHomeResultsWithFurusatoLimit | TakeHomeResultsWithFurusato;
function calculateTaxesCore(
  inputs: TakeHomeInputs,
  options: CalculateTaxesCoreOptions = {},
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
    options.furusatoGiftTemporaryIncome,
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
      const dependentCount = countDependentsWithinEligibilityIncome(inputs.dependents, incomeYear);
      const incomeThreshold = calculateNationalPensionFullExemptionThreshold(dependentCount);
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
          longTermCareCategory1TierInputs(inputs, {
            netIncome,
            grossPublicPensionIncome,
            netPublicPensionIncome,
          }),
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

  const dependentDeductions = calculateDependentDeductions(
    inputs.dependents,
    incomeYear,
    netIncome,
  );

  const nationalIncomeTaxBasicDeduction = calculateNationalIncomeTaxBasicDeduction(
    netIncome,
    incomeYear,
  );

  const furusatoDonationAmount = Math.max(0, inputs.furusatoDonation || 0);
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
  const otherForeignSourceIncomeForPension = calculateTotalNetIncome(
    incomeBreakdown.aggregateForeignSourceIncome,
    incomeBreakdown.separateForeignSourceIncome,
  );
  const netForeignPension = foreignPensionSourceIncome(
    grossForeignPublicPensionIncome,
    inputs.ageRange,
    otherForeignSourceIncomeForPension,
    incomeYear,
  );
  const foreignSourceIncome = calculateTotalNetIncome(
    incomeBreakdown.aggregateForeignSourceIncome + netForeignPension,
    incomeBreakdown.separateForeignSourceIncome,
  );

  const postDeductionTaxContext: PreFurusatoTaxContext = {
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
    const fullReportedResult = calculateTaxesCore(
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
    homeLoanResidenceCredit,
    highIncomeMinimumTax,
    reconstructionSurtax,
    foreignResidenceCredit,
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
    // NHI breakdown fields (populated only when NHI is selected)
    nhiMedicalPortion: nhiBreakdown?.medicalPortion,
    nhiElderlySupportPortion: nhiBreakdown?.elderlySupportPortion,
    nhiLongTermCarePortion: nhiBreakdown?.longTermCarePortion,
    nhiChildSupportPortion: nhiBreakdown?.childSupportPortion,
    nhiMedicalCapped: nhiBreakdown?.medicalCapped,
    nhiElderlySupportCapped: nhiBreakdown?.elderlySupportCapped,
    nhiLongTermCareCapped: nhiBreakdown?.longTermCareCapped,
    nhiChildSupportCapped: nhiBreakdown?.childSupportCapped,
    nhiReductionRatios: nhiBreakdown?.reductionRatios,
    nationalPensionExemption,
    // 後期高齢者医療 breakdown fields (populated only at ages 75+)
    latterStageMedicalPortion: latterStageBreakdown?.medicalPortion,
    latterStageChildSupportPortion: latterStageBreakdown?.childSupportPortion,
    latterStageMedicalCapped: latterStageBreakdown?.medicalCapped,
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
    ...(inputs.dependents.length > 0 && {
      dependentDeductions,
    }),
  };

  if (furusatoScope === 'none') {
    return baseResults;
  }

  const furusatoLimit = !inputs.furusatoDonation
    ? calculateFurusatoLimit(
        nationalTaxableClasses.aggregate,
        preCreditResidenceTax,
        nationalIncomeTaxBasicDeduction,
        netIncome,
        hasSeparateReportedInvestment
          ? {
              nationalTaxable: {
                dividends: nationalTaxableClasses.dividends,
                capitalGains: nationalTaxableClasses.capitalGains,
              },
              year: incomeYear,
            }
          : undefined,
      )
    : undefined;

  if (furusatoScope === 'limitOnly') {
    return Object.assign(baseResults, {
      furusatoLimit: furusatoLimit?.finalLimit ?? 0,
    });
  }

  let furusatoNozei: FurusatoNozeiDetails = ZERO_FURUSATO_NOZEI_DETAILS;

  // Calculate active donation plan simulation when a positive limit exists
  if (furusatoLimit && furusatoLimit.finalLimit > 0) {
    const plan = options.furusatoPlan;
    const activeDonationAmount =
      plan?.donationAmount !== undefined && Number.isFinite(plan.donationAmount)
        ? Math.max(0, Math.round(plan.donationAmount))
        : furusatoLimit.finalLimit;

    const nationalDonationDeduction = calculateNationalDonationDeduction(
      activeDonationAmount,
      nationalDonationIncomeCeiling,
    );

    const taxReturnCredits = calculateFurusatoResidenceCreditFromBreakdown(
      activeDonationAmount,
      preCreditResidenceTax,
      furusatoLimit.calculationBreakdown,
    );

    const withFurusatoPostTax = evaluatePostDeductionTaxes(
      postDeductionTaxContext,
      activeDonationAmount,
      taxReturnCredits,
    );
    let withFurusatoNationalIncomeTax = withFurusatoPostTax.nationalIncomeTax;
    let withFurusatoResidenceTaxTotal = withFurusatoPostTax.residenceTax.totalResidenceTax;
    let withFurusatoSocialInsurance = socialInsuranceDeduction;

    if (withFurusatoPostTax.shouldProbeFullReporting) {
      const fullReportedWithFurusato = calculateTaxesCore(
        {
          ...inputs,
          incomeStreams: inputs.incomeStreams.map(withAllInvestmentReported),
          furusatoDonation: activeDonationAmount,
        },
        { furusato: 'none' },
      );
      if (fullReportedWithFurusato.highIncomeMinimumTax !== undefined) {
        withFurusatoNationalIncomeTax = fullReportedWithFurusato.nationalIncomeTax;
        withFurusatoResidenceTaxTotal = fullReportedWithFurusato.residenceTax.totalResidenceTax;
        withFurusatoSocialInsurance = totalSocialInsurancePaid(fullReportedWithFurusato);
      }
    }

    const incomeTaxReduction = Math.max(0, nationalIncomeTax - withFurusatoNationalIncomeTax);
    const residenceTaxReduction = Math.max(
      0,
      residenceTax.totalResidenceTax - withFurusatoResidenceTaxTotal,
    );

    const existingTemporaryIncome = incomeBreakdown.temporaryNetBeforeDeduction;
    const giftTempIncome = calculateFurusatoTemporaryIncome(
      activeDonationAmount,
      existingTemporaryIncome,
      plan?.giftEconomicBenefit,
    );
    let temporaryIncomeEffect: FurusatoNozeiDetails['temporaryIncomeEffect'];
    if (giftTempIncome.netTemporaryIncome > 0) {
      const withFurusatoAndTempIncome = calculateTaxesCore(
        {
          ...inputs,
          furusatoDonation: activeDonationAmount,
        },
        {
          furusato: 'none',
          furusatoGiftTemporaryIncome: giftTempIncome.economicBenefit,
        },
      );
      const nationalIncomeTaxDelta =
        withFurusatoAndTempIncome.nationalIncomeTax - withFurusatoNationalIncomeTax;
      const residenceTaxDelta =
        withFurusatoAndTempIncome.residenceTax.totalResidenceTax - withFurusatoResidenceTaxTotal;
      const socialInsuranceDelta =
        totalSocialInsurancePaid(withFurusatoAndTempIncome) - withFurusatoSocialInsurance;
      temporaryIncomeEffect = {
        nationalIncomeTax: nationalIncomeTaxDelta,
        residenceTax: residenceTaxDelta,
        ...(socialInsuranceDelta !== 0 && { socialInsurance: socialInsuranceDelta }),
        total: nationalIncomeTaxDelta + residenceTaxDelta + socialInsuranceDelta,
      };
    }

    const ineligibleReasons = evaluateOneStopIneligibilityReasons(inputs, {
      taxableTemporaryIncome: temporarySummary?.taxableAmount ?? 0,
      giftTemporaryIncome: giftTempIncome,
      hasEmploymentIncome,
      grossEmploymentIncome,
      netEmploymentIncome,
      grossPublicPensionIncome,
      netPublicPensionIncome,
      netBusinessAndMiscIncome,
      businessBlueFilerDeduction,
      hasSeparateReportedInvestment,
      aggregateDividends,
      aggregateInterest,
      additionalDeductions,
      familyNationalPension,
      homeLoanTaxCredit: homeLoanTaxCreditResult,
      foreignTax,
      highIncomeMinimumTax,
    });

    let oneStop: FurusatoNozeiDetails['oneStop'];
    if (ineligibleReasons.length > 0) {
      oneStop = { eligible: false, ineligibleReasons };
    } else {
      const oneStopCredit = calculateFurusatoOneStopResidenceCreditFromBreakdown(
        activeDonationAmount,
        preCreditResidenceTax,
        furusatoLimit.calculationBreakdown,
      );
      const oneStopResidenceTax = applyResidenceTaxCredits(preCreditResidenceTax, {
        homeLoan: homeLoanResidenceCredit,
        ...(foreignResidenceCredit && { foreignTax: foreignResidenceCredit }),
        furusato: { city: oneStopCredit.city, prefecture: oneStopCredit.prefecture },
      });
      const oneStopResidenceTaxReduction = Math.max(
        0,
        residenceTax.totalResidenceTax - oneStopResidenceTax.totalResidenceTax,
      );
      oneStop = {
        eligible: true,
        declarationSpecialCreditRatio: oneStopCredit.declarationSpecialCreditRatio,
        residenceTaxDeclarationSpecialCredit: oneStopCredit.declarationSpecialCredit,
        municipalTaxCredit: oneStopCredit.city,
        prefecturalTaxCredit: oneStopCredit.prefecture,
        residenceTaxReduction: oneStopResidenceTaxReduction,
      };
    }

    furusatoNozei = {
      limit: furusatoLimit.finalLimit,
      donationAmount: activeDonationAmount,
      nationalDonationDeduction,
      nationalDonationIncomeCeiling,
      incomeTaxReduction,
      residenceTaxDonationBasicDeduction: taxReturnCredits.residenceTaxDonationBasicDeduction,
      residenceTaxSpecialDeduction: taxReturnCredits.residenceTaxSpecialDeduction,
      municipalTaxCredit: taxReturnCredits.city,
      prefecturalTaxCredit: taxReturnCredits.prefecture,
      residenceTaxReduction,
      calculationBreakdown: furusatoLimit.calculationBreakdown,
      giftTemporaryIncome: giftTempIncome,
      ...(temporaryIncomeEffect && { temporaryIncomeEffect }),
      oneStop,
    };
  }

  return Object.assign(baseResults, { furusatoNozei });
}

export function calculateTaxes(
  inputs: TakeHomeInputs,
  options?: { furusato?: 'none' },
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
  options?: CalculateTaxesOptions,
): TakeHomeResults | TakeHomeResultsWithFurusatoLimit | TakeHomeResultsWithFurusato {
  return calculateTaxesCore(inputs, options);
}

/**
 * Simulates Furusato Nozei tax reductions, residence tax credits, gift temporary income effects,
 * and One-Stop vs. Tax Return comparison for an arbitrary donation plan without affecting
 * top-level TakeHomeResults.
 */
export const simulateFurusatoNozei = (
  inputs: TakeHomeInputs,
  plan: FurusatoNozeiPlan = {},
): FurusatoNozeiDetails =>
  calculateTaxesCore(inputs, { furusato: 'full', furusatoPlan: plan }).furusatoNozei;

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
