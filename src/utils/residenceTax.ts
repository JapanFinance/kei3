// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getInvestmentIncomeTaxRates } from '../data/investmentIncomeTaxRates';
import { BASIC_DEDUCTION_STATUTORY_DIFFERENCE } from '../data/personalDeductions';
import { percentTo, Rate } from '../data/rate';
import { calculateResidenceTaxBasicDeduction } from '../data/residenceTaxBasicDeduction';
import type { PersonalCircumstancesInput } from '../types/deductionsAndCredits';
import { EMPTY_PERSONAL_CIRCUMSTANCES } from '../types/deductionsAndCredits';
import {
  DEPENDENT_AGE_BANDS,
  type Dependent,
  type DependentDeductionResults,
  dependentAgeCoversBand,
} from '../types/dependents';
import type { SeparateNetIncome } from '../types/incomeStreams';
import type {
  NonTaxableResidenceTaxStatus,
  ResidenceTaxCredits,
  ResidenceTaxDetails,
  ResidenceTaxSeparateDetails,
} from '../types/residenceTax';
import { NO_RESIDENCE_TAX_CREDITS } from '../types/residenceTax';
import type { TaxpayerAgeRange } from '../types/taxpayerAge';
import { calculateDependentTotalNetIncome } from './dependentDeductions';
import {
  applyDeductionSpillover,
  floorTaxableIncome,
  NO_SEPARATE_NET_INCOME,
} from './investmentIncome';
import { calculatePersonalDeductions } from './personalDeductions';

const percent = percentTo(3);

export const CITY_RESIDENCE_TAX_RATE = percent(6);
export const PREFECTURAL_RESIDENCE_TAX_RATE = percent(4);
export const RESIDENCE_TAX_RATE = Rate.sum(CITY_RESIDENCE_TAX_RATE, PREFECTURAL_RESIDENCE_TAX_RATE);

export const CITY_TAX_PROPORTION = percent(60);
export const PREFECTURAL_TAX_PROPORTION = percent(40);

export const ADJUSTMENT_CREDIT_RATE = percent(5);

// 非課税制度 - 所得割・均等割とも非課税
export const NON_TAXABLE_RESIDENCE_TAX_DETAIL: ResidenceTaxDetails = {
  taxableIncome: 0, // 市町村民税の課税標準額
  cityProportion: CITY_TAX_PROPORTION,
  prefecturalProportion: PREFECTURAL_TAX_PROPORTION,
  residenceTaxRate: RESIDENCE_TAX_RATE,
  basicDeduction: 430_000,
  personalDeductionDifference: 0,
  city: {
    cityTaxableIncome: 0,
    cityAdjustmentCredit: 0,
    cityIncomeTax: 0,
    cityPerCapitaTax: 0,
  },
  prefecture: {
    prefecturalTaxableIncome: 0,
    prefecturalAdjustmentCredit: 0,
    prefecturalIncomeTax: 0,
    prefecturalPerCapitaTax: 0,
  },
  perCapitaTax: 0,
  forestEnvironmentTax: 0,
  totalResidenceTax: 0,
};

// Per capita tax breakdown
const cityPerCapitaTax = 3000; // Municipal per capita tax
const prefecturalPerCapitaTax = 1000;
const forestEnvironmentTax = 1000; // 森林環境税
const perCapitaTax = cityPerCapitaTax + prefecturalPerCapitaTax + forestEnvironmentTax;

/**
 * 障害者・未成年者・寡婦・ひとり親 with 前年中の合計所得金額 at or below this limit are exempt from
 * residence tax entirely — both 所得割 and 均等割.
 *
 * Statutory basis: 地方税法第295条第1項第2号 (市町村民税) and 第24条の5第1項第2号 (道府県民税):
 * 「障害者、未成年者、寡婦又はひとり親（これらの者の前年の合計所得金額が135万円を超える場合を
 * 除く。）」, under the mandatory opening 「市町村は、次の各号のいずれかに該当する者に対しては
 * 市町村民税を課することができない」. The 135万円 is written in the statute itself (125万円 until
 * the 令和3年度 basic-deduction shift), so this limit is uniform nationwide with no municipal
 * discretion — unlike the dependent-count limits in {@link getResidenceTaxExemptionLimits},
 * whose amounts vary by the municipality's 級地区分.
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_1-At_295
 * @see https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju#gaiyo_06
 */
