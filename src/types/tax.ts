// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Rate } from '../data/rate';
import { TEMPORARY_INCOME_SPECIAL_DEDUCTION } from '../data/temporaryIncome';
import type { Dependent, DependentDeductionResults, DisabilityLevel } from './dependents';
import type {
  HealthInsuranceProviderId,
  LongTermCareCategory1Estimate,
  NHIHouseholdSummary,
  NHIPaymentAttribution,
  NHIPremiumReductionRatio,
} from './healthInsurance';
import type { TaxpayerAgeRange } from './taxpayerAge';

export type IncomeMode = 'salary' | 'advanced';

export interface BaseIncomeStream {
  id: string;
  type: IncomeStreamType;
  amount: number;
}

export interface SalaryIncomeStream extends BaseIncomeStream {
  type: 'salary';
  frequency: 'monthly' | 'annual';
}

export interface CommutingAllowanceIncomeStream extends BaseIncomeStream {
  type: 'commutingAllowance';
  frequency: 'monthly' | '3-months' | '6-months' | 'annual';
}

export interface BonusIncomeStream extends BaseIncomeStream {
  type: 'bonus';
  month: number; // 0-11 for Jan-Dec
}

export interface BusinessIncomeStream extends BaseIncomeStream {
  type: 'business';
}

/**
 * Real estate income (不動産所得): {@link BaseIncomeStream.amount} is the annual net income
 * after necessary expenses, before the blue-filer special deduction (青色申告特別控除前の所得金額),
 * i.e. 収入金額 minus 必要経費.
 *
 * When negative, loss-netting (損益通算, 所法69条) against other aggregate income is permitted,
 * subject to:
 * - 措法41条の4: Disallowing loss attributable to interest on debt used to acquire land ({@link landDebtInterest}).
 * - 措法41条の4の3: Disallowing loss from foreign used buildings attributable to depreciation ({@link foreignUsedBuildingDepreciation}).
 */
export interface RealEstateIncomeStream extends BaseIncomeStream {
  type: 'realEstate';
  /**
   * Where the real estate is located. Determines whether income is domestic or foreign-source (所法95条④五).
   * - 'domestic' — Property located in Japan.
   * - 'foreign' — Property located outside Japan (国外源泉所得).
   */
  location: 'domestic' | 'foreign';
  /**
   * Foreign income tax (外国所得税) paid abroad on foreign real estate income, inside {@link BaseIncomeStream.amount}.
   * 0 unless {@link location} is 'foreign'. Credited within the limits of the foreign tax credit (所法95条).
   */
  foreignTax: number;
  /**
   * 土地等を取得するために要した負債の利子の額 (措法41条の4).
   * When net income is negative, the loss attributable to interest on loans for acquiring land is
   * disallowed from loss netting against other income. Capped at the loss amount.
   * Relevant only when {@link BaseIncomeStream.amount} is negative.
   */
  landDebtInterest?: number;
  /**
   * 国外中古建物の減価償却費等の特例 (措法41条の4の3).
   * Shortened useful life depreciation expense for foreign used buildings (簡便法等による減価償却費).
   * When the property has a net loss, loss up to this amount is disallowed from loss netting against other income.
   * Relevant only when {@link location} is 'foreign' and {@link BaseIncomeStream.amount} is negative.
   */
  foreignUsedBuildingDepreciation?: number;
}

export interface MiscellaneousIncomeStream extends BaseIncomeStream {
  type: 'miscellaneous';
}

export type PublicPensionTreatyCredit = 'unavailable' | 'available';

/**
 * Public pension income (公的年金等): {@link BaseIncomeStream.amount} is the gross annual
 * amount received (公的年金等の収入金額), before withholding. The public pension deduction (公的年金等控除)
 * is applied by the calculation, using the taxpayer's age range for the 65 boundary.
 */
export interface PublicPensionIncomeStream extends BaseIncomeStream {
  type: 'publicPension';
  /**
   * The system paying the pension. 'foreign' is a pension under a foreign country's
   * social-insurance system; a pension under a Japanese system is 'domestic' even when it is
   * paid abroad.
   */
  payerDomicile: 'domestic' | 'foreign';
  /**
   * Whether foreign tax credit in Japan is available for the pension under an
   * applicable tax treaty or domestic rules. Applies when {@link payerDomicile} is 'foreign'.
   * - 'unavailable' — Foreign tax credit is unavailable in Japan (the general treaty rule for most
   *   countries such as the US and UK, as well as cases where the foreign country provides the
   *   credit). Not foreign-source income for the Foreign Tax Credit limit (所法95条⑥).
   * - 'available' — The treaty permits the foreign country to tax the pension at source and
   *   Japan credits the foreign tax (e.g. Canada, Germany, or countries without a treaty).
   */
  treatyCredit?: PublicPensionTreatyCredit;
  /**
   * Foreign tax (外国所得税) withheld abroad on the pension, inside {@link amount}; 0 unless
   * {@link payerDomicile} is 'foreign' and {@link treatyCredit} is 'available'. Public pension income
   * with available foreign tax credit is credited within the limits of the foreign tax credit, see
   * {@link import("../utils/foreignTaxCredit").calculateForeignTaxCredit}.
   */
  foreignTax: number;
}

export interface StockCompensationIncomeStream extends BaseIncomeStream {
  type: 'stockCompensation';
  issuerDomicile: 'foreign' | 'domestic';
}

/**
 * How the dividends that go on the return are taxed — one election for all of them, not one per
 * entry. 措法8条の4② applies 申告分離課税 only where the return elects it for the year's
 * 特定上場株式等の配当等, and withdraws it from every other such dividend once one of them is
 * taxed under 所法22条 (総合課税); NTA No.1330 puts it as 申告分離課税の選択は、確定申告する
 * 上場株式等の配当所得の全額についてしなければなりません. 申告不要 is different: 措法8条の5 grants
 * it per payment, so each entry chooses that for itself — {@link DividendsIncomeStream.isReported}.
 * - `separate` — 申告分離課税 (措法8条の4①): 15% + 復興特別所得税 and 5%, apart from the
 *   progressive brackets; what makes 損益通算 with a reported 譲渡損失 available; no 配当控除.
 * - `aggregate` — 総合課税: 配当所得 inside 総所得金額 (所法22条②一), taxed in the progressive
 *   brackets. The 配当控除 (所法92, 地方税法附則5条) is not yet modelled, so for a dividend from a
 *   domestic company the tax under this election is overstated. Open to 配当等 proper (剰余金の
 *   配当 and 公募株式投資信託の分配金) only: 特定公社債の利子 is 利子所得 that 措法8条の4① taxes
 *   apart from the brackets with no 総合課税 election.
 *
 * A share sale has no such election — 措法37条の11 taxes a reported sale under 申告分離課税 and
 * nothing else — and interest none at all: 措法3条① makes 源泉分離課税 the final treatment of the
 * 一般利子等 国内において支払を受けるべき, while interest paid outside Japan is taxed in the
 * brackets with no election either, see {@link InterestIncomeStream}.
 */
export type ReportedDividendsTaxation = 'separate' | 'aggregate';

/** The election in force until one is made — see {@link TakeHomeInputs.reportedDividendsTaxation}. */
export const DEFAULT_REPORTED_DIVIDENDS_TAXATION: ReportedDividendsTaxation = 'separate';

/**
 * One 特定口座（源泉徴収あり）for the year, as its 特定口座年間取引報告書 states it. The account is
 * the unit the law uses: 申告不要 is chosen per account for its sales (措法37条の11の5①) and for
 * the dividends received into it (措法37条の11の6⑨), and the broker nets the year's loss against
 * those dividends before withholding (⑥⑦).
 */
export interface WithholdingAccountIncomeStream {
  id: string;
  type: 'withholdingAccount';
  /** 譲渡損益 for the year, net of costs; negative for a net loss. */
  capitalGains: number;
  /**
   * 配当等 received into the account (源泉徴収選択口座内配当等), before withholding, foreign tax
   * included. Dividends on the same shares taken by bank transfer or 配当金領収証 are outside the
   * account and belong in a {@link DividendsIncomeStream}.
   */
  dividends: number;
  /**
   * The part of {@link dividends} on the report's 国外株式又は国外投資信託等 row, foreign tax
   * included: dividends from companies and funds established outside Japan, which are
   * foreign-source income (所法95条④七).
   */
  foreignDividends: number;
  /**
   * The report's 外国所得税の額 column: foreign tax withheld on {@link foreignDividends}. The broker
   * charges the Japanese withholding on the dividends after it (措法9条の2③) and nets the year's
   * loss against that amount (措法37条の11の6⑥).
   */
  foreignTax: number;
  /** Whether the account's sales are on the return; false is 申告不要 (措法37条の11の5①). */
  reportsCapitalGains: boolean;
  /**
   * Whether the account's dividends are on the return. Has to be true when a reported loss
   * reduced their withholding (措法37条の11の6⑩) — see
   * {@link import("../utils/investmentReporting").withholdingAccountDividendsMustBeReported}.
   */
  reportsDividends: boolean;
}

/**
 * 株式等に係る譲渡所得等の金額 for the year from a sale outside a 特定口座（源泉徴収あり）, net of
 * acquisition and transfer costs. {@link BaseIncomeStream.amount} may be negative (譲渡損失). Such
 * a sale is always reported: 措法37条の11の5① grants 申告不要 only to a 源泉徴収選択口座, which is
 * a {@link WithholdingAccountIncomeStream} instead. A reported loss here is netted against the
 * year's other reported gains, and what remains is 損益通算 against reported dividends only where
 * the sale qualifies — see {@link account}.
 */
