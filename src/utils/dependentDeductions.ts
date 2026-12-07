// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Calculation utilities for dependent-related tax deductions in Japan
 *
 * Income Tax References:
 * - 扶養控除 (Dependent Deduction): https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm
 * - 配偶者控除 (Spouse Deduction): https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm
 * - 配偶者特別控除 (Spouse Special Deduction): https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 * - 特定親族特別控除 (Specific Relative Special Deduction): https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 * - 障害者控除 (Disability Deduction): https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm
 *
 * Residence Tax References:
 * - 住民税の人的控除 (Residence Tax Personal Deductions): https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 * - 令和8年度住民税から適用される税制改正: https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/seido/8zeiseikaisei.html
 */

import { getDependentEligibilityMax } from '../data/dependentDeductionThresholds';
import { calculateIncomeAdjustmentDeductionAmount } from '../data/netEmploymentIncome';
import {
  DEPENDENT_DEDUCTION_AMOUNTS,
  DISABILITY_DEDUCTION_AMOUNTS,
  SPECIFIC_RELATIVE_DEDUCTION_MAX_INCOME,
  SPECIFIC_RELATIVE_DEDUCTION_TIERS,
  SPOUSE_DEDUCTION_TAXPAYER_INCOME_TIERS,
  SPOUSE_DEDUCTION_TAXPAYER_MAX_INCOME,
  SPOUSE_SPECIAL_DEDUCTION_MAX_INCOME,
  SPOUSE_SPECIAL_DEDUCTION_TABLE,
  type PersonalDeductionAmounts,
} from '../data/personalDeductions';
import type {
  Dependent,
  DisabilityLevel,
  DependentDeductionResults,
  DeductionAmount,
  DeductionType,
  SpouseAgeRange,
} from '../types/dependents';
import {
  DEDUCTION_TYPES,
  DEPENDENT_AGE_BANDS,
  SPOUSE_AGE_BANDS,
  dependentAgeCoversBand,
  dependentAgeRangeBounds,
} from '../types/dependents';
import { composeNetIncomeComponents, type NetIncomeComponents } from './netIncomeComponents';

export { getDependentEligibilityMax };

const ZERO_PERSONAL_DEDUCTION_AMOUNTS: PersonalDeductionAmounts = {
  national: 0,
  residence: 0,
  statutoryDifference: 0,
};

/**
 * Whether a dependent is claimed for tax deductions (扶養控除 / 配偶者控除 / 障害者控除 等).
 * When false, the person is not claimed as a tax dependent by the taxpayer (e.g. child claimed
 * on the other parent's return, or independent cohabiting earner).
 */
export function isClaimedTaxDependent(dependent: Dependent): boolean {
  return dependent.isClaimedAsDependent;
}

/** The subset of a {@link Dependent} needed to derive its income measures. */
type DependentIncomeProfile = Pick<Dependent, 'income' | 'ageRange' | 'disability'>;

/**
 * The 所得金額調整控除（子ども・特別障害者等を有する者等）a dependent qualifies for in their own
 * right, on employment income above ¥8,500,000.
 *
 * Of the three statutory conditions, only イ — the earner being a 特別障害者 themselves — is
 * derivable from the dependent data this calculator models. ロ (having a 扶養親族 under 23) and ハ
 * (having a 特別障害者 同一生計配偶者 or 扶養親族) turn on the dependent's own dependents, which are
 * not modeled. This is the mirror image of the taxpayer side, where
 * {@link hasIncomeAdjustmentDeductionDependent} can test ロ and ハ but not イ.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm
 */
function calculateDependentIncomeAdjustmentDeduction(dependent: DependentIncomeProfile): number {
  return dependent.disability === 'special'
    ? calculateIncomeAdjustmentDeductionAmount(dependent.income.grossEmploymentIncome)
    : 0;
}

/**
 * Calculate net public pension income (公的年金等に係る雑所得) for a dependent, as
 * {@link calculateDependentNetIncomeComponents} composes it — the 公的年金等控除 is decided there
 * from the dependent's age and their total net income other than public pension income.
 */
export function calculateDependentNetPublicPensionIncome(
  dependent: DependentIncomeProfile,
  year: number,
): number {
  return calculateDependentNetIncomeComponents(dependent, year).netPublicPensionIncome;
}

/**
 * Derive the net income (所得) components of a dependent's 合計所得金額. A dependent is governed by
 * the same rules as the taxpayer, so only the 所得金額調整控除（子ども・特別障害者等）the dependent
 * qualifies for in their own right ({@link calculateDependentIncomeAdjustmentDeduction}) is
 * decided here; {@link composeNetIncomeComponents} applies the rest.
 */