export const NON_TAXABLE_STATUS_INCOME_LIMIT = 1_350_000;

/**
 * Which of the 地方税法第295条第1項第2号 statuses exempts the taxpayer, if any, given a
 * 合計所得金額 at or below {@link NON_TAXABLE_STATUS_INCOME_LIMIT}. Minor status is judged as of
 * the January 1 (賦課期日) following the income year, which is what the under-18 age range selects;
 * 未成年者 has no definition of its own in 地方税法, borrowing the 民法 age of majority, which is
 * why the boundary moved from 20 to 18 (from 令和5年度) with no tax-law amendment.
 *
 * Any one status is enough, so when several apply the first is reported; the choice only affects
 * which reason the display names.
 */
function nonTaxableStatusFor(
  ageRange: TaxpayerAgeRange,
  circumstances: PersonalCircumstancesInput,
  netIncome: number,
): NonTaxableResidenceTaxStatus | undefined {
  if (netIncome > NON_TAXABLE_STATUS_INCOME_LIMIT) return undefined;
  if (ageRange === 'under18') return 'minor';
  if (circumstances.disability !== 'none') return 'disability';
  if (
    circumstances.widowOrSingleParent === 'widowDivorced' ||
    circumstances.widowOrSingleParent === 'widowBereaved'
  ) {
    return 'widow';
  }
  if (circumstances.widowOrSingleParent !== 'none') return 'singleParent';
  return undefined;
}

/**
 * Whether the taxpayer owes no residence tax at all — 均等割・所得割とも非課税. Composes the same
 * two gates {@link calculateResidenceTax} applies, in the same order: a 地方税法295条1項2号 status
 * ({@link nonTaxableStatusFor}), or 合計所得金額 within the 均等割 limit of
 * {@link getResidenceTaxExemptionLimits}. Someone above those but below the 所得割 limit still
 * pays 均等割 and so is a 住民税課税者 here.
 *
 * This is the 「市町村民税が課されていない者」 test the 介護保険 第1号 income-tier judgment
 * (介護保険法施行令第38条第1項) applies to the insured person and to each 世帯 member.
 */
export function isResidenceTaxExempt(
  netIncome: number,
  qualifiedDependentsCount: number,
  ageRange: TaxpayerAgeRange,
  personalCircumstances: PersonalCircumstancesInput,
): boolean {
  return (
    nonTaxableStatusFor(ageRange, personalCircumstances, netIncome) !== undefined ||
    netIncome <= getResidenceTaxExemptionLimits(qualifiedDependentsCount).perCapitaLimit
  );
}

/**
 * Whether an entered dependent would themselves owe residence tax, for the
 * 世帯に課税者がいるかどうか half of the 介護保険 第1号 tier judgment. A dependent's own
 * dependents are not modeled, so the 0-dependent 均等割 limit applies; of the
 * 地方税法295条1項2号 statuses, 障害者 comes from the dependent's own field and 未成年者 from
 * the age range.
 *
 * The age ranges cannot always answer that second one. They are cut on the 扶養控除 boundaries
 * of 16 and 19 rather than the age of majority, so 'under6' and '6to15' are safely inside the 未成年者 band
 * but '16to18' spans ages 16 to 18 and holds minors and adults alike. It is resolved as an
 * adult, so a 16- or 17-year-old whose 合計所得金額 falls between the 均等割 limit and
 * {@link NON_TAXABLE_STATUS_INCOME_LIMIT} is reported as 課税 when they are in fact exempt,
 * which moves the taxpayer from tiers 1-3 to tiers 4-5 and overstates the premium. The
 * taxpayer's own ranges split exactly at 18, so only dependents are affected.
 */
