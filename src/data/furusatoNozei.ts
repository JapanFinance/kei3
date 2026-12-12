// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { percentTo, Rate } from './rate';

const percent = percentTo(1);

/**
 * Statutory self-borne out-of-pocket floor (自己負担額: ¥2,000) subtracted from eligible
 * Furusato Nozei donations for both the national donation deduction and residence tax credits.
 *
 * Statutory basis: Income Tax Act Art. 78(1) (所得税法第78条第1項) and
 * Local Tax Act Arts. 37-2(1)(i) & 314-7(1)(i) (地方税法第37条の2・第314条の7).
 * @see https://laws.e-gov.go.jp/law/340AC0000000033#Mp-Pa_2-Ch_2-Se_4-At_78
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_7
 */
export const FURUSATO_OUT_OF_POCKET_COST = 2_000;

/**
 * Residence tax donation basic credit rate (基本控除率: 10% = 6% municipal + 4% prefectural).
 * Statutory basis: Local Tax Act Arts. 37-2(1) & 314-7(1).
 */
export const DONATION_BASIC_DEDUCTION_RATE: Rate = percent(10);

/**
 * Statutory cap rate on the Furusato Nozei special residence tax credit (特例控除額の上限: 20% of 所得割額).
 * Statutory basis: Local Tax Act Arts. 37-2(2) & 314-7(2).
 */
export const FURUSATO_SPECIAL_DEDUCTION_CEILING_RATE: Rate = percent(20);

export interface FurusatoSpecialDeductionCapPeriod {
  /** Calendar donation (income) year from which this fixed cap applies (inclusive). */
  effectiveYear: number;
  /**
   * Combined statutory fixed cap on the Furusato Nozei special residence tax credit (特例控除額):
   * ¥1,930,000 (¥1,158,000 municipal + ¥772,000 prefectural; or ¥1,544,000 + ¥386,000 in
   * designated cities).
   */
  fixedCap: number;
}

/**
 * Statutory fixed yen caps on the Furusato Nozei special residence tax credit (特例控除額の上限),
 * sorted newest-first.
 *
 * - R9 (2027) onward: FY2026 Tax Reform (地方税法等の一部を改正する法律, 令和8年法律第2号,
 *   promulgated March 31, 2026) amended Local Tax Act Arts. 37-2(2) and 314-7(2) to cap the
 *   special credit at the lesser of 20% of 所得割額 and ¥1,930,000 (prefectural ¥772,000 +
 *   municipal ¥1,158,000; designated cities ¥386,000 + ¥1,544,000), effective for donations on or
 *   after January 1, 2027 (令和10年度分以後の個人住民税).
 * - Through R8 (2026): No fixed yen cap; only the 20% of 所得割額 ceiling applies.
 *
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_7
 */
export const FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS: ReadonlyArray<FurusatoSpecialDeductionCapPeriod> =
  [{ effectiveYear: 2027, fixedCap: 1_930_000 }];

if (import.meta.env.DEV) {
  for (let i = 1; i < FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS.length; i++) {
    const prev = FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS[i - 1]!.effectiveYear;
    const curr = FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS[i]!.effectiveYear;
    if (prev <= curr) {
      throw new Error(
        `FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS must be sorted newest-first, ` +
          `but entry ${i - 1} (year ${prev}) is not after entry ${i} (year ${curr})`,
      );
    }
  }
}

/**
 * Returns the statutory fixed yen cap on the Furusato Nozei special residence tax credit
 * (特例控除額) for donations in the given income year, or `undefined` for years before 2027.
 */
export const getFurusatoSpecialDeductionFixedCap = (year: number): number | undefined => {
  for (const period of FURUSATO_SPECIAL_DEDUCTION_FIXED_CAP_PERIODS) {
    if (year >= period.effectiveYear) {
      return period.fixedCap;
    }
  }
  return undefined;
};

/**
 * Income ceiling rate for residence tax donation credit (寄附金税額控除の対象上限: 30% of 総所得金額等).
 *
 * Statutory basis: Local Tax Act Arts. 37-2(1) (道府県民税) & 314-7(1) (市町村民税), read with
 * Suppl. Arts. 33-2(3)(iv) & 35-2-2(4) (附則第33条の2第3項第4号・第35条の2の2第4項) for
 * 申告分離課税 listed investment income.
 */
