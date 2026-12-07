// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Rate } from '../data/rate';
import type { ForeignTaxCreditAmounts } from './deductionsAndCredits';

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