export function isDependentResidenceTaxable(dependent: Dependent, year: number): boolean {
  const netIncome = calculateDependentTotalNetIncome(dependent, year);
  if (netIncome <= getResidenceTaxExemptionLimits(0).perCapitaLimit) return false;
  const hasExemptStatus =
    dependent.disability !== 'none' ||
    (dependent.relationship !== 'spouse' &&
      dependentAgeCoversBand(dependent.ageRange, DEPENDENT_AGE_BANDS.dependentUnder16));
  return !(hasExemptStatus && netIncome <= NON_TAXABLE_STATUS_INCOME_LIMIT);
}

/**
 * Calculates residence tax (住民税) based on net income and deductions
 * Rate: 10% (6% municipal tax + 4% prefectural tax) of taxable income
 * Taxable income = net income - social insurance deductions - residence tax basic deduction
 * The details vary by municipality, but most deviate little from this calculation.
 * https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju
 *
 * @param netIncome - Net income
 * @param nonBasicDeductions - The 物的控除: social insurance, iDeCo, and the additional income
 *   deductions (life/earthquake insurance, medical expenses) at their residence-tax amounts
 * @param dependentDeductions - Full dependent deduction results
 * @param ageRange - Taxpayer age range; required because the 未成年者 exemption
 *   ({@link nonTaxableStatusFor}) is part of the statutory calculation
 * @param personalCircumstances - The taxpayer's own 障害者・寡婦・ひとり親 status. Drives both the
 *   remaining {@link nonTaxableStatusFor} exemptions and the 人的控除 this function deducts and
 *   feeds into the 調整控除
 * @param credits - The 税額控除 after the 調整控除: the home loan credit's spillover, split 60/40
 *   between the sides, and then each side's foreign tax credit, capped at what is left of that
 *   side's 所得割. A side's credit its 所得割 cannot absorb does not move to the other side.
 * @param separateNetIncome - Investment income reported under 申告分離課税, already inside
 *   `netIncome` (合計所得金額). Taxed at 3% + 2% apart from the 6% + 4% on 課税総所得金額
 *   (地方税法附則第33条の2, 第35条の2の2), but subject to the same exemption limits, which are
 *   judged on the inclusive `netIncome`.
 */