export interface CapitalGainsIncomeStream extends BaseIncomeStream {
  type: 'capitalGains';
  /**
   * 上場株式等 (措法37条の11) or 一般株式等, which 措法37条の10① defines as 株式等 other than
   * those. Only 'listed' is supported: the two are separate 分離課税 classes that cannot offset
   * each other, so a 一般株式等 amount needs a calculation of its own rather than joining this one.
   */
  shareType: 'listed' | 'other';
  /**
   * The account the shares were sold from. A sale outside Japan is not 売委託 to a licensed
   * 金融商品取引業者, which 措法37条の12の2②一〜三 requires of a loss before it is
   * 上場株式等に係る譲渡損失の金額, so a loss in a 'foreign' account nets against the year's
   * other reported gains and no further: it neither offsets 配当等 nor carries forward. A
   * 特定口座（源泉徴収なし）and a 一般口座 differ only in who computes the figures, so they share
   * an option.
   */
  account: 'domesticNoWithholding' | 'foreign';
}

/**
 * 配当等: gross dividends, before every tax withheld on them in Japan or abroad, including
 * 公募株式投資信託の分配金 and 特定公社債の利子, received outside a 特定口座（源泉徴収あり）— a
 * dividend received into such an account is a {@link WithholdingAccountIncomeStream} instead. Under
 * 申告分離課税 the 損益通算 of 措法37条の12の2① nets a qualifying reported loss against this; under
 * 総合課税 nothing nets against it — 措法37条の12の2① offsets a loss only against the 配当所得等
 * that elected 措法8条の4.
 */
export interface DividendsIncomeStream extends BaseIncomeStream {
  type: 'dividends';
  /**
   * Whether the payer is 上場株式等, whose 配当等 措法8条の4 taxes separately from the
   * progressive brackets, or 一般株式等. Only 'listed' is supported: a 一般株式等 dividend is
   * 総合課税 unless it is a 少額配当 (措法8条の5①一), so it belongs in the brackets instead.
   */
  shareType: 'listed' | 'other';
  /**
   * Where the dividend is paid. 'domestic' is paid in Japan, or paid abroad through a Japanese
   * broker acting as 支払の取扱者, so Japanese tax was withheld and 申告不要 is available per
   * payment (措法8条の5①④, 9条の2⑤). 'abroad' is received outside Japan with no Japanese
   * handler — a foreign brokerage account, for example — which 措令4条の3②五・六 exclude from
   * 申告不要, so {@link isReported} has to be true.
   */
  paymentChannel: 'domestic' | 'abroad';
  /**
   * Whether the dividend goes on the return. False is 申告不要, which 措法8条の5 grants per
   * payment on the withholding alone, only for a 'domestic' {@link paymentChannel}. True puts it
   * on the return, where it is taxed under the election made once for every reported dividend,
   * {@link ReportedDividendsTaxation}. The amount is taken as the 配当所得 (所法24条②:
   * 収入金額 less the 負債利子 on money borrowed to buy the shares, which is not modelled).
   */
  isReported: boolean;
  /**
   * Where the company or fund paying the dividend is established. 'foreign' is a company or fund
   * established outside Japan, whose dividend is foreign-source income (所法95条④七) and can have
   * foreign tax withheld ({@link foreignTax}). A Japanese fund that invests abroad is 'domestic':
   * its distributions are not foreign-source, and the foreign tax its holdings paid is relieved
   * inside the distribution by a different credit (分配時調整外国税相当額控除, 所法93条), which is
   * not modelled.
   */
  issuerDomicile: 'domestic' | 'foreign';
  /**
   * Foreign tax (外国所得税) withheld abroad on the dividend, inside {@link amount}; 0 unless
   * {@link issuerDomicile} is 'foreign'. Left to withholding, the Japanese withholding is charged
   * on the dividend after it (措法9条の2③) and it is not credited; reported, it is credited within
   * the limits of the foreign tax credit, see
   * {@link import("../utils/foreignTaxCredit").calculateForeignTaxCredit}.
   */
  foreignTax: number;
}

/**
 * 利子所得 as 所法23条① defines it — the interest on 公社債 and 預貯金, and distributions from
 * 合同運用信託, 公社債投資信託 and 公募公社債等運用投資信託 — gross before withholding. Interest
 * outside that definition is not 利子所得 at all: interest on money lent privately, for one, is
 * 雑所得, is not withheld, and has to be reported, so it belongs in
 * {@link MiscellaneousIncomeStream} instead.
 */
export interface InterestIncomeStream extends BaseIncomeStream {
  type: 'interest';
  /**
   * Where the interest is paid.
   * - `domestic` — 国内において支払を受けるべき一般利子等, which 措法3条① settles by
   *   源泉分離課税 at 15% plus the 復興特別所得税 and 5% 住民税, with no election and nothing to
   *   report. Interest paid outside Japan on a 公社債 or 公社債投資信託 but handed over by a
   *   Japanese 支払の取扱者 is settled the same way (措法3条の3①) and belongs here too.
   * - `foreign` — received with no Japanese payer or 支払の取扱者, interest on a deposit at a
   *   foreign bank for example. 措法3条① does not reach it, so nothing is withheld in Japan and
   *   所法22条②一 counts the whole receipt (所法23条②) in 総所得金額, taxed in the progressive
   *   brackets and at the 住民税 所得割 rate with the other income. Interest on a foreign bond or
   *   a deposit abroad is foreign-source income (所法95条④六), so the foreign tax withheld on it
   *   ({@link foreignTax}) is credited within the limits of the foreign tax credit (外国税額控除).
   */
  payerDomicile: 'domestic' | 'foreign';
  /**
   * Foreign tax (外国所得税) withheld abroad on the interest, inside {@link amount}; 0 unless
   * {@link payerDomicile} is 'foreign'.
   */
  foreignTax: number;
}

/**
 * Temporary income (一時所得, Income Tax Act Art. 34): non-recurring, non-compensatory income
 * such as life insurance maturity/surrender lump sums, prizes, sweepstakes, or horse-racing
 * payouts. Multiple temporary income entries in the same calendar year are pooled before the
 * shared ¥500,000 annual special deduction (特別控除, Art. 34(3)), allowing internal offsetting
 * (内部通算) between gains and losses from payouts in the same year, and ½ of any positive net
 * balance enters 総所得金額 (Art. 22(2)(ii)).
 *
 * Direct expenses ({@link directExpenses}) cannot be claimed when {@link grossReceipts} is ¥0
 * (e.g. an expired term policy with no payout cannot offset other temporary income).
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm
 * @see https://www.nta.go.jp/law/shitsugi/shotoku/02/04.htm — 一時所得内の内部通算の可否
 */
export interface TemporaryIncomeStream {
  id: string;
  type: 'temporary';
  /** Gross receipts (総収入金額) in yen; must be ≥ 0. */
  grossReceipts: number;
  /** Direct expenses incurred to obtain the income (収入を得るために支出した金額) in yen; must be ≥ 0. */
  directExpenses: number;
}

/**
 * Discriminated union of all supported income streams.
 *
 * To add a new stream type, define its interface and add it here. The compiler
 * enforces the remaining updates:
 * 1. Declare behavior, annual amount & validation in `INCOME_STREAM_BEHAVIOR`
 *    and handle in `dependentTestAnnualIncome` (`src/utils/incomeStreams.ts`).
 * 2. Declare presentation metadata in `INCOME_STREAM_CATALOG` (`incomeStreamCatalog.ts`).
 * 3. Implement its form in `src/components/TakeHomeCalculator/Income/forms/` and
 *    register it in `STREAM_FORM_COMPONENTS` (`IncomeStreamForm.tsx`).
 * 4. Add card summary handling in `getStreamDescription` and `getStreamCardPrimaryAmount`
 *    (`IncomeDetailsModal.tsx`).
 * 5. Handle calculation in `calculateIncomeBreakdown` (`incomeBreakdown.ts`),
 *    wire into `taxCalculations.ts` if needed, and handle charting in
 *    `generateChartData` (`chartConfig.ts`).
 */
export type IncomeStream =
  | SalaryIncomeStream
  | BonusIncomeStream
  | BusinessIncomeStream
  | RealEstateIncomeStream
  | MiscellaneousIncomeStream
  | TemporaryIncomeStream
  | PublicPensionIncomeStream
  | CommutingAllowanceIncomeStream
  | StockCompensationIncomeStream
  | WithholdingAccountIncomeStream
  | CapitalGainsIncomeStream
  | DividendsIncomeStream
  | InterestIncomeStream;

export type IncomeStreamType = IncomeStream['type'];

/**
 * The net 分離課税 amounts that enter 合計所得金額 (措法8条の4③一, 37条の10⑥一 as 37条の11⑥
 * applies it): each class after 損益通算, never negative.
 */
export interface SeparateNetIncome {
  capitalGains: number;
  dividends: number;
}

/** Investment income reported under 申告分離課税 and how the return taxes it. */
export interface SeparateTaxationReportedIncome {
  /** The reported amounts as entered, before 損益通算. */
  gross: {
    /** 上場株式等に係る譲渡所得等 netted across every reported sale; negative for a net loss. */
    capitalGains: number;
    /** 上場株式等の配当等 reported under 措法8条の4①. */
    dividends: number;
  };
  /** 上場株式等に係る譲渡損失の金額 deducted from the dividends (措法37条の12の2①). */
  lossOffsetAgainstDividends: number;
  /**
   * Qualifying loss left after that offset. It would carry forward for three years
   * (措法37条の12の2⑤).
   */
  unabsorbedQualifyingLoss: number;
  /**
   * Loss realized in a foreign account that the year's reported gains did not absorb. It
   * offsets nothing and is not carried forward (措法37条の12の2②, 措令25条の11の2②③).
   */
  nonQualifyingLoss: number;
  netIncome: SeparateNetIncome;
  /**
   * National taxable amounts (上場株式等に係る課税配当所得等の金額・課税譲渡所得等の金額): the
   * net amounts less the 所得控除 that 総所得金額 could not absorb, each floored to ¥1,000.
   */
  taxable: SeparateNetIncome;
  /**
   * 15% of the taxable total (措法8条の4①, 37条の11①), before the 復興特別所得税 that the
   * total income tax applies to it together with the aggregate tax.
   */
  nationalIncomeTaxBase: number;
}

