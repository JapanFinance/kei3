// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { calculateNetEmploymentIncome } from '../data/netEmploymentIncome';
import { calculateNetPublicPensionIncome } from '../data/publicPensionDeduction';
import {
  TEMPORARY_INCOME_INCLUSION_DIVISOR,
  TEMPORARY_INCOME_SPECIAL_DEDUCTION,
} from '../data/temporaryIncome';
import type { AgeRange } from '../types/age';
import type { SeparateNetIncome } from '../types/tax';
import { NO_SEPARATE_NET_INCOME } from './investmentIncome';

/**
 * The ¥100,000 that caps both income terms of the
 * 所得金額調整控除（給与所得と年金所得の双方を有する者）and is then subtracted from their sum.
 */
const PENSION_INCOME_ADJUSTMENT_CAP = 100_000;

/**
 * Calculates the 所得金額調整控除（給与所得と年金所得の双方を有する者）(措法41の3の11第2項): when both
 * 給与所得 and 公的年金等に係る雑所得 are positive,
 *
 *   min(給与所得控除後の給与等の金額, ¥100,000) + min(公的年金等に係る雑所得, ¥100,000) − ¥100,000
 *
 * is deducted from 給与所得.
 *
 * The statute frames this as an adjustment made when computing 総所得金額, but what it reduces is
 * 給与所得の金額 itself. Since 所法2条1項30号 defines 合計所得金額 as the same 22条 総所得金額 plus
 * 退職所得金額 and 山林所得金額, the reduction carries into 合計所得金額 and so into the
 * 同一生計配偶者 and 扶養親族 income tests.
 *
 * @param netEmploymentIncome     給与所得 with the 給与所得控除 already taken, and with the other
 *                                variant — the 所得金額調整控除（子ども・特別障害者等を有する者等）,
 *                                措法41の3の11 — already subtracted where it applies, since the
 *                                statute deducts this one from the 給与所得 left after that. Strictly
 *                                its own capped term is the 給与所得控除後の給与等の金額, i.e. the
 *                                amount before that variant, but the variant only applies above
 *                                ¥8,500,000 of gross salary, where 給与所得 far exceeds the
 *                                ¥100,000 cap and the capped term is identical either way.
 * @param netPublicPensionIncome  公的年金等に係る雑所得, with the 公的年金等控除 already taken.
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm — 所得金額調整控除
 */
export const calculatePensionIncomeAdjustmentDeduction = (
  netEmploymentIncome: number,
  netPublicPensionIncome: number,
): number =>
  netEmploymentIncome > 0 && netPublicPensionIncome > 0
    ? Math.max(
        0,
        Math.min(netEmploymentIncome, PENSION_INCOME_ADJUSTMENT_CAP) +
          Math.min(netPublicPensionIncome, PENSION_INCOME_ADJUSTMENT_CAP) -
          PENSION_INCOME_ADJUSTMENT_CAP,
      )
    : 0;

/** Per-category net incomes composing a 合計所得金額. */
export interface NetIncomeComponents {
  /** 給与所得, net of the 給与所得控除 and both 所得金額調整控除 variants below. */
  netEmploymentIncome: number;
  /**
   * 所得金額調整控除（子ども・特別障害者等を有する者等）, already reflected in
   * {@link netEmploymentIncome}.
   */
  incomeAdjustmentDeduction: number;
  /**
   * 所得金額調整控除（給与所得と年金所得の双方を有する者）, already reflected in
   * {@link netEmploymentIncome}.
   */
  pensionIncomeAdjustmentDeduction: number;
  /** 公的年金等に係る雑所得. */
  netPublicPensionIncome: number;
  /** 配当所得 reported under 総合課税 — see {@link NetIncomeComposition.aggregateDividendIncome}. */
  aggregateDividendIncome: number;
  /** 利子所得 paid outside Japan — see {@link NetIncomeComposition.aggregateInterestIncome}. */
  aggregateInterestIncome: number;
  /**
   * 総所得金額: the net components above plus the other net income taxed in the brackets
   * (所法22条②一).
   */
  aggregateNetIncome: number;
  /** The 申告分離課税 amounts, which 合計所得金額 includes and 総所得金額 does not. */
  separateNetIncome: SeparateNetIncome;
  /** Net temporary income after the ¥500,000 annual special deduction (`一時所得の金額`, ≥ 0). */
  netTemporaryIncome: number;
  /** Ordinary aggregate operating loss absorbed against net temporary income before halving (所令198条). */
  temporaryIncomeLossOffsetBeforeHalving: number;
  /** Final temporary income added to aggregate net income after pre-halving loss offset and ½ inclusion. */
  taxableTemporaryIncome: number;
  /** 合計所得金額 (所法2条1項30号): {@link aggregateNetIncome} floored at zero plus {@link separateNetIncome}. */
  totalNetIncome: number;
}