export function calculateDependentNetIncomeComponents(
  dependent: DependentIncomeProfile,
  year: number,
): NetIncomeComponents {
  const { grossEmploymentIncome, grossPublicPensionIncome, otherNetIncome } = dependent.income;

  return composeNetIncomeComponents({
    grossEmploymentIncome,
    incomeAdjustmentDeduction: calculateDependentIncomeAdjustmentDeduction(dependent),
    grossPublicPensionIncome,
    recipientAgeRange: dependentAgeRangeBounds(dependent.ageRange),
    otherNetIncome,
    year,
  });
}

/**
 * Calculate total net income (合計所得金額) for a dependent.
 * This is used to determine eligibility for various dependent deductions.
 *
 * @param dependent The dependent's income breakdown and age range (the age range selects
 *                  the public pension deduction table)
 * @param year      Income year for the deduction table lookups
 */
export function calculateDependentTotalNetIncome(
  dependent: DependentIncomeProfile,
  year: number,
): number {
  return calculateDependentNetIncomeComponents(dependent, year).totalNetIncome;
}

/**
 * Counts 扶養親族等 (同一生計配偶者と扶養親族): dependents — spouse included, children under
 * 16 included — whose 合計所得金額 is within the year's eligibility threshold.
 *
 * This count serves as:
 * - 扶養親族等の数 for the National Pension contribution full exemption (国民年金法施行令 第6条の7)
 * - 控除対象配偶者・扶養親族（16歳未満含む）for residence tax non-taxable limits (地方税法施行令 第47条の3第1号)
 *
 * @see https://laws.e-gov.go.jp/law/334CO0000000184#Mp-At_6_7
 * @see https://laws.e-gov.go.jp/law/325CO0000000245#Mp-Ch_3-Se_1-At_47_3
 */
export function countDependentsWithinEligibilityIncome(
  dependents: readonly Dependent[],
  year: number,
): number {
  const eligibilityMax = getDependentEligibilityMax(year);
  let count = 0;
  for (const dependent of dependents) {
    if (
      isClaimedTaxDependent(dependent) &&
      calculateDependentTotalNetIncome(dependent, year) <= eligibilityMax
    ) {
      count++;
    }
  }
  return count;
}

/**
 * Whether the taxpayer has a dependent that qualifies them for the
 * 所得金額調整控除（子ども・特別障害者等を有する者等）— the two of the three statutory conditions
 * that are about dependents:
 *
 *  - ロ 年齢23歳未満の扶養親族: a non-spouse dependent (扶養親族) under 23 whose 合計所得金額 is
 *    within the 扶養親族 threshold. Unlike 扶養控除, this includes children under 16.
 *  - ハ 特別障害者である同一生計配偶者または扶養親族: a spouse or non-spouse dependent with special
 *    disability whose 合計所得金額 is within the threshold (any age).
 *
 * The third condition — イ, the taxpayer being a 特別障害者 themselves — is about the taxpayer, not
 * a dependent, and is applied alongside this predicate in `taxCalculations.ts`.
 *
 * Note: a spouse is never a 扶養親族, so condition ロ cannot apply to a spouse; a spouse qualifies
 * only via ハ (a 特別障害者 同一生計配偶者).
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm
 */
export function hasIncomeAdjustmentDeductionDependent(
  dependents: Dependent[],
  year: number,
): boolean {
  const eligibilityMax = getDependentEligibilityMax(year);
  return dependents.some(dependent => {
    if (!isClaimedTaxDependent(dependent)) {
      return false;
    }
    const isSpecialDisability = dependent.disability === 'special'; // ハ
    const qualifiesByCategory =
      dependent.relationship === 'spouse'
        ? isSpecialDisability
        : dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.dependentUnder23) ||
          isSpecialDisability;
    if (!qualifiesByCategory) {
      return false;
    }
    // 扶養親族 / 同一生計配偶者 status requires 合計所得金額 within the threshold.
    return calculateDependentTotalNetIncome(dependent, year) <= eligibilityMax;
  });
}

/**
 * Whether the taxpayer has a 年齢23歳未満の扶養親族: a non-spouse dependent under 23 whose
 * 合計所得金額 is within the 扶養親族 threshold (includes children under 16). This is condition ロ
 * of {@link hasIncomeAdjustmentDeductionDependent} on its own — it is the sole eligibility test
 * for the child-rearing 生命保険料控除 expansion (令和8・9年分).
 */