/**
 * Tax withheld at source on investment income that is 申告不要 (not reported on the return).
 * Unlike withholding on salary or other income — a prepayment reconciled against the progressive
 * brackets at 年末調整/確定申告, and so never itself shown — 申告不要 investment income has no
 * further step: 措法8条の4①・37条の11① tax it at the flat rate as the complete treatment, so what
 * is withheld IS the final tax liability. This holds only while a stream is 申告不要; a reported
 * (申告分離課税) stream's tax is an assessed amount, not a withholding, and should not be modeled
 * through this type.
 *
 * 所得税 15.315% + 住民税 5% (措法9条の3, 3条①, 8条の4; 地方税法71条の28〔配当割〕,
 * 71条の49〔株式等譲渡所得割〕, 71条の6〔利子割〕).
 */
export interface WithheldInvestmentTax {
  national: number;
  residence: number;
  total: number;
}

/** The part of one withholding designated account left to withholding, and what it is taxed on. */
export interface WithheldAccountBase {
  /** One-based position among the withholding designated account entries, as the entries are listed. */
  position: number;
  /** The account's sales left to withholding; 0 when the sales are reported. */
  capitalGains: number;
  /** The account's dividends left to withholding; 0 when the dividends are reported. */
  dividends: number;
  /** Foreign tax withheld on {@link dividends}; absent when 0 or when the dividends are reported. */
  foreignTax?: number;
  /**
   * {@link import("../utils/investmentIncome").withholdingAccountBase} of the three: the dividends
   * after the foreign tax, with the loss netted against them in the same account only, never
   * below zero.
   */
  base: number;
}

/**
 * Investment income left to withholding (申告不要): the amounts, what the withholding is charged
 * on entry by entry, and the tax. Accounts do not net with each other, so a loss left over in one
 * does not reduce the base of another; {@link accounts} shows each account's own base so a display
 * can explain a tax that differs from the rate times {@link received}.
 */
export interface WithholdingOnlyInvestmentIncome {
  /** The withholding designated accounts with an amount left to withholding, in entry order. */
  accounts: WithheldAccountBase[];
  /**
   * Dividends left to withholding outside a withholding designated account, gross; taxed after
   * the foreign tax, {@link dividendsForeignTax}.
   */
  dividends: number;
  /**
   * Foreign tax withheld on {@link dividends}: the Japanese withholding is charged on the
   * dividends after it (措法9条の2③). Absent when 0.
   */
  dividendsForeignTax?: number;
  /** Interest paid in Japan; taxed in full. */
  interest: number;
  /**
   * Every amount left to withholding, summed as received: the accounts' sales and dividends plus
   * {@link dividends} and {@link interest}, foreign tax included. Negative when a loss exceeds the
   * rest.
   */
  received: number;
  /**
   * The foreign tax withheld on the dividends left to withholding, in the accounts and outside
   * them. It is not credited against Japanese tax (措令4条の5⑫) and comes off take-home with the
   * other taxes. Absent when 0.
   */
  foreignTax?: number;
  /**
   * The accounts' bases plus {@link dividends} after {@link dividendsForeignTax} and
   * {@link interest}: what the rates apply to.
   */
  taxedAmount: number;
  tax: WithheldInvestmentTax;
}

/**
 * Investment income reported under 総合課税, as entered: part of 総所得金額 and taxed in the
 * progressive brackets with the earned income.
 */
export interface AggregateTaxationInvestmentIncome {
  /** 配当所得 reported under the 総合課税 election; no 配当控除 (not yet supported). */
  dividends: number;
  /**
   * 利子所得 paid outside Japan: no Japanese tax was withheld on it, so the whole receipt is
   * reported. The foreign tax withheld on it is credited through
   * {@link TakeHomeResults.foreignTaxCredit}.
   */
  interest: number;
}

/** Investment income that goes on the tax return, by how the return taxes it. */
export interface ReportedInvestmentIncome {
  /** Present when any amount is reported under 申告分離課税. */
  separate?: SeparateTaxationReportedIncome | undefined;
  /** Present when any amount is reported under 総合課税. */
  aggregate?: AggregateTaxationInvestmentIncome | undefined;
}

/**
 * User input for the home loan tax credit (住宅ローン控除).
 */
export interface HomeLoanTaxCreditInput {
  /**
   * Calendar year the user first moved into the residence. Drives the cohort
   * lookup for the residence-tax spillover cap and the income-eligibility limit.
   */
  moveInYear: number;
  /**
   * The full calculated annual credit (住宅借入金等特別控除可能額) in yen — i.e.
   * year-end loan balance × the credit rate, up to the home's qualifying maximum.
   * This is the 控除可能額 (E2 on the 源泉徴収票), NOT the already-applied amount
   * (E1 / 住宅借入金等特別控除の額), which is capped at the prior year's income tax.
   */
  creditAmount: number;
  /**
   * Whether the home was a 特定取得 — acquired under the 8%/10% consumption tax (a new build,
   * or a pre-owned home bought from a business). A non-特定取得 (e.g. a pre-owned home bought from
   * a private individual, with no consumption tax) uses a lower residence-tax spillover cap.
   * Only affects the 2014–2021 move-in cohort (特定取得 → 7%/¥136,500; non-特定取得 → 5%/¥97,500);
   * 2022+ move-ins use 5%/¥97,500 regardless. Defaults to true (特定取得) when omitted.
   */
  isTokuteiShutoku?: boolean;
}

/** Computed application of the home loan tax credit. */
export interface HomeLoanTaxCreditResult {
  /**
   * The credit available to apply this year (yen). Sum of {@link appliedToIncomeTax},
   * {@link appliedToResidenceTax}, and {@link unusedCredit}. Zero when the taxpayer is
   * ineligible (income over the cohort limit, or an unsupported move-in year), so it may
   * be less than the entered 控除可能額 in that case.
   */
  availableCredit: number;
  /** Portion applied against national income tax. */
  appliedToIncomeTax: number;
  /** Portion that spilled over and was applied against the residence-tax 所得割. */
  appliedToResidenceTax: number;
  /** Credit that could not be applied because of caps (informational). */
  unusedCredit: number;
  /**
   * The residence-tax spillover ceiling for the year, exposed so the UI can explain
   * why a credit may not be fully usable: the credit can reduce residence tax
   * by at most `applied` = min(flatCap 定額限度, incomeRateCap 定率限度, residenceIncomeBasedCap).
   */
  residenceTaxSpilloverCap?: {
    /** The binding cap actually used: min(flatCap, incomeRateCap, residenceIncomeBasedCap). */
    applied: number;
    /** 定額限度 — the cohort flat cap (¥97,500 or ¥136,500). */
    flatCap: number;
    /** 定率限度 — floor(課税総所得金額等 × cohort rate). */
    incomeRateCap: number;
    /**
     * The residence-tax income-based portion (所得割) levied before the credit — the pool the
     * spillover is deducted from. Zero when residence tax is 非課税 or only 均等割 is levied,
     * which makes the whole spillover unusable however much statutory headroom remains.
     */
    residenceIncomeBasedCap: number;
  };
  /** Human-readable warnings: out-of-period, income exceeds limit, etc. */
  warnings: ReadonlyArray<string>;
}

/**
 * Foreign tax for the foreign tax credit (外国税額控除) that no income entry holds. Tax withheld at
 * source belongs on the income entry it was withheld from, and the entries also supply the
 * foreign-source income; this input exists because tax paid with a foreign tax return counts in
 * the year the return is filed, not in the year of the income it was charged on. Named like
 * {@link HomeLoanTaxCreditInput}, whose input and result share one field name.
 */
export interface ForeignTaxCreditInput {
  /**
   * Creditable 外国所得税 paid with a foreign tax return filed this year, a US return for example.
   * For a US citizen, only the part Article 23(3)(a) of the Japan–US tax treaty lets Japan credit.
   */
  foreignTaxOnTaxReturn: number;
}

/** One amount per tax the foreign tax credit comes off, in the order the credit is applied. */
export interface ForeignTaxCreditAmounts {
  /** 所得税 (所法95条①). */
  incomeTax: number;
  /** 復興特別所得税 (復興財確法14条①). */
  reconstructionSurtax: number;
  /** 道府県民税 (地方税法37条の3). */
  prefecture: number;
  /** 市町村民税 (地方税法314条の8). */
  city: number;
}

/**
 * Preliminary foreign tax credit (外国税額控除) result computed against the statutory limits alone.
 * Evaluated before residence tax is calculated; see {@link ForeignTaxCreditResult} for the final
 * result after residence-tax 所得割 clamping.
 */
export interface StatutoryForeignTaxCreditResult {
  /**
   * F: the creditable foreign tax, on the reported entries and the foreign pensions plus the tax
   * paid with a foreign tax return.
   */
  foreignTax: number;
  /**
   * The foreign-source income of the reported entries and the foreign pensions — see
   * {@link import("../utils/incomeBreakdown").foreignPensionSourceIncome} for the pensions' part.
   */
  foreignSourceIncome: number;
  /** A, 調整国外所得金額: {@link foreignSourceIncome} capped at {@link totalIncome}. */
  adjustedForeignSourceIncome: number;
  /**
   * T, 所得総額: the year's income before carried-forward losses, the separately taxed classes
   * included. No carry-forward is modelled, so this is {@link TakeHomeResults.totalNetIncome}.
   */
  totalIncome: number;
  /** B, 所得税額: after the home loan tax credit, before the 復興特別所得税. */
  incomeTax: number;
  /** 控除限度額 for each tax. */
  limit: ForeignTaxCreditAmounts;
  /**
   * What is credited against each tax up to the statutory limits. The residence parts are before
   * the cap at each side's 所得割; {@link ResidenceTaxDetails.foreignTaxCredit} holds what the
   * 所得割 absorbed.
   */
  credit: ForeignTaxCreditAmounts;
  /**
   * 控除限度超過額: foreign tax above every statutory limit (所法95条①②; 地方税法施行令7条の19②,
   * 48条の9の2②).
   */
  statutoryExcess: number;
}

