// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { calculateIncomeAdjustmentDeductionAmount } from '../data/netEmploymentIncome';
import {
  DEDUCTION_TYPES,
  type Dependent,
  type DependentAgeRange,
  type DisabilityLevel,
  type OtherDependent,
  type Spouse,
  type SpouseAgeRange,
} from '../types/dependents';
import {
  calculateDependentDeductions,
  calculateDependentNetIncomeComponents,
  calculateDependentTotalNetIncome,
  countDependentsWithinEligibilityIncome,
  hasDependentRelativeUnder23,
  hasIncomeAdjustmentDeductionDependent,
} from '../utils/dependentDeductions';
import { makeDependent, makeMember, makeSpouse } from './fixtures/dependents';

const TEST_INCOME_YEAR = 2026;

// --- Helper functions to test internal logic via public API ---

function isEligibleForDependentDeduction(dependent: Dependent, year?: number): boolean {
  const result = calculateDependentDeductions([dependent], year ?? TEST_INCOME_YEAR, 5000000);
  return result.nationalTax.dependentDeduction > 0;
}

function isEligibleForSpouseDeduction(dependent: Dependent, year?: number): boolean {
  const result = calculateDependentDeductions([dependent], year ?? TEST_INCOME_YEAR, 5000000);
  return result.nationalTax.spouseDeduction > 0;
}

function isEligibleForSpouseSpecialDeduction(dependent: Dependent, year?: number): boolean {
  const result = calculateDependentDeductions([dependent], year ?? TEST_INCOME_YEAR, 5000000);
  return result.nationalTax.spouseSpecialDeduction > 0;
}

function isEligibleForSpecificRelativeSpecialDeduction(
  dependent: Dependent,
  year?: number,
): boolean {
  const result = calculateDependentDeductions([dependent], year ?? TEST_INCOME_YEAR, 5000000);
  return result.nationalTax.specificRelativeDeduction > 0;
}

function isSpecialDependent(dependent: Dependent): boolean {
  const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, 5000000);
  // Special dependent deduction amount is 630,000
  return result.nationalTax.dependentDeduction === 630000;
}

function isElderlyDependent(dependent: Dependent): boolean {
  const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, 5000000);
  // Elderly dependent deduction amount is 480,000 or 580,000 (cohabiting parent)
  return (
    result.nationalTax.dependentDeduction === 480000 ||
    result.nationalTax.dependentDeduction === 580000
  );
}

function getSpouseSpecialDeduction(
  spouseNetIncome: number,
  taxpayerNetIncome: number,
  year?: number,
) {
  const spouse: Dependent = makeSpouse({
    id: 'test-spouse',
    ageRange: '20to39',
    isSameHousehold: true,
    income: {
      grossEmploymentIncome: 0,
      grossPublicPensionIncome: 0,
      otherNetIncome: spouseNetIncome,
    },
  });
  const result = calculateDependentDeductions(
    [spouse],
    year ?? TEST_INCOME_YEAR,
    taxpayerNetIncome,
  );
  return {
    national: result.nationalTax.spouseSpecialDeduction,
    residence: result.residenceTax.spouseSpecialDeduction,
  };
}

function getSpecificRelativeDeduction(dependentNetIncome: number, year?: number) {
  const dependent: Dependent = makeDependent({
    id: 'test-child',
    relationship: 'child',
    ageRange: '20to22',
    isSameHousehold: false,
    income: {
      grossEmploymentIncome: 0,
      grossPublicPensionIncome: 0,
      otherNetIncome: dependentNetIncome,
    },
  });
  const result = calculateDependentDeductions([dependent], year ?? TEST_INCOME_YEAR, 5000000);
  return {
    national: result.nationalTax.specificRelativeDeduction,
    residence: result.residenceTax.specificRelativeDeduction,
  };
}

/**
 * Helper to test spouse deduction logic via the public API
 */
function getSpouseDeduction(isElderly: boolean, taxpayerNetIncome: number) {
  const dependent: Dependent = makeSpouse({
    id: 'test-spouse',
    ageRange: isElderly ? '70to74' : '20to39',
    isSameHousehold: true,
  });

  const results = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, taxpayerNetIncome);
  return {
    national: results.nationalTax.spouseDeduction,
    residence: results.residenceTax.spouseDeduction,
  };
}

/**
 * Tests for dependent deduction eligibility and calculations
 *
 * These tests verify the 2026 tax reform thresholds are correctly applied:
 * - Dependent deduction: income ≤ 62万円 (changed from 58万円 in R8)
 * - Spouse deduction: income ≤ 62万円 (changed from 58万円 in R8)
 * - Spouse special deduction: 62万円 < income ≤ 133万円 (lower bound changed from 58万円 in R8)
 * - Specific relative deduction: 62万円 < income ≤ 123万円 (lower bound changed from 58万円 in R8)
 *
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm
 */

describe('Dependent Deduction Eligibility (扶養控除)', () => {
  describe('At 62万円 threshold (2026 reform)', () => {
    it('qualifies with income at exactly 620,000 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_000, // Net = 620,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(dependent)).toBe(true);
    });

    it('does not qualify with income at 620,001 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_001, // Net = 620,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(dependent)).toBe(false);
    });

    it('qualifies with income at 619,999 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_359_999, // Net = 619,999
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(dependent)).toBe(true);
    });
  });

  describe('Old threshold boundary (48万円) no longer applies', () => {
    it('qualifies with income at 480,001 yen (would have failed under old rules)', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_130_001, // Net = 480,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(dependent)).toBe(true);
    });

    it('qualifies with income at 550,000 yen (between old and new thresholds)', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_200_000, // Net = 550,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(dependent)).toBe(true);
    });
  });

  describe('Spouse is never eligible for dependent deduction', () => {
    it('spouse with zero income does not qualify', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 0,
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(spouse)).toBe(false);
    });

    it('spouse with 500,000 yen income does not qualify', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_150_000, // Net = 500,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForDependentDeduction(spouse)).toBe(false);
    });
  });
});

describe('Spouse Deduction Eligibility (配偶者控除)', () => {
  describe('At 62万円 threshold (2026 reform)', () => {
    it('qualifies with income at exactly 620,000 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_000, // Net = 620,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseDeduction(spouse)).toBe(true);
    });

    it('does not qualify with income at 620,001 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_001, // Net = 620,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseDeduction(spouse)).toBe(false);
    });

    it('qualifies with income at 579,999 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_229_999, // Net = 579,999
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseDeduction(spouse)).toBe(true);
    });
  });

  describe('Old threshold boundary (48万円) no longer applies', () => {
    it('qualifies with income at 480,001 yen (would have failed under old rules)', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_130_001, // Net = 480,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseDeduction(spouse)).toBe(true);
    });
  });

  describe('Non-spouse never qualifies', () => {
    it('child with zero income does not qualify for spouse deduction', () => {
      const child: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 0,
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseDeduction(child)).toBe(false);
    });
  });
});

describe('Spouse Special Deduction Eligibility (配偶者特別控除)', () => {
  describe('At lower threshold boundary (62万円)', () => {
    it('does not qualify at exactly 620,000 yen (must be above)', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_000, // Net = 620,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(false);
    });

    it('qualifies at 620,001 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_001, // Net = 620,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(true);
    });
  });

  describe('At upper threshold boundary (133万円)', () => {
    it('qualifies at exactly 1,330,000 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_980_000, // Net = 1,330,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(true);
    });

    it('does not qualify at 1,330,001 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 0, // Using otherNetIncome for exact control
          grossPublicPensionIncome: 0,
          otherNetIncome: 1_330_001,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(false);
    });
  });

  describe('Old lower boundary (48万円) no longer applies', () => {
    it('does not qualify at 480,001 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_130_001, // Net = 480,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      // This is below the new 58万円 threshold, so it falls into spouse deduction range
      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(false);
      expect(isEligibleForSpouseDeduction(spouse)).toBe(true);
    });
  });

  describe('Middle range values', () => {
    it('qualifies at 650,000 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_390_000, // Net = 650,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(true);
    });

    it('qualifies at 1,000,000 yen', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_650_000, // Net = 1,000,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(true);
    });
  });
});

