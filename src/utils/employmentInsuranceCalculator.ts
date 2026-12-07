// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Employee-portion employment insurance (雇用保険, 労働者負担) premium calculations for general
 * businesses (一般の事業).
 *
 * Employment insurance premiums are assessed directly on wages paid (gross salary, commuting
 * allowance, and bonuses) with no Standard Monthly Remuneration (標準報酬月額) bracket or cap.
 * Rates are revised on the Japanese fiscal year (April–March), so a calendar year can span two
 * rate periods:
 * - Monthly wages are modelled as one twelfth of annual salary + commuting allowance, looked up
 *   per calendar month (0 = Jan … 11 = Dec), rounded each month, and summed across 12 months.
 * - Bonuses use the rate effective in the bonus payment month and are rounded per bonus payment.
 * - Payroll-deducted (源泉控除) fractions follow the standard social-insurance rounding rule:
 *   0.50 yen or less rounds down, more than 0.50 yen rounds up (50銭以下切り捨て・50銭超切り上げ),
 *   evaluated with exact rational arithmetic via {@link Rate.premiumOn}.
 *
 * Statutory & official source basis:
 * - Employee share & payroll withholding: 労働保険の保険料の徴収等に関する法律 第31条・第32条
 * - Official fiscal-year rate tables (general businesses, published in per-mille):
 *   https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html (MHLW; data in `src/data/employmentInsurance.ts`)
 */

import { getEmploymentInsuranceRate } from '../data/employmentInsurance';
import type { Rate } from '../data/rate';
import type { BonusIncomeStream } from '../types/incomeStreams';

/**
 * Breakdown of annual employee employment insurance premium components (in yen).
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
 * Calculates the employee's annual employment insurance premium breakdown across monthly wages
 * and bonuses for a given calendar year.
 *
 * Rates are looked up per month from the MHLW time series (fiscal-year boundary in April), with
 * payroll-deduction rounding (≤ 0.50 yen down, > 0.50 yen up) applied per month and per bonus.
 *
 * @see https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html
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
