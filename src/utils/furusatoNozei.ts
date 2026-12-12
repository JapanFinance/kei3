// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  DECLARATION_SPECIAL_CREDIT_RATIOS,
  DONATION_BASIC_DEDUCTION_RATE,
  FURUSATO_AVERAGE_GIFT_COST_RATE,
  FURUSATO_AVERAGE_SHIPPING_COST_RATE,
  FURUSATO_INCOME_CEILING_RATE,
  FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE,
  FURUSATO_OUT_OF_POCKET_COST,
  FURUSATO_SPECIAL_DEDUCTION_BANDS,
  FURUSATO_SPECIAL_DEDUCTION_CEILING_RATE,
  getFurusatoSpecialDeductionFixedCap,
  MANDATORY_RETURN_PENSION_THRESHOLD,
  MANDATORY_RETURN_SALARY_THRESHOLD,
} from '../data/furusatoNozei';
import { getInvestmentIncomeTaxRates } from '../data/investmentIncomeTaxRates';
import { RECONSTRUCTION_SURTAX_RATE } from '../data/nationalIncomeTaxBrackets';
import { percentTo, Rate } from '../data/rate';
import {
  TEMPORARY_INCOME_INCLUSION_DIVISOR,
  TEMPORARY_INCOME_SPECIAL_DEDUCTION,
} from '../data/temporaryIncome';
import type {
  AdditionalDeductionsResult,
  HighIncomeMinimumTaxResult,
  HomeLoanTaxCreditResult,
} from '../types/deductionsAndCredits';
import {
  ZERO_FURUSATO_CALCULATION_BREAKDOWN,
  ZERO_FURUSATO_NOZEI_DETAILS,
  type FurusatoNozeiDetails,
  type FurusatoNozeiPlan,
  type FurusatoResidenceTaxCalculationBreakdown,
  type FurusatoTemporaryIncome,
  type OneStopIneligibilityReason,
} from '../types/furusatoNozei';
import type { SeparateNetIncome } from '../types/incomeStreams';
import type { ResidenceTaxDetails } from '../types/residenceTax';
import type { TakeHomeInputs, TakeHomeResults } from '../types/tax';
import type { IncomeClassAmounts } from './investmentIncome';
import {
  applyResidenceTaxCredits,
  CITY_RESIDENCE_TAX_RATE,
  PREFECTURAL_RESIDENCE_TAX_RATE,
} from './residenceTax';

export type { FurusatoTemporaryIncome, OneStopIneligibilityReason };

const ONE_HUNDRED_PERCENT = percentTo(3)(100);

// The nominal out-of-pocket cost at the limit is 2,000 yen. The residence tax
// credits are floored to 100 yen separately for the municipal and prefectural
// portions, so an ordinary result lands up to about 200 yen above the nominal
// figure; only a cost above that margin means the bracket shift, credit interaction,
// over-limit donation, or temporary income effect on the Furusato Nozei tab has actually
// raised the cost.
export const OUT_OF_POCKET_ROUNDING_MARGIN = 200;
const OUT_OF_POCKET_WARNING_THRESHOLD = FURUSATO_OUT_OF_POCKET_COST + OUT_OF_POCKET_ROUNDING_MARGIN;

export interface FurusatoResidenceCreditDetails {
  residenceTaxDonationBasicDeduction: number;
  residenceTaxSpecialDeduction: number;
  city: number;
  prefecture: number;
}

export interface FurusatoOneStopResidenceCreditDetails extends FurusatoResidenceCreditDetails {
  declarationSpecialCreditRatio: Rate;
  declarationSpecialCredit: number;
}

export interface FurusatoLimitDetails {
  finalLimit: number;
  calculationBreakdown: FurusatoResidenceTaxCalculationBreakdown;
}

const ZERO_FURUSATO_RESIDENCE_CREDIT: FurusatoResidenceCreditDetails = {
  residenceTaxDonationBasicDeduction: 0,
  residenceTaxSpecialDeduction: 0,
  city: 0,
  prefecture: 0,
};

const ZERO_FURUSATO_ONE_STOP_RESIDENCE_CREDIT: FurusatoOneStopResidenceCreditDetails = {
  ...ZERO_FURUSATO_RESIDENCE_CREDIT,
  declarationSpecialCreditRatio: Rate.ZERO,
  declarationSpecialCredit: 0,
};

/**
 * Calculates the national income tax donation deduction (寄附金控除, Income Tax Act Art. 78(1)).
 */
export const calculateNationalDonationDeduction = (
  donationAmount: number,
  incomeCeiling: number,
): number => Math.max(0, Math.min(donationAmount, incomeCeiling) - FURUSATO_OUT_OF_POCKET_COST);

/**
 * Total estimated out-of-pocket cost: donation amount minus income/residence tax
 * reductions, plus any incremental tax and social insurance effect on temporary income from
 * return gifts.
 */
export const getFurusatoOutOfPocketCost = (furusatoNozei: FurusatoNozeiDetails): number =>
  furusatoNozei.donationAmount -
  furusatoNozei.incomeTaxReduction -
  furusatoNozei.residenceTaxReduction +
  (furusatoNozei.temporaryIncomeEffect?.total ?? 0);