describe('Spouse Special Deduction Amounts (with low taxpayer income)', () => {
  const taxpayerIncome = 5_000_000; // Below phase-out threshold

  describe('First bracket (62万円超～95万円以下)', () => {
    it('returns correct national tax amount at 620,001 yen', () => {
      expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).national).toBe(380_000);
    });

    it('returns correct residence tax amount at 620,001 yen', () => {
      expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).residence).toBe(330_000);
      expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).residence).toBe(330_000);
    });

    it('returns correct amount at 950,000 yen (upper bound)', () => {
      expect(getSpouseSpecialDeduction(950_000, taxpayerIncome).national).toBe(380_000);
    });
  });

  describe('Bracket boundaries', () => {
    it('transitions correctly at 95万円', () => {
      expect(getSpouseSpecialDeduction(950_000, taxpayerIncome).national).toBe(380_000);
      expect(getSpouseSpecialDeduction(950_001, taxpayerIncome).national).toBe(360_000);
    });

    it('transitions correctly at 100万円', () => {
      expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).national).toBe(360_000);
      expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).national).toBe(310_000);
    });

    it('transitions correctly at 105万円', () => {
      expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).national).toBe(310_000);
      expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).national).toBe(260_000);
    });

    it('transitions correctly at 110万円', () => {
      expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).national).toBe(260_000);
      expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).national).toBe(210_000);
    });

    it('transitions correctly at 115万円', () => {
      expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).national).toBe(210_000);
      expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).national).toBe(160_000);
    });

    it('transitions correctly at 120万円', () => {
      expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).national).toBe(160_000);
      expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).national).toBe(110_000);
    });

    it('transitions correctly at 125万円', () => {
      expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).national).toBe(110_000);
      expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).national).toBe(60_000);
    });

    it('transitions correctly at 130万円', () => {
      expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).national).toBe(60_000);
      expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).national).toBe(30_000);
    });

    it('upper limit at 133万円', () => {
      expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).national).toBe(30_000);
      expect(getSpouseSpecialDeduction(1_330_001, taxpayerIncome).national).toBe(0);
    });
  });

  describe('Returns 0 outside valid range', () => {
    it('returns 0 for income at or below spouse deduction threshold', () => {
      expect(getSpouseSpecialDeduction(580_000, taxpayerIncome).national).toBe(0);
      expect(getSpouseSpecialDeduction(500_000, taxpayerIncome).national).toBe(0);
    });

    it('returns 0 for income above upper limit', () => {
      expect(getSpouseSpecialDeduction(1_330_001, taxpayerIncome).national).toBe(0);
      expect(getSpouseSpecialDeduction(2_000_000, taxpayerIncome).national).toBe(0);
    });
  });
});

describe('Specific Relative Special Deduction Eligibility (特定親族特別控除)', () => {
  describe('Age 19-22 at threshold boundaries', () => {
    it('does not qualify at exactly 620,000 yen (must be above)', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_000, // Net = 620,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(false);
      // Should qualify for regular dependent deduction instead
      expect(isEligibleForDependentDeduction(dependent)).toBe(true);
    });

    it('qualifies at 620,001 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_360_001, // Net = 620,001
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(true);
    });

    it('qualifies at exactly 1,230,000 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 0,
          grossPublicPensionIncome: 0,
          otherNetIncome: 1_230_000, // Using otherNetIncome for exact control
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(true);
    });

    it('does not qualify at 1,230,001 yen', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 0, // Using otherNetIncome for exact control
          grossPublicPensionIncome: 0,
          otherNetIncome: 1_230_001,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(false);
    });
  });

  describe('Wrong age range does not qualify', () => {
    it('age 16-18 does not qualify', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '16to18',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_650_000, // Net = 1,000,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(false);
    });

    it('age 23 (in 23to64 category) does not qualify', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '23to39',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_650_000, // Net = 1,000,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(false);
    });

    it('age 70+ does not qualify', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'parent',
        ageRange: '70to74',
        isSameHousehold: false,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_650_000, // Net = 1,000,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent)).toBe(false);
    });
  });

  describe('Spouse never qualifies', () => {
    it('spouse with income in range does not qualify', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: true,
        disability: 'none',
        income: {
          grossEmploymentIncome: 1_650_000, // Net = 1,000,000
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(spouse)).toBe(false);
      expect(isEligibleForSpouseSpecialDeduction(spouse)).toBe(true);
    });
  });
});

describe('Specific Relative Special Deduction Amounts', () => {
  describe('First bracket (62万円超～85万円以下)', () => {
    it('returns correct national tax amount at 620,001 yen', () => {
      expect(getSpecificRelativeDeduction(620_001).national).toBe(630_000);
    });

    it('returns correct residence tax amount at 620,001 yen', () => {
      expect(getSpecificRelativeDeduction(620_001).residence).toBe(450_000);
    });

    it('returns correct amount at 850,000 yen (upper bound)', () => {
      expect(getSpecificRelativeDeduction(850_000).national).toBe(630_000);
    });
  });

  describe('Bracket boundaries (national tax)', () => {
    it('transitions correctly at 85万円', () => {
      expect(getSpecificRelativeDeduction(850_000).national).toBe(630_000);
      expect(getSpecificRelativeDeduction(850_001).national).toBe(610_000);
    });

    it('transitions correctly at 90万円', () => {
      expect(getSpecificRelativeDeduction(900_000).national).toBe(610_000);
      expect(getSpecificRelativeDeduction(900_001).national).toBe(510_000);
    });

    it('transitions correctly at 95万円', () => {
      expect(getSpecificRelativeDeduction(950_000).national).toBe(510_000);
      expect(getSpecificRelativeDeduction(950_001).national).toBe(410_000);
    });

    it('transitions correctly at 100万円', () => {
      expect(getSpecificRelativeDeduction(1_000_000).national).toBe(410_000);
      expect(getSpecificRelativeDeduction(1_000_001).national).toBe(310_000);
    });

    it('transitions correctly at 105万円', () => {
      expect(getSpecificRelativeDeduction(1_050_000).national).toBe(310_000);
      expect(getSpecificRelativeDeduction(1_050_001).national).toBe(210_000);
    });

    it('transitions correctly at 110万円', () => {
      expect(getSpecificRelativeDeduction(1_100_000).national).toBe(210_000);
      expect(getSpecificRelativeDeduction(1_100_001).national).toBe(110_000);
    });

    it('transitions correctly at 115万円', () => {
      expect(getSpecificRelativeDeduction(1_150_000).national).toBe(110_000);
      expect(getSpecificRelativeDeduction(1_150_001).national).toBe(60_000);
    });

    it('transitions correctly at 120万円', () => {
      expect(getSpecificRelativeDeduction(1_200_000).national).toBe(60_000);
      expect(getSpecificRelativeDeduction(1_200_001).national).toBe(30_000);
    });

    it('upper limit at 123万円', () => {
      expect(getSpecificRelativeDeduction(1_230_000).national).toBe(30_000);
      expect(getSpecificRelativeDeduction(1_230_001).national).toBe(0);
    });
  });

  describe('Bracket boundaries (residence tax)', () => {
    it('first three brackets all return 45万円', () => {
      // 62万円超～85万円以下
      expect(getSpecificRelativeDeduction(620_001).residence).toBe(450_000);
      expect(getSpecificRelativeDeduction(850_000).residence).toBe(450_000);

      // 85万円超～90万円以下
      expect(getSpecificRelativeDeduction(850_001).residence).toBe(450_000);
      expect(getSpecificRelativeDeduction(900_000).residence).toBe(450_000);

      // 90万円超～95万円以下
      expect(getSpecificRelativeDeduction(900_001).residence).toBe(450_000);
      expect(getSpecificRelativeDeduction(950_000).residence).toBe(450_000);
    });

    it('transitions correctly at 95万円', () => {
      expect(getSpecificRelativeDeduction(950_000).residence).toBe(450_000);
      expect(getSpecificRelativeDeduction(950_001).residence).toBe(410_000);
    });

    it('transitions correctly at 100万円', () => {
      expect(getSpecificRelativeDeduction(1_000_000).residence).toBe(410_000);
      expect(getSpecificRelativeDeduction(1_000_001).residence).toBe(310_000);
    });

    it('transitions correctly at 105万円', () => {
      expect(getSpecificRelativeDeduction(1_050_000).residence).toBe(310_000);
      expect(getSpecificRelativeDeduction(1_050_001).residence).toBe(210_000);
    });

    it('transitions correctly at 110万円', () => {
      expect(getSpecificRelativeDeduction(1_100_000).residence).toBe(210_000);
      expect(getSpecificRelativeDeduction(1_100_001).residence).toBe(110_000);
    });

    it('transitions correctly at 115万円', () => {
      expect(getSpecificRelativeDeduction(1_150_000).residence).toBe(110_000);
      expect(getSpecificRelativeDeduction(1_150_001).residence).toBe(60_000);
    });

    it('transitions correctly at 120万円', () => {
      expect(getSpecificRelativeDeduction(1_200_000).residence).toBe(60_000);
      expect(getSpecificRelativeDeduction(1_200_001).residence).toBe(30_000);
    });

    it('upper limit at 123万円', () => {
      expect(getSpecificRelativeDeduction(1_230_000).residence).toBe(30_000);
      expect(getSpecificRelativeDeduction(1_230_001).residence).toBe(0);
    });
  });

  describe('Returns 0 outside valid range', () => {
    it('returns 0 for income at or below dependent deduction threshold', () => {
      expect(getSpecificRelativeDeduction(580_000).national).toBe(0);
      expect(getSpecificRelativeDeduction(500_000).national).toBe(0);
    });

    it('returns 0 for income above upper limit (123万円)', () => {
      expect(getSpecificRelativeDeduction(1_230_001).national).toBe(0);
      expect(getSpecificRelativeDeduction(2_000_000).national).toBe(0);
    });
  });
});