/**
 * The foreign tax credit (外国税額控除) for the year — see
 * {@link import("../utils/foreignTaxCredit").calculateForeignTaxCredit} for the statutory rules.
 */
export interface ForeignTaxCreditResult extends StatutoryForeignTaxCreditResult {
  /** The part of {@link foreignTax} paid with a foreign tax return; absent when none was. */
  manualForeignTax?: number;
  /**
   * 控除不足額: residence foreign tax credit within the statutory limit that could not be absorbed
   * because the income-based portion (所得割) was smaller than the limit (地方税法施行令7条の19⑧,
   * 48条の9の2⑨).
   */
  unabsorbedResidenceCredit: number;
  /**
   * Total foreign tax that cannot be credited this year: statutoryExcess + unabsorbedResidenceCredit.
   * It carries forward for up to three years in law (所法95条②③; 地方税法施行令7条の19②⑧,
   * 48条の9の2②⑨), not modelled.
   */
  uncreditedTax: number;
}

/**
 * Result of the minimum tax on high income taxpayers (特定の基準所得金額の課税の特例 / 租税特別措置法第41条の19).
 * Corresponds to Form 「特定の基準所得金額の課税の特例に関する適用判定表兼税額計算書」.
 */
export interface HighIncomeMinimumTaxResult {
  /** 基準所得金額: baseline income amount (box ⑬ on NTA calculation sheet). */
  baselineIncome: number;
  /** Statutory threshold / deduction (特別控除額: ¥330M in 2025/2026, ¥165M in 2027+). */
  threshold: number;
  /** Taxable excess above threshold (box ⑭, floored to ¥1,000). */
  taxableExcess: number;
  /** Statutory tax rate on excess (22.5% in 2025/2026, 30.0% in 2027+). */
  rate: Rate;
  /** Tax on excess: taxableExcess × rate (box ⑮). */
  taxOnExcess: number;
  /** Baseline income tax + surtax without 確定申告不要制度 (box ㉒). */
  baselineIncomeTax: number;
  /** Additional income tax under Art. 41-19 (box ㉓, added to box ㊹ on the tax return). */
  additionalIncomeTax: number;
  /** Reconstruction surtax on additional tax. */
  additionalReconstructionSurtax: number;
  /** Total additional tax (additionalIncomeTax + additionalReconstructionSurtax). */
  totalAdditionalTax: number;
}

/**
 * User input for the life insurance premium deduction (生命保険料控除). All values are
 * annual premiums paid, in yen. New-contract (新契約) categories are 2012-01-01-onward
 * policies; old-contract (旧契約) categories are pre-2012 policies. 介護医療 has no
 * old-contract equivalent.
 */
export interface LifeInsuranceInput {
  /** 一般生命保険料 — new contract (新契約). */
  generalNew: number;
  /** 介護医療保険料 — new contract only. */
  medicalCareNew: number;
  /** 個人年金保険料 — new contract (新契約). */
  pensionNew: number;
  /** 一般生命保険料 — old contract (旧契約, pre-2012). */
  generalOld?: number;
  /** 個人年金保険料 — old contract (旧契約, pre-2012). */
  pensionOld?: number;
}

/**
 * User input for the earthquake insurance premium deduction (地震保険料控除). Values are
 * annual premiums in yen.
 */
export interface EarthquakeInsuranceInput {
  /** 地震保険料 paid in the year. */
  earthquake: number;
  /** 旧長期損害保険料 — qualifying pre-2007 long-term casualty contracts (0 if none). */
  longTermOld: number;
}

/** User input for the medical expense deduction (医療費控除). Amounts in yen. */
export interface MedicalExpensesInput {
  /** Total medical expenses paid (支払った医療費の合計). */
  paid: number;
  /** Amounts reimbursed by insurance, etc. (保険金などで補填される金額). */
  reimbursed: number;
}

/**
 * Whether the taxpayer is a 寡婦 or an ひとり親, and which statutory sub-case. One field carries
 * all of them because they are mutually exclusive: a 寡婦 is defined as a woman who does not
 * qualify as an ひとり親 (所法2①三十), and its two branches partition the ways of not being
 * married.
 *
 * The mother/father split changes no deduction amount — both are ¥350,000 income tax / ¥300,000
 * residence tax. It selects the 人的控除額の差 that the residence-tax 調整控除 uses: 地方税法
 * 第314条の6第1号イ(3) gives ¥10,000 and (4) gives ¥50,000, and 地方税法施行令 assigns (3) to
 * ひとり親のうち父である者 and (4) to ひとり親のうち母である者.
 *
 * The 寡婦 split changes no amount either — it distinguishes the branches of 所法2①三十イ/ロ so
 * the calculator can check the one requirement that differs: a divorced 寡婦 (イ) must have a
 * dependent relative (扶養親族), while a bereaved one — 死別, or the husband's survival unknown
 * (ロ) — needs none.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1170.htm — 寡婦控除
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1171.htm — ひとり親控除
 */
export type WidowOrSingleParentStatus =
  | 'none'
  | 'singleParentMother'
  | 'singleParentFather'
  | 'widowDivorced'
  | 'widowBereaved';

/**
 * The taxpayer's own circumstances that carry a 人的控除 of their own, as entered in the
 * Additional Deductions & Credits modal. Every one of them is self-asserted: the calculator can
 * check the 合計所得金額 ceilings it knows and cross-check the Dependents list
 * ({@link import("../utils/personalDeductions").getPersonalCircumstanceWarnings}), but not
 * 障害者手帳 status, marital history, or 事実婚, so the modal states those requirements and
 * applies what is selected.
 */
export interface PersonalCircumstancesInput {
  /**
   * 障害者控除 for the taxpayer themselves. There is no 同居特別障害者 option here: that higher
   * amount exists only for a 同一生計配偶者 or 扶養親族 living with the taxpayer, never for the
   * taxpayer (所法79).
   * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm
   */
  disability: DisabilityLevel;
  /** 寡婦控除 / ひとり親控除 — see {@link WidowOrSingleParentStatus}. */
  widowOrSingleParent: WidowOrSingleParentStatus;
}

/**
 * Zero-value defaults for the additional-deduction inputs. The modal always shows these fields
 * (defaulting to 0), so "nothing entered" is all-zeros rather than absent — which is why these
 * inputs are required, not optional. Use these to seed form state, and spread
 * {@link EMPTY_ADDITIONAL_DEDUCTION_INPUTS} in tests to satisfy the required fields in one line.
 */
export const EMPTY_LIFE_INSURANCE: LifeInsuranceInput = {
  generalNew: 0,
  medicalCareNew: 0,
  pensionNew: 0,
};
export const EMPTY_EARTHQUAKE_INSURANCE: EarthquakeInsuranceInput = {
  earthquake: 0,
  longTermOld: 0,
};
export const EMPTY_MEDICAL_EXPENSES: MedicalExpensesInput = { paid: 0, reimbursed: 0 };
export const EMPTY_PERSONAL_CIRCUMSTANCES: PersonalCircumstancesInput = {
  disability: 'none',
  widowOrSingleParent: 'none',
};
export const EMPTY_ADDITIONAL_DEDUCTION_INPUTS = {
  lifeInsurance: EMPTY_LIFE_INSURANCE,
  earthquakeInsurance: EMPTY_EARTHQUAKE_INSURANCE,
  medicalExpenses: EMPTY_MEDICAL_EXPENSES,
  personalCircumstances: EMPTY_PERSONAL_CIRCUMSTANCES,
};

/** One line in the additional-deductions breakdown, with its per-tax amounts (yen). */
export interface AdditionalDeductionItem {
  key: 'lifeInsurance' | 'earthquakeInsurance' | 'medical';
  /** Amount deductible against national income tax. */
  national: number;
  /** Amount deductible against residence tax. */
  residence: number;
}

/**
 * Aggregated additional income deductions (所得控除) entered in the modal, beyond the
 * basic, dependent, social-insurance, and 小規模企業共済等掛金 deductions handled elsewhere. Shaped like
 * {@link DependentDeductionResults}: per-tax totals plus an itemized breakdown for display.
 * Because every member is a 物的控除, none of these affect the residence-tax 調整控除.
 */
export interface AdditionalDeductionsResult {
  /** Total deductible against national income tax (yen). */
  national: number;
  /** Total deductible against residence tax (yen). */
  residence: number;
  /** Per-item breakdown; only items contributing a positive amount are included. */
  items: AdditionalDeductionItem[];
}

/** One line in the personal-deduction breakdown, with its per-tax amounts (yen). */
export interface PersonalDeductionItem {
  /** 障害者控除 covers both 一般の障害者 and 特別障害者; the amounts distinguish them. */
  key: 'disability' | 'widow' | 'singleParent';
  /** Amount deductible against national income tax. */
  national: number;
  /** Amount deductible against residence tax. */
  residence: number;
  /** This item's 人的控除額の差 — see {@link PersonalDeductionsResult.statutoryDifference}. */
  statutoryDifference: number;
}