/** Inputs to {@link composeNetIncomeComponents}. */
export interface NetIncomeComposition {
  /** 給与等の収入金額, before the 給与所得控除. */
  grossEmploymentIncome: number;
  /**
   * The 所得金額調整控除（子ども・特別障害者等を有する者等）the earner qualifies for. Which of the
   * statute's three conditions can be tested differs by earner, so each caller decides its own;
   * the statute subtracts this variant from 給与所得 before the 給与所得と年金所得の双方 one below
   * (措法41の3の11第2項 deducts from the 給与所得 left after 第1項).
   */
  incomeAdjustmentDeduction: number;
  /** 公的年金等の収入金額, before the 公的年金等控除. */
  grossPublicPensionIncome: number;
  /**
   * The ages the pension recipient's chosen age range spans, for
   * {@link calculateNetPublicPensionIncome} to read its own band from. An {@link AgeRange} because
   * the one rule serves both the taxpayer and a dependent.
   */
  recipientAgeRange: AgeRange;
  /** Net income of every other category (事業所得, 公的年金等以外の雑所得, and so on). */
  otherNetIncome: number;
  /**
   * 配当所得 reported under 総合課税: 上場株式等の配当等 for which 措法8条の4 was not elected, so
   * 所法22条②一 counts it in 総所得金額 like any other 配当所得. Taken as the 収入金額 (所法24条②,
   * the 負債利子 offset not modelled). Kept apart from {@link otherNetIncome} so the display can
   * name it. Absent means none.
   */
  aggregateDividendIncome?: number | undefined;
  /**
   * 利子所得 paid outside Japan: 措法3条① settles by 源泉分離課税 only the 一般利子等
   * 国内において支払を受けるべき, so interest with no Japanese payer has no Japanese tax
   * withheld and 所法22条②一 counts it in 総所得金額 like any other 利子所得. Taken as the whole
   * receipt (所法23条②, which allows no deduction). Kept apart from {@link otherNetIncome} so the
   * display can name it. Absent means none.
   */
  aggregateInterestIncome?: number | undefined;
  /**
   * Investment income reported under 申告分離課税, after 損益通算. Part of 合計所得金額 but not
   * of 総所得金額 (措法8条の4③一, 37条の10⑥一 as 37条の11⑥ applies it). Absent means none.
   */
  separateNetIncome?: SeparateNetIncome | undefined;
  /**
   * Gross temporary income (一時所得の総収入金額, net of direct expenses), before the ¥500,000
   * special deduction (所得税法第34条第3項) and ½ inclusion (所得税法第22条第2項第2号). Absent
   * means none.
   */
  grossTemporaryIncome?: number | undefined;
  /** Income year for the deduction table lookups. */
  year: number;
}

interface CombinedTemporaryIncomeResult {
  aggregateNetIncome: number;
  lossOffsetBeforeHalving: number;
  taxableTemporaryIncome: number;
}

/**
 * Combines ordinary aggregate income (経常所得等) with net temporary income (一時所得の金額,
 * after the ¥500,000 special deduction), applying statutory loss-netting order before ½ inclusion
 * (所法22条2項2号, 所法69条1項, 所令198条): ordinary operating losses offset temporary income
 * before halving; temporary income itself cannot be negative.
 */
const combineOrdinaryAndTemporaryIncome = (
  ordinaryAggregateIncome: number,
  netTemporaryIncome: number,
): CombinedTemporaryIncomeResult => {
  if (netTemporaryIncome <= 0) {
    return {
      aggregateNetIncome: ordinaryAggregateIncome,
      lossOffsetBeforeHalving: 0,
      taxableTemporaryIncome: 0,
    };
  }
  if (ordinaryAggregateIncome >= 0) {
    const taxableTemporaryIncome = Math.floor(
      netTemporaryIncome / TEMPORARY_INCOME_INCLUSION_DIVISOR,
    );
    return {
      aggregateNetIncome: ordinaryAggregateIncome + taxableTemporaryIncome,
      lossOffsetBeforeHalving: 0,
      taxableTemporaryIncome,
    };
  }
  const lossOffsetBeforeHalving = Math.min(netTemporaryIncome, -ordinaryAggregateIncome);
  const remainingTemporaryIncome = netTemporaryIncome + ordinaryAggregateIncome;
  if (remainingTemporaryIncome > 0) {
    const taxableTemporaryIncome = Math.floor(
      remainingTemporaryIncome / TEMPORARY_INCOME_INCLUSION_DIVISOR,
    );
    return {
      aggregateNetIncome: taxableTemporaryIncome,
      lossOffsetBeforeHalving,
      taxableTemporaryIncome,
    };
  }
  return {
    aggregateNetIncome: remainingTemporaryIncome,
    lossOffsetBeforeHalving,
    taxableTemporaryIncome: 0,
  };
};

