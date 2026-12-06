// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Annual special deduction for temporary income (一時所得の特別控除額: ¥500,000),
 * shared across all temporary income received in the calendar year.
 * Source: Income Tax Act Art. 34(3) (所得税法第34条第3項).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm
 */
export const TEMPORARY_INCOME_SPECIAL_DEDUCTION = 500_000;

/**
 * Divisor for including net temporary income in aggregate taxable income (総所得金額: 1/2).
 * Source: Income Tax Act Art. 22(2)(ii) (所得税法第22条第2項第2号);
 * Local Tax Act Arts. 32(2) & 313(2) (地方税法第32条第2項・第313条第2項).
 */
export const TEMPORARY_INCOME_INCLUSION_DIVISOR = 2;

export interface TemporaryIncomeSummary {
  /** Annual special deduction applied (`min(max(0, netBeforeDeduction), ¥500,000)`). */
  specialDeduction: number;
  /** Net temporary income after the special deduction (`一時所得の金額`, ≥ 0). */
  netIncome: number;
  /** Ordinary operating loss absorbed against netIncome before halving (所令198条), ≥ 0. */
  lossOffsetBeforeHalving: number;
  /** Final taxable amount included in 総所得金額 after pre-halving ordinary loss offset (所令198条). */
  taxableAmount: number;
}

/**
 * Summarizes pooled temporary income receipts minus direct expenses into special deduction,
 * net temporary income, clamped pre-halving ordinary loss offset, and final taxable amount.
 */
export const summarizeTemporaryIncome = (
  netBeforeDeduction: number,
  lossOffsetBeforeHalving: number = 0,
): TemporaryIncomeSummary => {
  const positiveNet = Math.max(0, netBeforeDeduction);
  const specialDeduction = Math.min(positiveNet, TEMPORARY_INCOME_SPECIAL_DEDUCTION);
  const netIncome = Math.max(0, positiveNet - TEMPORARY_INCOME_SPECIAL_DEDUCTION);
  const appliedLossOffset = Math.min(netIncome, Math.max(0, lossOffsetBeforeHalving));
  const taxableAmount = Math.floor(
    (netIncome - appliedLossOffset) / TEMPORARY_INCOME_INCLUSION_DIVISOR,
  );
  return {
    specialDeduction,
    netIncome,
    lossOffsetBeforeHalving: appliedLossOffset,
    taxableAmount,
  };
};