describe('Special Dependent (特定扶養親族) Classification', () => {
  it('age 19-22 with income ≤ 58万円 is special dependent', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '20to22',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_230_000, // Net = 580,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    expect(isSpecialDependent(dependent)).toBe(true);
  });

  it('age 19-22 with income > 62万円 is not special dependent', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '20to22',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_360_001, // Net = 620,001
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    expect(isSpecialDependent(dependent)).toBe(false);
  });
});

describe('Elderly Dependent Classification', () => {
  it('age 70+ with income ≤ 58万円 is elderly dependent', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'parent',
      ageRange: '70to74',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_230_000, // Net = 580,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    expect(isElderlyDependent(dependent)).toBe(true);
  });

  it('age 70+ with income > 62万円 is not elderly dependent', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'parent',
      ageRange: '70to74',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_360_001, // Net = 620,001
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    expect(isElderlyDependent(dependent)).toBe(false);
  });
});

describe('同居老親等 (cohabiting elderly direct ascendant) deduction', () => {
  // The higher 同居老親等 amounts (58万/45万) and the ELDERLY_COHABITING_DEPENDENT breakdown type
  // apply ONLY to a cohabiting elderly 直系尊属 — modeled here as relationship 'parent'
  // ("Parent or Grandparent"). A cohabiting elderly 'other' ("Other Relative") is not a 直系尊属
  // and gets the plain 老人扶養親族 amounts (48万/38万) under the ELDERLY_DEPENDENT type.
  // @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm
  const makeElderly = (relationship: 'parent' | 'other', isSameHousehold: boolean): Dependent =>
    makeDependent({
      id: '1',
      relationship,
      ageRange: '70to74',
      isSameHousehold,
    });

  it('cohabiting elderly parent gets the 同居老親等 amounts and type', () => {
    const result = calculateDependentDeductions([makeElderly('parent', true)], TEST_INCOME_YEAR, 0);

    expect(result.nationalTax.dependentDeduction).toBe(580_000);
    expect(result.residenceTax.dependentDeduction).toBe(450_000);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.ELDERLY_COHABITING_DEPENDENT);
  });

  it('cohabiting elderly "other" relative gets the plain elderly amounts and type', () => {
    const result = calculateDependentDeductions([makeElderly('other', true)], TEST_INCOME_YEAR, 0);

    expect(result.nationalTax.dependentDeduction).toBe(480_000);
    expect(result.residenceTax.dependentDeduction).toBe(380_000);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.ELDERLY_DEPENDENT);
  });

  it('non-cohabiting elderly parent gets the plain elderly amounts and type', () => {
    const result = calculateDependentDeductions(
      [makeElderly('parent', false)],
      TEST_INCOME_YEAR,
      0,
    );

    expect(result.nationalTax.dependentDeduction).toBe(480_000);
    expect(result.residenceTax.dependentDeduction).toBe(380_000);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.ELDERLY_DEPENDENT);
  });
});

describe('Total Net Income Calculation with Other Income', () => {
  it('combines employment income and other net income correctly', () => {
    const income = {
      grossEmploymentIncome: 1_000_000, // Net = 260,000
      grossPublicPensionIncome: 0,
      otherNetIncome: 200_000,
    };

    expect(
      calculateDependentTotalNetIncome(
        { income, ageRange: '16to18', disability: 'none' },
        TEST_INCOME_YEAR,
      ),
    ).toBe(460_000);
  });

  it('threshold applies to total net income (employment + other)', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '16to18',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_000_000, // Net = 260,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 360_000, // Total = 620,000
      },
    });

    expect(isEligibleForDependentDeduction(dependent)).toBe(true);
  });

  it('total net income of 620,001 exceeds threshold', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '16to18',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_000_000, // Net = 260,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 360_001, // Total = 620,001
      },
    });

    expect(isEligibleForDependentDeduction(dependent)).toBe(false);
  });
});

describe('Taxpayer Income Effects on Spouse Deduction (配偶者控除)', () => {
  describe('Taxpayer income ≤ 9,000,000 yen', () => {
    it('returns full spouse deduction for national tax (380,000)', () => {
      expect(getSpouseDeduction(false, 9_000_000).national).toBe(380_000);
      expect(getSpouseDeduction(false, 5_000_000).national).toBe(380_000);
    });

    it('returns full spouse deduction for residence tax (330,000)', () => {
      expect(getSpouseDeduction(false, 9_000_000).residence).toBe(330_000);
      expect(getSpouseDeduction(false, 5_000_000).residence).toBe(330_000);
    });

    it('returns full elderly spouse deduction for national tax (480,000)', () => {
      expect(getSpouseDeduction(true, 9_000_000).national).toBe(480_000);
    });

    it('returns full elderly spouse deduction for residence tax (380,000)', () => {
      expect(getSpouseDeduction(true, 9_000_000).residence).toBe(380_000);
    });
  });

  describe('Taxpayer income 9,000,001 - 9,500,000 yen', () => {
    it('returns reduced spouse deduction for national tax (260,000)', () => {
      expect(getSpouseDeduction(false, 9_000_001).national).toBe(260_000);
      expect(getSpouseDeduction(false, 9_500_000).national).toBe(260_000);
    });

    it('returns reduced spouse deduction for residence tax (220,000)', () => {
      expect(getSpouseDeduction(false, 9_000_001).residence).toBe(220_000);
      expect(getSpouseDeduction(false, 9_500_000).residence).toBe(220_000);
    });

    it('returns reduced elderly spouse deduction for national tax (320,000)', () => {
      expect(getSpouseDeduction(true, 9_000_001).national).toBe(320_000);
      expect(getSpouseDeduction(true, 9_500_000).national).toBe(320_000);
    });

    it('returns reduced elderly spouse deduction for residence tax (260,000)', () => {
      expect(getSpouseDeduction(true, 9_000_001).residence).toBe(260_000);
      expect(getSpouseDeduction(true, 9_500_000).residence).toBe(260_000);
    });
  });

  describe('Taxpayer income 9,500,001 - 10,000,000 yen', () => {
    it('returns further reduced spouse deduction for national tax (130,000)', () => {
      expect(getSpouseDeduction(false, 9_500_001).national).toBe(130_000);
      expect(getSpouseDeduction(false, 10_000_000).national).toBe(130_000);
    });

    it('returns further reduced spouse deduction for residence tax (110,000)', () => {
      expect(getSpouseDeduction(false, 9_500_001).residence).toBe(110_000);
      expect(getSpouseDeduction(false, 10_000_000).residence).toBe(110_000);
    });

    it('returns further reduced elderly spouse deduction for national tax (160,000)', () => {
      expect(getSpouseDeduction(true, 9_500_001).national).toBe(160_000);
      expect(getSpouseDeduction(true, 10_000_000).national).toBe(160_000);
    });

    it('returns further reduced elderly spouse deduction for residence tax (130,000)', () => {
      expect(getSpouseDeduction(true, 9_500_001).residence).toBe(130_000);
      expect(getSpouseDeduction(true, 10_000_000).residence).toBe(130_000);
    });
  });

  describe('Taxpayer income > 10,000,000 yen', () => {
    it('returns zero - no spouse deduction allowed', () => {
      expect(getSpouseDeduction(false, 10_000_001).national).toBe(0);
      expect(getSpouseDeduction(false, 10_000_001).residence).toBe(0);
      expect(getSpouseDeduction(true, 10_000_001).national).toBe(0);
      expect(getSpouseDeduction(true, 10_000_001).residence).toBe(0);
      expect(getSpouseDeduction(false, 15_000_000).national).toBe(0);
    });
  });
});

