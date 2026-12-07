// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getInvestmentIncomeTaxRates } from '../data/investmentIncomeTaxRates';
import type {
  SeparateNetIncome,
  SeparateTaxationReportedIncome,
  WithheldInvestmentTax,
} from '../types/incomeStreams';

/** How the reported amounts net against each other before any of them is taxed. */
export type ReportedSeparateTaxationBase = Omit<
  SeparateTaxationReportedIncome,
  'taxable' | 'nationalIncomeTaxBase'
>;

/** Whether any amount is reported under 申告分離課税. */
export const hasSeparateTaxationReportedInvestmentIncome = (
  amounts: ReportedSeparateTaxationBase['gross'],
): boolean => amounts.capitalGains !== 0 || amounts.dividends !== 0;

export const NO_SEPARATE_NET_INCOME: SeparateNetIncome = { capitalGains: 0, dividends: 0 };

/**
 * The base a withholding account's 20.315% applies to: the dividends received into the account
 * after the foreign tax withheld on them (措法9条の2③), with the year's loss netted against that
 * amount before withholding (措法37条の11の6⑥), never below zero. Accounts do not net with each
 * other, and the reported part of an account is taxed on the return instead of here.
 *
 * @param unreportedForeignTax The foreign tax on the dividends left to withholding; 0 when the
 *   dividends are reported.
 * @see https://laws.e-gov.go.jp/law/332AC0000000026#Mp-Ch_2-Se_1-At_9_2
 * @see https://laws.e-gov.go.jp/law/332AC0000000026#Mp-Ch_2-Se_4-Ss_9-At_37_11_6
 */
export const withholdingAccountBase = (
  unreportedCapitalGains: number,
  unreportedDividends: number,
  unreportedForeignTax: number,
): number => Math.max(0, unreportedCapitalGains + unreportedDividends - unreportedForeignTax);

/**
 * Tax withheld at source on investment income under 申告不要 — see {@link WithheldInvestmentTax}.
 */
export const calculateWithheldInvestmentTax = (
  bases: {
    /**
     * The sum of every withholding account's {@link withholdingAccountBase} plus
     * the dividends withheld outside such an account.
     */
    listed: number;
    /**
     * Non-reportable interest income; assumed non-negative, validated where the amounts are gathered.
     */
    interest: number;
  },
  year: number,
): WithheldInvestmentTax => {
  const rates = getInvestmentIncomeTaxRates(year);

  const listedNational = rates.listedWithholdingNationalRate.taxOn(bases.listed);
  const listedResidence = rates.listedWithholdingResidenceRate.taxOn(bases.listed);

  const interestNational = rates.interestWithholdingNationalRate.taxOn(bases.interest);
  const interestResidence = rates.interestWithholdingResidenceRate.taxOn(bases.interest);

  const national = listedNational + interestNational;
  const residence = listedResidence + interestResidence;

  return { national, residence, total: national + residence };
};

/**
 * Nets the 申告分離課税 amounts the way the return does. Every reported sale first nets into one
 * 上場株式等に係る譲渡所得等の金額 for the year, whichever account it came from. A loss left
 * after that is 上場株式等に係る譲渡損失の金額 only up to the losses realized through a licensed
 * 金融商品取引業者 or 登録金融機関 (措法37条の12の2②一〜三; 措令25条の11の2②③ caps it at the
 * sum of those qualifying losses), and only that much offsets the reported 配当等
 * (措法37条の12の2①, and 地方税法附則35条の2の6① for the 所得割). What the 配当等 do not absorb
 * would carry forward for three years, which is not modelled; a foreign-account loss that the
 * gains did not absorb is lost for the year.
 */
