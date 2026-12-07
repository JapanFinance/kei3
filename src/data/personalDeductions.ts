// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Statutory personal deduction (人的控除) amounts, income phase-out tables, and
 * Local Tax Act Article 314-6 personal deduction differences (人的控除額の差) used
 * for the residence-tax adjustment credit (調整控除).
 *
 * Every deduction category pairs its national income tax amount, residence tax amount,
 * and statutory Art. 314-6 difference in a single record so taxpayer-side and
 * dependent-side calculations can never drift apart.
 *
 * IMPORTANT: `statutoryDifference` is the legislated amount in Local Tax Act Article 314-6,
 * NOT the arithmetic `national - residence` (for example, ひとり親（父）has a ¥50,000
 * difference in amounts but a ¥10,000 statutory difference; 配偶者特別控除 and 特定親族特別控除
 * have ¥0 statutory difference).
 *
 * Official sources:
 * - 障害者控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm
 * - 寡婦控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1170.htm
 * - ひとり親控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1171.htm
 * - 特定親族特別控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 * - 扶養控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm
 * - 配偶者控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm
 * - 配偶者特別控除: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 * - Residence tax amounts: https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 * - 令和8年度住民税から適用される税制改正: https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/seido/8zeiseikaisei.html
 * - 人的控除額の差 (地方税法第314条の6): https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_6
 */

export interface PersonalDeductionAmounts {
  readonly national: number;
  readonly residence: number;
  /** Statutory 人的控除額の差 per Local Tax Act Art. 314-6 (NOT arithmetic national - residence). */
  readonly statutoryDifference: number;
}

/**
 * Basic deduction statutory personal deduction difference (基礎控除に係る人的控除額の差).
 * Fixed at ¥50,000 under Local Tax Act Article 314-6(11) regardless of income tier
 * (adjustment credit itself becomes ¥0 when total net income exceeds ¥25,000,000).
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_6
 */
export const BASIC_DEDUCTION_STATUTORY_DIFFERENCE = 50_000;

/**
 * Disability deduction (障害者控除) amounts and Art. 314-6(1)-(2) statutory differences.
 * 所法79 and 地法314条の6 make no taxpayer/dependent distinction for 一般 and 特別;
 * 同居特別障害者 applies only to cohabiting disabled spouses/dependents.
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 */
export const DISABILITY_DEDUCTION_AMOUNTS = {
  /** 一般の障害者 — 314条の6第1号イ(1)(i) */
  regular: { national: 270_000, residence: 260_000, statutoryDifference: 10_000 },
  /** 特別障害者 — 314条の6第1号イ(1)(ii) */
  special: { national: 400_000, residence: 300_000, statutoryDifference: 100_000 },
  /** 同居特別障害者 — 314条の6第1号イ(2) */
  specialCohabiting: { national: 750_000, residence: 530_000, statutoryDifference: 220_000 },
} as const satisfies Record<string, PersonalDeductionAmounts>;

/**
 * Widow (寡婦控除) and Single Parent (ひとり親控除) deduction amounts and Art. 314-6(3)-(4)
 * statutory differences.
 *
 * Note: ひとり親（父）has a ¥10,000 statutory difference despite a ¥50,000 difference in amounts,
 * carried over from the pre-2020 寡夫控除 row in Local Tax Act Art. 314-6(3).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1170.htm
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1171.htm
 */
export const WIDOW_AND_SINGLE_PARENT_DEDUCTION_AMOUNTS = {
  /** 寡婦控除 — 314条の6第1号イ(3) */
  widow: { national: 270_000, residence: 260_000, statutoryDifference: 10_000 },
  /** ひとり親控除（母）— 314条の6第1号イ(4) */
  singleParentMother: { national: 350_000, residence: 300_000, statutoryDifference: 50_000 },
  /** ひとり親控除（父）— 314条の6第1号イ(3) */
  singleParentFather: { national: 350_000, residence: 300_000, statutoryDifference: 10_000 },
} as const satisfies Record<string, PersonalDeductionAmounts>;

/**
 * Maximum 合計所得金額 for both 寡婦控除 and ひとり親控除 (所法2①三十・三十一).
 */
export const WIDOW_SINGLE_PARENT_INCOME_LIMIT = 5_000_000;

/**
 * The ひとり親's qualifying child: 総所得金額等 limits by income year, newest-first
 * (所令11条の2第2項, delegated from 所法2条1項31号イ). Its values have tracked the 扶養親族
 * eligibility threshold's history, but the provision sets its own figure.
 * The same provision also requires the child not to be another person's 同一生計配偶者 or
 * 扶養親族, and sets no age limit.
 */