describe('Taxpayer Income Effects on Spouse Special Deduction (配偶者特別控除)', () => {
  const spouseIncome = 950_001; // In the 95万円超～100万円以下 bracket

  describe('Taxpayer income ≤ 9,000,000 yen', () => {
    const taxpayerIncome = 8_000_000;

    describe('National tax - all brackets', () => {
      it('62万円超～95万円以下: 380,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).national).toBe(380_000);
        expect(getSpouseSpecialDeduction(950_000, taxpayerIncome).national).toBe(380_000);
      });

      it('95万円超～100万円以下: 360,000', () => {
        expect(getSpouseSpecialDeduction(950_001, taxpayerIncome).national).toBe(360_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).national).toBe(360_000);
      });

      it('100万円超～105万円以下: 310,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).national).toBe(310_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).national).toBe(310_000);
      });

      it('105万円超～110万円以下: 260,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).national).toBe(260_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).national).toBe(260_000);
      });

      it('110万円超～115万円以下: 210,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).national).toBe(210_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).national).toBe(210_000);
      });

      it('115万円超～120万円以下: 160,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).national).toBe(160_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).national).toBe(160_000);
      });

      it('120万円超～125万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).national).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).national).toBe(110_000);
      });

      it('125万円超～130万円以下: 60,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).national).toBe(60_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).national).toBe(60_000);
      });

      it('130万円超～133万円以下: 30,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).national).toBe(30_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).national).toBe(30_000);
      });
    });

    describe('Residence tax - all brackets', () => {
      it('62万円超～100万円以下: 330,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).residence).toBe(330_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).residence).toBe(330_000);
      });

      it('100万円超～105万円以下: 310,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).residence).toBe(310_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).residence).toBe(310_000);
      });

      it('105万円超～110万円以下: 260,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).residence).toBe(260_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).residence).toBe(260_000);
      });

      it('110万円超～115万円以下: 210,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).residence).toBe(210_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).residence).toBe(210_000);
      });

      it('115万円超～120万円以下: 160,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).residence).toBe(160_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).residence).toBe(160_000);
      });

      it('120万円超～125万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).residence).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).residence).toBe(110_000);
      });

      it('125万円超～130万円以下: 60,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).residence).toBe(60_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).residence).toBe(60_000);
      });

      it('130万円超～133万円以下: 30,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).residence).toBe(30_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).residence).toBe(30_000);
      });
    });
  });

  describe('Taxpayer income 9,000,001 - 9,500,000 yen', () => {
    const taxpayerIncome = 9_200_000;

    describe('National tax - all brackets', () => {
      it('62万円超～95万円以下: 260,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).national).toBe(260_000);
        expect(getSpouseSpecialDeduction(950_000, taxpayerIncome).national).toBe(260_000);
      });

      it('95万円超～100万円以下: 240,000', () => {
        expect(getSpouseSpecialDeduction(950_001, taxpayerIncome).national).toBe(240_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).national).toBe(240_000);
      });

      it('100万円超～105万円以下: 210,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).national).toBe(210_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).national).toBe(210_000);
      });

      it('105万円超～110万円以下: 180,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).national).toBe(180_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).national).toBe(180_000);
      });

      it('110万円超～115万円以下: 140,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).national).toBe(140_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).national).toBe(140_000);
      });

      it('115万円超～120万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).national).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).national).toBe(110_000);
      });

      it('120万円超～125万円以下: 80,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).national).toBe(80_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).national).toBe(80_000);
      });

      it('125万円超～130万円以下: 40,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).national).toBe(40_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).national).toBe(40_000);
      });

      it('130万円超～133万円以下: 20,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).national).toBe(20_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).national).toBe(20_000);
      });
    });

    describe('Residence tax - all brackets', () => {
      it('62万円超～100万円以下: 220,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).residence).toBe(220_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).residence).toBe(220_000);
      });

      it('100万円超～105万円以下: 210,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).residence).toBe(210_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).residence).toBe(210_000);
      });

      it('105万円超～110万円以下: 180,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).residence).toBe(180_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).residence).toBe(180_000);
      });

      it('110万円超～115万円以下: 140,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).residence).toBe(140_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).residence).toBe(140_000);
      });

      it('115万円超～120万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).residence).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).residence).toBe(110_000);
      });

      it('120万円超～125万円以下: 80,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).residence).toBe(80_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).residence).toBe(80_000);
      });

      it('125万円超～130万円以下: 40,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).residence).toBe(40_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).residence).toBe(40_000);
      });

      it('130万円超～133万円以下: 20,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).residence).toBe(20_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).residence).toBe(20_000);
      });
    });
  });

  describe('Taxpayer income 9,500,001 - 10,000,000 yen', () => {
    const taxpayerIncome = 9_700_000;

    describe('National tax - all brackets', () => {
      it('62万円超～95万円以下: 130,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).national).toBe(130_000);
        expect(getSpouseSpecialDeduction(950_000, taxpayerIncome).national).toBe(130_000);
      });

      it('95万円超～100万円以下: 120,000', () => {
        expect(getSpouseSpecialDeduction(950_001, taxpayerIncome).national).toBe(120_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).national).toBe(120_000);
      });

      it('100万円超～105万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).national).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).national).toBe(110_000);
      });

      it('105万円超～110万円以下: 90,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).national).toBe(90_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).national).toBe(90_000);
      });

      it('110万円超～115万円以下: 70,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).national).toBe(70_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).national).toBe(70_000);
      });

      it('115万円超～120万円以下: 60,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).national).toBe(60_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).national).toBe(60_000);
      });

      it('120万円超～125万円以下: 40,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).national).toBe(40_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).national).toBe(40_000);
      });

      it('125万円超～130万円以下: 20,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).national).toBe(20_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).national).toBe(20_000);
      });

      it('130万円超～133万円以下: 10,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).national).toBe(10_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).national).toBe(10_000);
      });
    });

    describe('Residence tax - all brackets', () => {
      it('62万円超～100万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(620_001, taxpayerIncome).residence).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_000_000, taxpayerIncome).residence).toBe(110_000);
      });

      it('100万円超～105万円以下: 110,000', () => {
        expect(getSpouseSpecialDeduction(1_000_001, taxpayerIncome).residence).toBe(110_000);
        expect(getSpouseSpecialDeduction(1_050_000, taxpayerIncome).residence).toBe(110_000);
      });

      it('105万円超～110万円以下: 90,000', () => {
        expect(getSpouseSpecialDeduction(1_050_001, taxpayerIncome).residence).toBe(90_000);
        expect(getSpouseSpecialDeduction(1_100_000, taxpayerIncome).residence).toBe(90_000);
      });

      it('110万円超～115万円以下: 70,000', () => {
        expect(getSpouseSpecialDeduction(1_100_001, taxpayerIncome).residence).toBe(70_000);
        expect(getSpouseSpecialDeduction(1_150_000, taxpayerIncome).residence).toBe(70_000);
      });

      it('115万円超～120万円以下: 60,000', () => {
        expect(getSpouseSpecialDeduction(1_150_001, taxpayerIncome).residence).toBe(60_000);
        expect(getSpouseSpecialDeduction(1_200_000, taxpayerIncome).residence).toBe(60_000);
      });

      it('120万円超～125万円以下: 40,000', () => {
        expect(getSpouseSpecialDeduction(1_200_001, taxpayerIncome).residence).toBe(40_000);
        expect(getSpouseSpecialDeduction(1_250_000, taxpayerIncome).residence).toBe(40_000);
      });

      it('125万円超～130万円以下: 20,000', () => {
        expect(getSpouseSpecialDeduction(1_250_001, taxpayerIncome).residence).toBe(20_000);
        expect(getSpouseSpecialDeduction(1_300_000, taxpayerIncome).residence).toBe(20_000);
      });

      it('130万円超～133万円以下: 10,000', () => {
        expect(getSpouseSpecialDeduction(1_300_001, taxpayerIncome).residence).toBe(10_000);
        expect(getSpouseSpecialDeduction(1_330_000, taxpayerIncome).residence).toBe(10_000);
      });
    });
  });

  describe('Taxpayer income > 10,000,000 yen', () => {
    it('returns zero - no spouse special deduction allowed', () => {
      expect(getSpouseSpecialDeduction(spouseIncome, 10_000_001).national).toBe(0);
      expect(getSpouseSpecialDeduction(spouseIncome, 10_000_001).residence).toBe(0);
      expect(getSpouseSpecialDeduction(580_001, 15_000_000).national).toBe(0);
    });
  });

  describe('Returns zero outside spouse income range', () => {
    it('returns zero when spouse income ≤ 58万円', () => {
      expect(getSpouseSpecialDeduction(580_000, 5_000_000).national).toBe(0);
    });

    it('returns zero when spouse income > 133万円', () => {
      expect(getSpouseSpecialDeduction(1_330_001, 5_000_000).national).toBe(0);
    });
  });
});