/**
 * The 人的控除 arising from the taxpayer's own circumstances (障害者控除・寡婦控除・ひとり親控除),
 * shaped like {@link AdditionalDeductionsResult} with one extra member. Unlike the 物的控除 in that
 * result, these are 人的控除 and so add to the residence-tax 調整控除's 人的控除額の差.
 */
export interface PersonalDeductionsResult {
  /** Total deductible against national income tax (yen). */
  national: number;
  /** Total deductible against residence tax (yen). */
  residence: number;
  /**
   * Combined 人的控除額の差 these deductions contribute to the residence-tax 調整控除
   * (地方税法第314条の6第1号イ). A statutory figure, not the arithmetic difference between the
   * national and residence amounts — the two disagree for an ひとり親（父）.
   */
  statutoryDifference: number;
  /** Per-item breakdown; only items contributing a positive amount are included. */
  items: PersonalDeductionItem[];
}

/**
 * The most recent income (tax) year the calculator has data and rules for, and the
 * default written into form state.
 *
 * Pinned deliberately rather than derived from `new Date().getFullYear()`: Japanese
 * tax-year changes are frequently not finalized until ~April of that year, and the
 * data tables (e.g. NATIONAL_BASIC_DEDUCTION_TIER_PERIODS) are newest-first lookups
 * that silently reuse the latest authored period for any later year. Rolling over
 * automatically on Jan 1 would therefore present a not-yet-implemented year using the
 * prior year's rules. Bump this when the data tables gain a newer effective year.
 */
export const DEFAULT_INCOME_YEAR = 2026;

/** Interface for the UI Form State */
export interface TakeHomeFormState {
  annualIncome: number;
  /**
   * Calendar year the income is taxed in. Single source of truth for the income year,
   * defaulted to {@link DEFAULT_INCOME_YEAR} in App. A future year-picker UI writes here.
   */
  incomeYear: number;
  incomeMode: IncomeMode;
  incomeStreams: IncomeStream[];
  /** See {@link TakeHomeInputs.reportedDividendsTaxation}. */
  reportedDividendsTaxation: ReportedDividendsTaxation;
  /** See {@link TakeHomeInputs.blueFilerDeduction}. */
  blueFilerDeduction: number;
  ageRange: TaxpayerAgeRange;
  /**
   * True when the user has switched off the calculated 介護保険料 estimate to enter the billed
   * annual amount into {@link longTermCareCategory1Premium}. Named for the manual side so that
   * the false default means "estimate", matching {@link manualSocialInsuranceEntry}'s
   * convention. Ignored below age 65 and under manual social insurance entry.
   */
  longTermCareCategory1ManualEntry: boolean;
  /**
   * Annual 介護保険料 billed directly to a 第1号被保険者 (ages 65 and over), from the
   * June-July 介護保険料決定通知書. Read only when {@link longTermCareCategory1ManualEntry}
   * is on; 0 when nothing has been entered. Required (rather than optional) because it
   * backs a controlled number field, matching {@link manualSocialInsuranceAmount}, which
   * is likewise only meaningful when a sibling field says so.
   */
  longTermCareCategory1Premium: number;
  region: string;
  healthInsuranceProvider: HealthInsuranceProviderId;
  /**
   * Request the National Pension contribution full exemption (国民年金保険料の全額免除).
   * Only takes effect when the National Pension applies (NHI provider) and the income test
   * passes; the toggle is only rendered while eligible, and a stale `true` at higher income
   * is a no-op in the calculation.
   */
  nationalPensionExemption: boolean;
  dependents: Dependent[];
  dcPlanContributions: number;
  manualSocialInsuranceEntry: boolean;
  manualSocialInsuranceAmount: number;
  customEHIRates?: CustomEmployeesHealthInsuranceRates | undefined;
  savedIncomeStreams: IncomeStream[];
  homeLoanTaxCredit?: HomeLoanTaxCreditInput | undefined;
  /** See {@link TakeHomeInputs.foreignTaxCredit}. */
  foreignTaxCredit?: ForeignTaxCreditInput | undefined;
  lifeInsurance: LifeInsuranceInput;
  earthquakeInsurance: EarthquakeInsuranceInput;
  medicalExpenses: MedicalExpensesInput;
  personalCircumstances: PersonalCircumstancesInput;
  /** How household NHI premiums are attributed to the taxpayer */
  nhiPaymentAttribution?: NHIPaymentAttribution | undefined;
  /**
   * Explicit municipality/region override for household NHI when the taxpayer is on another
   * provider (e.g. Employees' Health Insurance) while household members are on NHI. When absent,
   * {@link resolveEffectiveNHIRegion} defaults to `region` if it is a known NHI region, else Tokyo.
   */
  nhiHouseholdRegion?: string | undefined;
}

/** Interface for Calculation Logic (clean, normalized inputs) */
export interface TakeHomeInputs {
  incomeStreams: IncomeStream[];
  /**
   * The one election that taxes every reported dividend among {@link incomeStreams} — see
   * {@link ReportedDividendsTaxation}. Absent means {@link DEFAULT_REPORTED_DIVIDENDS_TAXATION}.
   */
  reportedDividendsTaxation?: ReportedDividendsTaxation | undefined;
  /**
   * The blue-filer special deduction (青色申告特別控除) elected for the return: 0, 100_000, 550_000, or 650_000.
   * Shared between real estate income (不動産所得) and business income (事業所得) under
   * Special Tax Measures Act Art. 25-2 (措法25条の2). Applied to real estate income first, and any
   * remaining deduction to business income. Absent means 0.
   *
   * Note: When claiming the ¥550,000 or ¥650,000 deduction solely for real estate income (without business
   * income), the real estate rental activity must be conducted at business scale (事業的規模, generally
   * 5 buildings or 10 units / 5棟10室 standard under 措法25条の2③ and 所基通26-9); otherwise the maximum
   * real estate deduction is ¥100,000.
   */
  blueFilerDeduction?: number | undefined;
  ageRange: TaxpayerAgeRange;
  /** See {@link TakeHomeFormState.longTermCareCategory1ManualEntry}. Absent means false. */
  longTermCareCategory1ManualEntry?: boolean | undefined;
  /** See {@link TakeHomeFormState.longTermCareCategory1Premium}. Absent means 0. */
  longTermCareCategory1Premium?: number | undefined;
  region: string;
  healthInsuranceProvider: HealthInsuranceProviderId;
  /** See {@link TakeHomeFormState.nationalPensionExemption}. Absent means not requested. */
  nationalPensionExemption?: boolean | undefined;
  dependents: Dependent[];
  dcPlanContributions: number;
  manualSocialInsuranceEntry: boolean;
  manualSocialInsuranceAmount: number;
  customEHIRates?: CustomEmployeesHealthInsuranceRates | undefined;
  /**
   * Calendar year the income is taxed in. Required: every caller threads it through from
   * {@link TakeHomeFormState.incomeYear} (defaulted to {@link DEFAULT_INCOME_YEAR}), so the
   * calculation never has to fall back to a guessed year.
   */
  incomeYear: number;
  homeLoanTaxCredit?: HomeLoanTaxCreditInput | undefined;
  /**
   * Foreign tax paid with a foreign tax return, for the foreign tax credit beside the foreign tax
   * on the income entries. Absent means none.
   */
  foreignTaxCredit?: ForeignTaxCreditInput | undefined;
  lifeInsurance: LifeInsuranceInput;
  earthquakeInsurance: EarthquakeInsuranceInput;
  medicalExpenses: MedicalExpensesInput;
  personalCircumstances: PersonalCircumstancesInput;
  /**
   * Annual Furusato Nozei donation amount (ふるさと納税の寄附金額) in yen. When positive, the
   * engine derives and applies both the national income tax donation deduction (寄附金控除) and
   * the residence tax donation credit (寄附金税額控除: 基本控除 + 特例控除). Absent or 0 means no
   * donation.
   */
  furusatoDonation?: number | undefined;
  /** How household NHI premiums are attributed to the taxpayer */
  nhiPaymentAttribution?: NHIPaymentAttribution | undefined;
  /** Region used for household NHI when taxpayer is on non-NHI provider */
  nhiHouseholdRegion?: string | undefined;
}

/**
 * The employee rates entered for a custom health insurance provider, as the percentages the form
 * holds them: 4.755 is 4.755%. {@link getCustomProviderRates} reads them into premium rates, to the
 * decimal places the form accepts.
 */
export interface CustomEmployeesHealthInsuranceRates {
  healthInsuranceRate: number;
  longTermCareRate: number;
}

export interface RealEstateResults {
  /**
   * 不動産所得, net of the 青色申告特別控除 and loss disallowance rules (措法41条の4, 41条の4の3).
   */
  netIncome: number;
  /**
   * The portion of {@link TakeHomeInputs.blueFilerDeduction} applied against 不動産所得 (措法25条の2②).
   */
  blueFilerDeduction: number;
  /**
   * The portion of real estate loss disallowed under 措法41条の4 (土地等を取得するために要した負債の利子の額).
   */
  disallowedLandDebtInterest?: number | undefined;
  /**
   * The portion of foreign real estate loss disallowed under 措法41条の4の3 (国外中古建物の減価償却費等の特例).
   */
  disallowedForeignDepreciationLoss?: number | undefined;
}

/**
 * Temporary income (一時所得) breakdown for user-entered entries, before Furusato Nozei
 * return-gift simulation.
 */