export const SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS: ReadonlyArray<{
  effectiveYear: number;
  limit: number;
}> = [
  // R8 (2026): raised from 58万 to 62万 per 令和8年度税制改正
  { effectiveYear: 2026, limit: 620_000 },
  // R7 (2025): raised from 48万 to 58万 per 令和7年度税制改正
  { effectiveYear: 2025, limit: 580_000 },
];

if (import.meta.env.DEV) {
  for (let i = 1; i < SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS.length; i++) {
    const prev = SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS[i - 1]!.effectiveYear;
    const curr = SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS[i]!.effectiveYear;
    if (prev <= curr) {
      throw new Error(
        `SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS must be sorted newest-first, ` +
          `but entry ${i - 1} (year ${prev}) is not after entry ${i} (year ${curr})`,
      );
    }
  }
}

/** The ひとり親 qualifying child's 総所得金額等 limit for the given income year. */
export const getSingleParentChildIncomeLimit = (year: number): number => {
  for (const period of SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS) {
    if (year >= period.effectiveYear) return period.limit;
  }
  return SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS[
    SINGLE_PARENT_CHILD_INCOME_LIMIT_PERIODS.length - 1
  ]!.limit;
};

/**
 * Dependent deduction (扶養控除) amounts and Art. 314-6(8)-(9) statutory differences.
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 */
export const DEPENDENT_DEDUCTION_AMOUNTS = {
  /** 一般の控除対象扶養親族 (ages 16-18, 23-69) — 314条の6第1号イ(8) */
  general: { national: 380_000, residence: 330_000, statutoryDifference: 50_000 },
  /** 特定扶養親族 (ages 19-22) — 314条の6第1号イ(9) */
  special: { national: 630_000, residence: 450_000, statutoryDifference: 180_000 },
  /** 老人扶養親族 (age 70+, non-cohabiting or non-parent relative) — 314条の6第1号イ(9) */
  elderly: { national: 480_000, residence: 380_000, statutoryDifference: 100_000 },
  /** 同居老親等 (age 70+, cohabiting parent/grandparent) — 314条の6第1号イ(9) */
  elderlyCohabiting: { national: 580_000, residence: 450_000, statutoryDifference: 130_000 },
} as const satisfies Record<string, PersonalDeductionAmounts>;

export interface SpouseDeductionTaxpayerTier {
  /** Upper bound (inclusive) of taxpayer's total net income (合計所得金額). */
  readonly maxTaxpayerNetIncome: number;
  readonly regular: PersonalDeductionAmounts;
  readonly elderly: PersonalDeductionAmounts;
}

/**
 * Taxpayer income phase-out table for Spouse Deduction (配偶者控除), pairing national tax,
 * residence tax, and Local Tax Act Art. 314-6(6) statutory differences.
 *
 * Ordered ascending by `maxTaxpayerNetIncome`; above ¥10,000,000 all amounts are ¥0.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 * @see https://www.town.hinode.tokyo.jp/0000000519.html
 */
export const SPOUSE_DEDUCTION_TAXPAYER_INCOME_TIERS: ReadonlyArray<SpouseDeductionTaxpayerTier> = [
  {
    maxTaxpayerNetIncome: 9_000_000,
    regular: { national: 380_000, residence: 330_000, statutoryDifference: 50_000 },
    elderly: { national: 480_000, residence: 380_000, statutoryDifference: 100_000 },
  },
  {
    maxTaxpayerNetIncome: 9_500_000,
    regular: { national: 260_000, residence: 220_000, statutoryDifference: 40_000 },
    elderly: { national: 320_000, residence: 260_000, statutoryDifference: 60_000 },
  },
  {
    maxTaxpayerNetIncome: 10_000_000,
    regular: { national: 130_000, residence: 110_000, statutoryDifference: 20_000 },
    elderly: { national: 160_000, residence: 130_000, statutoryDifference: 30_000 },
  },
];

/** Maximum taxpayer total net income (合計所得金額) for Spouse Deduction & Spouse Special Deduction. */
export const SPOUSE_DEDUCTION_TAXPAYER_MAX_INCOME = 10_000_000;

/**
 * Maximum spouse total net income (合計所得金額) for Spouse Special Deduction (配偶者特別控除).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 */
export const SPOUSE_SPECIAL_DEDUCTION_MAX_INCOME = 1_330_000;

/**
 * Spouse Special Deduction (配偶者特別控除) brackets and legislated amounts.
 *
 * Brackets are ordered ascending by `maxIncome`. The lower bound of the first bracket is the
 * year-dependent eligibility threshold (`getDependentEligibilityMax(year)`).
 *
 * Note: Spouse Special Deduction has ¥0 Art. 314-6 statutory difference because qualifying
 * spouse incomes (> ¥580,000) are mutually exclusive with the Art. 314-6(7) ranges (< ¥550,000).
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html
 */