/**
 * Returns true when an out-of-pocket cost exceeds the nominal ¥2,200 rounding margin.
 */
export const isHighOutOfPocketCost = (cost: number): boolean =>
  cost > OUT_OF_POCKET_WARNING_THRESHOLD;

/**
 * Returns true when the statutory fixed yen cap on 特例控除額 (¥1,930,000 for 2027+) is strictly
 * tighter than the 20% income-based residence tax cap.
 */
export const isFurusatoFixedCapBinding = (
  breakdown: FurusatoResidenceTaxCalculationBreakdown,
): boolean => {
  if (breakdown.specialDeductionFixedCap === undefined) {
    return false;
  }
  const incomeBasedCap = FURUSATO_SPECIAL_DEDUCTION_CEILING_RATE.taxOn(
    breakdown.residenceTaxIncomeBasedForCap,
  );
  return incomeBasedCap > breakdown.specialDeductionFixedCap;
};

/**
 * Total out-of-pocket cost under the One-Stop Exception system (ワンストップ特例制度),
 * or undefined when One-Stop details are absent or ineligible.
 */
export const getFurusatoOneStopOutOfPocketCost = (
  furusatoNozei: FurusatoNozeiDetails,
): number | undefined =>
  furusatoNozei.oneStop?.eligible
    ? furusatoNozei.donationAmount - furusatoNozei.oneStop.residenceTaxReduction
    : undefined;

/**
 * Calculates the temporary income (一時所得) from Furusato Nozei return gifts for a given
 * donation amount, using FY2025 MIC survey averages (26.5% goods procurement + 5.7% shipping)
 * unless a custom actual economic benefit is provided, and applying the shared ¥500,000 annual
 * special deduction.
 */
export const calculateFurusatoTemporaryIncome = (
  donationAmount: number,
  existingTemporaryIncome: number = 0,
  customEconomicBenefit?: number,
): FurusatoTemporaryIncome => {
  // Allow negative prior temporary income (direct expenses > receipts) so internal offsetting
  // (内部通算, Income Tax Act Art. 34(2)) reduces the Furusato return-gift temporary income.
  const prior = Number.isFinite(existingTemporaryIncome) ? existingTemporaryIncome : 0;
  const specialDeduction = TEMPORARY_INCOME_SPECIAL_DEDUCTION;
  const isCustom = customEconomicBenefit !== undefined;

  let giftsValue: number;
  let shippingCost: number;
  let economicBenefit: number;

  if (isCustom) {
    const actual =
      Number.isFinite(customEconomicBenefit) && customEconomicBenefit > 0
        ? Math.round(customEconomicBenefit)
        : 0;
    giftsValue = actual;
    shippingCost = 0;
    economicBenefit = actual;
  } else {
    const isPositiveDonation = donationAmount > 0 && Number.isFinite(donationAmount);
    giftsValue = isPositiveDonation
      ? Math.round(donationAmount * FURUSATO_AVERAGE_GIFT_COST_RATE.toDecimal())
      : 0;
    shippingCost = isPositiveDonation
      ? Math.round(donationAmount * FURUSATO_AVERAGE_SHIPPING_COST_RATE.toDecimal())
      : 0;
    // Sum the rounded components so displayed breakdown rows always reconcile exactly.
    economicBenefit = giftsValue + shippingCost;
  }

  const totalBenefit = prior + economicBenefit;
  const remainingDeductionAllowance = Math.max(0, specialDeduction - Math.max(0, totalBenefit));
  const netBeforeGifts = Math.max(0, prior - specialDeduction);
  const netWithGifts = Math.max(0, totalBenefit - specialDeduction);
  const netTemporaryIncome = netWithGifts - netBeforeGifts;
  const taxableTemporaryIncome =
    Math.floor(netWithGifts / TEMPORARY_INCOME_INCLUSION_DIVISOR) -
    Math.floor(netBeforeGifts / TEMPORARY_INCOME_INCLUSION_DIVISOR);

  return {
    isEstimated: !isCustom,
    ...(prior !== 0 && { priorTemporaryIncome: prior }),
    giftsValue,
    shippingCost,
    economicBenefit,
    specialDeduction,
    remainingDeductionAllowance,
    netTemporaryIncome,
    taxableTemporaryIncome,
  };
};

export interface OneStopEligibilityDerived {
  /** Taxable temporary income from user-entered entries (`½`, before Furusato gifts). */
  taxableTemporaryIncome: number;
  giftTemporaryIncome: FurusatoTemporaryIncome;
  hasEmploymentIncome: boolean;
  grossEmploymentIncome: number;
  netEmploymentIncome: number;
  grossPublicPensionIncome: number;
  netPublicPensionIncome: number;
  netBusinessAndMiscIncome: number;
  businessBlueFilerDeduction: number;
  hasSeparateReportedInvestment: boolean;
  aggregateDividends: number;
  aggregateInterest: number;
  additionalDeductions: AdditionalDeductionsResult;
  familyNationalPension: number | undefined;
  homeLoanTaxCredit: HomeLoanTaxCreditResult | undefined;
  foreignTax: number;
  highIncomeMinimumTax: HighIncomeMinimumTaxResult | undefined;
}

