// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * National income tax brackets (所得税の速算表) — the progressive rate schedule used to compute the
 * base income tax from taxable income.
 *
 * Taxable income is floored to the nearest 1,000 yen before lookup, so each bound is the statutory
 * "速算表" value (…,999,000). The final bracket uses Infinity. `deduction` is the 速算控除額
 * subtracted after applying `rate` (net tax = taxableIncome × rate − deduction).
 *
 * Single source of truth shared by {@link import('../utils/taxCalculations').calculateNationalIncomeTaxBase},
 * the tooltip reference table, and its current-row highlight, so the three cannot drift apart.
 *
 * Source: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm
 */

import { percentTo, type Rate } from './rate';

export interface NationalIncomeTaxBracket {
  /** Upper bound of taxable income (inclusive) for this bracket, in yen (Infinity for the top). */
  maxTaxableIncomeInclusive: number;
  /** Marginal rate applied to taxable income (e.g. 20%). */
  rate: Rate;
  /** 速算控除額 subtracted after applying `rate`, in yen. */
  deduction: number;
}

const percent = percentTo(1);

/**
 * Reconstruction special income tax rate (復興特別所得税) at 2.1% of base income tax.
 * In effect from 2013-01-01 through 2026-12-31 (also the combined surtax rate from 2027).
 *
 * Source: 東日本大震災からの復興のための施策を実施するために必要な財源の確保に関する特別措置法第13条
 * https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm
 */
export const RECONSTRUCTION_SURTAX_RATE: Rate = percent(2.1);

/**
 * Reconstruction special income tax rate from 2027-01-01 through 2047-12-31 (1.1%).
 * Reduced from 2.1% and extended 10 years under the FY2026 Tax Reform (令和8年度税制改正).
 *
 * Source: https://www.mof.go.jp/tax_policy/tax_reform/outline/index.html
 */
export const RECONSTRUCTION_SURTAX_RATE_2027: Rate = percent(1.1);

/**
 * Defense special income tax rate (防衛特別所得税) introduced from 2027-01-01 (1.0%).
 * Enacted under the FY2026 Tax Reform (令和8年度税制改正); combined with the 1.1% reconstruction
 * surtax, the total surtax rate on 基準所得税額 remains 2.1%.
 *
 * Source: https://www.mof.go.jp/tax_policy/tax_reform/outline/index.html
 */
export const DEFENSE_SURTAX_RATE_2027: Rate = percent(1.0);

export interface IncomeTaxSurtaxRates {
  reconstructionSurtaxRate: Rate;
  defenseSurtaxRate?: Rate | undefined;
}

/**
 * Returns the income-tax surtax rates for the given calendar year:
 * - ≤ 2026: 2.1% Reconstruction Surtax (復興特別所得税)
 * - ≥ 2027: 1.1% Reconstruction Surtax + 1.0% Defense Special Income Tax (防衛特別所得税)
 */
export const getIncomeTaxSurtaxRates = (incomeYear: number): IncomeTaxSurtaxRates =>
  incomeYear >= 2027
    ? {
        reconstructionSurtaxRate: RECONSTRUCTION_SURTAX_RATE_2027,
        defenseSurtaxRate: DEFENSE_SURTAX_RATE_2027,
      }
    : { reconstructionSurtaxRate: RECONSTRUCTION_SURTAX_RATE };

/** Brackets in ascending order of `maxTaxableIncomeInclusive`; the final bound is Infinity. */
export const NATIONAL_INCOME_TAX_BRACKETS: ReadonlyArray<NationalIncomeTaxBracket> = [
  { maxTaxableIncomeInclusive: 1_949_000, rate: percent(5), deduction: 0 },
  { maxTaxableIncomeInclusive: 3_299_000, rate: percent(10), deduction: 97_500 },
  { maxTaxableIncomeInclusive: 6_949_000, rate: percent(20), deduction: 427_500 },
  { maxTaxableIncomeInclusive: 8_999_000, rate: percent(23), deduction: 636_000 },
  { maxTaxableIncomeInclusive: 17_999_000, rate: percent(33), deduction: 1_536_000 },
  { maxTaxableIncomeInclusive: 39_999_000, rate: percent(40), deduction: 2_796_000 },
  { maxTaxableIncomeInclusive: Infinity, rate: percent(45), deduction: 4_796_000 },
];