export function hasDependentRelativeUnder23(dependents: Dependent[], year: number): boolean {
  const eligibilityMax = getDependentEligibilityMax(year);
  return dependents.some(dependent => {
    if (!isClaimedTaxDependent(dependent) || dependent.relationship === 'spouse') {
      return false; // a spouse is never a 扶養親族
    }
    if (!dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.dependentUnder23)) {
      return false;
    }
    return calculateDependentTotalNetIncome(dependent, year) <= eligibilityMax;
  });
}

/**
 * Resolves the statutory 障害者控除 amounts and Art. 314-6 difference for a disability level.
 */
function getDisabilityDeductionAmounts(
  disability: DisabilityLevel,
  isSameHousehold: boolean,
): PersonalDeductionAmounts {
  switch (disability) {
    case 'regular':
      return DISABILITY_DEDUCTION_AMOUNTS.regular;
    case 'special':
      return isSameHousehold
        ? DISABILITY_DEDUCTION_AMOUNTS.specialCohabiting
        : DISABILITY_DEDUCTION_AMOUNTS.special;
    case 'none':
    default:
      return ZERO_PERSONAL_DEDUCTION_AMOUNTS;
  }
}

/**
 * Get disability deduction amount for a given disability level.
 * @param disability - The disability level
 * @param isSameHousehold - Whether the dependent is in the same municipal household as the taxpayer
 */
export function getDisabilityDeduction(
  disability: DisabilityLevel,
  isSameHousehold: boolean,
): DeductionAmount {
  const { national, residence } = getDisabilityDeductionAmounts(disability, isSameHousehold);
  return { national, residence };
}

/**
 * Looks up Spouse Deduction (配偶者控除) amounts and Art. 314-6 statutory difference
 * for a spouse already confirmed within `eligibilityMax`.
 *
 * Uses {@link SPOUSE_AGE_BANDS.elderlySpouse} for national tax and
 * {@link SPOUSE_AGE_BANDS.residenceTaxElderlySpouse} for residence tax & 調整控除 difference.
 */
function getSpouseDeductionAmounts(
  spouseAgeRange: SpouseAgeRange,
  taxpayerNetIncome: number,
): PersonalDeductionAmounts {
  const tier = SPOUSE_DEDUCTION_TAXPAYER_INCOME_TIERS.find(
    t => taxpayerNetIncome <= t.maxTaxpayerNetIncome,
  );
  if (!tier) {
    return ZERO_PERSONAL_DEDUCTION_AMOUNTS;
  }

  const isNationalElderly = dependentAgeCoversBand(spouseAgeRange, SPOUSE_AGE_BANDS.elderlySpouse);
  const isResidenceElderly = dependentAgeCoversBand(
    spouseAgeRange,
    SPOUSE_AGE_BANDS.residenceTaxElderlySpouse,
  );

  const nationalEntry = isNationalElderly ? tier.elderly : tier.regular;
  const residenceEntry = isResidenceElderly ? tier.elderly : tier.regular;

  return {
    national: nationalEntry.national,
    residence: residenceEntry.residence,
    statutoryDifference: residenceEntry.statutoryDifference,
  };
}

/**
 * Get Spouse Special Deduction amount based on spouse's total net income and taxpayer's total net income.
 * Spouse Special Deduction applies when a spouse makes too much for the regular Spouse Deduction but below a threshold.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 */
function getSpouseSpecialDeduction(
  spouseNetIncome: number,
  taxpayerNetIncome: number,
  eligibilityMax: number,
): PersonalDeductionAmounts {
  if (
    taxpayerNetIncome > SPOUSE_DEDUCTION_TAXPAYER_MAX_INCOME ||
    spouseNetIncome <= eligibilityMax ||
    spouseNetIncome > SPOUSE_SPECIAL_DEDUCTION_MAX_INCOME
  ) {
    return ZERO_PERSONAL_DEDUCTION_AMOUNTS;
  }

  const pickAmount = (
    table:
      | typeof SPOUSE_SPECIAL_DEDUCTION_TABLE.NATIONAL
      | typeof SPOUSE_SPECIAL_DEDUCTION_TABLE.RESIDENCE,
  ): number => {
    const bracket = table.find(b => spouseNetIncome <= b.maxIncome);
    if (!bracket) {
      return 0;
    }
    if (taxpayerNetIncome <= 9_000_000) {
      return bracket.amounts.under900;
    }
    if (taxpayerNetIncome <= 9_500_000) {
      return bracket.amounts.bracket900_950;
    }
    return bracket.amounts.bracket950_1000;
  };

  return {
    national: pickAmount(SPOUSE_SPECIAL_DEDUCTION_TABLE.NATIONAL),
    residence: pickAmount(SPOUSE_SPECIAL_DEDUCTION_TABLE.RESIDENCE),
    // Local Tax Act Art. 314-6(7) ranges (< ¥550,000) are mutually exclusive with qualifying incomes.
    statutoryDifference: 0,
  };
}