/**
 * Evaluates statutory One-Stop Exception (ワンストップ特例制度) disqualifiers from normalized
 * inputs and baseline computed figures.
 *
 * Source: Local Tax Act Suppl. Art. 7(1) & (8); Income Tax Act Arts. 120, 121, 73;
 * Local Tax Act Arts. 45-2 & 317-2.
 */
export const evaluateOneStopIneligibilityReasons = (
  inputs: Pick<
    TakeHomeInputs,
    'incomeStreams' | 'dcPlanContributions' | 'homeLoanTaxCredit' | 'incomeYear'
  >,
  derived: OneStopEligibilityDerived,
): OneStopIneligibilityReason[] => {
  const reasons: OneStopIneligibilityReason[] = [];
  const hasHomeLoanCredit = (derived.homeLoanTaxCredit?.availableCredit ?? 0) > 0;

  if (derived.taxableTemporaryIncome > 0) {
    reasons.push('temporaryIncome');
  } else if (derived.giftTemporaryIncome.taxableTemporaryIncome > 0) {
    reasons.push('furusatoGiftTemporaryIncome');
  }
  if (derived.grossEmploymentIncome > MANDATORY_RETURN_SALARY_THRESHOLD) {
    reasons.push('employmentIncomeOverThreshold');
  }
  if (derived.grossPublicPensionIncome > MANDATORY_RETURN_PENSION_THRESHOLD) {
    reasons.push('publicPensionOverThreshold');
  }
  if (derived.netBusinessAndMiscIncome !== 0 || derived.businessBlueFilerDeduction > 0) {
    reasons.push('businessOrMiscIncome');
  }
  if (
    inputs.incomeStreams.some(s => s.type === 'realEstate' && (s.amount !== 0 || s.foreignTax > 0))
  ) {
    reasons.push('realEstateIncome');
  }
  if (
    inputs.incomeStreams.some(
      s => s.type === 'stockCompensation' && s.amount > 0 && s.issuerDomicile === 'foreign',
    )
  ) {
    reasons.push('foreignStockCompensation');
  }
  if (
    inputs.incomeStreams.some(
      s => s.type === 'publicPension' && s.amount > 0 && s.payerDomicile === 'foreign',
    )
  ) {
    reasons.push('foreignPublicPension');
  }
  // Local Tax Act Suppl. Art. 7(1) disqualifies anyone required to file a residence tax return
  // for non-donation reasons. Local Tax Act Arts. 45-2(1) & 317-2(1) proviso only exempts
  // taxpayers with no income outside salary OR no income outside public pension
  // (給与所得以外の所得又は公的年金等に係る所得以外の所得を有しなかったもの); positive net
  // income in both categories falls outside the statutory exemption even when ≤ ¥200,000.
  if (derived.netEmploymentIncome > 0 && derived.netPublicPensionIncome > 0) {
    reasons.push('employmentAndPublicPension');
  }
  if (
    !derived.hasEmploymentIncome &&
    derived.grossPublicPensionIncome > 0 &&
    (Math.max(0, inputs.dcPlanContributions || 0) > 0 ||
      derived.additionalDeductions.items.some(
        item => item.key === 'lifeInsurance' || item.key === 'earthquakeInsurance',
      ) ||
      hasHomeLoanCredit ||
      (derived.familyNationalPension ?? 0) > 0)
  ) {
    reasons.push('pensionerUnwithheldDeductions');
  }
  if (
    derived.hasSeparateReportedInvestment ||
    derived.aggregateDividends > 0 ||
    derived.aggregateInterest > 0
  ) {
    reasons.push('reportedInvestmentIncome');
  }
  if (derived.additionalDeductions.items.some(item => item.key === 'medical')) {
    reasons.push('medicalExpensesDeduction');
  }
  if (hasHomeLoanCredit && inputs.homeLoanTaxCredit?.moveInYear === inputs.incomeYear) {
    reasons.push('homeLoanFirstYear');
  }
  if (derived.foreignTax > 0) {
    reasons.push('foreignTaxCredit');
  }
  if (derived.highIncomeMinimumTax !== undefined) {
    reasons.push('highIncomeMinimumTax');
  }

  return reasons;
};

function usesSeparateTaxationSpecialRate(
  taxableIncome: number,
  adjustedTaxableIncome: number,
  separateNationalRate: Rate | undefined,
): separateNationalRate is Rate {
  return separateNationalRate !== undefined && (taxableIncome <= 0 || adjustedTaxableIncome < 0);
}

/**
 * Returns the 申告特例控除割合 applied to each side's 特例控除額 under the Furusato Nozei
 * One-Stop Exception system (Local Tax Act Supplementary Provisions Arts. 7-2 & 7-3)
 * for a given `adjustedTaxableIncome` (課税総所得金額 − 人的控除差調整額).
 *
 * @see calculateFurusatoAdjustedTaxableIncome
 * @see DECLARATION_SPECIAL_CREDIT_RATIOS
 */
