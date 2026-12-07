// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type {
  BusinessIncomeStream,
  IncomeStream,
  RealEstateIncomeStream,
} from '../types/incomeStreams';

/**
 * Result of allocating real estate disallowances and the shared blue-filer deduction.
 */
export interface RealEstateAndBusinessAllocation {
  grossRealEstateIncome: number;
  realEstateDisallowedLandDebtInterest: number;
  disallowedForeignDepreciationLoss: number;
  combinedRealEstateAmount: number;
  netRealEstateBeforeDeduction: number;
  /** Foreign-source real estate income (or allowable foreign loss) under 所法95条 / 所令221条の2〜222条. */
  foreignRealEstateSourceIncome: number;
  /** Total creditable foreign tax paid across foreign real estate streams. */
  foreignRealEstateCreditableTax: number;
  grossBusinessIncome: number;
  realEstateBlueFilerDeduction: number;
  businessBlueFilerDeduction: number;
  totalBlueFilerDeduction: number;
  netRealEstateIncome: number;
  netBusinessIncome: number;
  perStreamRealEstateBlueFilerDeduction: Map<string, number>;
}

/**
 * Calculates statutory disallowances for real estate income (措法41条の4, 措法41条の4の3)
 * and allocates the shared blue-filer special deduction (青色申告特別控除, 措法25条の2) across
 * real estate and business income.
 *
 * Exported so both the calculation engine and UI components (e.g. IncomeDetailsModal)
 * share the exact same statutory allocation logic.
 */
