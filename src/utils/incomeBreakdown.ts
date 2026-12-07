// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { calculateIncomeAdjustmentDeductionAmount } from '../data/netEmploymentIncome';
import { calculateNetPublicPensionIncome } from '../data/publicPensionDeduction';
import type { Dependent } from '../types/dependents';
import {
  type BonusIncomeStream,
  type BusinessIncomeStream,
  DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  type IncomeStream,
  type PersonalCircumstancesInput,
  type RealEstateIncomeStream,
  type ReportedDividendsTaxation,
  type WithholdingOnlyInvestmentIncome,
} from '../types/tax';
import { type TaxpayerAgeRange, taxpayerAgeRangeBounds } from '../types/taxpayerAge';
import { hasIncomeAdjustmentDeductionDependent } from './dependentDeductions';
import { annualIncomeStreamAmount, validateIncomeStream } from './incomeStreams';
import {
  calculateReportedSeparateInvestmentIncomeTaxationBase,
  type ReportedSeparateTaxationBase,
  withholdingAccountBase,
} from './investmentIncome';
import {
  calculateTotalNetIncome,
  composeNetIncomeComponents,
  type NetIncomeComponents,
} from './netIncomeComponents';
import { calculateRealEstateAndBusinessAllocation } from './realEstateAndBusiness';

/**
 * Composes the taxpayer's 所得金額調整控除（子ども・特別障害者等を有する者等）: the salary-based
 * amount ({@link calculateIncomeAdjustmentDeductionAmount}), gated on eligibility. The statute
 * lists three qualifying conditions; イ is the taxpayer being a 特別障害者 themselves, and ロ and
 * ハ are about their dependents ({@link hasIncomeAdjustmentDeductionDependent}). Any one of them
 * suffices. Returns 0 when none applies.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm
 */
const calculateIncomeAdjustmentDeduction = (
  grossEmploymentIncome: number,
  dependents: Dependent[],
  year: number,
  personalCircumstances: PersonalCircumstancesInput,
): number =>
  personalCircumstances.disability === 'special' ||
  hasIncomeAdjustmentDeductionDependent(dependents, year)
    ? calculateIncomeAdjustmentDeductionAmount(grossEmploymentIncome)
    : 0;

/**
 * Intermediate breakdown of income streams for calculation
 */
