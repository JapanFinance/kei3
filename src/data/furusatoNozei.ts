// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { percentTo, Rate } from './rate';

const percent = percentTo(1);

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