export const calculateRealEstateAndBusinessAllocation = (
  incomeStreams: readonly IncomeStream[],
  blueFilerDeductionInput?: number,
): RealEstateAndBusinessAllocation => {
  const realEstateStreams = incomeStreams.filter(
    (s): s is RealEstateIncomeStream => s.type === 'realEstate',
  );
  const foreignRealEstateStreams = realEstateStreams.filter(s => s.location === 'foreign');
  const businessStream = incomeStreams.find(
    (s): s is BusinessIncomeStream => s.type === 'business',
  );

  let realEstateDisallowedLandDebtInterest = 0;
  let disallowedForeignDepreciationLoss = 0;
  let domesticRealEstateGrossAmount = 0;
  let effectiveForeignRealEstateAmount = 0;
  let combinedRealEstateAmount = 0;
  let netRealEstateBeforeDeduction = 0;
  let realEstateBlueFilerDeduction = 0;
  let netRealEstateIncome = 0;

  const grossRealEstateIncome = realEstateStreams.reduce((sum, s) => sum + s.amount, 0);

  if (realEstateStreams.length > 0) {
    const domesticRealEstateStreams = realEstateStreams.filter(s => s.location === 'domestic');

    // 1. Foreign real estate aggregation and 措法41条の4の3 (国外中古建物の減価償却費等の特例)
    // Loss attributable to foreign used building depreciation is deemed not to exist ("生じなかったものとみなす").
    // Under 措令26条の6の3, each foreign loss-making building's disallowed depreciation is capped at that
    // individual building's loss, and overall disallowed depreciation cannot exceed the net foreign loss.
    const foreignGrossAmount = foreignRealEstateStreams.reduce((sum, s) => sum + s.amount, 0);
    effectiveForeignRealEstateAmount = foreignGrossAmount;
    if (foreignGrossAmount < 0) {
      const foreignLoss = -foreignGrossAmount;
      const totalForeignDeprecDisallowed = foreignRealEstateStreams
        .filter(s => s.amount < 0)
        .reduce(
          (sum, s) =>
            sum + Math.min(-s.amount, Math.max(0, s.foreignUsedBuildingDepreciation ?? 0)),
          0,
        );
      disallowedForeignDepreciationLoss = Math.min(foreignLoss, totalForeignDeprecDisallowed);
      const allowableForeignLoss = foreignLoss - disallowedForeignDepreciationLoss;
      effectiveForeignRealEstateAmount = allowableForeignLoss === 0 ? 0 : -allowableForeignLoss;
    }

    // 2. Domestic real estate aggregation
    domesticRealEstateGrossAmount = domesticRealEstateStreams.reduce((sum, s) => sum + s.amount, 0);

    // 3. Combine domestic and allowable foreign real estate
    combinedRealEstateAmount = domesticRealEstateGrossAmount + effectiveForeignRealEstateAmount;

    // 4. 措法41条の4: 土地等を取得するために要した負債の利子の額
    // Unlike Art. 41-4-3, Art. 41-4 does NOT restrict internal netting within real estate income.
    // If combined real estate is positive, all land debt interest is fully deductible within the category.
    // When overall real estate income is negative, 措法41条の4① and 措令26条の6① disallow the portion of the net loss
    // up to the total interest on debt incurred to acquire land across ALL real estate properties (including profitable ones).
    netRealEstateBeforeDeduction = combinedRealEstateAmount;
    if (combinedRealEstateAmount < 0) {
      const overallLoss = -combinedRealEstateAmount;
      const totalLandDebtInterest = realEstateStreams.reduce(
        (sum, s) => sum + Math.max(0, s.landDebtInterest ?? 0),
        0,
      );
      realEstateDisallowedLandDebtInterest = Math.min(overallLoss, totalLandDebtInterest);
      const allowableOverallLoss = overallLoss - realEstateDisallowedLandDebtInterest;
      netRealEstateBeforeDeduction = allowableOverallLoss === 0 ? 0 : -allowableOverallLoss;
    }
  }

  // 5. Blue-filer special deduction (措法25条の2②):
  // Deducted first from real estate income, up to the net positive real estate income.
  // Any remaining deduction is applied to business income.
  let blueFilerPool = blueFilerDeductionInput ?? 0;
  if (netRealEstateBeforeDeduction > 0) {
    const deduction = Math.min(netRealEstateBeforeDeduction, blueFilerPool);
    realEstateBlueFilerDeduction = deduction;
    netRealEstateIncome = netRealEstateBeforeDeduction - deduction;
    blueFilerPool -= deduction;
  } else {
    realEstateBlueFilerDeduction = 0;
    netRealEstateIncome = netRealEstateBeforeDeduction;
  }

  // 6. Business income
  const grossBusinessIncome = businessStream?.amount ?? 0;
  let businessBlueFilerDeduction = 0;
  let netBusinessIncome = grossBusinessIncome;
  if (grossBusinessIncome > 0) {
    const deduction = Math.min(grossBusinessIncome, blueFilerPool);
    businessBlueFilerDeduction = deduction;
    netBusinessIncome = grossBusinessIncome - deduction;
    blueFilerPool -= deduction;
  }

  const totalBlueFilerDeduction = realEstateBlueFilerDeduction + businessBlueFilerDeduction;

  // 7. Per-stream allocation of real estate blue-filer deduction
  const perStreamRealEstateBlueFilerDeduction = new Map<string, number>();
  if (realEstateBlueFilerDeduction > 0) {
    const positiveStreams = realEstateStreams.filter(s => s.amount > 0);
    const positiveSum = positiveStreams.reduce((sum, s) => sum + s.amount, 0);
    let remainingToAllocate = realEstateBlueFilerDeduction;
    positiveStreams.forEach((s, idx) => {
      if (idx === positiveStreams.length - 1) {
        perStreamRealEstateBlueFilerDeduction.set(s.id, remainingToAllocate);
      } else {
        const share = Math.round(realEstateBlueFilerDeduction * (s.amount / positiveSum));
        perStreamRealEstateBlueFilerDeduction.set(s.id, share);
        remainingToAllocate -= share;
      }
    });
  }

  // 8. Foreign real estate source income and creditable foreign tax (所法95条 / 所令221条の2〜222条)
  let foreignRealEstateCreditableTax = 0;
  let foreignRealEstateSourceIncome = 0;
  if (foreignRealEstateStreams.length > 0) {
    foreignRealEstateCreditableTax = foreignRealEstateStreams.reduce(
      (sum, s) => sum + s.foreignTax,
      0,
    );

    if (effectiveForeignRealEstateAmount > 0) {
      if (domesticRealEstateGrossAmount > 0) {
        // Both domestic and foreign are positive: allocate blue-filer deduction pro-rata under 所令222条
        const foreignBlueFiler = Math.round(
          realEstateBlueFilerDeduction *
            (effectiveForeignRealEstateAmount /
              (domesticRealEstateGrossAmount + effectiveForeignRealEstateAmount)),
        );
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - foreignBlueFiler,
        );
      } else {
        // Domestic was non-positive; entire real estate blue-filer deduction is absorbed by foreign
        foreignRealEstateSourceIncome = Math.max(
          0,
          effectiveForeignRealEstateAmount - realEstateBlueFilerDeduction,
        );
      }
    } else if (effectiveForeignRealEstateAmount < 0) {
      // Under 所令221条の6① and 所法69条①, an allowable foreign real estate loss offsets other aggregate
      // foreign-source income (interest, aggregate dividends, foreign pension), but cannot offset separate
      // foreign dividends or take total foreign-source income below zero (所令221条の2).
      // Under 措法41条の4, the portion of the foreign loss attributable to foreign land debt interest is disallowed.
      const foreignLoss = -effectiveForeignRealEstateAmount;
      const foreignLandInterest = foreignRealEstateStreams.reduce(
        (sum, s) => sum + Math.max(0, s.landDebtInterest ?? 0),
        0,
      );
      const foreignDisallowedLandInterest = Math.min(foreignLoss, foreignLandInterest);
      const foreignAllowableLoss = foreignLoss - foreignDisallowedLandInterest;
      foreignRealEstateSourceIncome = foreignAllowableLoss === 0 ? 0 : -foreignAllowableLoss;
    }
  }

  return {
    grossRealEstateIncome,
    realEstateDisallowedLandDebtInterest,
    disallowedForeignDepreciationLoss,
    combinedRealEstateAmount,
    netRealEstateBeforeDeduction,
    foreignRealEstateSourceIncome,
    foreignRealEstateCreditableTax,
    grossBusinessIncome,
    realEstateBlueFilerDeduction,
    businessBlueFilerDeduction,
    totalBlueFilerDeduction,
    netRealEstateIncome,
    netBusinessIncome,
    perStreamRealEstateBlueFilerDeduction,
  };
};
