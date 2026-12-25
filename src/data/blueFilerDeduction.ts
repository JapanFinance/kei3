// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Blue-filer special deduction (青色申告特別控除) tiers by income year.
 *
 * Through 2026 (令和8年分): ¥0, ¥100,000, ¥550,000, and ¥650,000.
 * From 2027 (令和9年分, enacted under the FY2026 Tax Reform / 令和8年度税制改正, 措法25条の2④一/④⑤/⑦):
 * - ¥750,000 (revised from ¥650,000): Double-entry bookkeeping + on-time e-Tax filing + compliant
 *   electronic books (優良な電子帳簿保存) or digital seamless preservation (デジタルシームレス保存).
 * - ¥650,000 (revised from ¥550,000): Double-entry bookkeeping + on-time e-Tax filing.
 * - ¥100,000: Simple bookkeeping or paper double-entry; excluded (¥0) for simple-bookkeeping
 *   filers whose business or business-scale real-estate gross revenue two years prior
 *   (前々年分の収入金額) exceeded ¥10,000,000.
 *
 * Official sources:
 * - NTA No.2072 青色申告特別控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2072.htm
 * - MOF FY2026 Tax Reform Explanation (令和8年度税制改正の解説): https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/explanation/PDF/p0210-0436.pdf
 */

const PRE_2027_TIERS = [0, 100_000, 550_000, 650_000] as const;
const TIERS_2027_ONWARD = [0, 100_000, 650_000, 750_000] as const;

/** Selectable 青色申告特別控除 amounts for the given income year. */
export const getBlueFilerDeductionTiers = (incomeYear: number): readonly number[] =>
  incomeYear >= 2027 ? TIERS_2027_ONWARD : PRE_2027_TIERS;

/**
 * Normalizes a blue-filer deduction election when switching income years so an unavailable tier
 * is never stranded in state:
 * - 550,000 → 650,000 in 2027+ (the ¥550,000 tier is raised to ¥650,000 with e-Tax required)
 * - 750,000 → 650,000 before 2027 (the ¥750,000 tier starts in 2027)
 */
export const normalizeBlueFilerDeduction = (deduction: number, incomeYear: number): number => {
  if (incomeYear >= 2027 && deduction === 550_000) {
    return 650_000;
  }
  if (incomeYear < 2027 && deduction === 750_000) {
    return 650_000;
  }
  return getBlueFilerDeductionTiers(incomeYear).includes(deduction) ? deduction : 0;
};
