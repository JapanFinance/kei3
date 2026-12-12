// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { StandardMonthlyRemunerationBracket } from '../data/employeesHealthInsurance/smrBrackets';
import { getNationalPensionAnnualTotal } from '../data/nationalPensionContribution';
import { perMilleTo } from '../data/rate';
import { isDependentSubjectToNationalPension, type Dependent } from '../types/dependents';
import type { BonusIncomeStream } from '../types/incomeStreams';
import type { FamilyNationalPensionItem } from '../types/tax';

export type { StandardMonthlyRemunerationBracket };

/** The employees' pension rate as the statute writes it, whole: perMille(183) is 1000分の183. */
const perMille = perMilleTo(0);

/**
 * Employees' pension insurance rate (厚生年金保険料率)
 * Source: https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/index.html
 */
export const EMPLOYEES_PENSION_RATE = perMille(183);

/**
 * Grades 1–31 of the Employees' Pension Insurance SMR table (shared across all periods).
 */
const EMPLOYEES_PENSION_BASE_BRACKETS: StandardMonthlyRemunerationBracket[] = [
  { grade: 1, smrAmount: 88000, minIncomeInclusive: 0, maxIncomeExclusive: 93000 },
  { grade: 2, smrAmount: 98000, minIncomeInclusive: 93000, maxIncomeExclusive: 101000 },
  { grade: 3, smrAmount: 104000, minIncomeInclusive: 101000, maxIncomeExclusive: 107000 },
  { grade: 4, smrAmount: 110000, minIncomeInclusive: 107000, maxIncomeExclusive: 114000 },
  { grade: 5, smrAmount: 118000, minIncomeInclusive: 114000, maxIncomeExclusive: 122000 },
  { grade: 6, smrAmount: 126000, minIncomeInclusive: 122000, maxIncomeExclusive: 130000 },
  { grade: 7, smrAmount: 134000, minIncomeInclusive: 130000, maxIncomeExclusive: 138000 },
  { grade: 8, smrAmount: 142000, minIncomeInclusive: 138000, maxIncomeExclusive: 146000 },
  { grade: 9, smrAmount: 150000, minIncomeInclusive: 146000, maxIncomeExclusive: 155000 },
  { grade: 10, smrAmount: 160000, minIncomeInclusive: 155000, maxIncomeExclusive: 165000 },
  { grade: 11, smrAmount: 170000, minIncomeInclusive: 165000, maxIncomeExclusive: 175000 },
  { grade: 12, smrAmount: 180000, minIncomeInclusive: 175000, maxIncomeExclusive: 185000 },
  { grade: 13, smrAmount: 190000, minIncomeInclusive: 185000, maxIncomeExclusive: 195000 },
  { grade: 14, smrAmount: 200000, minIncomeInclusive: 195000, maxIncomeExclusive: 210000 },
  { grade: 15, smrAmount: 220000, minIncomeInclusive: 210000, maxIncomeExclusive: 230000 },
  { grade: 16, smrAmount: 240000, minIncomeInclusive: 230000, maxIncomeExclusive: 250000 },
  { grade: 17, smrAmount: 260000, minIncomeInclusive: 250000, maxIncomeExclusive: 270000 },
  { grade: 18, smrAmount: 280000, minIncomeInclusive: 270000, maxIncomeExclusive: 290000 },
  { grade: 19, smrAmount: 300000, minIncomeInclusive: 290000, maxIncomeExclusive: 310000 },
  { grade: 20, smrAmount: 320000, minIncomeInclusive: 310000, maxIncomeExclusive: 330000 },
  { grade: 21, smrAmount: 340000, minIncomeInclusive: 330000, maxIncomeExclusive: 350000 },
  { grade: 22, smrAmount: 360000, minIncomeInclusive: 350000, maxIncomeExclusive: 370000 },
  { grade: 23, smrAmount: 380000, minIncomeInclusive: 370000, maxIncomeExclusive: 395000 },
  { grade: 24, smrAmount: 410000, minIncomeInclusive: 395000, maxIncomeExclusive: 425000 },
  { grade: 25, smrAmount: 440000, minIncomeInclusive: 425000, maxIncomeExclusive: 455000 },
  { grade: 26, smrAmount: 470000, minIncomeInclusive: 455000, maxIncomeExclusive: 485000 },
  { grade: 27, smrAmount: 500000, minIncomeInclusive: 485000, maxIncomeExclusive: 515000 },
  { grade: 28, smrAmount: 530000, minIncomeInclusive: 515000, maxIncomeExclusive: 545000 },
  { grade: 29, smrAmount: 560000, minIncomeInclusive: 545000, maxIncomeExclusive: 575000 },
  { grade: 30, smrAmount: 590000, minIncomeInclusive: 575000, maxIncomeExclusive: 605000 },
  { grade: 31, smrAmount: 620000, minIncomeInclusive: 605000, maxIncomeExclusive: 635000 },
];