export interface IncomeBreakdown {
  salaryIncome: number;
  bonusIncome: BonusIncomeStream[];
  /** The amounts of {@link bonusIncome} added up. */
  totalBonusIncome: number;
  /**
   * 給与等の収入金額: salary, bonuses and stock compensation. A commuting allowance is wholly
   * non-taxable up to {@link COMMUTING_ALLOWANCE_NONTAXABLE_MONTHLY_CAP}, which is the most this
   * calculator accepts, so none of it is employment income.
   */
  grossEmploymentIncome: number;
  netBusinessAndMiscIncomeBeforeBlueFilerDeduction: number;
  netBusinessAndMiscIncome: number;
  netRealEstateIncomeBeforeBlueFilerDeduction: number;
  netRealEstateIncome: number;
  blueFilerDeduction: number;
  realEstateBlueFilerDeduction: number;
  businessBlueFilerDeduction: number;
  realEstateDisallowedLandDebtInterest: number;
  disallowedForeignDepreciationLoss: number;
  hasTemporaryIncomeStream: boolean;
  temporaryGrossReceipts: number;
  temporaryDirectExpenses: number;
  /** Pooled temporary income net receipts minus direct expenses (`grossReceipts - directExpenses`) before the ¥500k special deduction. */
  temporaryNetBeforeDeduction: number;
  /**
   * Annual income excluding investment income (employment + business/misc + real estate + temporary + public pension).
   * Investment income is gathered separately in {@link withheldBase}, {@link separateBase},
   * {@link aggregateDividends} and {@link aggregateInterest}; all of it joins this in
   * TakeHomeResults.annualIncome.
   */
  nonInvestmentAnnualIncome: number;
  commutingAllowance: number;
  stockCompensationIncome: number;
  grossPublicPensionIncome: number;
  /**
   * The base the listed-share withholding rate applies to: every withholding account's
   * {@link import("./investmentIncome").withholdingAccountBase}, plus the dividends withheld
   * outside such an account, all net of the foreign tax withheld on the dividends (措法9条の2③).
   */
  listedWithholdingBase: number;
  /**
   * Investment-income amounts settled by withholding, before that withholding, and what the
   * withholding was charged on entry by entry.
   */
  withheldBase: Omit<WithholdingOnlyInvestmentIncome, 'tax'>;
  /**
   * Foreign-source income (所法95条④六・七) on the reported entries: interest paid outside Japan
   * and dividends from foreign companies and funds, gross. A reported loss netted against the
   * dividends does not reduce it: the loss is not foreign-source, so it lowers 所得総額 instead.
   * The foreign pensions are apart, in {@link grossForeignPublicPensionIncome}.
   */
  foreignSourceIncome: number;
  /** Foreign-source income on reported aggregate (総合課税) entries, net of allowable foreign real estate losses. */
  aggregateForeignSourceIncome: number;
  /** Foreign-source income on reported separate (申告分離課税) entries. */
  separateForeignSourceIncome: number;
  /**
   * 公的年金等の収入金額 of the pensions under a foreign system, inside
   * {@link grossPublicPensionIncome}: foreign-source income (所法95条④十ロ), measured for the
   * credit limit by {@link foreignPensionSourceIncome}.
   */
  grossForeignPublicPensionIncome: number;
  /**
   * Foreign tax on the reported entries and the foreign pensions: what the foreign tax credit can
   * credit.
   */
  creditableForeignTax: number;
  /**
   * Foreign tax on the dividends left to withholding, in the accounts and outside them. The
   * Japanese withholding is charged on the dividends after it, and it is never credited
   * (措令4条の5⑫).
   */
  withheldForeignTax: number;
  /** Investment-income amounts reported under 申告分離課税 and how they net against each other. */
  separateBase: ReportedSeparateTaxationBase;
  /** 配当等 reported under 総合課税, as entered — the 配当所得 that joins 総所得金額. */
  aggregateDividends: number;
  /**
   * Interest paid outside Japan, as entered — the 利子所得 that joins 総所得金額 because no
   * Japanese withholding settled it (措法3条① reaches only the 一般利子等
   * 国内において支払を受けるべき).
   */
  aggregateInterest: number;
}

/**
 * Processes income streams to categorize them and calculate totals.
 * This is used by both the main tax calculation and the net income calculation.
 *
 * @param reportedDividendsTaxation  The one election that taxes every reported dividend
 *   ({@link ReportedDividendsTaxation}): it decides whether a reported dividend joins the
 *   申告分離課税 classes or 総所得金額.
 */