export function getDeclarationSpecialCreditRatio(adjustedTaxableIncome: number): Rate {
  for (const band of DECLARATION_SPECIAL_CREDIT_RATIOS) {
    if (adjustedTaxableIncome <= band.maxAdjustedTaxableIncomeInclusive) {
      return band.ratio;
    }
  }
  return DECLARATION_SPECIAL_CREDIT_RATIOS[DECLARATION_SPECIAL_CREDIT_RATIOS.length - 1]!.ratio;
}

/**
 * Calculates the Furusato Nozei bracket-lookup income (`課税総所得金額 − 人的控除差調整額`) per
 * Local Tax Act Arts. 37-2(11)(i) and 314-7(11)(i), adding `max(0, nationalBasicDeduction −
 * 480,000)` to the Art. 314-6 personal deduction difference.
 */
export function calculateFurusatoAdjustedTaxableIncome(
  taxableIncome: number,
  personalDeductionDifference: number,
  nationalBasicDeduction: number = FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE,
): number {
  const basicDeductionAdjustment = Math.max(
    0,
    nationalBasicDeduction - FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE,
  );
  return taxableIncome - (personalDeductionDifference + basicDeductionAdjustment);
}

/**
 * Derives the Furusato Nozei special deduction rate (特例控除割合) from an income tax rate
 * under Local Tax Act Suppl. Art. 5-6 (`90% − incomeTaxRate × 1.021`).
 */
export function computeSpecialDeductionRate(incomeTaxRate: Rate): Rate {
  // 附則第5条の6 read-replacement: fold the 復興特別所得税 factor into the ratio
  const surtax = incomeTaxRate.times(RECONSTRUCTION_SURTAX_RATE);
  const totalIncomeTaxRate = incomeTaxRate.plus(surtax);

  return ONE_HUNDRED_PERCENT.minus(DONATION_BASIC_DEDUCTION_RATE).minus(totalIncomeTaxRate);
}

/**
 * Returns the 特例控除割合 for the taxpayer.
 *
 * The bands and ratios are the statute's own table (第37条の2第11項第一号: 195万円以下 →
 * 100分の85, …, 4,000万円超 → 100分の45) over 課税総所得金額 less the 人的控除差調整額, where each
 * ratio equals 90% minus the band's rate below. Under the amended Local Tax Act Arts. 37-2(11)(i)
 * and 314-7(11)(i), 人的控除差調整額 equals the Art. 314-6 personal deduction difference plus
 * `max(0, nationalBasicDeduction − 480,000)` (where `nationalBasicDeduction` is the prior-year
 * income-tax basic deduction under Income Tax Act Art. 86(2) and Special Tax Measures Act
 * Art. 41-16-2). 附則第5条の6 replaces each ratio for 平成26年度〜令和20年度 (2014–2038) with the
 * value that folds in the 復興特別所得税 factor (100分の85 → 100分の84.895, which equals
 * 90% − 5% × 1.021), so this function computes the replaced ratio as
 * 1 − donationBasicDeductionRate − (band rate × 1.021).
 *
 * When there is no 課税総所得金額, or the 人的控除差調整額 exceeds it, and investment income is
 * reported under 申告分離課税, 附則第5条の5第1項第5号 sets the ratio to 100分の75 instead —
 * 100分の74.685 after 附則第5条の6 — which is the same computation at that income's own 15%
 * rate. (Without reported income that case is 100分の90 under 第37条の2第11項第二号, which is
 * not modelled: the band table is applied as if the adjusted figure were in its lowest band.)
 *
 * Deliberately not derived from NATIONAL_INCOME_TAX_BRACKETS: the statute defines this table
 * itself and does not reference 所得税法, so the two tables only coincide under current law. They
 * already disagree at exact band boundaries — 1,950,000 is inside the 85% band here (195万円以下),
 * while the 速算表 data ends its 5% row at 1,949,000 and starts the 10% row at 1,950,000 (equal
 * tax either way at that point, but a different marginal rate). If the income tax brackets are
 * reformed, this table changes only when 地方税法 itself is amended.
 *
 * @param taxableIncome 住民税の課税総所得金額
 * @param personalDeductionDifference Art. 314-6 personal deduction difference (人的控除額の差の合計額)
 * @param separateNationalRate the 所得税 rate on the reported investment income, when there is
 *   any with a taxable amount left after the 所得控除; undefined otherwise
 * @param nationalBasicDeduction Prior-year national income tax basic deduction (defaults to ¥480,000)
 * @returns 特例控除割合
 * @see 地方税法第37条の2第11項第一号（道府県民税）・第314条の7第11項第一号（市町村民税）
 * @see 地方税法附則第5条の5第1項第五号（分離課税所得がある場合の特例控除額の特例）
 * @see 地方税法附則第5条の6（復興特別所得税分の読替え、平成26年度〜令和20年度）
 */