/**
 * Employees' pension insurance SMR brackets (September 2020 – August 2027 billing, Grades 1–32).
 * Source: https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/index.html
 */
export const EMPLOYEES_PENSION_BRACKETS: StandardMonthlyRemunerationBracket[] = [
  ...EMPLOYEES_PENSION_BASE_BRACKETS,
  { grade: 32, smrAmount: 650000, minIncomeInclusive: 635000, maxIncomeExclusive: Infinity },
];

export interface EmployeesPensionBracketPeriod {
  /**
   * The paycheck month from which this bracket table first applies (inclusive, 0-indexed: 9=Oct).
   * Under next-month collection (翌月徴収), September billing (9月分) is deducted from the
   * October paycheck (month 9).
   */
  effectiveFrom: { year: number; month: number };
  brackets: ReadonlyArray<StandardMonthlyRemunerationBracket>;
}

/**
 * Phased SMR ceiling increases enacted under the 2025 Pension Reform Act (令和7年年金制度改正法,
 * 厚生年金保険法第20条), sorted newest-first:
 * - Sep 2027 billing (Oct 2027 paycheck): Grade 33 (¥680,000, monthly pay ≥ ¥665,000)
 * - Sep 2028 billing (Oct 2028 paycheck): Grade 34 (¥710,000, monthly pay ≥ ¥695,000)
 * - Sep 2029 billing (Oct 2029 paycheck): Grade 35 (¥750,000, monthly pay ≥ ¥730,000)
 *
 * @see https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/index.html
 * @see https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000147284_00017.html
 */
export const EMPLOYEES_PENSION_BRACKET_PERIODS: ReadonlyArray<EmployeesPensionBracketPeriod> = [
  {
    effectiveFrom: { year: 2029, month: 9 },
    brackets: [
      ...EMPLOYEES_PENSION_BASE_BRACKETS,
      { grade: 32, smrAmount: 650000, minIncomeInclusive: 635000, maxIncomeExclusive: 665000 },
      { grade: 33, smrAmount: 680000, minIncomeInclusive: 665000, maxIncomeExclusive: 695000 },
      { grade: 34, smrAmount: 710000, minIncomeInclusive: 695000, maxIncomeExclusive: 730000 },
      { grade: 35, smrAmount: 750000, minIncomeInclusive: 730000, maxIncomeExclusive: Infinity },
    ],
  },
  {
    effectiveFrom: { year: 2028, month: 9 },
    brackets: [
      ...EMPLOYEES_PENSION_BASE_BRACKETS,
      { grade: 32, smrAmount: 650000, minIncomeInclusive: 635000, maxIncomeExclusive: 665000 },
      { grade: 33, smrAmount: 680000, minIncomeInclusive: 665000, maxIncomeExclusive: 695000 },
      { grade: 34, smrAmount: 710000, minIncomeInclusive: 695000, maxIncomeExclusive: Infinity },
    ],
  },
  {
    effectiveFrom: { year: 2027, month: 9 },
    brackets: [
      ...EMPLOYEES_PENSION_BASE_BRACKETS,
      { grade: 32, smrAmount: 650000, minIncomeInclusive: 635000, maxIncomeExclusive: 665000 },
      { grade: 33, smrAmount: 680000, minIncomeInclusive: 665000, maxIncomeExclusive: Infinity },
    ],
  },
  {
    effectiveFrom: { year: 2020, month: 9 },
    brackets: EMPLOYEES_PENSION_BRACKETS,
  },
];

if (import.meta.env.DEV) {
  for (let i = 1; i < EMPLOYEES_PENSION_BRACKET_PERIODS.length; i++) {
    const prev = EMPLOYEES_PENSION_BRACKET_PERIODS[i - 1]!.effectiveFrom;
    const curr = EMPLOYEES_PENSION_BRACKET_PERIODS[i]!.effectiveFrom;
    if (prev.year < curr.year || (prev.year === curr.year && prev.month <= curr.month)) {
      throw new Error(
        `EMPLOYEES_PENSION_BRACKET_PERIODS must be sorted newest-first, ` +
          `but entry ${i - 1} (${prev.year}-${prev.month}) is not after entry ${i} (${curr.year}-${curr.month})`,
      );
    }
  }
}

/**
 * Returns the Employees' Pension SMR brackets applicable for a given paycheck year and month (0-indexed).
 */