export interface TemporaryIncomeResults {
  /** Pooled gross receipts (総収入金額) across all temporary income entries (yen). */
  grossReceipts: number;
  /** Pooled direct expenses (収入を得るために支出した金額) across all entries (yen). */
  directExpenses: number;
  /** Pooled net receipts minus direct expenses before the ¥500,000 special deduction (`grossReceipts - directExpenses`; may be negative). */
  netBeforeDeduction: number;
  /** Annual special deduction applied (`min(max(0, netBeforeDeduction), ¥500,000)`). */
  specialDeduction: number;
  /** Net temporary income after the special deduction (`一時所得の金額`: `max(0, netBeforeDeduction - ¥500,000)`). */
  netIncome: number;
  /** Ordinary operating loss absorbed against netIncome before halving (所令198条). Absent when 0. */
  lossOffsetBeforeHalving?: number | undefined;
  /** Final amount included in aggregate net income (`総所得金額`): `floor(max(0, netIncome - lossOffsetBeforeHalving) / 2)`. */
  taxableAmount: number;
}

export interface TakeHomeResults {
  /**
   * The income received over the year before taxes and social insurance: net of the real costs
   * of earning it and gross of every deduction that is not a cash outflow. Salary, bonus and
   * stock compensation gross; public pension gross, before the 公的年金等控除; business,
   * miscellaneous, and real estate income after 必要経費 but before the 青色申告特別控除;
   * temporary income as receipts minus direct expenses, before the ¥500,000 special deduction
   * and ½ inclusion; and investment income as entered, whether reported under 申告分離課税 or
   * 総合課税 or settled by withholding under 申告不要 (so a 譲渡損失 reduces it), gross of any
   * foreign tax. A commuting allowance is excluded as a cost reimbursement. {@link takeHomeIncome}
   * is this amount minus social insurance and every tax on it, assessed through the return,
   * withheld at source or paid abroad — see {@link investmentIncome} for the tax withheld at
   * source and {@link foreignTaxPaid} for the foreign tax.
   *
   * The same definition is used by the 国民生活基礎調査 figure behind the chart's median and
   * percentile bands, which the survey's 用語の説明 (2025 edition, item 13「所得の種類」,
   * k-tyosa25/dl/07.pdf p. 38) defines as 雇用者所得 = 給料・賃金・賞与の合計金額 including
   * 税金や社会保険料, 事業所得 = 収入 minus 仕入原価や必要経費, and 公的年金・恩給 =
   * 支給された年金額; item 15 defines 可処分所得 as that 所得 minus taxes and social insurance
   * and calls it the equivalent of 手取り収入, which is {@link takeHomeIncome}. The 年間収入 of
   * the social insurance dependent-coverage test is a different total — the earned part plus
   * the commuting allowance and the investment receipts whatever their election
   * (dependentTestAnnualIncome in incomeStreams.ts). Totalled by totalAnnualIncomeFromStreams
   * on the input side.
   */
  annualIncome: number;
  hasEmploymentIncome: boolean;
  /**
   * The portion of {@link TakeHomeInputs.blueFilerDeduction} applied against 事業所得 (措法25条の2②).
   */
  businessBlueFilerDeduction?: number | undefined;
  /**
   * Real estate income breakdown and statutory adjustments.
   * Absent when there are no real estate streams.
   */
  realEstate?: RealEstateResults | undefined;
  nationalIncomeTax: number;
  residenceTax: ResidenceTaxDetails;
  healthInsurance: number;
  pensionPayments: number;
  employmentInsurance?: number | undefined;
  takeHomeIncome: number;
  socialInsuranceOverride?: number | undefined;
  // Bonus breakdown
  healthInsuranceOnBonus?: number;
  pensionOnBonus?: number;
  employmentInsuranceOnBonus?: number;
  // Added detailed properties
  netEmploymentIncome?: number | undefined;
  /**
   * Canonical gross employment income (給与等の収入金額): the exact figure the employment income
   * deduction (給与所得控除) and {@link netEmploymentIncome}/{@link incomeAdjustmentDeduction} are
   * derived from — salary + taxable commuting allowance + bonus + stock compensation. The UI must
   * display THIS value rather than recomputing a per-tab subset, which can understate gross and make
   * the derived deduction (gross − net − adjustment) wrong or even negative. 0 when no employment income.
   */
  grossEmploymentIncome: number;
  /**
   * 所得金額調整控除（子ども・特別障害者等を有する者等）applied to net employment income (給与所得).
   * Subtracted after the 給与所得控除, so it lowers 合計所得金額 and the taxable income for both
   * income tax and residence tax. 0 when the taxpayer is not eligible. {@link netEmploymentIncome}
   * is already net of this amount.
   */
  incomeAdjustmentDeduction?: number | undefined;
  /**
   * 所得金額調整控除（給与所得と年金所得の双方を有する者）: up to ¥100,000 subtracted from net
   * employment income when the taxpayer has both 給与所得 and 公的年金等に係る雑所得.
   * {@link netEmploymentIncome} is already net of this amount. Absent when not applicable.
   */
  pensionIncomeAdjustmentDeduction?: number | undefined;
  /**
   * 事業所得 and 雑所得 other than public pensions, net of the 青色申告特別控除
   * ({@link businessBlueFilerDeduction}). 0 when there is no business or miscellaneous income.
   */
  netBusinessAndMiscIncome: number;
  /**
   * Temporary income (一時所得) breakdown across user-entered entries.
   * Absent when there are no temporary income streams.
   */
  temporaryIncome?: TemporaryIncomeResults | undefined;
  /** Gross public pension income (公的年金等の収入金額). Absent when there is none. */
  grossPublicPensionIncome?: number | undefined;
  /**
   * Net public pension income (公的年金等に係る雑所得): {@link grossPublicPensionIncome} minus the
   * public pension deduction (公的年金等控除). Absent when there is no public pension income.
   */
  netPublicPensionIncome?: number | undefined;
  totalNetIncome: number;
  /**
   * 通勤手当 paid over the year. Wholly non-taxable, so it is no part of 給与等の収入金額 and does
   * not reach any tax; it counts towards 報酬 for social insurance.
   */
  commutingAllowance?: number;
  /**
   * Investment income (listed-share capital gains and dividends, interest), split by the first
   * choice every entry makes: left to withholding or reported. Every amount is inside
   * {@link annualIncome} and {@link takeHomeIncome}. The amounts left to withholding are outside
   * {@link totalNetIncome} and every assessed figure, and the tax withheld on them comes off
   * take-home like any other tax; the reported amounts, under 申告分離課税 or 総合課税, are taxed
   * through the same calculation as the earned income. Absent when every amount is 0.
   */
  investmentIncome?:
    | {
        /** Present when any amount is left to withholding. */
        withheld?: WithholdingOnlyInvestmentIncome | undefined;
        /** Present when any amount is reported on the tax return. */
        reported?: ReportedInvestmentIncome | undefined;
      }
    | undefined;
  nationalIncomeTaxBasicDeduction?: number | undefined;
  taxableIncomeForNationalIncomeTax?: number | undefined;
  residenceTaxBasicDeduction?: number | undefined;
  taxableIncomeForResidenceTax?: number | undefined;
  homeLoanTaxCredit?: HomeLoanTaxCreditResult;
  /**
   * The foreign tax credit (外国税額控除), a 税額控除 against the whole return that the income tax
   * and residence tax figures are already net of. Present whenever there is creditable foreign
   * tax or foreign-source income, even when every credit is 0, so the limit can be shown before
   * any foreign tax is entered.
   */
  foreignTaxCredit?: ForeignTaxCreditResult | undefined;
  /**
   * Foreign tax paid for the year: the creditable foreign tax
   * ({@link ForeignTaxCreditResult.foreignTax}) plus the foreign tax on dividends left to
   * withholding ({@link WithholdingOnlyInvestmentIncome.foreignTax}). A tax like any other, it is
   * subtracted in {@link takeHomeIncome}. Kept here rather than under {@link investmentIncome}
   * because the tax on a foreign pension or paid with a foreign tax return can exist with no
   * investment income. Absent when 0.
   */
  foreignTaxPaid?: number;
  additionalDeductions: AdditionalDeductionsResult;
  /**
   * 障害者控除・寡婦控除・ひとり親控除 for the taxpayer themselves. Absent when none applies, so
   * the display rows can key off its presence.
   */
  personalDeductions?: PersonalDeductionsResult;
  /**
   * Residence tax income-based portion (所得割) BEFORE the home loan credit spillover, for
   * display. Not simply (post-credit 所得割 + appliedToResidenceTax): the city and prefectural
   * 所得割 are each floored to ¥100 after subtracting their share of the spillover, so the true
   * pre-credit 所得割 can differ from that sum by up to ~¥100. Taken from the pre-credit residence
   * calculation (already computed for the furusato 20% cap) so the Taxes-tab rows reconcile exactly.
   */
  residenceTaxIncomeBasedBeforeHomeLoanCredit?: number | undefined;
  /**
   * Residence tax income-based portion (所得割), both sides floored, after the home loan credit
   * and before the foreign tax credit, for display: the Taxes tab shows the foreign tax credit as
   * its own line and needs the figure it comes off. Present only when the credit reduced a 所得割.
   */
  residenceTaxIncomeBasedBeforeForeignTaxCredit?: number | undefined;
  dcPlanContributions: number;
  // Dependent deductions
  dependentDeductions: DependentDeductionResults;
  // Income tax breakdown
  nationalIncomeTaxBase?: number | undefined;
  /**
   * 復興特別所得税 before the foreign tax credit: 2.1% of the 所得税額 after the home loan credit,
   * floored to the yen as on the return.
   */
  reconstructionSurtax?: number | undefined;
  /**
   * The minimum tax on high income taxpayers (特定の基準所得金額の課税の特例 / 租税特別措置法第41条の19).
   * Present only when the taxpayer's baseline income exceeds the statutory threshold and the
   * minimum tax calculation results in additional tax.
   */
  highIncomeMinimumTax?: HighIncomeMinimumTaxResult | undefined;
  // National Health Insurance breakdown (only for non-employment income)
  nhiMedicalPortion?: number | undefined;
  nhiElderlySupportPortion?: number | undefined;
  nhiLongTermCarePortion?: number | undefined;
  nhiChildSupportPortion?: number | undefined;
  /**
   * Whether each National Health Insurance portion has stopped rising with income, which for a
   * calendar year that blends two fiscal years needs both of them at their 賦課限度額. Decided
   * where the premium is calculated, as {@link latterStageMedicalCapped} is.
   */
  nhiMedicalCapped?: boolean | undefined;
  nhiElderlySupportCapped?: boolean | undefined;
  nhiLongTermCareCapped?: boolean | undefined;
  nhiChildSupportCapped?: boolean | undefined;
  /**
   * NHI low-income reduction (均等割額・平等割額の軽減) ratio applied in each fiscal year of
   * the calendar year (0 = no reduction, 0.7 = 7割軽減). Only set when NHI is selected.
   */
  nhiReductionRatios?:
    | { prevFY: NHIPremiumReductionRatio; currFY: NHIPremiumReductionRatio }
    | undefined;
  /**
   * National Pension full exemption (全額免除) status. Only set when the National Pension
   * applies (NHI provider, automatic calculation): undefined for employee providers,
   * dependent coverage, and manual social-insurance entry.
   */
  nationalPensionExemption?:
    | { requested: boolean; eligible: boolean; applied: boolean; incomeThreshold: number }
    | undefined;
  // 後期高齢者医療制度 breakdown (only at ages 75+); the portions sum to healthInsurance
  latterStageMedicalPortion?: number | undefined;
  latterStageChildSupportPortion?: number | undefined;
  /**
   * Whether {@link latterStageMedicalPortion} has stopped rising with income, which for a
   * calendar year that blends two fiscal years needs both of them at their 賦課限度額.
   */
  latterStageMedicalCapped?: boolean | undefined;
  /**
   * Annual 介護保険料第1号 amount actually applied at ages 65+ outside manual social insurance
   * entry: the calculator's estimate, or the entered billed amount when positive. Included in
   * the social insurance deduction but not in {@link healthInsurance}.
   */
  longTermCareCategory1Premium?: number | undefined;
  /**
   * Present exactly when {@link longTermCareCategory1Premium} is the calculator's estimate
   * rather than an entered billed amount; carries the 所得段階 and 基準額 behind the figure.
   */
  longTermCareCategory1Estimate?: LongTermCareCategory1Estimate | undefined;
  /**
   * Annual household NHI premium attributed to and paid by the taxpayer when the taxpayer
   * themselves is NOT enrolled in NHI (e.g. on Employees' Health Insurance or 75+ Latter-Stage Elderly)
   * but pays the household NHI bill as 擬制世帯主. Deductible as 社会保険料控除 under 所得税法第74条.
   */
  householdNHIPremiumPaidByTaxpayer?: number | undefined;
  /**
   * Household-level National Health Insurance calculation summary and attribution breakdown.
   * Present whenever the household has at least one NHI-insured member.
   */
  nhiHousehold?: NHIHouseholdSummary | undefined;
  /**
   * Total annual National Pension (国民年金) contributions paid by the taxpayer on behalf of
   * family members sharing living expenses (生計を一にする配偶者その他の親族), deductible as
   * 社会保険料控除 under 所得税法第74条第1項・第2項第1号. Present when positive and outside manual
   * social insurance entry.
   */
  familyNationalPension?: number | undefined;
  /**
   * Per-member breakdown of {@link familyNationalPension}. Present whenever {@link familyNationalPension}
   * is positive.
   */
  familyNationalPensionBreakdown?: FamilyNationalPensionItem[] | undefined;
  // Context needed for cap detection
  salaryIncome: number; // Regular salary income (monthly * 12 or annual amount) excluding bonuses
  /** The bonus streams' amounts added up. 0 when there are none. */
  bonusIncome: number;
  healthInsuranceProvider: HealthInsuranceProviderId;
  region: string;
  ageRange: TaxpayerAgeRange;
  // Custom provider rates (percentages, e.g. 5.0 for 5%)
  customEHIRates?: CustomEmployeesHealthInsuranceRates | undefined;
}