export function getSpecialDeductionMultiplier(
  taxableIncome: number,
  personalDeductionDifference: number,
  separateNationalRate: Rate | undefined,
  nationalBasicDeduction: number = FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE,
): Rate {
  const adjustedTaxableIncome = calculateFurusatoAdjustedTaxableIncome(
    taxableIncome,
    personalDeductionDifference,
    nationalBasicDeduction,
  );
  let incomeTaxRate: Rate;
  if (usesSeparateTaxationSpecialRate(taxableIncome, adjustedTaxableIncome, separateNationalRate)) {
    incomeTaxRate = separateNationalRate;
  } else {
    const matchedBand = FURUSATO_SPECIAL_DEDUCTION_BANDS.find(
      band => adjustedTaxableIncome <= band.maxAdjustedTaxableIncomeInclusive,
    );
    incomeTaxRate =
      matchedBand?.incomeTaxRate ??
      FURUSATO_SPECIAL_DEDUCTION_BANDS[FURUSATO_SPECIAL_DEDUCTION_BANDS.length - 1]!.incomeTaxRate;
  }

  return computeSpecialDeductionRate(incomeTaxRate);
}

function computeFurusatoCalculationBreakdown(
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  year: number,
  nationalBasicDeduction: number,
  totalNetIncome: number,
): FurusatoResidenceTaxCalculationBreakdown | undefined {
  const residenceSeparate = residenceTaxDetailsForCap.separate;
  const residenceSeparateTaxableIncome = residenceSeparate
    ? residenceSeparate.taxableDividends + residenceSeparate.taxableCapitalGains
    : 0;
  const totalResidenceTaxableIncome =
    residenceTaxDetailsForCap.taxableIncome + residenceSeparateTaxableIncome;
  if (totalResidenceTaxableIncome <= 0) {
    return undefined;
  }

  const separateNationalRate =
    residenceSeparateTaxableIncome > 0
      ? getInvestmentIncomeTaxRates(year).listedReportedNationalRate
      : undefined;

  // 調整控除後・住宅ローン控除前の所得割 — the base for the 20% special-deduction cap. It includes
  // the 所得割 on reported investment income (地方税法附則第33条の2第3項第4号, 第35条の2第4項
  // 第4号 as 第35条の2の2第4項 applies it, which read 「所得割の額」 in 第37条の2 as the sum).
  const residentTaxAmountForIncomePortion =
    residenceTaxDetailsForCap.totalResidenceTax - residenceTaxDetailsForCap.perCapitaTax;

  const residenceTaxableIncome = residenceTaxDetailsForCap.taxableIncome;
  const personalDeductionDifference = residenceTaxDetailsForCap.personalDeductionDifference;
  const basicDeductionAdjustment = Math.max(
    0,
    nationalBasicDeduction - FURUSATO_NATIONAL_BASIC_DEDUCTION_BASELINE,
  );
  const adjustedTaxableIncome = calculateFurusatoAdjustedTaxableIncome(
    residenceTaxableIncome,
    personalDeductionDifference,
    nationalBasicDeduction,
  );
  const isSeparateTaxationRate = usesSeparateTaxationSpecialRate(
    residenceTaxableIncome,
    adjustedTaxableIncome,
    separateNationalRate,
  );

  // Special deduction rate for resident tax (特例控除割合)
  const specialDeductionRate = getSpecialDeductionMultiplier(
    residenceTaxableIncome,
    personalDeductionDifference,
    separateNationalRate,
    nationalBasicDeduction,
  );

  // Statutory ceiling: donations eligible for the residence tax deduction cannot exceed 30% of
  // 総所得金額等 (地方税法第37条の2第1項第1号, 第314条の7第1項第1号; 附則第33条の2第3項第4号,
  // 第35条の2の2第4項 for 申告分離課税 listed investment income).
  // Note: kei3 currently uses the same `totalNetIncome` for both national income tax and residence
  // tax because none of the modeled income streams diverge between the two (from 2023 onward,
  // listed investment taxation methods are unified). If separately taxed retirement income
  // (分離課税の退職所得, 地方税法第50条の2・第328条) or unlisted small-dividend 申告不要
  // (措法第8条の5) are added later, residence tax 総所得金額等 will differ and must be passed
  // separately here.
  const donationIncomeCeiling = FURUSATO_INCOME_CEILING_RATE.taxOn(Math.max(0, totalNetIncome));
  const incomeBasedCap = FURUSATO_SPECIAL_DEDUCTION_CEILING_RATE.taxOn(
    residentTaxAmountForIncomePortion,
  );
  const specialDeductionFixedCap = getFurusatoSpecialDeductionFixedCap(year);
  const maxSpecialDeduction =
    specialDeductionFixedCap !== undefined
      ? Math.min(incomeBasedCap, specialDeductionFixedCap)
      : incomeBasedCap;

  return {
    residenceTaxableIncome,
    personalDeductionDifference,
    basicDeductionAdjustment,
    adjustedTaxableIncome,
    specialDeductionRate,
    isSeparateTaxationRate,
    residenceTaxIncomeBasedForCap: residentTaxAmountForIncomePortion,
    ...(specialDeductionFixedCap !== undefined && { specialDeductionFixedCap }),
    maxSpecialDeduction,
    donationIncomeCeiling,
  };
}