describe('Integration: calculateDependentDeductions with Taxpayer Income', () => {
  describe('Spouse deduction with varying taxpayer income', () => {
    const spouse: Dependent = makeMember({
      id: '1',
      relationship: 'spouse',
      ageRange: '20to39',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_230_000, // Net = 580,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    it('full deduction when taxpayer income ≤ 9,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 8_000_000);

      expect(result.nationalTax.spouseDeduction).toBe(380_000);
      expect(result.residenceTax.spouseDeduction).toBe(330_000);
    });

    it('reduced deduction when taxpayer income 9,000,001 - 9,500,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 9_200_000);

      expect(result.nationalTax.spouseDeduction).toBe(260_000);
      expect(result.residenceTax.spouseDeduction).toBe(220_000);
    });

    it('further reduced when taxpayer income 9,500,001 - 10,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 9_700_000);

      expect(result.nationalTax.spouseDeduction).toBe(130_000);
      expect(result.residenceTax.spouseDeduction).toBe(110_000);
    });

    it('no deduction when taxpayer income > 10,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 11_000_000);

      expect(result.nationalTax.spouseDeduction).toBe(0);
      expect(result.residenceTax.spouseDeduction).toBe(0);
    });
  });

  describe('Spouse special deduction with varying taxpayer income', () => {
    const spouse: Dependent = makeMember({
      id: '1',
      relationship: 'spouse',
      ageRange: '20to39',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_690_001, // Net = 950,001 (95万円超～100万円 bracket)
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    it('full deduction when taxpayer income ≤ 9,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 8_000_000);

      expect(result.nationalTax.spouseSpecialDeduction).toBe(360_000);
      expect(result.residenceTax.spouseSpecialDeduction).toBe(330_000);
    });

    it('reduced deduction when taxpayer income 9,000,001 - 9,500,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 9_200_000);

      expect(result.nationalTax.spouseSpecialDeduction).toBe(240_000);
      expect(result.residenceTax.spouseSpecialDeduction).toBe(220_000);
    });

    it('further reduced when taxpayer income 9,500,001 - 10,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 9_700_000);

      expect(result.nationalTax.spouseSpecialDeduction).toBe(120_000);
      expect(result.residenceTax.spouseSpecialDeduction).toBe(110_000);
    });

    it('no deduction when taxpayer income > 10,000,000', () => {
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 11_000_000);

      expect(result.nationalTax.spouseSpecialDeduction).toBe(0);
      expect(result.residenceTax.spouseSpecialDeduction).toBe(0);
    });
  });

  describe('Elderly spouse deduction with varying taxpayer income', () => {
    const elderlySpouse: Dependent = makeMember({
      id: '1',
      relationship: 'spouse',
      ageRange: '70to74',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 900_000, // Net = 350,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    it('full elderly spouse deduction when taxpayer income ≤ 9,000,000', () => {
      const result = calculateDependentDeductions([elderlySpouse], TEST_INCOME_YEAR, 8_000_000);

      expect(result.nationalTax.spouseDeduction).toBe(480_000);
      expect(result.residenceTax.spouseDeduction).toBe(380_000);
    });

    it('reduced elderly spouse deduction when taxpayer income 9,000,001 - 9,500,000', () => {
      const result = calculateDependentDeductions([elderlySpouse], TEST_INCOME_YEAR, 9_200_000);

      expect(result.nationalTax.spouseDeduction).toBe(320_000);
      expect(result.residenceTax.spouseDeduction).toBe(260_000);
    });

    it('further reduced when taxpayer income 9,500,001 - 10,000,000', () => {
      const result = calculateDependentDeductions([elderlySpouse], TEST_INCOME_YEAR, 9_700_000);

      expect(result.nationalTax.spouseDeduction).toBe(160_000);
      expect(result.residenceTax.spouseDeduction).toBe(130_000);
    });

    it('no deduction when taxpayer income > 10,000,000', () => {
      const result = calculateDependentDeductions([elderlySpouse], TEST_INCOME_YEAR, 11_000_000);

      expect(result.nationalTax.spouseDeduction).toBe(0);
      expect(result.residenceTax.spouseDeduction).toBe(0);
    });
  });

  describe('Non-spouse dependents unaffected by taxpayer income', () => {
    const child: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '20to22',
      isSameHousehold: false,
      disability: 'none',
      income: {
        grossEmploymentIncome: 1_230_000, // Net = 580,000
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    it('dependent deduction remains constant regardless of taxpayer income', () => {
      const result1 = calculateDependentDeductions([child], TEST_INCOME_YEAR, 5_000_000);
      const result2 = calculateDependentDeductions([child], TEST_INCOME_YEAR, 9_500_000);
      const result3 = calculateDependentDeductions([child], TEST_INCOME_YEAR, 11_000_000);

      expect(result1.nationalTax.dependentDeduction).toBe(630_000);
      expect(result2.nationalTax.dependentDeduction).toBe(630_000);
      expect(result3.nationalTax.dependentDeduction).toBe(630_000);
    });
  });
});

describe('Dependent Deductions - Under 16', () => {
  it('should not provide dependent deduction for child under 16', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '6to15',
      isSameHousehold: true,
      disability: 'none',
      income: {
        grossEmploymentIncome: 0,
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, 5000000);

    // Should have 0 deduction
    expect(result.nationalTax.dependentDeduction).toBe(0);
    expect(result.residenceTax.dependentDeduction).toBe(0);

    // Should be marked as NOT_ELIGIBLE in breakdown
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
  });

  it('should provide disability deduction for disabled child under 16', () => {
    const dependent: Dependent = makeMember({
      id: '1',
      relationship: 'child',
      ageRange: '6to15',
      isSameHousehold: true,
      disability: 'regular',
      income: {
        grossEmploymentIncome: 0,
        grossPublicPensionIncome: 0,
        otherNetIncome: 0,
      },
    });

    const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, 5000000);

    // Should have disability deduction
    expect(result.nationalTax.disabilityDeduction).toBeGreaterThan(0);
    expect(result.residenceTax.disabilityDeduction).toBeGreaterThan(0);

    // Should NOT have dependent deduction
    expect(result.nationalTax.dependentDeduction).toBe(0);
    expect(result.residenceTax.dependentDeduction).toBe(0);

    // Breakdown should show Disability
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.DISABILITY);
  });
});

describe('障害者控除 requires 合計所得金額 within the dependent eligibility threshold', () => {
  // 2026 (TEST_INCOME_YEAR) threshold is ¥620,000.
  const TAXPAYER_INCOME = 5_000_000;

  describe('Spouse, regular disability (¥270,000 national / ¥260,000 residence)', () => {
    it('applies at exactly 620,000 yen, alongside the spouse deduction', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: false,
        disability: 'regular',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_000 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(270_000);
      expect(result.residenceTax.disabilityDeduction).toBe(260_000);
      expect(result.breakdown).toHaveLength(2);
      expect(result.breakdown.map(b => b.deductionType)).toContain(DEDUCTION_TYPES.DISABILITY);
      expect(result.breakdown.map(b => b.deductionType)).toContain(DEDUCTION_TYPES.SPOUSE);
    });

    it('does not apply at 620,001 yen, though 配偶者特別控除 still applies', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: false,
        disability: 'regular',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_001 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(0);
      expect(result.residenceTax.disabilityDeduction).toBe(0);
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.SPOUSE_SPECIAL);
    });
  });

  describe('Spouse, special disability (¥400,000 national / ¥300,000 residence)', () => {
    it('applies at exactly 620,000 yen, alongside the spouse deduction', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: false,
        disability: 'special',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_000 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(400_000);
      expect(result.residenceTax.disabilityDeduction).toBe(300_000);
      expect(result.breakdown).toHaveLength(2);
      expect(result.breakdown.map(b => b.deductionType)).toContain(
        DEDUCTION_TYPES.SPECIAL_DISABILITY,
      );
      expect(result.breakdown.map(b => b.deductionType)).toContain(DEDUCTION_TYPES.SPOUSE);
    });

    it('does not apply at 620,001 yen, though 配偶者特別控除 still applies', () => {
      const spouse: Dependent = makeMember({
        id: '1',
        relationship: 'spouse',
        ageRange: '20to39',
        isSameHousehold: false,
        disability: 'special',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_001 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(0);
      expect(result.residenceTax.disabilityDeduction).toBe(0);
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.SPOUSE_SPECIAL);
    });
  });

  describe('Non-spouse dependent, regular disability (¥270,000 national / ¥260,000 residence)', () => {
    // ageRange 23to64 keeps the main deduction as GENERAL_DEPENDENT (not 特定親族特別控除,
    // which only applies at 19-22), so it lapses at the same threshold as the disability
    // deduction — isolating the NOT_ELIGIBLE fallthrough above it.
    it('applies at exactly 620,000 yen, alongside the dependent deduction', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '23to39',
        isSameHousehold: false,
        disability: 'regular',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_000 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(270_000);
      expect(result.residenceTax.disabilityDeduction).toBe(260_000);
      expect(result.breakdown).toHaveLength(2);
      expect(result.breakdown.map(b => b.deductionType)).toContain(DEDUCTION_TYPES.DISABILITY);
      expect(result.breakdown.map(b => b.deductionType)).toContain(
        DEDUCTION_TYPES.GENERAL_DEPENDENT,
      );
    });

    it('does not apply at 620,001 yen; falls through to NOT_ELIGIBLE entirely', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '23to39',
        isSameHousehold: false,
        disability: 'regular',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_001 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(0);
      expect(result.residenceTax.disabilityDeduction).toBe(0);
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0]!.nationalTaxAmount).toBe(0);
      expect(result.breakdown[0]!.residenceTaxAmount).toBe(0);
      expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
    });
  });

  describe('Non-spouse dependent, cohabiting special disability (¥750,000 national / ¥530,000 residence)', () => {
    it('applies at exactly 620,000 yen, alongside the dependent deduction', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '23to39',
        isSameHousehold: true,
        disability: 'special',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_000 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(750_000);
      expect(result.residenceTax.disabilityDeduction).toBe(530_000);
      expect(result.breakdown).toHaveLength(2);
      expect(result.breakdown.map(b => b.deductionType)).toContain(
        DEDUCTION_TYPES.SPECIAL_DISABILITY_COHABITING,
      );
      expect(result.breakdown.map(b => b.deductionType)).toContain(
        DEDUCTION_TYPES.GENERAL_DEPENDENT,
      );
    });

    it('does not apply at 620,001 yen; falls through to NOT_ELIGIBLE entirely', () => {
      const dependent: Dependent = makeMember({
        id: '1',
        relationship: 'child',
        ageRange: '23to39',
        isSameHousehold: true,
        disability: 'special',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_001 }, // Using otherNetIncome for exact control
      });
      const result = calculateDependentDeductions([dependent], TEST_INCOME_YEAR, TAXPAYER_INCOME);

      expect(result.nationalTax.disabilityDeduction).toBe(0);
      expect(result.residenceTax.disabilityDeduction).toBe(0);
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0]!.nationalTaxAmount).toBe(0);
      expect(result.breakdown[0]!.residenceTaxAmount).toBe(0);
      expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
    });
  });

  it('a high-income disabled spouse (¥2,000,000) gets no deduction at all (regression)', () => {
    // Above both the disability eligibility threshold and the 配偶者特別控除 upper bound
    // (¥1,330,000), so neither the disability deduction nor any main deduction applies.
    const spouse: Dependent = makeMember({
      id: '1',
      relationship: 'spouse',
      ageRange: '20to39',
      isSameHousehold: true,
      disability: 'special',
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 2_000_000 }, // Using otherNetIncome for exact control
    });
    const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, TAXPAYER_INCOME);

    expect(result.nationalTax.disabilityDeduction).toBe(0);
    expect(result.residenceTax.disabilityDeduction).toBe(0);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
  });
});