/**
 * {@link TakeHomeResults} extended with the closed-form optimal Furusato Nozei donation limit,
 * computed in a single calculation pass without running post-donation simulations.
 */
export interface TakeHomeResultsWithFurusatoLimit extends TakeHomeResults {
  /** Calculated optimal Furusato Nozei donation limit (~¥2,000 out-of-pocket ceiling) in yen. */
  furusatoLimit: number;
}

/**
 * {@link TakeHomeResults} extended with the full Furusato Nozei simulation details (tax-return
 * reductions, gift temporary income effect, and One-Stop comparison).
 */
export interface TakeHomeResultsWithFurusato extends TakeHomeResults {
  furusatoNozei: FurusatoNozeiDetails;
}

/**
 * Summary of a family member's National Pension contribution paid by the taxpayer
 */
export interface FamilyNationalPensionItem {
  id: string;
  relationship: Dependent['relationship'];
  amount: number;
  isCustomAmount: boolean;
}

export interface ResidenceTaxDetails {
  taxableIncome: number; // 市町村民税の課税標準額
  cityProportion: Rate;
  prefecturalProportion: Rate;
  residenceTaxRate: Rate;
  basicDeduction: number;
  personalDeductionDifference: number; // 人的控除額の差 - difference between national and residence tax personal deductions
  city: {
    cityTaxableIncome: number;
    cityAdjustmentCredit: number;
    cityIncomeTax: number;
    cityPerCapitaTax: number;
  };
  prefecture: {
    prefecturalTaxableIncome: number;
    prefecturalAdjustmentCredit: number;
    prefecturalIncomeTax: number;
    prefecturalPerCapitaTax: number;
  };
  perCapitaTax: number;
  forestEnvironmentTax: number; // 森林環境税
  totalResidenceTax: number;
  /**
   * Set when the result is non-taxable under 地方税法第295条第1項第2号 or municipal non-taxable
   * thresholds (均等割非課税限度額), naming the status or reason that applied, so the display can
   * explain the zero rows without re-deriving the rule.
   */
  nonTaxableStatus?: NonTaxableResidenceTaxStatus;
  /**
   * The total net income limit (合計所得金額の限度額) below which residence tax is not levied.
   * For statutory statuses (地方税法第295条第1項第2号), this is fixed at ¥1,350,000.
   * For municipal thresholds (均等割非課税限度額), this is the computed perCapitaLimit.
   */
  nonTaxableLimit?: number;
  /**
   * The 所得割 on investment income reported under 申告分離課税, which {@link city} and
   * {@link prefecture} already include. Present only when 所得割 is levied and an amount is
   * reported.
   */
  separate?: ResidenceTaxSeparateDetails;
  /**
   * The foreign tax credit each side's 所得割 absorbed: the credit capped at that side's 所得割
   * after the 調整控除 and the home loan credit, before the ¥100 floor. {@link city} and
   * {@link prefecture} are already net of it. Present only when an amount was applied.
   */
  foreignTaxCredit?: Pick<ForeignTaxCreditAmounts, 'city' | 'prefecture'>;
}

/**
 * The 税額控除 that come off the residence tax 所得割 after the 調整控除, in the order the
 * calculation applies them: the home loan credit's spillover, split 60/40 between the sides, then
 * the foreign tax credit (地方税法37条の3, 314条の8), one amount per side.
 */
export interface ResidenceTaxCredits {
  /** The home loan tax credit's spillover to residence tax. */
  homeLoan: number;
  /** The foreign tax credit for each side, before the cap at that side's 所得割. */
  foreignTax?: Pick<ForeignTaxCreditAmounts, 'city' | 'prefecture'>;
  /** Furusato Nozei donation tax credit (basic + special) for each side. */
  furusato?: { city: number; prefecture: number };
}

/**
 * No residence-tax credit. Kept here rather than in residenceTax.ts: that module and
 * taxCalculations.ts import each other, and the zero-income default result runs the furusato
 * calculation while the two are still loading, so a default parameter value defined in either of
 * them could still be uninitialised when it is read.
 */
export const NO_RESIDENCE_TAX_CREDITS: ResidenceTaxCredits = { homeLoan: 0 };

/**
 * The 分離課税 part of the 所得割 (地方税法附則第33条の2, 第35条の2の2): 3% 市町村民税 + 2%
 * 道府県民税 on the taxable amounts, alongside the 6% + 4% on 課税総所得金額.
 */
export interface ResidenceTaxSeparateDetails {
  /** 上場株式等に係る課税配当所得等の金額 for residence tax, floored to ¥1,000. */
  taxableDividends: number;
  /** 上場株式等に係る課税譲渡所得等の金額 for residence tax, floored to ¥1,000. */
  taxableCapitalGains: number;
  /** 3% of the taxable total, before the ¥100 floor applied to the whole 市町村民税所得割. */
  cityIncomeTax: number;
  /** 2% of the taxable total, before the ¥100 floor applied to the whole 道府県民税所得割. */
  prefecturalIncomeTax: number;
}

/**
 * The grounds exempting the taxpayer from residence tax entirely:
 * - 地方税法第295条第1項第2号 statutory statuses when 合計所得金額 is <= ¥1,350,000:
 *   障害者・未成年者・寡婦・ひとり親.
 * - 地方税法第295条第3項 / 地方税法施行令第47条の3 municipal non-taxable threshold:
 *   合計所得金額 <= perCapitaLimit.
 */
export type NonTaxableResidenceTaxStatus =
  | 'minor'
  | 'disability'
  | 'widow'
  | 'singleParent'
  | 'incomeThreshold';

/**
 * Incremental income tax, residence tax, and (when below social insurance caps) social insurance
 * premium changes computed by the tax engine when total temporary income including the estimated
 * economic benefit of Furusato Nozei return gifts (26.5% goods + 5.7% shipping) exceeds the
 * ¥500,000 temporary income special deduction.
 */