/**
 * Get Specific Relative Special Deduction (特定親族特別控除) amount for a 19–22 dependent
 * with income above `eligibilityMax` and at or below {@link SPECIFIC_RELATIVE_DEDUCTION_MAX_INCOME}.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 */
function getSpecificRelativeDeduction(
  totalNetIncome: number,
  eligibilityMax: number,
): PersonalDeductionAmounts {
  if (totalNetIncome <= eligibilityMax || totalNetIncome > SPECIFIC_RELATIVE_DEDUCTION_MAX_INCOME) {
    return ZERO_PERSONAL_DEDUCTION_AMOUNTS;
  }

  const tier = SPECIFIC_RELATIVE_DEDUCTION_TIERS.find(t => totalNetIncome <= t.maxIncome);
  if (!tier) {
    return ZERO_PERSONAL_DEDUCTION_AMOUNTS;
  }

  return {
    national: tier.national,
    residence: tier.residence,
    // Local Tax Act Art. 314-6 defines no statutory difference for 特定親族特別控除.
    statutoryDifference: 0,
  };
}

/**
 * The main (non-disability) deduction determined for a single dependent: which per-deduction
 * totals field it accumulates into, the breakdown type, and the amounts + Art. 314-6 difference.
 */
interface MainDeduction {
  /**
   * The totals field this deduction accumulates into. Derived from the results shape, minus
   * `total` (the sum of the other fields, stored after every dependent is processed) and
   * `disabilityDeduction` (accumulated separately — 障害者控除 is not a main deduction).
   */
  field: Exclude<keyof DependentDeductionResults['nationalTax'], 'total' | 'disabilityDeduction'>;
  type: DeductionType;
  amounts: PersonalDeductionAmounts;
}

/**
 * Determine which main deduction applies to a claimed dependent, if any, using the already
 * computed `totalNetIncome` and `eligibilityMax`. A dependent qualifies for at most one: a spouse
 * for 配偶者控除 or 配偶者特別控除, any other relative for 特定親族特別控除 or 扶養控除.
 * Returns null when none applies (e.g. income above every ceiling, or a child under 16).
 */
function determineMainDeduction(
  dependent: Dependent,
  totalNetIncome: number,
  isWithinEligibility: boolean,
  eligibilityMax: number,
  taxpayerNetIncome: number,
): MainDeduction | null {
  if (dependent.relationship === 'spouse') {
    if (isWithinEligibility) {
      return {
        field: 'spouseDeduction',
        type: DEDUCTION_TYPES.SPOUSE,
        amounts: getSpouseDeductionAmounts(dependent.ageRange, taxpayerNetIncome),
      };
    }
    if (totalNetIncome <= SPOUSE_SPECIAL_DEDUCTION_MAX_INCOME) {
      return {
        field: 'spouseSpecialDeduction',
        type: DEDUCTION_TYPES.SPOUSE_SPECIAL,
        amounts: getSpouseSpecialDeduction(totalNetIncome, taxpayerNetIncome, eligibilityMax),
      };
    }
    return null;
  }

  if (
    !isWithinEligibility &&
    totalNetIncome <= SPECIFIC_RELATIVE_DEDUCTION_MAX_INCOME &&
    dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.specificRelative)
  ) {
    return {
      field: 'specificRelativeDeduction',
      type: DEDUCTION_TYPES.SPECIFIC_RELATIVE_SPECIAL,
      amounts: getSpecificRelativeDeduction(totalNetIncome, eligibilityMax),
    };
  }

  // Dependents under 16 are not eligible for 扶養控除 (Child Allowance replaces it).
  if (
    !isWithinEligibility ||
    !dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.dependentDeduction)
  ) {
    return null;
  }

  if (dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.specialDependent)) {
    return {
      field: 'dependentDeduction',
      type: DEDUCTION_TYPES.SPECIAL_DEPENDENT,
      amounts: DEPENDENT_DEDUCTION_AMOUNTS.special,
    };
  }

  if (dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.elderlyDependent)) {
    // Higher 同居老親等 deduction only for a cohabiting elderly 直系尊属 (parent/grandparent).
    if (dependent.isSameHousehold && dependent.relationship === 'parent') {
      return {
        field: 'dependentDeduction',
        type: DEDUCTION_TYPES.ELDERLY_COHABITING_DEPENDENT,
        amounts: DEPENDENT_DEDUCTION_AMOUNTS.elderlyCohabiting,
      };
    }
    return {
      field: 'dependentDeduction',
      type: DEDUCTION_TYPES.ELDERLY_DEPENDENT,
      amounts: DEPENDENT_DEDUCTION_AMOUNTS.elderly,
    };
  }

  return {
    field: 'dependentDeduction',
    type: DEDUCTION_TYPES.GENERAL_DEPENDENT,
    amounts: DEPENDENT_DEDUCTION_AMOUNTS.general,
  };
}