export const SPOUSE_SPECIAL_DEDUCTION_TABLE = {
  NATIONAL: [
    {
      maxIncome: 950_000,
      amounts: { under900: 380_000, bracket900_950: 260_000, bracket950_1000: 130_000 },
    },
    {
      maxIncome: 1_000_000,
      amounts: { under900: 360_000, bracket900_950: 240_000, bracket950_1000: 120_000 },
    },
    {
      maxIncome: 1_050_000,
      amounts: { under900: 310_000, bracket900_950: 210_000, bracket950_1000: 110_000 },
    },
    {
      maxIncome: 1_100_000,
      amounts: { under900: 260_000, bracket900_950: 180_000, bracket950_1000: 90_000 },
    },
    {
      maxIncome: 1_150_000,
      amounts: { under900: 210_000, bracket900_950: 140_000, bracket950_1000: 70_000 },
    },
    {
      maxIncome: 1_200_000,
      amounts: { under900: 160_000, bracket900_950: 110_000, bracket950_1000: 60_000 },
    },
    {
      maxIncome: 1_250_000,
      amounts: { under900: 110_000, bracket900_950: 80_000, bracket950_1000: 40_000 },
    },
    {
      maxIncome: 1_300_000,
      amounts: { under900: 60_000, bracket900_950: 40_000, bracket950_1000: 20_000 },
    },
    {
      maxIncome: 1_330_000,
      amounts: { under900: 30_000, bracket900_950: 20_000, bracket950_1000: 10_000 },
    },
  ],
  RESIDENCE: [
    {
      maxIncome: 1_000_000,
      amounts: { under900: 330_000, bracket900_950: 220_000, bracket950_1000: 110_000 },
    },
    {
      maxIncome: 1_050_000,
      amounts: { under900: 310_000, bracket900_950: 210_000, bracket950_1000: 110_000 },
    },
    {
      maxIncome: 1_100_000,
      amounts: { under900: 260_000, bracket900_950: 180_000, bracket950_1000: 90_000 },
    },
    {
      maxIncome: 1_150_000,
      amounts: { under900: 210_000, bracket900_950: 140_000, bracket950_1000: 70_000 },
    },
    {
      maxIncome: 1_200_000,
      amounts: { under900: 160_000, bracket900_950: 110_000, bracket950_1000: 60_000 },
    },
    {
      maxIncome: 1_250_000,
      amounts: { under900: 110_000, bracket900_950: 80_000, bracket950_1000: 40_000 },
    },
    {
      maxIncome: 1_300_000,
      amounts: { under900: 60_000, bracket900_950: 40_000, bracket950_1000: 20_000 },
    },
    {
      maxIncome: 1_330_000,
      amounts: { under900: 30_000, bracket900_950: 20_000, bracket950_1000: 10_000 },
    },
  ],
} as const;

/**
 * Maximum dependent total net income (合計所得金額) for Specific Relative Special Deduction
 * (特定親族特別控除, ages 19–22).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 */
export const SPECIFIC_RELATIVE_DEDUCTION_MAX_INCOME = 1_230_000;

export interface SpecificRelativeDeductionTier {
  /** Upper bound (inclusive) of the dependent's total net income (合計所得金額). */
  readonly maxIncome: number;
  readonly national: number;
  readonly residence: number;
}

/**
 * Specific Relative Special Deduction (特定親族特別控除) tiers ordered ascending by `maxIncome`.
 * The lower bound of the first bracket is `getDependentEligibilityMax(year)`.
 *
 * Note: Local Tax Act Art. 314-6 defines no statutory personal deduction difference (¥0)
 * for 特定親族特別控除.
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/seido/8zeiseikaisei.html
 */
export const SPECIFIC_RELATIVE_DEDUCTION_TIERS: ReadonlyArray<SpecificRelativeDeductionTier> = [
  { maxIncome: 850_000, national: 630_000, residence: 450_000 },
  { maxIncome: 900_000, national: 610_000, residence: 450_000 },
  { maxIncome: 950_000, national: 510_000, residence: 450_000 },
  { maxIncome: 1_000_000, national: 410_000, residence: 410_000 },
  { maxIncome: 1_050_000, national: 310_000, residence: 310_000 },
  { maxIncome: 1_100_000, national: 210_000, residence: 210_000 },
  { maxIncome: 1_150_000, national: 110_000, residence: 110_000 },
  { maxIncome: 1_200_000, national: 60_000, residence: 60_000 },
  { maxIncome: 1_230_000, national: 30_000, residence: 30_000 },
];
