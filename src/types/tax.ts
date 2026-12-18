// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type {
  AdditionalDeductionsResult,
  EarthquakeInsuranceInput,
  ForeignTaxCreditInput,
  ForeignTaxCreditResult,
  HighIncomeMinimumTaxResult,
  HomeLoanTaxCreditInput,
  HomeLoanTaxCreditResult,
  LifeInsuranceInput,
  MedicalExpensesInput,
  PersonalCircumstancesInput,
  PersonalDeductionsResult,
} from './deductionsAndCredits';
import type { Dependent, DependentDeductionResults } from './dependents';
import type { FurusatoNozeiDetails } from './furusatoNozei';
import type {
  HealthInsuranceProviderId,
  LatterStageElderlyBreakdown,
  LongTermCareCategory1Estimate,
  NationalHealthInsuranceBreakdown,
  NHIHouseholdSummary,
  NHIPaymentAttribution,
} from './healthInsurance';
import type {
  IncomeMode,
  IncomeStream,
  ReportedDividendsTaxation,
  ReportedInvestmentIncome,
  WithholdingOnlyInvestmentIncome,
} from './incomeStreams';
import type { ResidenceTaxDetails } from './residenceTax';
import type { TaxpayerAgeRange } from './taxpayerAge';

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

export interface IncomeYearOption {
  /** Calendar year in which the income is earned */
  readonly year: number;
  /**
   * True while some statutory rates or tax reform provisions for this year
   * are not yet finalized or implemented.
   */
  readonly preliminary?: boolean;
}

/**
 * Selectable income years in dropdown order (newest-first).
 * Removing `preliminary` when spring rates are finalized automatically clears
 * the UI badge without component changes.
 */
export const INCOME_YEAR_OPTIONS: ReadonlyArray<IncomeYearOption> = [
  { year: 2027, preliminary: true },
  { year: 2026 },
];

export const isSupportedIncomeYear = (year: number): boolean =>
  INCOME_YEAR_OPTIONS.some(option => option.year === year);

export const isPreliminaryIncomeYear = (year: number): boolean =>
  INCOME_YEAR_OPTIONS.some(option => option.year === year && option.preliminary === true);

/** Form fields that may be automatically reconciled when switching `incomeYear`. */
export type IncomeYearAdjustmentField = 'homeLoanTaxCredit' | 'blueFilerDeduction';

/** Describes one input value automatically reconciled by an `incomeYearChanged` action. */
export interface IncomeYearAdjustment {
  /** Identifies the adjusted field so editing that field clears only its notice entry. */
  field: IncomeYearAdjustmentField;
  /** Short human-readable field label (e.g. "Home loan move-in year"). */
  label: string;
  /** Previous value formatted for display (e.g. "¥550,000"), omitted when disabling a field. */
  from?: string | undefined;
  /** Reconciled value formatted for display (e.g. "2018"). */
  to: string;
  /** Brief third-person explanation of why the value changed. */
  reason: string;
}

/**
 * UI form state. Inherits all calculation inputs, narrowing fields backed by controlled form
 * inputs to required non-undefined values.
 */
export interface TakeHomeFormState extends TakeHomeInputs {
  annualIncome: number;
  incomeMode: IncomeMode;
  savedIncomeStreams: IncomeStream[];
  /** See {@link TakeHomeInputs.reportedDividendsTaxation}. */
  reportedDividendsTaxation: ReportedDividendsTaxation;
  /** See {@link TakeHomeInputs.blueFilerDeduction}. */
  blueFilerDeduction: number;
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
  /**
   * Request the National Pension contribution full exemption (国民年金保険料の全額免除).
   * Only takes effect when the National Pension applies (NHI provider) and the income test
   * passes; the toggle is only rendered while eligible, and a stale `true` at higher income
   * is a no-op in the calculation.
   */
  nationalPensionExemption: boolean;
  /**
   * Inputs reconciled by the most recent explicit `incomeYearChanged` dispatch, shown in an inline
   * notice in the input form until dismissed, superseded by another year change, or edited.
   * Absent when there are no pending adjustment notices.
   */
  incomeYearAdjustments?: ReadonlyArray<IncomeYearAdjustment> | undefined;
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
   * The blue-filer special deduction (青色申告特別控除) elected for the return:
   * 0, 100_000, 550_000, or 650_000 through 2026; 0, 100_000, 650_000, or 750_000 from 2027
   * (令和9年分, where the ¥550,000 and ¥650,000 tiers are raised to ¥650,000 and ¥750,000 with
   * e-Tax and compliant electronic-book requirements). Shared between real estate income (不動産所得) and business income (事業所得) under
   * Special Tax Measures Act Art. 25-2 (措法25条の2). Applied to real estate income first, and any
   * remaining deduction to business income. Absent means 0.
   *
   * Note: When claiming the top two tiers (¥550,000/¥650,000 through 2026, or ¥650,000/¥750,000
   * from 2027) solely for real estate income (without business income), the real estate rental
   * activity must be conducted at business scale (事業的規模, generally 5 buildings or 10 units /
   * 5棟10室 standard under 措法25条の2③ and 所基通26-9); otherwise the maximum real estate
   * deduction is ¥100,000. From 2027, the ¥100,000 tier is excluded (¥0) for simple-bookkeeping
   * filers whose business or business-scale real-estate gross revenue two years prior exceeded
   * ¥10,000,000.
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
  /**
   * National Health Insurance premium breakdown (portions, per-portion cap status, and fiscal-year
   * low-income reduction ratios). Present only when NHI is selected and automatic social insurance
   * calculation is active.
   */
  nhiBreakdown?: NationalHealthInsuranceBreakdown | undefined;
  /**
   * National Pension full exemption (全額免除) status. Only set when the National Pension
   * applies (NHI provider, automatic calculation): undefined for employee providers,
   * dependent coverage, and manual social-insurance entry.
   */
  nationalPensionExemption?:
    | { requested: boolean; eligible: boolean; applied: boolean; incomeThreshold: number }
    | undefined;
  /**
   * 後期高齢者医療制度 premium breakdown (portions summing to {@link healthInsurance}, and whether
   * the medical portion has reached its 賦課限度額 in all applicable fiscal years). Present only
   * at ages 75+ outside manual social insurance entry.
   */
  latterStageBreakdown?: LatterStageElderlyBreakdown | undefined;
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

export interface ChartRange {
  min: number;
  max: number;
}