const sumDeductions = (deductions: DependentDeductionResults['nationalTax']): number =>
  deductions.dependentDeduction +
  deductions.spouseDeduction +
  deductions.spouseSpecialDeduction +
  deductions.specificRelativeDeduction +
  deductions.disabilityDeduction;

/**
 * Calculate all dependent-related deductions, qualified dependent headcount (扶養親族等の数),
 * and Local Tax Act Art. 314-6 statutory personal deduction differences in a single pass.
 *
 * @param dependents - user input array of dependents
 * @param year - income year (calendar year)
 * @param taxpayerNetIncome - Taxpayer's total net income (合計所得金額)
 * @returns Detailed breakdown of all deductions
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 */
export function calculateDependentDeductions(
  dependents: readonly Dependent[],
  year: number,
  taxpayerNetIncome: number,
): DependentDeductionResults {
  const results: DependentDeductionResults = {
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
    qualifiedDependentsCount: 0,
    statutoryDifference: 0,
    breakdown: [],
  };

  const eligibilityMax = getDependentEligibilityMax(year);

  for (const dependent of dependents) {
    if (!isClaimedTaxDependent(dependent)) {
      continue;
    }

    const totalNetIncome = calculateDependentTotalNetIncome(dependent, year);
    const isWithinEligibility = totalNetIncome <= eligibilityMax;
    if (isWithinEligibility) {
      results.qualifiedDependentsCount += 1;
    }

    // 1. Handle Disability Deduction (separate entry; applies when 同一生計配偶者 or 扶養親族)
    const isDisabilityDeductionEligible = dependent.disability !== 'none' && isWithinEligibility;
    if (isDisabilityDeductionEligible) {
      const disabilityAmounts = getDisabilityDeductionAmounts(
        dependent.disability,
        dependent.isSameHousehold,
      );

      results.nationalTax.disabilityDeduction += disabilityAmounts.national;
      results.residenceTax.disabilityDeduction += disabilityAmounts.residence;
      results.statutoryDifference += disabilityAmounts.statutoryDifference;

      let disabilityType: DeductionType = DEDUCTION_TYPES.DISABILITY;
      if (dependent.disability === 'special') {
        disabilityType = dependent.isSameHousehold
          ? DEDUCTION_TYPES.SPECIAL_DISABILITY_COHABITING
          : DEDUCTION_TYPES.SPECIAL_DISABILITY;
      }

      results.breakdown.push({
        dependent,
        nationalTaxAmount: disabilityAmounts.national,
        residenceTaxAmount: disabilityAmounts.residence,
        deductionType: disabilityType,
      });
    }

    // 2. Handle Main Deduction (Spouse, Dependent, etc.)
    const mainDeduction = determineMainDeduction(
      dependent,
      totalNetIncome,
      isWithinEligibility,
      eligibilityMax,
      taxpayerNetIncome,
    );
    if (mainDeduction) {
      results.nationalTax[mainDeduction.field] += mainDeduction.amounts.national;
      results.residenceTax[mainDeduction.field] += mainDeduction.amounts.residence;
      results.statutoryDifference += mainDeduction.amounts.statutoryDifference;

      results.breakdown.push({
        dependent,
        nationalTaxAmount: mainDeduction.amounts.national,
        residenceTaxAmount: mainDeduction.amounts.residence,
        deductionType: mainDeduction.type,
      });
    }

    // Not eligible for any deduction. Only add a "Not Eligible" entry if there was no
    // disability deduction either.
    if (!mainDeduction && !isDisabilityDeductionEligible) {
      results.breakdown.push({
        dependent,
        nationalTaxAmount: 0,
        residenceTaxAmount: 0,
        deductionType: DEDUCTION_TYPES.NOT_ELIGIBLE,
      });
    }
  }

  results.nationalTax.total = sumDeductions(results.nationalTax);
  results.residenceTax.total = sumDeductions(results.residenceTax);
  return results;
}
