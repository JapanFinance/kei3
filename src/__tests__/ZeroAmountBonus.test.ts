// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { DEFAULT_PROVIDER } from '../types/healthInsurance';
import { calculateEmploymentInsuranceBreakdown } from '../utils/employmentInsuranceCalculator';
import { calculateHealthInsuranceBreakdown } from '../utils/healthInsuranceCalculator';
import { calculatePensionBreakdown } from '../utils/pensionCalculator';

const TEST_INCOME_YEAR = 2026;

describe('Zero Amount Bonus Handling', () => {
  const zeroAmountBonus = { amount: 0, type: 'bonus' as const, month: 6, id: '1' };
  const validBonus = { amount: 500000, type: 'bonus' as const, month: 6, id: '2' };

  describe('calculateEmploymentInsuranceBreakdown', () => {
    it('should handle zero amount bonus correctly', () => {
      // Should be 0 if salary is 0 and bonus is 0
      const result = calculateEmploymentInsuranceBreakdown(0, [zeroAmountBonus], TEST_INCOME_YEAR);

      expect(result).toEqual({ total: 0, bonusPortion: 0 });
    });

    it('should handle mixed zero and non-zero bonuses', () => {
      // Salary 0, one valid bonus
      const resultWithValid = calculateEmploymentInsuranceBreakdown(
        0,
        [validBonus],
        TEST_INCOME_YEAR,
      );

      // Salary 0, one valid bonus and one zero bonus
      const resultWithMixed = calculateEmploymentInsuranceBreakdown(
        0,
        [validBonus, zeroAmountBonus],
        TEST_INCOME_YEAR,
      );

      expect(resultWithMixed).toEqual(resultWithValid);
    });
  });

  describe('calculateHealthInsuranceBreakdown', () => {
    it('should handle zero amount bonus correctly', () => {
      // Calculate with no bonuses first
      const baseResult = calculateHealthInsuranceBreakdown(
        3000000,
        false,
        DEFAULT_PROVIDER,
        TEST_INCOME_YEAR,
        'Tokyo',
        undefined,
        [],
      );

      // Calculate with zero bonus
      const resultWithZeroBonus = calculateHealthInsuranceBreakdown(
        3000000,
        false,
        DEFAULT_PROVIDER,
        TEST_INCOME_YEAR,
        'Tokyo',
        undefined,
        [zeroAmountBonus],
      );

      expect(resultWithZeroBonus.bonusPortion).toBe(0);
      expect(resultWithZeroBonus.total).toBe(baseResult.total);
    });
  });

  describe('calculatePensionBreakdown', () => {
    it('should handle zero amount bonus correctly', () => {
      // Calculate with no bonuses first
      const baseResult = calculatePensionBreakdown(true, 250000, true, [], TEST_INCOME_YEAR);

      // Calculate with zero bonus
      const resultWithZeroBonus = calculatePensionBreakdown(
        true,
        250000,
        true,
        [zeroAmountBonus],
        TEST_INCOME_YEAR,
      );

      expect(resultWithZeroBonus.bonusPortion).toBe(0);
      expect(resultWithZeroBonus.total).toBe(baseResult.total);
    });
  });
});