export function getEmployeesPensionBracketsForMonth(
  year: number,
  month: number,
): ReadonlyArray<StandardMonthlyRemunerationBracket> {
  for (const period of EMPLOYEES_PENSION_BRACKET_PERIODS) {
    const { effectiveFrom } = period;
    if (
      year > effectiveFrom.year ||
      (year === effectiveFrom.year && month >= effectiveFrom.month)
    ) {
      return period.brackets;
    }
  }
  return EMPLOYEES_PENSION_BRACKET_PERIODS[EMPLOYEES_PENSION_BRACKET_PERIODS.length - 1]!.brackets;
}

/**
 * National Pension contribution full exemption (国民年金保険料の全額免除) income test:
 * 前年所得 ≤ (扶養親族等の数 + 1) × 350,000円 + 320,000円.
 *
 * Statutory reference:
 * - Order for Enforcement of the National Pension Act, Article 6-7 (国民年金法施行令 第6条の7)
 *   https://laws.e-gov.go.jp/law/334CO0000000184#Mp-At_6_7
 * - Overview: https://www.nenkin.go.jp/service/kokunen/menjo/20150428.html
 *
 * Note on stability:
 * These parameters have been in effect since April 1, 2021 (令和3年4月1日, Cabinet Order No. 369 of
 * 2020), which raised the base from 220,000円 to 320,000円 to neutralize the 2020 tax reform's
 * 100,000円 shift from employment income deduction to basic deduction. The 350,000円 per-person
 * factor has been unchanged since 2001. They do not index annually with inflation or wages.
 */
export const NATIONAL_PENSION_FULL_EXEMPTION_PER_PERSON = 350_000;
export const NATIONAL_PENSION_FULL_EXEMPTION_BASE = 320_000;

/** The 全額免除 income threshold for a taxpayer with the given 扶養親族等の数. */
export function calculateNationalPensionFullExemptionThreshold(dependentCount: number): number {
  return (
    (dependentCount + 1) * NATIONAL_PENSION_FULL_EXEMPTION_PER_PERSON +
    NATIONAL_PENSION_FULL_EXEMPTION_BASE
  );
}

/**
 * Utility function to find the Pension SMR bracket for a given monthly income, paycheck year, and month (0-indexed).
 */
export function findPensionBracketForMonth(
  monthlyIncome: number,
  year: number,
  month: number,
): StandardMonthlyRemunerationBracket {
  if (monthlyIncome < 0) {
    throw new Error('Monthly income must be non-negative');
  }
  return getEmployeesPensionBracketsForMonth(year, month).find(
    bracket =>
      monthlyIncome >= bracket.minIncomeInclusive && monthlyIncome < bracket.maxIncomeExclusive,
  )!; // Invariant: there is always a matching bracket for non-negative income
}

/**
 * Utility function to find the Pension SMR bracket for a given monthly income (baseline Grades 1–32).
 */
export function findPensionBracket(monthlyIncome: number): StandardMonthlyRemunerationBracket {
  return findPensionBracketForMonth(monthlyIncome, 2026, 0);
}

/**
 * The employees' pension premium on a standard monthly remuneration or standard bonus amount:
 * the half amount (折半額) that the employee pays, or the full amount (全額).
 */
export const calculateEmployeesPensionPremium = (
  standardAmount: number,
  isHalfAmount: boolean = true,
): number => EMPLOYEES_PENSION_RATE.premiumOn(standardAmount, isHalfAmount ? 2 : 1);

/**
 * Breakdown of Pension premium components
 */
export interface PensionBreakdown {
  total: number;
  bonusPortion: number;
}

/**
 * Calculates the annual insurance premium breakdown based on monthly income
 */
export function calculatePensionBreakdown(
  isEmployeesPension: boolean = true,
  monthlyIncome: number = 0,
  isHalfAmount: boolean = true,
  bonuses: BonusIncomeStream[] = [],
  year: number,
): PensionBreakdown {
  if (!isEmployeesPension) {
    return { total: getNationalPensionAnnualTotal(year), bonusPortion: 0 };
  }
  if (monthlyIncome < 0) {
    throw new Error('Monthly income must be a positive number');
  }

  let totalPremium = 0;
  for (let month = 0; month < 12; month++) {
    const bracket = findPensionBracketForMonth(monthlyIncome, year, month);
    totalPremium += calculateEmployeesPensionPremium(bracket.smrAmount, isHalfAmount);
  }
  let bonusPortion = 0;

  if (bonuses.some(b => b.amount > 0)) {
    const bonusBreakdown = calculatePensionBonusBreakdown(bonuses, isHalfAmount);
    bonusPortion = bonusBreakdown.reduce((sum, item) => sum + item.premium, 0);
    totalPremium += bonusPortion;
  }

  return { total: totalPremium, bonusPortion };
}