export const calculateResidenceTax = (
  netIncome: number,
  nonBasicDeductions: number,
  dependentDeductions: DependentDeductionResults,
  year: number,
  ageRange: TaxpayerAgeRange,
  personalCircumstances: PersonalCircumstancesInput = EMPTY_PERSONAL_CIRCUMSTANCES,
  credits: ResidenceTaxCredits = NO_RESIDENCE_TAX_CREDITS,
  separateNetIncome: SeparateNetIncome = NO_SEPARATE_NET_INCOME,
): ResidenceTaxDetails => {
  const nonTaxableStatus = nonTaxableStatusFor(ageRange, personalCircumstances, netIncome);
  if (nonTaxableStatus) {
    return {
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus,
      nonTaxableLimit: NON_TAXABLE_STATUS_INCOME_LIMIT,
      basicDeduction: calculateResidenceTaxBasicDeduction(netIncome),
    };
  }

  const personalDeductions = calculatePersonalDeductions(personalCircumstances, netIncome);

  const { perCapitaLimit, incomeBasedLimit } = getResidenceTaxExemptionLimits(
    dependentDeductions.qualifiedDependentsCount,
  );

  if (netIncome <= perCapitaLimit) {
    return {
      ...NON_TAXABLE_RESIDENCE_TAX_DETAIL,
      nonTaxableStatus: 'incomeThreshold',
      nonTaxableLimit: perCapitaLimit,
      basicDeduction: calculateResidenceTaxBasicDeduction(netIncome),
    };
  }

  // If income is below Income Based Limit, Income portion is 0.
  if (netIncome <= incomeBasedLimit) {
    return {
      taxableIncome: 0,
      cityProportion: CITY_TAX_PROPORTION,
      prefecturalProportion: PREFECTURAL_TAX_PROPORTION,
      residenceTaxRate: RESIDENCE_TAX_RATE,
      basicDeduction: calculateResidenceTaxBasicDeduction(netIncome),
      personalDeductionDifference: 0,
      city: {
        cityTaxableIncome: 0,
        cityAdjustmentCredit: 0,
        cityIncomeTax: 0,
        cityPerCapitaTax,
      },
      prefecture: {
        prefecturalTaxableIncome: 0,
        prefecturalAdjustmentCredit: 0,
        prefecturalIncomeTax: 0,
        prefecturalPerCapitaTax,
      },
      perCapitaTax,
      forestEnvironmentTax,
      totalResidenceTax: perCapitaTax,
    };
  }

  const basicDeduction = calculateResidenceTaxBasicDeduction(netIncome);

  // The 所得控除 come off 総所得金額 first, and what they cannot absorb off the 申告分離課税
  // classes (地方税法附則第33条の2第3項第3号, 第35条の2第4項第3号 as 第35条の2の2第4項 applies
  // it); each class is then floored to ¥1,000.
  const separateNetIncomeTotal = separateNetIncome.dividends + separateNetIncome.capitalGains;
  const classes = applyDeductionSpillover(
    {
      aggregate: netIncome - separateNetIncomeTotal,
      dividends: separateNetIncome.dividends,
      capitalGains: separateNetIncome.capitalGains,
    },
    nonBasicDeductions +
      basicDeduction +
      dependentDeductions.residenceTax.total +
      personalDeductions.residence,
  );
  const taxableIncome = floorTaxableIncome(classes.aggregate);
  const taxableDividends = floorTaxableIncome(classes.dividends);
  const taxableCapitalGains = floorTaxableIncome(classes.capitalGains);
  const rates = getInvestmentIncomeTaxRates(year);
  const separateTaxableIncome = taxableDividends + taxableCapitalGains;
  const separateCityIncomeTax = rates.listedReportedMunicipalRate.taxOn(separateTaxableIncome);
  const separatePrefecturalIncomeTax =
    rates.listedReportedPrefecturalRate.taxOn(separateTaxableIncome);

  const personalDeductionDifference =
    BASIC_DEDUCTION_STATUTORY_DIFFERENCE +
    dependentDeductions.statutoryDifference +
    personalDeductions.statutoryDifference;

  // 調整控除額 (adjustment credit) — on 課税総所得金額 alone (地方税法第314条の6).
  const adjustmentCredit = calculateAdjustmentCredit(
    netIncome,
    taxableIncome,
    personalDeductionDifference,
  );
  const cityAdjustmentCredit = CITY_TAX_PROPORTION.taxOn(adjustmentCredit);
  const prefecturalAdjustmentCredit = PREFECTURAL_TAX_PROPORTION.taxOn(adjustmentCredit);

  const { cityIncomeTax, prefecturalIncomeTax, cityForeignTaxCredit, prefecturalForeignTaxCredit } =
    computeIncomeTaxAfterCredits(
      taxableIncome,
      separateCityIncomeTax,
      separatePrefecturalIncomeTax,
      cityAdjustmentCredit,
      prefecturalAdjustmentCredit,
      credits,
    );

  const separate: ResidenceTaxSeparateDetails | undefined =
    separateNetIncomeTotal > 0
      ? {
          taxableDividends,
          taxableCapitalGains,
          cityIncomeTax: separateCityIncomeTax,
          prefecturalIncomeTax: separatePrefecturalIncomeTax,
        }
      : undefined;

  return {
    taxableIncome,
    cityProportion: CITY_TAX_PROPORTION,
    prefecturalProportion: PREFECTURAL_TAX_PROPORTION,
    residenceTaxRate: RESIDENCE_TAX_RATE,
    basicDeduction,
    personalDeductionDifference,
    city: {
      cityTaxableIncome: CITY_TAX_PROPORTION.taxOn(taxableIncome),
      cityAdjustmentCredit,
      cityIncomeTax,
      cityPerCapitaTax,
    },
    prefecture: {
      prefecturalTaxableIncome: PREFECTURAL_TAX_PROPORTION.taxOn(taxableIncome),
      prefecturalAdjustmentCredit,
      prefecturalIncomeTax,
      prefecturalPerCapitaTax,
    },
    perCapitaTax,
    forestEnvironmentTax,
    totalResidenceTax: cityIncomeTax + prefecturalIncomeTax + perCapitaTax,
    ...(separate && { separate }),
    ...((cityForeignTaxCredit > 0 || prefecturalForeignTaxCredit > 0) && {
      foreignTaxCredit: { city: cityForeignTaxCredit, prefecture: prefecturalForeignTaxCredit },
    }),
  };
};

