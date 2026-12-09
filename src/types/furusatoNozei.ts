// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Rate } from '../data/rate';
import { TEMPORARY_INCOME_SPECIAL_DEDUCTION } from '../data/temporaryIncome';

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
  /** Statutory fixed yen cap on special deduction when in force (¥1,930,000 for 2027+; undefined for ≤ 2026). */
  specialDeductionFixedCap?: number | undefined;
  /** Effective statutory cap on special deduction: min(20% × 所得割, specialDeductionFixedCap ?? Infinity). */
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