export interface FurusatoTemporaryIncomeEffect {
  /** Incremental national income tax (incl. reconstruction surtax, credits, and minimum tax). May be negative in deduction-cliff credit or social insurance interactions. */
  nationalIncomeTax: number;
  /** Incremental residence tax (municipal + prefectural, after ¥100 flooring and credits). May be negative in deduction-cliff credit or social insurance interactions. */
  residenceTax: number;
  /** Incremental social insurance premiums (NHI, 75+ Latter-Stage Elderly, 65+ LTC Category 1, or National Pension exemption loss). Omitted when 0. */
  socialInsurance?: number | undefined;
  /** Total net cost change (`nationalIncomeTax + residenceTax + (socialInsurance ?? 0)`). */
  total: number;
}

/**
 * Statutory reasons why the Furusato Nozei One-Stop Exception system (ワンストップ特例制度)
 * cannot be used for the current tax profile because filing a return is required
 * (Local Tax Act Suppl. Art. 7(1); Income Tax Act Arts. 120, 121, 73; Local Tax Act Art. 45-2).
 */
export type OneStopIneligibilityReason =
  | 'temporaryIncome'
  | 'furusatoGiftTemporaryIncome'
  | 'employmentIncomeOverThreshold'
  | 'publicPensionOverThreshold'
  | 'businessOrMiscIncome'
  | 'realEstateIncome'
  | 'reportedInvestmentIncome'
  | 'medicalExpensesDeduction'
  | 'foreignTaxCredit'
  | 'highIncomeMinimumTax'
  | 'homeLoanFirstYear'
  | 'foreignStockCompensation'
  | 'foreignPublicPension'
  | 'employmentAndPublicPension'
  | 'pensionerUnwithheldDeductions';

export interface FurusatoResidenceTaxCalculationBreakdown {
  /** Residence aggregate taxable income (課税総所得金額). */
  residenceTaxableIncome: number;
  /** Art. 314-6 personal deduction difference (人的控除額の差の合計額). */
  personalDeductionDifference: number;
  /** Additional adjustment from national basic deduction above ¥480,000 (`max(0, nationalBasicDeduction − 480,000)`). */
  basicDeductionAdjustment: number;
  /** Bracket-lookup income (`課税総所得金額 − 人的控除差調整額`). May be negative. */
  adjustedTaxableIncome: number;
  /** Statutory special deduction rate (特例控除割合), e.g. 79.79% or 74.685%. */
  specialDeductionRate: Rate;
  /** True when Local Tax Act Suppl. Art. 5-5(1)(v) separate-taxation fallback (74.685%) was used instead of the aggregate band table. */
  isSeparateTaxationRate: boolean;
  /** Pre-credit income-based residence tax (調整控除後・住宅ローン控除前の所得割) used as the 20% cap base. */
  residenceTaxIncomeBasedForCap: number;
  /** 20% cap on special deduction (20% × 所得割). */
  maxSpecialDeduction: number;
  /** 30% statutory ceiling on eligible donations (30% × 総所得金額等). */
  donationIncomeCeiling: number;
}

export const ZERO_FURUSATO_CALCULATION_BREAKDOWN: FurusatoResidenceTaxCalculationBreakdown = {
  residenceTaxableIncome: 0,
  personalDeductionDifference: 0,
  basicDeductionAdjustment: 0,
  adjustedTaxableIncome: 0,
  specialDeductionRate: Rate.ZERO,
  isSeparateTaxationRate: false,
  residenceTaxIncomeBasedForCap: 0,
  maxSpecialDeduction: 0,
  donationIncomeCeiling: 0,
};

/**
 * Furusato Nozei One-Stop Exception (ワンストップ特例制度) calculation result at the donation
 * limit, or the detected statutory disqualifiers when filing a tax return is required.
 */
export type FurusatoOneStopDetails =
  | {
      eligible: true;
      /** Statutory ratio applied to each side's 特例控除額 (申告特例控除割合). */
      declarationSpecialCreditRatio: Rate;
      /** Declaration special credit (申告特例控除額, Local Tax Act Suppl. Arts. 7-2 & 7-3). */
      residenceTaxDeclarationSpecialCredit: number;
      /** Municipal residence tax credit (基本控除 + 特例控除 + 申告特例控除, 市町村民税). */
      municipalTaxCredit: number;
      /** Prefectural residence tax credit (基本控除 + 特例控除 + 申告特例控除, 道府県民税). */
      prefecturalTaxCredit: number;
      /** Effective residence tax reduction realized after ¥100 flooring and 所得割 clamping. */
      residenceTaxReduction: number;
    }
  | {
      eligible: false;
      /** Statutory reasons One-Stop Exception cannot be used for this tax profile. */
      ineligibleReasons: readonly OneStopIneligibilityReason[];
    };

/**
 * User-configurable Furusato Nozei donation scenario on the Furusato Nozei tab.
 * Absent fields use automatic defaults (calculated limit and MIC-averaged gift benefit).
 */
export interface FurusatoNozeiPlan {
  /** User-entered donation amount in yen; undefined means use the calculated limit. */
  donationAmount?: number | undefined;
  /**
   * User-entered actual economic benefit of Furusato Nozei return gifts delivered during this
   * calendar year (返礼品の経済的利益: procurement cost, plus bundled shipping where applicable),
   * in yen. 0 is valid (e.g., no return gifts or gifts delivered in a different calendar year).
   * Undefined means auto-estimate using MIC FY2025 averages (26.5% goods + 5.7% shipping).
   */
  giftEconomicBenefit?: number | undefined;
}

/**
 * Temporary income (一時所得) breakdown for Furusato Nozei return gifts, either auto-estimated
 * from FY2025 MIC survey averages or derived from a user-entered actual economic benefit.
 */
export interface FurusatoTemporaryIncome {
  /** True when gift economic benefit was auto-estimated via MIC averages; false when user-entered. */
  isEstimated: boolean;
  /**
   * User-entered temporary income before the ¥500,000 special deduction (may be negative when
   * direct expenses exceed receipts). Omitted when 0.
   */
  priorTemporaryIncome?: number | undefined;
  /** Procurement value of return gifts (26.5% of donation when estimated; equals economicBenefit when custom). */
  giftsValue: number;
  /** Shipping/delivery cost of return gifts (5.7% of donation when estimated; 0 when custom). */
  shippingCost: number;
  /** Combined economic benefit counted toward temporary income (一時所得). */
  economicBenefit: number;
  /** Statutory annual special deduction for temporary income (¥500,000). */
  specialDeduction: number;
  /** Unused portion of the ¥500,000 special deduction when total temporary income is at or below ¥500,000. */
  remainingDeductionAllowance: number;
  /** Incremental net temporary income after the ¥500,000 special deduction (一時所得の金額). */
  netTemporaryIncome: number;
  /** Incremental amount included in aggregate taxable income: floor((prior + gifts) net / 2) - floor(prior net / 2). */
  taxableTemporaryIncome: number;
}

export const ZERO_FURUSATO_TEMPORARY_INCOME: FurusatoTemporaryIncome = {
  isEstimated: true,
  giftsValue: 0,
  shippingCost: 0,
  economicBenefit: 0,
  specialDeduction: TEMPORARY_INCOME_SPECIAL_DEDUCTION,
  remainingDeductionAllowance: TEMPORARY_INCOME_SPECIAL_DEDUCTION,
  netTemporaryIncome: 0,
  taxableTemporaryIncome: 0,
};

export interface FurusatoNozeiDetails {
  /** Calculated optimal Furusato Nozei limit (maximum donation for ~¥2,000 out-of-pocket cost). */
  limit: number;
  /**
   * The donation amount evaluated for all deductions, credits, temporary income, and One-Stop
   * figures below. Equals {@link limit} when no custom donation amount is provided.
   */
  donationAmount: number;
  /** National income tax donation deduction (寄附金控除): max(0, min(donationAmount, 40% × totalNetIncome) − 2,000). */
  nationalDonationDeduction: number;
  /** 40% statutory ceiling on donations eligible for national income tax deduction (40% × 総所得金額等). */
  nationalDonationIncomeCeiling: number;
  incomeTaxReduction: number;
  residenceTaxDonationBasicDeduction: number;
  residenceTaxSpecialDeduction: number;
  /** Exact municipal residence tax credit under Tax Return (基本控除 + 特例控除, 市町村民税). */
  municipalTaxCredit: number;
  /** Exact prefectural residence tax credit under Tax Return (基本控除 + 特例控除, 道府県民税). */
  prefecturalTaxCredit: number;
  residenceTaxReduction: number;
  calculationBreakdown: FurusatoResidenceTaxCalculationBreakdown;
  /** Return-gift economic benefit and temporary income calculation for this donation plan. */
  giftTemporaryIncome: FurusatoTemporaryIncome;
  temporaryIncomeEffect?: FurusatoTemporaryIncomeEffect | undefined;
  oneStop?: FurusatoOneStopDetails | undefined;
}

export const ZERO_FURUSATO_NOZEI_DETAILS: FurusatoNozeiDetails = {
  limit: 0,
  donationAmount: 0,
  nationalDonationDeduction: 0,
  nationalDonationIncomeCeiling: 0,
  incomeTaxReduction: 0,
  residenceTaxDonationBasicDeduction: 0,
  residenceTaxSpecialDeduction: 0,
  municipalTaxCredit: 0,
  prefecturalTaxCredit: 0,
  residenceTaxReduction: 0,
  calculationBreakdown: ZERO_FURUSATO_CALCULATION_BREAKDOWN,
  giftTemporaryIncome: ZERO_FURUSATO_TEMPORARY_INCOME,
};

export interface ChartRange {
  min: number;
  max: number;
}
