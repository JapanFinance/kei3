// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Rate } from '../data/rate';
import type { DisabilityLevel } from './dependents';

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
  /** 防衛特別所得税 (present from 2027). */
  defenseSurtax?: number | undefined;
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