function computeFurusatoBasicAndSpecialParts(
  donationAmount: number,
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  breakdown: FurusatoResidenceTaxCalculationBreakdown,
) {
  const deductibleDonation = Math.max(
    Math.min(donationAmount, breakdown.donationIncomeCeiling) - FURUSATO_OUT_OF_POCKET_COST,
    0,
  );

  // Local Tax Act Arts. 314-7(1) (municipal 6%) & 37-2(1) (prefectural 4%), 1円未満切り上げ.
  const cityBasic = CITY_RESIDENCE_TAX_RATE.ceilOn(deductibleDonation);
  const prefectureBasic = PREFECTURAL_RESIDENCE_TAX_RATE.ceilOn(deductibleDonation);
  const residenceTaxDonationBasicDeduction = cityBasic + prefectureBasic;

  const uncappedSpecialDeduction = deductibleDonation * breakdown.specialDeductionRate.toDecimal();
  const isAtSpecialCap = uncappedSpecialDeduction >= breakdown.maxSpecialDeduction;
  const citySpecial = isAtSpecialCap
    ? residenceTaxDetailsForCap.cityProportion.ceilOn(breakdown.maxSpecialDeduction)
    : Math.ceil(uncappedSpecialDeduction * residenceTaxDetailsForCap.cityProportion.toDecimal());
  const prefectureSpecial = isAtSpecialCap
    ? residenceTaxDetailsForCap.prefecturalProportion.ceilOn(breakdown.maxSpecialDeduction)
    : Math.ceil(
        uncappedSpecialDeduction * residenceTaxDetailsForCap.prefecturalProportion.toDecimal(),
      );
  const residenceTaxSpecialDeduction = citySpecial + prefectureSpecial;

  return {
    residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction,
    cityBasic,
    prefectureBasic,
    citySpecial,
    prefectureSpecial,
  };
}

/**
 * Calculates Furusato Nozei residence tax credits from an already-computed
 * {@link FurusatoResidenceTaxCalculationBreakdown}.
 */
export function calculateFurusatoResidenceCreditFromBreakdown(
  donationAmount: number,
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  breakdown: FurusatoResidenceTaxCalculationBreakdown,
): FurusatoResidenceCreditDetails {
  if (donationAmount <= FURUSATO_OUT_OF_POCKET_COST) {
    return ZERO_FURUSATO_RESIDENCE_CREDIT;
  }

  const {
    residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction,
    cityBasic,
    prefectureBasic,
    citySpecial,
    prefectureSpecial,
  } = computeFurusatoBasicAndSpecialParts(donationAmount, residenceTaxDetailsForCap, breakdown);

  return {
    residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction,
    city: cityBasic + citySpecial,
    prefecture: prefectureBasic + prefectureSpecial,
  };
}

/**
 * Calculates One-Stop Exception residence tax credits (basic, special, and declaration special
 * credits) from an already-computed {@link FurusatoResidenceTaxCalculationBreakdown}.
 *
 * Statutory basis: Local Tax Act Supplementary Provisions Arts. 7-2(1)-(2), (4)-(5) and 7-3.
 * Each side's 申告特例控除額 equals that side's 特例控除額 multiplied by the statutory ratio
 * and ceiled to whole yen (1円未満切り上げ).
 *
 * @see computeFurusatoBasicAndSpecialParts
 * @see getDeclarationSpecialCreditRatio
 */
export function calculateFurusatoOneStopResidenceCreditFromBreakdown(
  donationAmount: number,
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  breakdown: FurusatoResidenceTaxCalculationBreakdown,
): FurusatoOneStopResidenceCreditDetails {
  if (donationAmount <= FURUSATO_OUT_OF_POCKET_COST) {
    return ZERO_FURUSATO_ONE_STOP_RESIDENCE_CREDIT;
  }

  const {
    residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction,
    cityBasic,
    prefectureBasic,
    citySpecial,
    prefectureSpecial,
  } = computeFurusatoBasicAndSpecialParts(donationAmount, residenceTaxDetailsForCap, breakdown);

  const ratio = getDeclarationSpecialCreditRatio(breakdown.adjustedTaxableIncome);
  const cityDeclarationSpecial = ratio.ceilOn(citySpecial);
  const prefectureDeclarationSpecial = ratio.ceilOn(prefectureSpecial);
  const declarationSpecialCredit = cityDeclarationSpecial + prefectureDeclarationSpecial;

  return {
    residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction,
    declarationSpecialCreditRatio: ratio,
    declarationSpecialCredit,
    city: cityBasic + citySpecial + cityDeclarationSpecial,
    prefecture: prefectureBasic + prefectureSpecial + prefectureDeclarationSpecial,
  };
}

/**
 * Calculates the residence tax credits (basic and special deductions, with municipal and
 * prefectural breakdown) for a given Furusato Nozei donation amount.
 */