export const calculateIncomeBreakdown = (
  incomeStreams: IncomeStream[],
  reportedDividendsTaxation: ReportedDividendsTaxation,
  blueFilerDeductionInput?: number,
): IncomeBreakdown => {
  let salaryIncome = 0;
  const bonusIncome: BonusIncomeStream[] = [];
  let miscIncome = 0;
  let commutingAllowance = 0;
  let stockCompensationIncome = 0;
  let grossPublicPensionIncome = 0;
  let grossForeignPublicPensionIncome = 0;
  let capitalGains = 0;
  let dividends = 0;
  let withholdingOnlyInterest = 0;
  let listedWithholdingBase = 0;
  const withheldAccounts: WithholdingOnlyInvestmentIncome['accounts'] = [];
  let withheldDividendsOutsideAccounts = 0;
  let withheldDividendsForeignTax = 0;
  let withheldForeignTax = 0;
  let accountPosition = 0;
  let reportedCapitalGains = 0;
  let reportedQualifyingCapitalLosses = 0;
  let reportedSeparateDividends = 0;
  let aggregateDividends = 0;
  let aggregateInterest = 0;
  let separateForeignSourceIncome = 0;
  let aggregateForeignSourceIncome = 0;
  let creditableForeignTax = 0;
  let processedBusinessStream: BusinessIncomeStream | undefined;
  const realEstateStreams: RealEstateIncomeStream[] = [];
  let hasTemporaryIncomeStream = false;
  let temporaryGrossReceipts = 0;
  let temporaryDirectExpenses = 0;

  // 措法8条の4② makes the 申告分離課税/総合課税 election one for every reported dividend of the
  // year, whichever entry it came from — a plain dividend or a withholding account's.
  const addReportedDividends = (amount: number) => {
    switch (reportedDividendsTaxation) {
      case 'separate':
        reportedSeparateDividends += amount;
        break;
      case 'aggregate':
        // 配当所得 in 総所得金額 (所法22条②一), kept apart from reportedDividends: 措法37条の
        // 12の2① nets a loss only against the 配当所得等 that elected 措法8条の4.
        aggregateDividends += amount;
        break;
      default: {
        const unhandled: never = reportedDividendsTaxation;
        throw new Error(`Unhandled dividend election: ${JSON.stringify(unhandled)}`);
      }
    }
  };

  for (const income of incomeStreams) {
    const streamError = validateIncomeStream(income);
    if (streamError) {
      throw new Error(streamError);
    }
    switch (income.type) {
      case 'salary':
        // Salary is wages from employment, which is intrinsically non-negative under labor and tax
        // law. Floor to zero so a negative salary stream cannot distort employment figures or flow
        // into employee standard monthly remuneration (SMR) lookups.
        salaryIncome += Math.max(0, annualIncomeStreamAmount(income));
        break;
      case 'commutingAllowance':
        commutingAllowance += annualIncomeStreamAmount(income);
        break;
      case 'bonus':
        bonusIncome.push(income);
        break;
      case 'stockCompensation':
        stockCompensationIncome += income.amount;
        break;
      case 'business': {
        if (processedBusinessStream) {
          throw new Error('Only one business income stream is allowed.');
        }
        processedBusinessStream = income;
        break;
      }
      case 'realEstate': {
        realEstateStreams.push(income);
        break;
      }
      case 'miscellaneous':
        miscIncome += income.amount;
        break;
      case 'temporary':
        hasTemporaryIncomeStream = true;
        temporaryGrossReceipts += income.grossReceipts;
        temporaryDirectExpenses += income.directExpenses;
        break;
      case 'publicPension': {
        grossPublicPensionIncome += income.amount;
        const isForeignTaxable =
          income.payerDomicile === 'foreign' &&
          (income.treatyCredit === 'available' ||
            (income.treatyCredit === undefined && income.foreignTax > 0));
        if (isForeignTaxable) {
          grossForeignPublicPensionIncome += income.amount;
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'withholdingAccount': {
        // The part left to withholding: netted against each other in the account
        // (withholdingAccountBase), the way the broker nets them before withholding.
        const unreportedGains = income.reportsCapitalGains ? 0 : income.capitalGains;
        const unreportedDividends = income.reportsDividends ? 0 : income.dividends;
        const unreportedForeignTax = income.reportsDividends ? 0 : income.foreignTax;
        capitalGains += unreportedGains;
        dividends += unreportedDividends;
        withheldForeignTax += unreportedForeignTax;
        accountPosition++;
        const accountBase = withholdingAccountBase(
          unreportedGains,
          unreportedDividends,
          unreportedForeignTax,
        );
        listedWithholdingBase += accountBase;
        if (unreportedGains !== 0 || unreportedDividends !== 0) {
          withheldAccounts.push({
            position: accountPosition,
            capitalGains: unreportedGains,
            dividends: unreportedDividends,
            ...(unreportedForeignTax > 0 && { foreignTax: unreportedForeignTax }),
            base: accountBase,
          });
        }
        if (income.reportsCapitalGains) {
          reportedCapitalGains += income.capitalGains;
          // A 特定口座 is held at a licensed 金融商品取引業者, so its loss qualifies.
          if (income.capitalGains < 0) {
            reportedQualifyingCapitalLosses -= income.capitalGains;
          }
        }
        if (income.reportsDividends) {
          addReportedDividends(income.dividends);
          if (reportedDividendsTaxation === 'separate') {
            separateForeignSourceIncome += income.foreignDividends;
          } else {
            aggregateForeignSourceIncome += income.foreignDividends;
          }
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'capitalGains':
        // 措法37条の11の5① grants 申告不要 only to a 源泉徴収選択口座 (a
        // WithholdingAccountIncomeStream), so a sale here is always reported. Negative
        // (譲渡損失) is expected: see classifyReportedInvestmentIncome's 損益通算.
        reportedCapitalGains += income.amount;
        if (income.amount < 0 && income.account !== 'foreign') {
          reportedQualifyingCapitalLosses -= income.amount;
        }
        break;
      case 'dividends': {
        if (!income.isReported) {
          // The amount stays gross as received; the withholding is charged after the foreign
          // tax (措法9条の2③).
          dividends += income.amount;
          listedWithholdingBase += income.amount - income.foreignTax;
          withheldDividendsOutsideAccounts += income.amount;
          withheldDividendsForeignTax += income.foreignTax;
          withheldForeignTax += income.foreignTax;
          break;
        }
        addReportedDividends(income.amount);
        if (income.issuerDomicile === 'foreign') {
          if (reportedDividendsTaxation === 'separate') {
            separateForeignSourceIncome += income.amount;
          } else {
            aggregateForeignSourceIncome += income.amount;
          }
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      case 'interest': {
        // 措法3条① applies 源泉分離課税 to the 一般利子等 国内において支払を受けるべき only, so
        // interest paid outside Japan with no Japanese payer or 支払の取扱者 (措法3条の3① covers
        // the handler case) has nothing withheld and stays under 所法22条②一 with the rest.
        if (income.payerDomicile === 'domestic') {
          withholdingOnlyInterest += income.amount;
        } else {
          aggregateInterest += income.amount;
          aggregateForeignSourceIncome += income.amount;
          creditableForeignTax += income.foreignTax;
        }
        break;
      }
      default: {
        const unhandled: never = income;
        throw new Error(`Unhandled income stream type: ${JSON.stringify(unhandled)}`);
      }
    }
  }

  // Calculate real estate disallowances and blue-filer special deduction allocations
  const realEstateAndBusiness = calculateRealEstateAndBusinessAllocation(
    incomeStreams,
    blueFilerDeductionInput,
  );

  const {
    grossRealEstateIncome,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    effectiveForeignRealEstateAmount,
    domesticRealEstateGrossAmount,
    grossBusinessIncome,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    totalBlueFilerDeduction: blueFilerDeduction,
    netRealEstateIncome,
    netBusinessIncome,
  } = realEstateAndBusiness;

  const netRealEstateIncomeBeforeBlueFilerDeduction = grossRealEstateIncome;
  const netBusinessIncomeBeforeBlueFilerDeduction = grossBusinessIncome;

  // Foreign real estate source income and creditable foreign tax (所法95条 / 所令221条の2〜222条)
  const foreignRealEstateStreams = realEstateStreams.filter(s => s.location === 'foreign');
  if (foreignRealEstateStreams.length > 0) {
    creditableForeignTax += foreignRealEstateStreams.reduce((sum, s) => sum + s.foreignTax, 0);

    let foreignRealEstateSourceIncome = 0;
    if (effectiveForeignRealEstateAmount > 0) {
      if (domesticRealEstateGrossAmount > 0) {
        // Both domestic and foreign are positive: allocate blue-filer deduction pro-rata under 所令222条
        const foreignBlueFiler = Math.round(
          realEstateBlueFilerDeduction *
            (effectiveForeignRealEstateAmount /
              (domesticRealEstateGrossAmount + effectiveForeignRealEstateAmount)),
        );
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - foreignBlueFiler,
        );
      } else {
        // Domestic was non-positive; entire real estate blue-filer deduction is absorbed by foreign
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - realEstateBlueFilerDeduction,
        );
      }
    } else if (effectiveForeignRealEstateAmount < 0) {
      // Under 所令221条の6① and 所法69条①, an allowable foreign real estate loss offsets other aggregate
      // foreign-source income (interest, aggregate dividends, foreign pension), but cannot offset separate
      // foreign dividends or take total foreign-source income below zero (所令221条の2).
      // Under 措法41条の4, the portion of the foreign loss attributable to foreign land debt interest is disallowed.
      const foreignLoss = -effectiveForeignRealEstateAmount;
      const foreignLandInterest = foreignRealEstateStreams.reduce(
        (sum, s) => sum + Math.max(0, s.landDebtInterest ?? 0),
        0,
      );
      const foreignDisallowedLandInterest = Math.min(foreignLoss, foreignLandInterest);
      const foreignAllowableLoss = foreignLoss - foreignDisallowedLandInterest;
      foreignRealEstateSourceIncome = foreignAllowableLoss === 0 ? 0 : -foreignAllowableLoss;
    }

    aggregateForeignSourceIncome += foreignRealEstateSourceIncome;
  }

  const foreignSourceIncome = calculateTotalNetIncome(
    aggregateForeignSourceIncome,
    separateForeignSourceIncome,
  );

  const netBusinessAndMiscIncomeBeforeBlueFilerDeduction =
    netBusinessIncomeBeforeBlueFilerDeduction + miscIncome;
  const netBusinessAndMiscIncome = netBusinessIncome + miscIncome;

  const temporaryNetBeforeDeduction = temporaryGrossReceipts - temporaryDirectExpenses;

  const totalBonusIncome = bonusIncome.reduce((sum, b) => sum + b.amount, 0);
  const grossEmploymentIncome = salaryIncome + totalBonusIncome + stockCompensationIncome;
  const nonInvestmentAnnualIncome =
    grossEmploymentIncome +
    netBusinessAndMiscIncomeBeforeBlueFilerDeduction +
    netRealEstateIncomeBeforeBlueFilerDeduction +
    temporaryNetBeforeDeduction +
    grossPublicPensionIncome;
  const reportedSeparateBase = calculateReportedSeparateInvestmentIncomeTaxationBase({
    capitalGains: reportedCapitalGains,
    qualifyingCapitalLosses: reportedQualifyingCapitalLosses,
    dividends: reportedSeparateDividends,
  });

  return {
    salaryIncome,
    bonusIncome,
    totalBonusIncome,
    grossEmploymentIncome,
    netBusinessAndMiscIncomeBeforeBlueFilerDeduction,
    netBusinessAndMiscIncome,
    netRealEstateIncomeBeforeBlueFilerDeduction,
    netRealEstateIncome,
    blueFilerDeduction,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    hasTemporaryIncomeStream,
    temporaryGrossReceipts,
    temporaryDirectExpenses,
    temporaryNetBeforeDeduction,
    nonInvestmentAnnualIncome,
    commutingAllowance,
    stockCompensationIncome,
    grossPublicPensionIncome,
    listedWithholdingBase,
    withheldBase: {
      accounts: withheldAccounts,
      dividends: withheldDividendsOutsideAccounts,
      ...(withheldDividendsForeignTax > 0 && { dividendsForeignTax: withheldDividendsForeignTax }),
      interest: withholdingOnlyInterest,
      received: capitalGains + dividends + withholdingOnlyInterest,
      ...(withheldForeignTax > 0 && { foreignTax: withheldForeignTax }),
      taxedAmount: listedWithholdingBase + withholdingOnlyInterest,
    },
    separateBase: reportedSeparateBase,
    aggregateDividends,
    aggregateInterest,
    foreignSourceIncome,
    aggregateForeignSourceIncome,
    separateForeignSourceIncome,
    grossForeignPublicPensionIncome,
    creditableForeignTax,
    withheldForeignTax,
  };
};

/**
 * The foreign-source income (国外所得金額) of the pensions under a foreign system. 所令221条の6①
 * measures it as if only the foreign-source income were taxed, so the 公的年金等控除 is computed on
 * the foreign pensions' gross alone, with the taxpayer's age, and its band is judged on the other
 * foreign-source income only, not on the whole 合計所得金額. There is no 所得金額調整控除 in it, as
 * there is no salary. A small foreign pension can therefore add nothing, even when the pensions
 * together have net income.
 *
 * @param grossForeignPension         公的年金等の収入金額 of the foreign pensions
 * @param ageRange                    The taxpayer's age range
 * @param otherForeignSourceIncome    The other foreign-source income, which sets the band
 * @param year                        Income year for the deduction table lookup
 * @see https://laws.e-gov.go.jp/law/340CO0000000096#Mp-Pa_2-Ch_3-At_221_6
 */
export const foreignPensionSourceIncome = (
  grossForeignPension: number,
  ageRange: TaxpayerAgeRange,
  otherForeignSourceIncome: number,
  year: number,
): number =>
  grossForeignPension > 0
    ? calculateNetPublicPensionIncome(
        grossForeignPension,
        taxpayerAgeRangeBounds(ageRange),
        otherForeignSourceIncome,
        year,
      )
    : 0;

/**
 * The taxpayer's net income (所得) components, from the categorized gross amounts. Everything the
 * 合計所得金額 is composed of is the same for the taxpayer as for a dependent, so only the
 * taxpayer's own 所得金額調整控除（子ども・特別障害者等）is decided here — which is why the
 * taxpayer's own 特別障害者 status (condition イ) is read here and not in the shared composition.
 */
export const composeTaxpayerNetIncomeComponents = (
  breakdown: IncomeBreakdown,
  year: number,
  ageRange: TaxpayerAgeRange,
  dependents: Dependent[],
  personalCircumstances: PersonalCircumstancesInput,
  furusatoGiftTemporaryIncome: number = 0,
): NetIncomeComponents => {
  const {
    grossEmploymentIncome,
    netBusinessAndMiscIncome,
    netRealEstateIncome,
    grossPublicPensionIncome,
  } = breakdown;

  return composeNetIncomeComponents({
    grossEmploymentIncome,
    incomeAdjustmentDeduction: calculateIncomeAdjustmentDeduction(
      grossEmploymentIncome,
      dependents,
      year,
      personalCircumstances,
    ),
    grossPublicPensionIncome,
    recipientAgeRange: taxpayerAgeRangeBounds(ageRange),
    otherNetIncome: netBusinessAndMiscIncome + netRealEstateIncome,
    aggregateDividendIncome: breakdown.aggregateDividends,
    aggregateInterestIncome: breakdown.aggregateInterest,
    separateNetIncome: breakdown.separateBase.netIncome,
    grossTemporaryIncome: breakdown.temporaryNetBeforeDeduction + furusatoGiftTemporaryIncome,
    year,
  });
};

/**
 * The net income (所得) components of {@link import("./taxCalculations").calculateTaxes} on their
 * own, without the rest of the calculation — the input form previews 公的年金等に係る雑所得 from
 * this so the 公的年金等控除 is visible while entering the gross amount, and uses
 * {@link NetIncomeComponents.totalNetIncome} for the dependent eligibility checks.
 *
 * @param incomeStreams  Income streams to calculate net income for
 * @param year           Income year for the deduction table lookups
 * @param ageRange       The taxpayer's age range, passed on to the age-keyed net income rules for
 *                       them to read
 * @param dependents     The taxpayer's dependents, for the 所得金額調整控除 they may qualify the
 *                       taxpayer for
 * @param personalCircumstances  The taxpayer's own status, for the 特別障害者 condition of that
 *                       same deduction
 * @param reportedDividendsTaxation  The election that taxes every reported dividend; the
 *                       default when the caller has none
 * @param blueFilerDeduction  The return's blue-filer special deduction election
 */
export const calculateNetIncomeComponents = (
  incomeStreams: IncomeStream[],
  year: number,
  ageRange: TaxpayerAgeRange,
  dependents: Dependent[],
  personalCircumstances: PersonalCircumstancesInput,
  reportedDividendsTaxation: ReportedDividendsTaxation = DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  blueFilerDeduction?: number,
): NetIncomeComponents =>
  composeTaxpayerNetIncomeComponents(
    calculateIncomeBreakdown(incomeStreams, reportedDividendsTaxation, blueFilerDeduction),
    year,
    ageRange,
    dependents,
    personalCircumstances,
  );