export const FURUSATO_INCOME_CEILING_RATE: Rate = percent(30);

/**
 * Income ceiling rate for national income tax donation deduction (寄附金控除: 40% of 総所得金額等).
 *
 * Statutory basis: 所得税法第78条第1項 (所法78条①)
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1150.htm
 */
export const NATIONAL_DONATION_INCOME_CEILING_RATE: Rate = percent(40);

/**
 * Pre-2025 income tax basic deduction baseline (¥480,000) used in the Furusato Nozei
 * 人的控除差調整額 formula.
 *
 * Under the amended Local Tax Act Arts. 37-2(11)(i) & 314-7(11)(i) and Suppl. Art. 7-2(2)/(5),
 * Furusato Nozei's 人的控除差調整額 adds `max(0, nationalBasicDeduction − 480,000)` on top of the
 * Art. 314-6 personal deduction difference (which itself remains unchanged for 調整控除).
 *
 * @see https://laws.e-gov.go.jp/law/325AC0000000226
 * @see https://www.city.kawasaki.jp/230/cmsfiles/contents/0000020/20376/keisanhouhou.pdf
 * @see https://www.city.hiroshima.lg.jp/living/zei/1006016/1025578/1019117.html
 */
export const FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE = 480_000;

/**
 * Average gift procurement cost as a share of Furusato Nozei donations (返礼品の調達に係る費用: 26.5%).
 * Source: MIC 令和8年度調査結果（概要）(FY2025 actuals, published July 31, 2026, slide 5 — ¥352.8B / ¥1,331.4B).
 * @see https://www.soumu.go.jp/main_content/001085011.pdf
 */
export const FURUSATO_AVERAGE_GIFT_COST_RATE: Rate = percent(26.5);

/**
 * Average gift delivery/shipping cost as a share of Furusato Nozei donations (返礼品の送付に係る費用: 5.7%).
 * Source: MIC 令和8年度調査結果（概要）(FY2025 actuals, published July 31, 2026, slide 5 — ¥75.6B / ¥1,331.4B).
 * Included in the estimated economic benefit per National Tax Tribunal decision of Feb 7, 2022
 * (令和4年2月7日裁決, Vol. 126, §4(3)ハ(ロ)), which held bundled shipping is not deducted from
 * return-gift economic benefit under Income Tax Act Art. 36(1)-(2).
 * @see https://www.kfs.go.jp/service/JP/126/02/index.html
 */
export const FURUSATO_AVERAGE_SHIPPING_COST_RATE: Rate = percent(5.7);

/**
 * Combined average economic benefit rate (goods 26.5% + shipping 5.7% = 32.2%).
 */
export const FURUSATO_AVERAGE_ECONOMIC_BENEFIT_RATE: Rate = Rate.sum(
  FURUSATO_AVERAGE_GIFT_COST_RATE,
  FURUSATO_AVERAGE_SHIPPING_COST_RATE,
);

/**
 * Gross annual employment income threshold above which a salaried taxpayer is excluded from
 * year-end adjustment and must file an income tax return (¥20,000,000).
 * Source: Income Tax Act Art. 121(1)(i) (所得税法第121条第1項第1号).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1900.htm
 */
export const MANDATORY_RETURN_SALARY_THRESHOLD = 20_000_000;

/**
 * Gross annual public pension income threshold above which a pensioner cannot use the
 * no-return system for public pensions and must file an income tax return (¥4,000,000).
 * Source: Income Tax Act Art. 121(3)(i) (所得税法第121条第3項第1号).
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1600.htm
 */
export const MANDATORY_RETURN_PENSION_THRESHOLD = 4_000_000;

/**
 * Maximum number of recipient municipalities permitted in a calendar year under the
 * Furusato Nozei One-Stop Exception system (ワンストップ特例制度).
 * Source: Local Tax Act Supplementary Provisions Art. 7(2) & (9) (地方税法附則第7条第2項・第9項).
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Sp-At_7
 */
export const ONE_STOP_MAX_MUNICIPALITIES = 5;