export function calculateFurusatoResidenceCredit(
  donationAmount: number,
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  year: number,
  nationalBasicDeduction: number,
  totalNetIncome: number,
): FurusatoResidenceCreditDetails {
  if (donationAmount <= FURUSATO_OUT_OF_POCKET_COST) {
    return ZERO_FURUSATO_RESIDENCE_CREDIT;
  }

  const breakdown = computeFurusatoCalculationBreakdown(
    residenceTaxDetailsForCap,
    year,
    nationalBasicDeduction,
    totalNetIncome,
  );
  if (!breakdown) {
    return ZERO_FURUSATO_RESIDENCE_CREDIT;
  }

  return calculateFurusatoResidenceCreditFromBreakdown(
    donationAmount,
    residenceTaxDetailsForCap,
    breakdown,
  );
}

/**
 * Calculates the maximum deductible Furusato Nozei donation limit and its statutory
 * calculation breakdown.
 */
export function calculateFurusatoLimit(
  taxableIncomeForNationalIncomeTax: number,
  residenceTaxDetailsForCap: ResidenceTaxDetails,
  year: number,
  nationalBasicDeduction: number,
  totalNetIncome: number,
  reportedNationalTaxable?: SeparateNetIncome,
): FurusatoLimitDetails {
  const nationalClasses: IncomeClassAmounts = {
    aggregate: taxableIncomeForNationalIncomeTax,
    dividends: reportedNationalTaxable?.dividends ?? 0,
    capitalGains: reportedNationalTaxable?.capitalGains ?? 0,
  };
  const noLimit: FurusatoLimitDetails = {
    finalLimit: 0,
    calculationBreakdown: ZERO_FURUSATO_CALCULATION_BREAKDOWN,
  };

  if (nationalClasses.aggregate + nationalClasses.dividends + nationalClasses.capitalGains <= 0) {
    return noLimit;
  }

  const breakdown = computeFurusatoCalculationBreakdown(
    residenceTaxDetailsForCap,
    year,
    nationalBasicDeduction,
    totalNetIncome,
  );
  if (!breakdown) {
    return noLimit;
  }

  const furusatoNozeiLimit =
    breakdown.maxSpecialDeduction / breakdown.specialDeductionRate.toDecimal() +
    FURUSATO_OUT_OF_POCKET_COST;

  const finalLimit =
    Math.floor(Math.min(furusatoNozeiLimit, breakdown.donationIncomeCeiling) / 1000) * 1000;

  return {
    finalLimit,
    calculationBreakdown: breakdown,
  };
}

/** Assessed tax & social-insurance totals needed to compute Furusato Nozei deltas. */
export interface FurusatoTaxSnapshot {
  nationalIncomeTax: number;
  residenceTaxTotal: number;
  socialInsurance: number;
}

/**
 * Precomputed baseline state and engine evaluators required to simulate a Furusato Nozei donation
 * plan without re-running the full baseline tax and social-insurance pass.
 */
export interface FurusatoSimulationContext {
  inputs: TakeHomeInputs;
  baseline: TakeHomeResults;
  furusatoLimit: FurusatoLimitDetails;
  nationalDonationIncomeCeiling: number;
  preCreditResidenceTax: ResidenceTaxDetails;
  evaluateWithDonation: (
    donationAmount: number,
    taxReturnCredits: FurusatoResidenceCreditDetails,
  ) => FurusatoTaxSnapshot;
  evaluateWithDonationAndGiftTempIncome: (
    donationAmount: number,
    giftEconomicBenefit: number,
  ) => FurusatoTaxSnapshot;
}

/**
 * Evaluates a Furusato Nozei donation plan (defaulting to the optimal limit when `plan` is
 * omitted) against an already-computed baseline context: tax-return reductions, return-gift
 * temporary income effects, and One-Stop Exception eligibility and credits.
 */