/**
 * Computes each side's post-credit 所得割 (floored once to ¥100 after 調整控除, home loan spillover,
 * Furusato donation credits, and foreign tax credits) and the absorbed foreign tax credit.
 */
function computeIncomeTaxAfterCredits(
  taxableIncome: number,
  separateCityIncomeTax: number,
  separatePrefecturalIncomeTax: number,
  cityAdjustmentCredit: number,
  prefecturalAdjustmentCredit: number,
  credits: ResidenceTaxCredits,
) {
  // Each side's 所得割 — the 6%/4% on 課税総所得金額 and the 3%/2% on the 申告分離課税 classes
  // together — is floored to ¥100 once, after the credits.
  const cityBeforeForeignTaxCredit = Math.max(
    0,
    CITY_RESIDENCE_TAX_RATE.taxOn(taxableIncome) +
      separateCityIncomeTax -
      cityAdjustmentCredit -
      CITY_TAX_PROPORTION.taxOn(credits.homeLoan) -
      (credits.furusato?.city ?? 0),
  );
  const cityForeignTaxCredit = Math.min(credits.foreignTax?.city ?? 0, cityBeforeForeignTaxCredit);
  const cityIncomeTax = Math.floor((cityBeforeForeignTaxCredit - cityForeignTaxCredit) / 100) * 100;
  const prefecturalBeforeForeignTaxCredit = Math.max(
    0,
    PREFECTURAL_RESIDENCE_TAX_RATE.taxOn(taxableIncome) +
      separatePrefecturalIncomeTax -
      prefecturalAdjustmentCredit -
      PREFECTURAL_TAX_PROPORTION.taxOn(credits.homeLoan) -
      (credits.furusato?.prefecture ?? 0),
  );
  const prefecturalForeignTaxCredit = Math.min(
    credits.foreignTax?.prefecture ?? 0,
    prefecturalBeforeForeignTaxCredit,
  );
  const prefecturalIncomeTax =
    Math.floor((prefecturalBeforeForeignTaxCredit - prefecturalForeignTaxCredit) / 100) * 100;

  return {
    cityIncomeTax,
    prefecturalIncomeTax,
    cityForeignTaxCredit,
    prefecturalForeignTaxCredit,
  };
}

/**
 * Applies residence tax credits (home loan spillover, Furusato Nozei credits, and foreign tax
 * credits) onto an already-computed pre-credit {@link ResidenceTaxDetails} without re-evaluating
 * exemption limits, personal/dependent deductions, deduction spillover, or 調整控除.
 *
 * Produces the exact same result as calling {@link calculateResidenceTax} with `credits`.
 */
export function applyResidenceTaxCredits(
  preCredit: ResidenceTaxDetails,
  credits: ResidenceTaxCredits,
): ResidenceTaxDetails {
  if (
    preCredit.nonTaxableStatus !== undefined ||
    (preCredit.taxableIncome <= 0 && !preCredit.separate)
  ) {
    return preCredit;
  }

  const { cityIncomeTax, prefecturalIncomeTax, cityForeignTaxCredit, prefecturalForeignTaxCredit } =
    computeIncomeTaxAfterCredits(
      preCredit.taxableIncome,
      preCredit.separate?.cityIncomeTax ?? 0,
      preCredit.separate?.prefecturalIncomeTax ?? 0,
      preCredit.city.cityAdjustmentCredit,
      preCredit.prefecture.prefecturalAdjustmentCredit,
      credits,
    );

  return {
    ...preCredit,
    city: {
      ...preCredit.city,
      cityIncomeTax,
    },
    prefecture: {
      ...preCredit.prefecture,
      prefecturalIncomeTax,
    },
    totalResidenceTax: cityIncomeTax + prefecturalIncomeTax + preCredit.perCapitaTax,
    ...((cityForeignTaxCredit > 0 || prefecturalForeignTaxCredit > 0) && {
      foreignTaxCredit: { city: cityForeignTaxCredit, prefecture: prefecturalForeignTaxCredit },
    }),
  };
}