/**
 * Breakdown of a single month's bonus pension premium calculation
 */
export interface PensionBonusBreakdownItem {
  month: number;
  totalBonusAmount: number;
  standardBonusAmount: number;
  premium: number;
}

/**
 * Calculates the detailed breakdown of pension premiums for bonuses
 * @param bonuses - List of bonus payments
 * @param isHalfAmount - Whether to return the half amount (折半額)
 */
export function calculatePensionBonusBreakdown(
  bonuses: BonusIncomeStream[],
  isHalfAmount: boolean = true,
): PensionBonusBreakdownItem[] {
  if (bonuses.length === 0) {
    return [];
  }

  const breakdown: PensionBonusBreakdownItem[] = [];

  // Group bonuses by month (0-11)
  const monthlyBonusTotals = new Map<number, number>();

  for (const bonus of bonuses) {
    const currentMonthTotal = monthlyBonusTotals.get(bonus.month) || 0;
    monthlyBonusTotals.set(bonus.month, currentMonthTotal + bonus.amount);
  }

  // Calculate premium for each month with bonuses
  for (const [month, totalAmount] of monthlyBonusTotals) {
    // 1. Round down to nearest 1,000 yen
    const roundedBonusAmount = Math.floor(totalAmount / 1000) * 1000;

    // 2. Cap at 1.5 million yen per month to get Standard Bonus Amount
    const standardBonusAmount = Math.min(roundedBonusAmount, 1_500_000);

    // 3. Calculate premium
    const premium = calculateEmployeesPensionPremium(standardBonusAmount, isHalfAmount);

    breakdown.push({
      month,
      totalBonusAmount: totalAmount,
      standardBonusAmount,
      premium,
    });
  }

  // Sort by month
  return breakdown.toSorted((a, b) => a.month - b.month);
}

/**
 * Calculates the annual insurance premium based on monthly income
 * @param isEmployeesPension - Whether the person is enrolled in employees pension (厚生年金)
 * @param monthlyIncome - Monthly income in JPY
 * @param isHalfAmount - Whether to return the half amount (折半額) instead of full amount (全額)
 * @param bonuses - List of bonus payments
 * @returns The calculated annual insurance premium amount
 * @see https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/20200825.html
 * @see https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html#cms01
 */
export function calculatePensionPremium(
  isEmployeesPension: boolean = true,
  monthlyIncome: number = 0,
  isHalfAmount: boolean = true,
  bonuses: BonusIncomeStream[] = [],
  year: number,
): number {
  return calculatePensionBreakdown(isEmployeesPension, monthlyIncome, isHalfAmount, bonuses, year)
    .total;
}

/**
 * Effective National Pension (国民年金) contribution paid by the taxpayer for one family member.
 * Returns 0 outside the statutory 20–59 age band, when unpaid, or for non-positive/non-finite custom entries.
 */
export function getEffectiveFamilyNationalPensionAmount(
  member: Pick<
    Dependent,
    'ageRange' | 'taxpayerPaysNationalPension' | 'nationalPensionCustomAmount'
  >,
  year: number,
): number {
  if (
    !member.taxpayerPaysNationalPension ||
    !isDependentSubjectToNationalPension(member.ageRange)
  ) {
    return 0;
  }
  if (member.nationalPensionCustomAmount === undefined) {
    return getNationalPensionAnnualTotal(year);
  }
  const custom = member.nationalPensionCustomAmount;
  return Number.isFinite(custom) ? Math.max(0, Math.round(custom)) : 0;
}

/**
 * Calculates National Pension (国民年金) contributions paid by the taxpayer on behalf of
 * family members sharing living expenses (生計を一にする配偶者その他の親族, 所得税法第74条第2項第1号).
 * Only dependents aged 20–59 with `taxpayerPaysNationalPension: true` contribute; stale flags outside
 * 20–59 are ignored.
 */
export function calculateFamilyNationalPension(
  dependents: readonly Dependent[],
  year: number,
): { total: number; breakdown: FamilyNationalPensionItem[] } {
  const breakdown: FamilyNationalPensionItem[] = [];
  let total = 0;

  for (const dep of dependents) {
    const amount = getEffectiveFamilyNationalPensionAmount(dep, year);
    if (amount > 0) {
      total += amount;
      breakdown.push({
        id: dep.id,
        relationship: dep.relationship,
        amount,
        isCustomAmount: dep.nationalPensionCustomAmount !== undefined,
      });
    }
  }

  return { total, breakdown };
}