/**
 * Calculates 合計所得金額 (total net income, 所法2条1項30号): the sum of aggregate net income
 * (総所得金額) and separate investment income (措法8条の4③一, 37条の10⑥一 as applied by 37条の11⑥).
 * Under the statute, aggregate income losses (所法69条① 損益通算) cannot offset separate
 * investment income, so aggregate net income is floored at zero.
 */
export const calculateTotalNetIncome = (
  aggregateNetIncome: number,
  separateNetIncomeTotal: number,
): number => Math.max(0, aggregateNetIncome) + separateNetIncomeTotal;

/**
 * Composes a 合計所得金額 out of 給与所得, 公的年金等に係る雑所得 and the remaining net income,
 * applying the 給与所得控除, the 公的年金等控除 and both variants of the 所得金額調整控除
 * ({@link calculatePensionIncomeAdjustmentDeduction}) in statutory order. The taxpayer and each
 * dependent are governed by the same rules from here on, so both feed this; they differ only in
 * how the amounts below are gathered, and in which 所得金額調整控除 conditions their data can test.
 */
export const composeNetIncomeComponents = ({
  grossEmploymentIncome,
  incomeAdjustmentDeduction,
  grossPublicPensionIncome,
  recipientAgeRange,
  otherNetIncome,
  aggregateDividendIncome = 0,
  aggregateInterestIncome = 0,
  separateNetIncome = NO_SEPARATE_NET_INCOME,
  grossTemporaryIncome = 0,
  year,
}: NetIncomeComposition): NetIncomeComponents => {
  const netEmploymentIncomeBeforePensionAdjustment =
    calculateNetEmploymentIncome(grossEmploymentIncome, year) - incomeAdjustmentDeduction;
  const separateNetIncomeTotal = separateNetIncome.capitalGains + separateNetIncome.dividends;
  const netTemporaryIncome = Math.max(
    0,
    Math.max(0, grossTemporaryIncome) - TEMPORARY_INCOME_SPECIAL_DEDUCTION,
  );

  // Other net income taxed under 総合課税 besides employment, public pension, and temporary
  // income (事業所得, 公的年金等以外の雑所得, 総合配当, 総合利子).
  const otherAggregateIncome = otherNetIncome + aggregateDividendIncome + aggregateInterestIncome;

  // Aggregate net income without public pension income (and before the pension income adjustment
  // deduction, which requires public pension income to apply).
  const { aggregateNetIncome: nonPensionAggregateNetIncome } = combineOrdinaryAndTemporaryIncome(
    netEmploymentIncomeBeforePensionAdjustment + otherAggregateIncome,
    netTemporaryIncome,
  );

  // The band of the 公的年金等控除 keys off the 合計所得金額 computed as if there were no public
  // pension income (所法35条4項1号: 公的年金等の収入金額がないものとして計算した場合における合計所得金額).
  const nonPensionTotalNetIncome = calculateTotalNetIncome(
    nonPensionAggregateNetIncome,
    separateNetIncomeTotal,
  );

  const netPublicPensionIncome = calculateNetPublicPensionIncome(
    grossPublicPensionIncome,
    recipientAgeRange,
    nonPensionTotalNetIncome,
    year,
  );

  const pensionIncomeAdjustmentDeduction = calculatePensionIncomeAdjustmentDeduction(
    netEmploymentIncomeBeforePensionAdjustment,
    netPublicPensionIncome,
  );
  const netEmploymentIncome =
    netEmploymentIncomeBeforePensionAdjustment - pensionIncomeAdjustmentDeduction;

  // 総所得金額 (所法22条②一・二): net sum of all 総合課税 categories after 損益通算 (所法69条①)
  // and ½ inclusion of net temporary income. Negative when operating losses exceed positive income.
  const {
    aggregateNetIncome,
    lossOffsetBeforeHalving: temporaryIncomeLossOffsetBeforeHalving,
    taxableTemporaryIncome,
  } = combineOrdinaryAndTemporaryIncome(
    netEmploymentIncome + netPublicPensionIncome + otherAggregateIncome,
    netTemporaryIncome,
  );

  // 合計所得金額 (所法2条1項30号): aggregate losses cannot offset separate investment income.
  const totalNetIncome = calculateTotalNetIncome(aggregateNetIncome, separateNetIncomeTotal);

  return {
    netEmploymentIncome,
    incomeAdjustmentDeduction,
    pensionIncomeAdjustmentDeduction,
    netPublicPensionIncome,
    aggregateDividendIncome,
    aggregateInterestIncome,
    aggregateNetIncome,
    separateNetIncome,
    netTemporaryIncome,
    temporaryIncomeLossOffsetBeforeHalving,
    taxableTemporaryIncome,
    totalNetIncome,
  };
};