describe('NOT_ELIGIBLE breakdown entry for a spouse with no applicable deduction', () => {
  it('a non-disabled spouse above the 配偶者特別控除 ceiling gets a NOT_ELIGIBLE entry', () => {
    const spouse: Dependent = makeMember({
      id: '1',
      relationship: 'spouse',
      ageRange: '20to39',
      isSameHousehold: true,
      disability: 'none',
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 1_330_001 }, // Using otherNetIncome for exact control
    });
    const result = calculateDependentDeductions([spouse], TEST_INCOME_YEAR, 5_000_000);

    expect(result.nationalTax.total).toBe(0);
    expect(result.residenceTax.total).toBe(0);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]!.nationalTaxAmount).toBe(0);
    expect(result.breakdown[0]!.residenceTaxAmount).toBe(0);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
  });
});

describe('2025 income year (R7) — 58万円 threshold', () => {
  const year = 2025;

  function makeDependentWithNetIncome(netIncome: number): Dependent {
    return makeDependent({
      id: 'test',
      relationship: 'child',
      ageRange: '16to18',
      isSameHousehold: false,
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: netIncome },
    });
  }

  function makeSpouseWithNetIncome(netIncome: number): Dependent {
    return makeSpouse({
      id: 'test-spouse',
      ageRange: '20to39',
      isSameHousehold: true,
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: netIncome },
    });
  }

  describe('Dependent deduction eligibility', () => {
    it('qualifies at exactly 580,000 yen', () => {
      expect(isEligibleForDependentDeduction(makeDependentWithNetIncome(580_000), year)).toBe(true);
    });

    it('does not qualify at 580,001 yen', () => {
      expect(isEligibleForDependentDeduction(makeDependentWithNetIncome(580_001), year)).toBe(
        false,
      );
    });

    it('income between 58万 and 62万: eligible in 2026 but not 2025', () => {
      const dependent = makeDependentWithNetIncome(600_000);

      expect(isEligibleForDependentDeduction(dependent, 2025)).toBe(false);
      expect(isEligibleForDependentDeduction(dependent, 2026)).toBe(true);
    });
  });

  describe('Spouse deduction eligibility', () => {
    it('qualifies at exactly 580,000 yen', () => {
      expect(isEligibleForSpouseDeduction(makeSpouseWithNetIncome(580_000), year)).toBe(true);
    });

    it('does not qualify at 580,001 yen', () => {
      expect(isEligibleForSpouseDeduction(makeSpouseWithNetIncome(580_001), year)).toBe(false);
    });
  });

  describe('Spouse special deduction starts at 58万超', () => {
    it('not eligible at 580,000 (qualifies for regular spouse deduction instead)', () => {
      expect(isEligibleForSpouseSpecialDeduction(makeSpouseWithNetIncome(580_000), year)).toBe(
        false,
      );
    });

    it('eligible at 580,001', () => {
      expect(isEligibleForSpouseSpecialDeduction(makeSpouseWithNetIncome(580_001), year)).toBe(
        true,
      );
    });

    it('first bracket gives correct deduction amount', () => {
      const deduction = getSpouseSpecialDeduction(600_000, 5_000_000, year);

      expect(deduction.national).toBe(380_000);
      expect(deduction.residence).toBe(330_000);
    });

    it('income between 58万 and 62万: spouse special in 2025, regular spouse in 2026', () => {
      const spouse = makeSpouseWithNetIncome(600_000);

      expect(isEligibleForSpouseSpecialDeduction(spouse, 2025)).toBe(true);
      expect(isEligibleForSpouseDeduction(spouse, 2026)).toBe(true);
    });
  });

  describe('Specific relative special deduction starts at 58万超', () => {
    it('not eligible at 580,000 (qualifies for dependent deduction instead)', () => {
      const dependent: Dependent = makeMember({
        id: 'test',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 580_000 },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent, year)).toBe(false);
      expect(isEligibleForDependentDeduction(dependent, year)).toBe(true);
    });

    it('eligible at 580,001', () => {
      const dependent: Dependent = makeMember({
        id: 'test',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 580_001 },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent, year)).toBe(true);
    });

    it('first bracket gives correct deduction amount', () => {
      const deduction = getSpecificRelativeDeduction(600_000, year);

      expect(deduction.national).toBe(630_000);
      expect(deduction.residence).toBe(450_000);
    });

    it('income between 58万 and 62万: specific relative special in 2025, regular dependent in 2026', () => {
      const dependent: Dependent = makeMember({
        id: 'test',
        relationship: 'child',
        ageRange: '20to22',
        isSameHousehold: false,
        disability: 'none',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 600_000 },
      });

      expect(isEligibleForSpecificRelativeSpecialDeduction(dependent, 2025)).toBe(true);
      expect(isEligibleForDependentDeduction(dependent, 2026)).toBe(true);
    });
  });
});

describe('所得金額調整控除 (Income Amount Adjustment Deduction)', () => {
  // Helper: a non-spouse dependent with sensible defaults (no income, no disability).
  const dependent = (overrides: Partial<OtherDependent> = {}): OtherDependent =>
    makeDependent({
      id: 'dep',
      relationship: 'child',
      ageRange: '20to22',
      isSameHousehold: false,
      disability: 'none',
      ...overrides,
    });

  describe('calculateIncomeAdjustmentDeductionAmount (formula)', () => {
    it('is 0 at or below the ¥8,500,000 threshold', () => {
      expect(calculateIncomeAdjustmentDeductionAmount(8_000_000)).toBe(0);
      expect(calculateIncomeAdjustmentDeductionAmount(8_500_000)).toBe(0);
    });

    it('is 10% of salary above ¥8,500,000', () => {
      expect(calculateIncomeAdjustmentDeductionAmount(9_000_000)).toBe(50_000);
      expect(calculateIncomeAdjustmentDeductionAmount(9_350_000)).toBe(85_000);
    });

    it('caps at ¥150,000 once salary reaches ¥10,000,000', () => {
      expect(calculateIncomeAdjustmentDeductionAmount(10_000_000)).toBe(150_000);
      expect(calculateIncomeAdjustmentDeductionAmount(22_000_000)).toBe(150_000);
    });

    it('rounds fractions of a yen up', () => {
      expect(calculateIncomeAdjustmentDeductionAmount(8_500_001)).toBe(1); // ⌈0.1⌉
      expect(calculateIncomeAdjustmentDeductionAmount(8_512_345)).toBe(1_235); // ⌈1,234.5⌉
      expect(calculateIncomeAdjustmentDeductionAmount(9_001_040)).toBe(50_104); // ⌈50,104.0⌉
      expect(calculateIncomeAdjustmentDeductionAmount(9_001_041)).toBe(50_105); // ⌈50,104.1⌉
    });
  });

  describe('hasIncomeAdjustmentDeductionDependent (eligibility)', () => {
    it('returns false with no dependents', () => {
      expect(hasIncomeAdjustmentDeductionDependent([], 2026)).toBe(false);
    });

    it('qualifies via ロ for a 扶養親族 under 23 (incl. under 16)', () => {
      expect(hasIncomeAdjustmentDeductionDependent([dependent({ ageRange: '6to15' })], 2026)).toBe(
        true,
      );
      expect(hasIncomeAdjustmentDeductionDependent([dependent({ ageRange: '16to18' })], 2026)).toBe(
        true,
      );
      expect(hasIncomeAdjustmentDeductionDependent([dependent({ ageRange: '20to22' })], 2026)).toBe(
        true,
      );
    });

    it('does NOT qualify via ロ for a dependent 23 or older without special disability', () => {
      expect(hasIncomeAdjustmentDeductionDependent([dependent({ ageRange: '23to39' })], 2026)).toBe(
        false,
      );
      expect(hasIncomeAdjustmentDeductionDependent([dependent({ ageRange: '70to74' })], 2026)).toBe(
        false,
      );
    });

    it('qualifies via ハ for a special-disability dependent of any age', () => {
      expect(
        hasIncomeAdjustmentDeductionDependent(
          [dependent({ ageRange: '23to39', disability: 'special' })],
          2026,
        ),
      ).toBe(true);
      expect(
        hasIncomeAdjustmentDeductionDependent(
          [dependent({ ageRange: '70to74', disability: 'special' })],
          2026,
        ),
      ).toBe(true);
    });

    it('does NOT qualify via ハ for a regular (non-special) disability', () => {
      expect(
        hasIncomeAdjustmentDeductionDependent(
          [dependent({ ageRange: '23to39', disability: 'regular' })],
          2026,
        ),
      ).toBe(false);
    });

    it('requires the dependent to be within the 扶養親族 income threshold', () => {
      // 2026 threshold is ¥620,000.
      const richChild = dependent({
        ageRange: '20to22',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 700_000 },
      });

      expect(hasIncomeAdjustmentDeductionDependent([richChild], 2026)).toBe(false);

      const poorChild = dependent({
        ageRange: '20to22',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 620_000 },
      });

      expect(hasIncomeAdjustmentDeductionDependent([poorChild], 2026)).toBe(true);
    });

    it('qualifies a spouse only via ハ (special disability), never via ロ', () => {
      const spouse = (overrides: Partial<Spouse> = {}): Spouse =>
        makeSpouse({
          id: 'sp',
          relationship: 'spouse',
          ageRange: '20to39',
          isSameHousehold: true,
          disability: 'none',
          ...overrides,
        });

      expect(hasIncomeAdjustmentDeductionDependent([spouse()], 2026)).toBe(false);
      expect(hasIncomeAdjustmentDeductionDependent([spouse({ disability: 'special' })], 2026)).toBe(
        true,
      );

      // A high-earning special-disability spouse is not a 同一生計配偶者, so does not qualify.
      const richSpouse = spouse({
        disability: 'special',
        income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 700_000 },
      });

      expect(hasIncomeAdjustmentDeductionDependent([richSpouse], 2026)).toBe(false);
    });
  });
});

