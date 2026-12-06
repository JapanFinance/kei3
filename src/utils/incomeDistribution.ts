// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { IncomeRange } from '../data/income';
import type { Dependent, DependentIncome } from '../types/dependents';

export type IncomeComparisonBasis = 'individual' | 'household';

/**
 * Annual income of a household member on the 国民生活基礎調査 basis — matching
 * TakeHomeResults.annualIncome: gross employment income, gross public pension income,
 * and other income after necessary expenses.
 *
 * Note: `otherNetIncome` is entered on the tax-return 合計所得金額 basis (net of any
 * blue-filer special deduction, and excluding withholding-settled investment income not entered
 * under other income), which is the closest available measure from the household member inputs.
 */
export const dependentAnnualIncome = (income: DependentIncome): number =>
  income.grossEmploymentIncome + income.grossPublicPensionIncome + income.otherNetIncome;

/**
 * Combined annual income of other members in the same household (`isSameHousehold === true`),
 * following the 国民生活基礎調査 definition of a household (住居及び生計を共にする者).
 * Excludes members living apart (such as 単身赴任 or students living away) and includes
 * cohabiting earners regardless of whether they are claimed as tax dependents
 * (`isClaimedAsDependent`).
 */
export const otherHouseholdMembersIncome = (dependents: readonly Dependent[]): number =>
  dependents.reduce(
    (sum, dep) => (dep.isSameHousehold ? sum + dependentAnnualIncome(dep.income) : sum),
    0,
  );

export interface IncomePercentileEstimate {
  /** Share of households below `income`, in percent. */
  percentile: number;
  /**
   * True when `income` falls in the open-ended top 所得金額階級 (2000万円以上). The survey publishes
   * no detail inside that bracket, so `percentile` is only a lower bound there and callers should
   * present it as one rather than as a point estimate.
   */
  isTopBracket: boolean;
  /** Published share of households in the open-ended top bracket, in percent. */
  topBracketPercent: number;
  /** Lower bound (inclusive, yen) of the open-ended top bracket (e.g. ¥20,000,000). */
  topBracketFloor: number;
}

/**
 * Estimates where an income sits in a 所得金額階級別世帯数の相対度数分布, interpolating linearly
 * within the bracket that contains it.
 *
 * Interpolation runs slightly high against the published 中央値 (by roughly 2万-5万), because the
 * survey computes its median from ungrouped responses while this spreads each bracket evenly.
 */
export const estimateIncomePercentile = (
  income: number,
  ranges: readonly IncomeRange[],
): IncomePercentileEstimate => {
  const topBracket = ranges[ranges.length - 1]!;
  const topBracketPercent = topBracket.percent;
  const topBracketFloor = topBracket.min_inclusive;

  if (income <= 0) {
    return { percentile: 0, isTopBracket: false, topBracketPercent, topBracketFloor };
  }

  let cumulativePercent = 0;

  for (const range of ranges) {
    if (income >= range.max_exclusive) {
      cumulativePercent += range.percent;
      continue;
    }
    if (income < range.min_inclusive) {
      return {
        percentile: cumulativePercent,
        isTopBracket: false,
        topBracketPercent,
        topBracketFloor,
      };
    }

    const rangeSpan = range.max_exclusive - range.min_inclusive;
    // The open-ended top bracket has no width to interpolate across, so the cumulative total up to
    // its floor is the most the data supports: every income above the floor shares that bound.
    if (!Number.isFinite(rangeSpan)) {
      return {
        percentile: cumulativePercent,
        isTopBracket: true,
        topBracketPercent,
        topBracketFloor,
      };
    }

    const percentWithinRange = ((income - range.min_inclusive) / rangeSpan) * range.percent;
    return {
      percentile: cumulativePercent + percentWithinRange,
      isTopBracket: false,
      topBracketPercent,
      topBracketFloor,
    };
  }

  // ranges ends with an open-ended bracket, so the loop always returns before falling through.
  throw new Error(`Income ${income} is not within the distribution's range`);
};

/**
 * Inverse of {@link estimateIncomePercentile}: the income whose estimated percentile is
 * `percentile`.
 *
 * Walks the same un-normalized cumulative sum as the forward function, so a boundary derived here
 * agrees exactly with the percentile estimate. Measured against the published 全世帯 五分位値
 * (the one type where the survey prints the true boundaries), this lands within +1万-5万,
 * biased slightly high like the forward interpolation.
 *
 * The result is capped at the open-ended top bracket's floor (¥20M in the survey data): the
 * bracket has no width to interpolate across, so any percentile landing inside it — or beyond the
 * distribution's rounded total — returns the floor, a lower bound rather than a point estimate.
 * Quintile boundaries stay well below the cap for every household type, but a caller asking for
 * an extreme percentile (~99th and up) gets the floor, not a meaningful income.
 */
export const estimateIncomeAtPercentile = (
  percentile: number,
  ranges: readonly IncomeRange[],
): number => {
  if (percentile <= 0) return 0;

  let cumulativePercent = 0;

  for (const range of ranges) {
    if (range.percent > 0 && cumulativePercent + range.percent >= percentile) {
      if (!Number.isFinite(range.max_exclusive)) return range.min_inclusive;
      const rangeSpan = range.max_exclusive - range.min_inclusive;
      return range.min_inclusive + ((percentile - cumulativePercent) / range.percent) * rangeSpan;
    }
    cumulativePercent += range.percent;
  }

  // percentile exceeds the distribution's total (the rounded percentages sum to ~100, not 100
  // exactly), so the answer is the open-ended top bracket's floor.
  return ranges[ranges.length - 1]!.min_inclusive;
};
