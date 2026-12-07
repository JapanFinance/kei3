// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getEmploymentInsuranceRate } from '../data/employmentInsurance';
import type { Rate } from '../data/rate';
import type { BonusIncomeStream } from '../types/tax';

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
export const calculateEmploymentInsuranceBreakdown = (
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