describe('hasDependentRelativeUnder23', () => {
  const child = (
    ageRange: '6to15' | '16to18' | '20to22' | '23to39' | '70to74',
    otherNetIncome = 0,
  ): Dependent =>
    makeDependent({
      id: 'd',
      relationship: 'child',
      ageRange,
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome },
    });

  const spouseUnder70: Dependent = makeSpouse({
    id: 's',
    ageRange: '20to39',
  });

  it('is true for a non-spouse dependent under 23 within the threshold (incl. under 16)', () => {
    expect(hasDependentRelativeUnder23([child('6to15')], 2026)).toBe(true);
    expect(hasDependentRelativeUnder23([child('20to22')], 2026)).toBe(true);
  });

  it('is false for dependents aged 23 or older', () => {
    expect(hasDependentRelativeUnder23([child('23to39')], 2026)).toBe(false);
    expect(hasDependentRelativeUnder23([child('70to74')], 2026)).toBe(false);
  });

  it('excludes a spouse and any dependent over the 扶養親族 income threshold', () => {
    expect(hasDependentRelativeUnder23([spouseUnder70], 2026)).toBe(false);
    expect(hasDependentRelativeUnder23([child('20to22', 700_000)], 2026)).toBe(false);
  });

  it('is false with no dependents', () => {
    expect(hasDependentRelativeUnder23([], 2026)).toBe(false);
  });
});

describe('Public Pension Income in Total Net Income', () => {
  const pensionerParent = (
    ageRange: '23to39' | '65to69' | '70to74',
    grossPublicPensionIncome: number,
    isSameHousehold = false,
  ): Dependent =>
    makeDependent({
      id: 'p',
      relationship: 'parent',
      ageRange,
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome, otherNetIncome: 0 },
      isSameHousehold,
    });

  it('applies the public pension deduction using the age range', () => {
    // 65 or older: 1,500,000 − 1,100,000 = 400,000
    expect(
      calculateDependentTotalNetIncome(pensionerParent('65to69', 1_500_000), TEST_INCOME_YEAR),
    ).toBe(400_000);
    // Under 65: 1,500,000 × 75% − 275,000 = 850,000
    expect(
      calculateDependentTotalNetIncome(pensionerParent('23to39', 1_500_000), TEST_INCOME_YEAR),
    ).toBe(850_000);
  });

  it('the 65 boundary changes spouse deduction eligibility for the same gross pension', () => {
    const spouse = (ageRange: '20to39' | '65to69'): Dependent =>
      makeSpouse({
        id: 's',
        ageRange,
        income: {
          grossEmploymentIncome: 0,
          grossPublicPensionIncome: 1_500_000,
          otherNetIncome: 0,
        },
      });

    // 65-69: net 400,000 ≤ 620,000 → 配偶者控除
    expect(isEligibleForSpouseDeduction(spouse('65to69'))).toBe(true);
    // Under 65: net 850,000 > 620,000 → falls to 配偶者特別控除 instead
    expect(isEligibleForSpouseDeduction(spouse('20to39'))).toBe(false);
    expect(isEligibleForSpouseSpecialDeduction(spouse('20to39'))).toBe(true);
  });

  it('a cohabiting elderly parent on a model pension qualifies as 同居老親等', () => {
    // 1,580,000 − 1,100,000 = 480,000 ≤ 620,000
    const result = calculateDependentDeductions(
      [pensionerParent('70to74', 1_580_000, true)],
      TEST_INCOME_YEAR,
      0,
    );

    expect(result.nationalTax.dependentDeduction).toBe(580_000);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.ELDERLY_COHABITING_DEPENDENT);
  });

  it('a large pension puts a dependent over the eligibility threshold', () => {
    // 3,000,000 − 1,100,000 = 1,900,000 > 620,000
    const result = calculateDependentDeductions(
      [pensionerParent('65to69', 3_000_000)],
      TEST_INCOME_YEAR,
      0,
    );

    expect(result.nationalTax.dependentDeduction).toBe(0);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.NOT_ELIGIBLE);
  });
});

const salaryAndPensionParent = (
  grossEmploymentIncome: number,
  grossPublicPensionIncome: number,
  disability: DisabilityLevel = 'none',
): Dependent =>
  makeDependent({
    id: 'p',
    relationship: 'parent',
    ageRange: '65to69',
    income: { grossEmploymentIncome, grossPublicPensionIncome, otherNetIncome: 0 },
    disability,
    isSameHousehold: false,
  });

describe('所得金額調整控除（給与所得と年金所得の双方を有する者）', () => {
  it('deducts the full ¥100,000 from net employment income when both exceed the cap', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(3_000_000, 2_400_000),
      TEST_INCOME_YEAR,
    );

    expect(components.pensionIncomeAdjustmentDeduction).toBe(100_000);
    // 給与所得 2,020,000 − 100,000 adjustment
    expect(components.netEmploymentIncome).toBe(1_920_000);
    expect(components.netPublicPensionIncome).toBe(1_300_000);
    expect(components.totalNetIncome).toBe(3_220_000);
  });

  it('caps the adjustment at the net employment income when it is below ¥100,000', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(800_000, 2_000_000),
      TEST_INCOME_YEAR,
    );

    // 給与所得 60,000: adjustment = 60,000 + 100,000 − 100,000, zeroing employment income
    expect(components.pensionIncomeAdjustmentDeduction).toBe(60_000);
    expect(components.netEmploymentIncome).toBe(0);
    expect(components.netPublicPensionIncome).toBe(900_000);
    expect(components.totalNetIncome).toBe(900_000);
  });

  it('caps the adjustment at the net pension income when it is below ¥100,000', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(3_000_000, 1_150_000),
      TEST_INCOME_YEAR,
    );

    // 措法41の15の3: 年金雑所得 1,150,000 − 1,100,000 = 50,000, so 措法41の3の11①一 gives
    // min(2,020,000, 100,000) + min(50,000, 100,000) − 100,000 = 50,000.
    expect(components.netPublicPensionIncome).toBe(50_000);
    expect(components.pensionIncomeAdjustmentDeduction).toBe(50_000);
    expect(components.netEmploymentIncome).toBe(1_970_000);
    expect(components.totalNetIncome).toBe(2_020_000);
  });

  it('does not apply when the pension deduction already zeroes the pension income', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(3_000_000, 1_100_000),
      TEST_INCOME_YEAR,
    );

    expect(components.pensionIncomeAdjustmentDeduction).toBe(0);
    expect(components.netPublicPensionIncome).toBe(0);
    expect(components.netEmploymentIncome).toBe(2_020_000);
    expect(components.totalNetIncome).toBe(2_020_000);
  });

  it('can bring a dependent within the 扶養控除 eligibility threshold', () => {
    // 給与所得 1,260,000 − 740,000 = 520,000; 年金雑所得 1,300,000 − 1,100,000 = 200,000.
    // Without the adjustment the total would be 720,000, over the 620,000 threshold; the
    // adjustment of min(520,000, ¥100,000) + min(200,000, ¥100,000) − ¥100,000 = 100,000
    // brings it to exactly 620,000.
    const parent = salaryAndPensionParent(1_260_000, 1_300_000);

    expect(calculateDependentTotalNetIncome(parent, TEST_INCOME_YEAR)).toBe(620_000);

    const result = calculateDependentDeductions([parent], TEST_INCOME_YEAR, 0);

    expect(result.nationalTax.dependentDeduction).toBe(380_000);
    expect(result.breakdown[0]!.deductionType).toBe(DEDUCTION_TYPES.GENERAL_DEPENDENT);
  });
});

