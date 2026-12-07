// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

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