/**
 * Calculates the non-taxable limits for residence tax (Tokyo 23 wards standard).
 *
 * There are two limits:
 * 1. Per Capita Exempt Limit (所得割・均等割とも非課税): Below this, no residence tax at all.
 * 2. Income Exempt Limit (所得割が非課税): Below this, no income-based residence tax but per capita residence tax applies.
 *
 * Unlike the statute-fixed {@link NON_TAXABLE_STATUS_INCOME_LIMIT}, the 均等割 limit's amounts are
 * set by each municipality's ordinance within nationally prescribed bands keyed to the
 * 生活保護基準の級地区分; the amounts here are the 級地1 values (which include the Tokyo 23
 * wards), so they can overstate the limits for municipalities in 級地2・3.
 *
 * Exported for the 介護保険 第1号 tier judgment ({@link isResidenceTaxExempt},
 * {@link isDependentResidenceTaxable}), which shares the 級地1 simplification.
 *
 * @param qualifiedDependentsCount Number of qualified dependents (扶養親族等の数)
 * @returns Object containing both net income limits
 * @see https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/hikazeikijun/juuminzei-hikazei.html
 */
export function getResidenceTaxExemptionLimits(qualifiedDependentsCount: number): {
  perCapitaLimit: number;
  incomeBasedLimit: number;
} {
  if (qualifiedDependentsCount === 0) {
    return {
      perCapitaLimit: 450_000,
      incomeBasedLimit: 450_000,
    };
  }

  // With dependents: 350,000 * (dependents + 1) + 100,000 + add-on
  // Note: (dependents + 1) accounts for the taxpayer themselves
  const baseAmount = 350_000 * (qualifiedDependentsCount + 1) + 100_000;

  return {
    perCapitaLimit: baseAmount + 210_000,
    incomeBasedLimit: baseAmount + 320_000,
  };
}

/**
 * 調整控除額 (adjustment credit)
 * For taxable income of 2M or less: min(personal deduction difference x 5%, taxable income x 5%)
 * For taxable income over 2M: {personal deduction difference - (taxable income - 2M)}, floored at ¥50,000, x 5% (a ¥2,500 minimum)
 * No adjustment credit if net income exceeds 25M yen
 * @param netIncome
 * @param taxableIncome
 * @param personalDeductionDifference
 * @returns adjustment credit amount
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_6
 * @see https://www.town.hinode.tokyo.jp/0000000519.html
 */
// Exported for testing.
export function calculateAdjustmentCredit(
  netIncome: number,
  taxableIncome: number,
  personalDeductionDifference: number,
): number {
  let adjustmentCredit: number;
  if (netIncome > 25000000) {
    adjustmentCredit = 0;
  } else if (taxableIncome <= 2000000) {
    adjustmentCredit = ADJUSTMENT_CREDIT_RATE.taxOn(
      Math.min(personalDeductionDifference, taxableIncome),
    );
  } else {
    // taxableIncome > 2M
    // Per 地方税法 §314-6, the personal deduction difference is first reduced by
    // (taxable income - ¥2M), then floored at ¥50,000, before the 5% rate is applied
    // (so 50_000 * 0.05 = a ¥2,500 minimum adjustment credit).
    const reducedDifference = Math.max(
      personalDeductionDifference - (taxableIncome - 2_000_000),
      50_000,
    );
    adjustmentCredit = ADJUSTMENT_CREDIT_RATE.taxOn(reducedDifference);
  }
  return adjustmentCredit;
}