describe('所得金額調整控除（子ども・特別障害者等を有する者等）', () => {
  it('applies to a 特別障害者 dependent above ¥8.5M', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(9_000_000, 0, 'special'),
      TEST_INCOME_YEAR,
    );

    // 給与所得 9,000,000 − 1,950,000 = 7,050,000; adjustment (9,000,000 − 8,500,000) × 10%
    expect(components.incomeAdjustmentDeduction).toBe(50_000);
    expect(components.netEmploymentIncome).toBe(7_000_000);
    expect(components.totalNetIncome).toBe(7_000_000);
  });

  it('does not apply without special disability status, nor at or below ¥8.5M', () => {
    const notSpecial = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(9_000_000, 0),
      TEST_INCOME_YEAR,
    );

    expect(notSpecial.incomeAdjustmentDeduction).toBe(0);
    expect(notSpecial.netEmploymentIncome).toBe(7_050_000);

    const atThreshold = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(8_500_000, 0, 'special'),
      TEST_INCOME_YEAR,
    );

    expect(atThreshold.incomeAdjustmentDeduction).toBe(0);
  });

  it('is applied before the 給与所得と年金所得の双方 variant', () => {
    const components = calculateDependentNetIncomeComponents(
      salaryAndPensionParent(9_000_000, 2_400_000, 'special'),
      TEST_INCOME_YEAR,
    );

    expect(components.incomeAdjustmentDeduction).toBe(50_000);
    expect(components.pensionIncomeAdjustmentDeduction).toBe(100_000);
    // 7,050,000 − 50,000 (子ども・特別障害者等) − 100,000 (給与所得と年金所得の双方)
    expect(components.netEmploymentIncome).toBe(6_900_000);
    expect(components.netPublicPensionIncome).toBe(1_300_000);
    expect(components.totalNetIncome).toBe(8_200_000);
  });
});

describe('countDependentsWithinEligibilityIncome', () => {
  const makeCountDependent = (
    id: string,
    relationship: 'spouse' | 'child',
    ageRange: SpouseAgeRange | DependentAgeRange,
    otherNetIncome: number,
  ): Dependent =>
    relationship === 'spouse'
      ? makeSpouse({
          id,
          ageRange: ageRange as SpouseAgeRange,
          isSameHousehold: true,
          income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome },
        })
      : makeDependent({
          id,
          relationship,
          ageRange: ageRange as DependentAgeRange,
          isSameHousehold: true,
          income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome },
        });

  it('counts a spouse and children, including children under 16', () => {
    const dependents = [
      makeCountDependent('s', 'spouse', '20to39', 0),
      makeCountDependent('c1', 'child', '6to15', 0),
      makeCountDependent('c2', 'child', '20to22', 0),
    ];

    expect(countDependentsWithinEligibilityIncome(dependents, 2026)).toBe(3);
  });

  it('excludes dependents whose net income exceeds the eligibility max', () => {
    // 2026 eligibility max is 620,000 (令和8年度税制改正); the boundary is inclusive.
    const dependents = [
      makeCountDependent('ok', 'child', '20to22', 620_000),
      makeCountDependent('over', 'child', '20to22', 620_001),
    ];

    expect(countDependentsWithinEligibilityIncome(dependents, 2026)).toBe(1);
  });

  it('is zero with no dependents', () => {
    expect(countDependentsWithinEligibilityIncome([], 2026)).toBe(0);
  });

  it('excludes dependents where isClaimedAsDependent is false even when income is within eligibility', () => {
    const dependents = [
      { ...makeCountDependent('c1', 'child', '6to15', 0), isClaimedAsDependent: false },
      makeCountDependent('c2', 'child', '20to22', 0),
    ];

    expect(countDependentsWithinEligibilityIncome(dependents, 2026)).toBe(1);
  });
});

describe('isClaimedAsDependent separation from tax deductions', () => {
  it('zeros out all deductions (扶養控除, 障害者控除, 配偶者控除) when isClaimedAsDependent is false', () => {
    const claimedSpouse: Dependent = makeSpouse({
      id: 'spouse-1',
      disability: 'special',
    });
    const claimedChild: Dependent = makeDependent({
      id: 'child-1',
      ageRange: '20to22',
      disability: 'regular',
    });

    const claimedResult = calculateDependentDeductions([claimedSpouse, claimedChild], 2026, 0);

    expect(claimedResult.nationalTax.spouseDeduction).toBeGreaterThan(0);
    expect(claimedResult.nationalTax.dependentDeduction).toBeGreaterThan(0);
    expect(claimedResult.nationalTax.disabilityDeduction).toBeGreaterThan(0);
    expect(claimedResult.qualifiedDependentsCount).toBe(2);
    expect(claimedResult.statutoryDifference).toBe(50_000 + 220_000 + 180_000 + 10_000);

    const unclaimedSpouse: Dependent = { ...claimedSpouse, isClaimedAsDependent: false };
    const unclaimedChild: Dependent = { ...claimedChild, isClaimedAsDependent: false };

    const unclaimedResult = calculateDependentDeductions(
      [unclaimedSpouse, unclaimedChild],
      2026,
      0,
    );

    expect(unclaimedResult.nationalTax.spouseDeduction).toBe(0);
    expect(unclaimedResult.nationalTax.spouseSpecialDeduction).toBe(0);
    expect(unclaimedResult.nationalTax.dependentDeduction).toBe(0);
    expect(unclaimedResult.nationalTax.disabilityDeduction).toBe(0);
    expect(unclaimedResult.residenceTax.spouseDeduction).toBe(0);
    expect(unclaimedResult.residenceTax.spouseSpecialDeduction).toBe(0);
    expect(unclaimedResult.residenceTax.dependentDeduction).toBe(0);
    expect(unclaimedResult.residenceTax.disabilityDeduction).toBe(0);
    expect(unclaimedResult.qualifiedDependentsCount).toBe(0);
    expect(unclaimedResult.statutoryDifference).toBe(0);
  });

  it('excludes dependents with isClaimedAsDependent: false from income adjustment deduction conditions', () => {
    const childUnder23: Dependent = makeDependent({
      id: 'c',
      ageRange: '20to22',
      isClaimedAsDependent: false,
    });

    // Even though child is under 23, they are not claimed as tax dependent
    expect(hasDependentRelativeUnder23([childUnder23], 2026)).toBe(false);

    // Once claimed, returns true
    expect(
      hasDependentRelativeUnder23([{ ...childUnder23, isClaimedAsDependent: true }], 2026),
    ).toBe(true);
  });
});

describe('DependentDeductionResults qualifiedDependentsCount and statutoryDifference', () => {
  it('counts children under 16 in qualifiedDependentsCount while keeping statutoryDifference at 0', () => {
    const youngChild = makeDependent({ id: 'c1', relationship: 'child', ageRange: '6to15' });
    const highIncomeChild = makeDependent({
      id: 'c2',
      relationship: 'child',
      ageRange: '20to22',
      income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 0, otherNetIncome: 800_000 },
    });

    const result = calculateDependentDeductions([youngChild, highIncomeChild], 2026, 5_000_000);

    expect(result.qualifiedDependentsCount).toBe(1);
    expect(result.statutoryDifference).toBe(0);
  });

  it('tracks spouse deduction statutoryDifference across taxpayer income phase-out brackets', () => {
    const regularSpouse = makeSpouse({ id: 's1', ageRange: '20to39' });
    const elderlySpouse = makeSpouse({ id: 's2', ageRange: '70to74' });

    expect(calculateDependentDeductions([regularSpouse], 2026, 9_000_000).statutoryDifference).toBe(
      50_000,
    );
    expect(calculateDependentDeductions([regularSpouse], 2026, 9_500_000).statutoryDifference).toBe(
      40_000,
    );
    expect(
      calculateDependentDeductions([regularSpouse], 2026, 10_000_000).statutoryDifference,
    ).toBe(20_000);
    expect(
      calculateDependentDeductions([regularSpouse], 2026, 10_000_001).statutoryDifference,
    ).toBe(0);

    expect(calculateDependentDeductions([elderlySpouse], 2026, 9_000_000).statutoryDifference).toBe(
      100_000,
    );
    expect(calculateDependentDeductions([elderlySpouse], 2026, 9_500_000).statutoryDifference).toBe(
      60_000,
    );
    expect(
      calculateDependentDeductions([elderlySpouse], 2026, 10_000_000).statutoryDifference,
    ).toBe(30_000);
    expect(
      calculateDependentDeductions([elderlySpouse], 2026, 10_000_001).statutoryDifference,
    ).toBe(0);
  });
});