export const calculateReportedSeparateInvestmentIncomeTaxationBase = (amounts: {
  /**
   * 上場株式等に係る譲渡所得等 netted across every reported account; negative when the year
   * closed at a loss.
   */
  capitalGains: number;
  /**
   * The losses within {@link capitalGains} realized in a Japanese account. Only these can be
   * 上場株式等に係る譲渡損失の金額 — 措法37条の12の2②一〜三 requires a sale through a licensed
   * 金融商品取引業者 or 登録金融機関 — so only these can offset dividends or carry forward.
   */
  qualifyingCapitalLosses: number;
  /** 上場株式等の配当等 reported under 措法8条の4①. */
  dividends: number;
}): ReportedSeparateTaxationBase => {
  const loss = Math.max(0, -amounts.capitalGains);
  const qualifyingLoss = Math.min(loss, amounts.qualifyingCapitalLosses);
  const lossOffsetAgainstDividends = Math.min(qualifyingLoss, amounts.dividends);

  return {
    gross: {
      capitalGains: amounts.capitalGains,
      dividends: amounts.dividends,
    },
    lossOffsetAgainstDividends,
    unabsorbedQualifyingLoss: qualifyingLoss - lossOffsetAgainstDividends,
    nonQualifyingLoss: loss - qualifyingLoss,
    netIncome: {
      capitalGains: Math.max(0, amounts.capitalGains),
      dividends: amounts.dividends - lossOffsetAgainstDividends,
    },
  };
};

/** The income the 所得控除 are deducted from, by class. */
export interface IncomeClassAmounts {
  /** 総所得金額, or what is left of it. */
  aggregate: number;
  /** 上場株式等に係る配当所得等の金額, or what is left of it. */
  dividends: number;
  /** 上場株式等に係る譲渡所得等の金額, or what is left of it. */
  capitalGains: number;
}

/**
 * Deducts `deductions` (所得控除, or a further amount treated the same way) from the income
 * classes in the order the return applies them: 総所得金額 first, then what it could not absorb
 * from the 上場株式等に係る配当所得等の金額, then from the 上場株式等に係る譲渡所得等の金額.
 * 措法8条の4③三 and 37条の10⑥五 (as 37条の11⑥ applies it) read the 分離 classes into
 * 所法72条〜87条 alongside 総所得金額, but the statute does not order the two classes against
 * each other. The order is the one 措置法通達31・32共-4 sets, which 37の10・37の11共-5 applies to
 * the 所得控除 as well; the 通達 also accepts a taxpayer's return that deducts in a different
 * order among these classes. Both classes are taxed at the same rates, so the order changes the
 * tax only through the ¥1,000 floor each class's taxable amount gets. No class goes below zero.
 * When an income class is negative (e.g. an aggregate business loss under 所法69条①, or a capital loss),
 * it cannot absorb deductions and its taxable amount is zero.
 */
export const applyDeductionSpillover = (
  classes: IncomeClassAmounts,
  deductions: number,
): IncomeClassAmounts => {
  let remaining = Math.max(0, deductions);
  const aggregateBase = Math.max(0, classes.aggregate);
  const aggregate = Math.max(0, aggregateBase - remaining);
  remaining = Math.max(0, remaining - aggregateBase);
  const dividendsBase = Math.max(0, classes.dividends);
  const dividends = Math.max(0, dividendsBase - remaining);
  remaining = Math.max(0, remaining - dividendsBase);
  const capitalGainsBase = Math.max(0, classes.capitalGains);
  const capitalGains = Math.max(0, capitalGainsBase - remaining);
  return { aggregate, dividends, capitalGains };
};

/** 課税標準 rounding: floors to ¥1,000, and to zero when negative (通則法118条①). */
export const floorTaxableIncome = (amount: number): number =>
  Math.max(0, Math.floor(amount / 1000) * 1000);

/**
 * The 所得税 assessed on the 申告分離課税 amounts: 15% of the taxable total (措法8条の4①,
 * 37条の11①), before the 復興特別所得税, which the total income tax applies to the whole
 * 基準所得税額.
 */
export const calculateSeparateNationalIncomeTaxBase = (
  taxable: SeparateNetIncome,
  year: number,
): number =>
  getInvestmentIncomeTaxRates(year).listedReportedNationalRate.taxOn(
    taxable.dividends + taxable.capitalGains,
  );