export interface SpecialDeductionRateBand {
  /** Maximum adjusted residence taxable income (課税総所得金額 − 人的控除差調整額), inclusive. */
  maxAdjustedTaxableIncomeInclusive: number;
  /** Statutory income tax rate for the band (Local Tax Act Arts. 37-2(11)(i) & 314-7(11)(i)). */
  incomeTaxRate: Rate;
}

/**
 * Statutory income tax rate bands used to derive the Furusato Nozei special deduction rate
 * (特例控除割合 = 100% − 10% − incomeTaxRate × 1.021 under Local Tax Act Suppl. Art. 5-6).
 *
 * Source: Local Tax Act Arts. 37-2(11)(i) & 314-7(11)(i) (地方税法第37条の2第11項第一号・
 * 第314条の7第11項第一号) and Supplementary Provisions Art. 5-6 (附則第5条の6).
 * @see https://laws.e-gov.go.jp/law/325AC0000000226
 * @see https://www.city.chiyoda.lg.jp/koho/kurashi/zekin/juminze/furusatonozei-seido-shinkoku.html
 */
export const FURUSATO_SPECIAL_DEDUCTION_BANDS: ReadonlyArray<SpecialDeductionRateBand> = [
  { maxAdjustedTaxableIncomeInclusive: 1_950_000, incomeTaxRate: percent(5) },
  { maxAdjustedTaxableIncomeInclusive: 3_300_000, incomeTaxRate: percent(10) },
  { maxAdjustedTaxableIncomeInclusive: 6_950_000, incomeTaxRate: percent(20) },
  { maxAdjustedTaxableIncomeInclusive: 9_000_000, incomeTaxRate: percent(23) },
  { maxAdjustedTaxableIncomeInclusive: 18_000_000, incomeTaxRate: percent(33) },
  { maxAdjustedTaxableIncomeInclusive: 40_000_000, incomeTaxRate: percent(40) },
  { maxAdjustedTaxableIncomeInclusive: Infinity, incomeTaxRate: percent(45) },
];

export interface DeclarationSpecialCreditRatioBand {
  /** Maximum adjusted residence taxable income (課税総所得金額 − 人的控除差調整額), inclusive. */
  maxAdjustedTaxableIncomeInclusive: number;
  /** Exact statutory multiplier applied to each side's 特例控除額 to obtain 申告特例控除額. */
  ratio: Rate;
  /** Exact statutory fraction string per Local Tax Act Suppl. Art. 7-2 (e.g. `'10.21/79.79'`). */
  fractionLabel: string;
}

/**
 * Statutory ratios for calculating Declaration Special Credit (申告特例控除額) under the
 * One-Stop Exception system (FY2016–FY2038 reconstruction surtax read-replacement).
 *
 * Each tier equals `(incomeTaxRate × 1.021) / (90% − incomeTaxRate × 1.021)`, capped at the
 * 33% band (`33.693 / 56.307`) above ¥9,000,000 per Local Tax Act Suppl. Art. 7-2(2)/(5) & 7-3.
 *
 * Source: Local Tax Act Supplementary Provisions Arts. 7-2(2)/(5) and 7-3(1)/(2)
 * (地方税法附則第7条の2・第7条の3).
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Sp-At_7_2
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Sp-At_7_3
 */
export const DECLARATION_SPECIAL_CREDIT_RATIOS: ReadonlyArray<DeclarationSpecialCreditRatioBand> = [
  {
    maxAdjustedTaxableIncomeInclusive: 1_950_000,
    ratio: Rate.ofUnits(5_105, 84_895),
    fractionLabel: '5.105/84.895',
  },
  {
    maxAdjustedTaxableIncomeInclusive: 3_300_000,
    ratio: Rate.ofUnits(1_021, 7_979),
    fractionLabel: '10.21/79.79',
  },
  {
    maxAdjustedTaxableIncomeInclusive: 6_950_000,
    ratio: Rate.ofUnits(2_042, 6_958),
    fractionLabel: '20.42/69.58',
  },
  {
    maxAdjustedTaxableIncomeInclusive: 9_000_000,
    ratio: Rate.ofUnits(23_483, 66_517),
    fractionLabel: '23.483/66.517',
  },
  {
    maxAdjustedTaxableIncomeInclusive: Infinity,
    ratio: Rate.ofUnits(33_693, 56_307),
    fractionLabel: '33.693/56.307',
  },
];