export function evaluateFurusatoNozeiPlan(
  ctx: FurusatoSimulationContext,
  plan?: FurusatoNozeiPlan,
): FurusatoNozeiDetails {
  const { baseline, furusatoLimit } = ctx;
  if (furusatoLimit.finalLimit <= 0) {
    return ZERO_FURUSATO_NOZEI_DETAILS;
  }

  const activeDonationAmount =
    plan?.donationAmount !== undefined && Number.isFinite(plan.donationAmount)
      ? Math.max(0, Math.round(plan.donationAmount))
      : furusatoLimit.finalLimit;

  const nationalDonationDeduction = calculateNationalDonationDeduction(
    activeDonationAmount,
    ctx.nationalDonationIncomeCeiling,
  );

  const taxReturnCredits = calculateFurusatoResidenceCreditFromBreakdown(
    activeDonationAmount,
    ctx.preCreditResidenceTax,
    furusatoLimit.calculationBreakdown,
  );

  const baselineResidenceTaxTotal = baseline.residenceTax.totalResidenceTax;
  const withFurusato = ctx.evaluateWithDonation(activeDonationAmount, taxReturnCredits);
  const incomeTaxReduction = Math.max(
    0,
    baseline.nationalIncomeTax - withFurusato.nationalIncomeTax,
  );
  const residenceTaxReduction = Math.max(
    0,
    baselineResidenceTaxTotal - withFurusato.residenceTaxTotal,
  );

  const giftTempIncome = calculateFurusatoTemporaryIncome(
    activeDonationAmount,
    baseline.temporaryIncome?.netBeforeDeduction ?? 0,
    plan?.giftEconomicBenefit,
  );

  let temporaryIncomeEffect: FurusatoNozeiDetails['temporaryIncomeEffect'];
  if (giftTempIncome.netTemporaryIncome > 0) {
    const withFurusatoAndTempIncome = ctx.evaluateWithDonationAndGiftTempIncome(
      activeDonationAmount,
      giftTempIncome.economicBenefit,
    );
    const nationalIncomeTaxDelta =
      withFurusatoAndTempIncome.nationalIncomeTax - withFurusato.nationalIncomeTax;
    const residenceTaxDelta =
      withFurusatoAndTempIncome.residenceTaxTotal - withFurusato.residenceTaxTotal;
    const socialInsuranceDelta =
      withFurusatoAndTempIncome.socialInsurance - withFurusato.socialInsurance;
    temporaryIncomeEffect = {
      nationalIncomeTax: nationalIncomeTaxDelta,
      residenceTax: residenceTaxDelta,
      ...(socialInsuranceDelta !== 0 && { socialInsurance: socialInsuranceDelta }),
      total: nationalIncomeTaxDelta + residenceTaxDelta + socialInsuranceDelta,
    };
  }

  const ineligibleReasons = evaluateOneStopIneligibilityReasons(ctx.inputs, {
    taxableTemporaryIncome: baseline.temporaryIncome?.taxableAmount ?? 0,
    giftTemporaryIncome: giftTempIncome,
    hasEmploymentIncome: baseline.hasEmploymentIncome,
    grossEmploymentIncome: baseline.grossEmploymentIncome,
    netEmploymentIncome: baseline.netEmploymentIncome ?? 0,
    grossPublicPensionIncome: baseline.grossPublicPensionIncome ?? 0,
    netPublicPensionIncome: baseline.netPublicPensionIncome ?? 0,
    netBusinessAndMiscIncome: baseline.netBusinessAndMiscIncome,
    businessBlueFilerDeduction: baseline.businessBlueFilerDeduction ?? 0,
    hasSeparateReportedInvestment: baseline.investmentIncome?.reported?.separate !== undefined,
    aggregateDividends: baseline.investmentIncome?.reported?.aggregate?.dividends ?? 0,
    aggregateInterest: baseline.investmentIncome?.reported?.aggregate?.interest ?? 0,
    additionalDeductions: baseline.additionalDeductions,
    familyNationalPension: baseline.familyNationalPension,
    homeLoanTaxCredit: baseline.homeLoanTaxCredit,
    foreignTax: baseline.foreignTaxCredit?.foreignTax ?? 0,
    highIncomeMinimumTax: baseline.highIncomeMinimumTax,
  });

  let oneStop: FurusatoNozeiDetails['oneStop'];
  if (ineligibleReasons.length > 0) {
    oneStop = { eligible: false, ineligibleReasons };
  } else {
    const oneStopCredit = calculateFurusatoOneStopResidenceCreditFromBreakdown(
      activeDonationAmount,
      ctx.preCreditResidenceTax,
      furusatoLimit.calculationBreakdown,
    );
    // Foreign tax credit unconditionally disqualifies One-Stop above, so only home-loan
    // spillover and Furusato credits can coexist here.
    const oneStopResidenceTax = applyResidenceTaxCredits(ctx.preCreditResidenceTax, {
      homeLoan: baseline.homeLoanTaxCredit?.appliedToResidenceTax ?? 0,
      furusato: { city: oneStopCredit.city, prefecture: oneStopCredit.prefecture },
    });
    const oneStopResidenceTaxReduction = Math.max(
      0,
      baselineResidenceTaxTotal - oneStopResidenceTax.totalResidenceTax,
    );
    oneStop = {
      eligible: true,
      declarationSpecialCreditRatio: oneStopCredit.declarationSpecialCreditRatio,
      residenceTaxDeclarationSpecialCredit: oneStopCredit.declarationSpecialCredit,
      municipalTaxCredit: oneStopCredit.city,
      prefecturalTaxCredit: oneStopCredit.prefecture,
      residenceTaxReduction: oneStopResidenceTaxReduction,
    };
  }

  return {
    limit: furusatoLimit.finalLimit,
    donationAmount: activeDonationAmount,
    nationalDonationDeduction,
    nationalDonationIncomeCeiling: ctx.nationalDonationIncomeCeiling,
    incomeTaxReduction,
    residenceTaxDonationBasicDeduction: taxReturnCredits.residenceTaxDonationBasicDeduction,
    residenceTaxSpecialDeduction: taxReturnCredits.residenceTaxSpecialDeduction,
    municipalTaxCredit: taxReturnCredits.city,
    prefecturalTaxCredit: taxReturnCredits.prefecture,
    residenceTaxReduction,
    calculationBreakdown: furusatoLimit.calculationBreakdown,
    giftTemporaryIncome: giftTempIncome,
    ...(temporaryIncomeEffect && { temporaryIncomeEffect }),
    oneStop,
  };
}
