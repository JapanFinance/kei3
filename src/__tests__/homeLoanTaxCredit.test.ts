// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import { getHomeLoanTaxCreditCohort } from '../data/homeLoanTaxCredit';
import { percentTo } from '../data/rate';
import {
  applyHomeLoanTaxCredit,
  earliestEligibleMoveInYear,
  homeLoanCreditDistinguishesTokuteiShutoku,
} from '../utils/homeLoanTaxCredit';

const percent = percentTo(0);

describe('getHomeLoanTaxCreditCohort', () => {
  it('returns the 2022+ band for 2022 and later move-ins', () => {
    expect(getHomeLoanTaxCreditCohort(2022)?.moveInYearFrom).toBe(2022);
    expect(getHomeLoanTaxCreditCohort(2024)?.moveInYearFrom).toBe(2022);
    expect(getHomeLoanTaxCreditCohort(2026)?.moveInYearFrom).toBe(2022);

    const band = getHomeLoanTaxCreditCohort(2024)!;

    expect(band.incomeLimit).toBe(20_000_000);
    expect(band.spillover).toEqual({ flatCap: 97_500, taxableIncomeRate: percent(5) });
  });

  it('returns the 2014-2021 band with both 特定取得 (7% / ¥136,500) and non-特定取得 (5% / ¥97,500) caps', () => {
    // 特定取得 (home acquired under the 8%/10% consumption tax) → 7% / ¥136,500. A non-特定取得
    // purchase (e.g. a pre-owned home bought from a private individual) → 5% / ¥97,500.
    expect(getHomeLoanTaxCreditCohort(2014)?.moveInYearFrom).toBe(2014);
    expect(getHomeLoanTaxCreditCohort(2021)?.moveInYearFrom).toBe(2014);

    const band = getHomeLoanTaxCreditCohort(2018)!;

    expect(band.incomeLimit).toBe(30_000_000);
    expect(band.spillover).toEqual({ flatCap: 136_500, taxableIncomeRate: percent(7) });
    expect(band.spilloverNonTokuteiShutoku).toEqual({
      flatCap: 97_500,
      taxableIncomeRate: percent(5),
    });
  });

  it('does not carry a non-特定取得 cap for the 2022+ band (5% / ¥97,500 applies regardless)', () => {
    expect(getHomeLoanTaxCreditCohort(2024)?.spilloverNonTokuteiShutoku).toBeUndefined();
  });

  it('returns undefined for unsupported (pre-2014) move-ins', () => {
    // The UI only offers move-ins from ~10 years ago (2017 for a 2026 calc), and pre-2014
    // credits have all expired, so kei3 no longer carries a band for them.
    expect(getHomeLoanTaxCreditCohort(2013)).toBeUndefined();
    expect(getHomeLoanTaxCreditCohort(2008)).toBeUndefined();
  });
});

// A 所得割 comfortably above every cohort flat cap, so the statutory caps are what bind in tests
// that are about the statutory caps. Cases where the 所得割 itself binds pass their own figure.
const AMPLE_RESIDENCE_INCOME_BASED = 500_000;

describe('applyHomeLoanTaxCredit', () => {
  it('applies the full credit to the base income tax when it is sufficient', () => {
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      8_000_000,
      500_000,
      5_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.availableCredit).toBe(200_000);
    expect(result.appliedToIncomeTax).toBe(200_000);
    expect(result.appliedToResidenceTax).toBe(0);
    expect(result.unusedCredit).toBe(0);
    expect(result.warnings).toEqual([]);
  });

  it('spills over to residence tax when the credit exceeds income tax, capped by the flat cap', () => {
    // 2022+ band: flatCap 97,500, rate 5%. taxableTotalIncome 3M → 5% × 3M = 150,000 > the
    // ¥97,500 flat cap, so the flat cap binds. Income tax on ¥3,000,000 taxable is 202,500.
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 350_000 },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(202_500);
    expect(result.appliedToResidenceTax).toBe(97_500); // capped at the flat cap
    expect(result.unusedCredit).toBe(50_000); // 350,000 - 202,500 - 97,500
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('caps the spillover at 課税総所得金額 × rate when that is smaller than the flat cap', () => {
    // taxableTotalIncome 1M → 5% × 1M = 50,000 < the ¥97,500 flat cap, so the rate cap binds.
    // Income tax on ¥1,000,000 taxable is 50,000 (5% bracket).
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      1_500_000,
      50_000,
      1_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(50_000);
    expect(result.appliedToResidenceTax).toBe(50_000); // capped at 5% × 1,000,000
    expect(result.unusedCredit).toBe(100_000); // 200,000 - 50,000 - 50,000
  });

  it('uses the 7% / ¥136,500 spillover cap for the 2014-2021 band', () => {
    // taxableTotalIncome 3M → 7% × 3M = 210,000 > the ¥136,500 flat cap, so the flat cap binds.
    // Income tax on ¥3,000,000 taxable is 202,500 (10% bracket).
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2018, creditAmount: 400_000 },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(202_500);
    expect(result.appliedToResidenceTax).toBe(136_500); // capped at the ¥136,500 flat cap
    expect(result.unusedCredit).toBe(61_000); // 400,000 - 202,500 - 136,500
  });

  it('caps the 2014-2021 spillover at 課税総所得金額 × 7% when below the ¥136,500 flat cap', () => {
    // taxableTotalIncome 1M → 7% × 1M = 70,000 < the ¥136,500 flat cap, so the rate cap binds.
    // Income tax on ¥1,000,000 taxable is 50,000 (5% bracket).
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2018, creditAmount: 200_000 },
      1_500_000,
      50_000,
      1_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(50_000);
    expect(result.appliedToResidenceTax).toBe(70_000); // capped at 7% × 1,000,000
    expect(result.unusedCredit).toBe(80_000); // 200,000 - 50,000 - 70,000
    expect(result.residenceTaxSpilloverCap).toEqual({
      applied: 70_000,
      flatCap: 136_500,
      incomeRateCap: 70_000,
      residenceIncomeBasedCap: AMPLE_RESIDENCE_INCOME_BASED,
    });
  });

  it('uses the lower 5% / ¥97,500 cap for a non-特定取得 2014-2021 move-in', () => {
    // Same inputs as the 特定取得 flat-cap test above, but non-特定取得: the flat cap drops to
    // ¥97,500 (7% × 3M and 5% × 3M both exceed their flat caps, so the flat cap binds either way).
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2018, creditAmount: 400_000, isTokuteiShutoku: false },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(202_500);
    expect(result.appliedToResidenceTax).toBe(97_500); // non-特定取得 flat cap, not ¥136,500
    expect(result.unusedCredit).toBe(100_000); // 400,000 - 202,500 - 97,500
    expect(result.residenceTaxSpilloverCap?.flatCap).toBe(97_500);
  });

  it('caps the non-特定取得 spillover at 課税総所得金額 × 5% when below the ¥97,500 flat cap', () => {
    // taxableTotalIncome 1M → 5% × 1M = 50,000 < the ¥97,500 flat cap, so the rate cap binds
    // (vs. 7% × 1M = 70,000 for 特定取得 — the lower rate produces a smaller cap).
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2018, creditAmount: 200_000, isTokuteiShutoku: false },
      1_500_000,
      50_000,
      1_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToResidenceTax).toBe(50_000); // 5% × 1,000,000
    expect(result.residenceTaxSpilloverCap).toEqual({
      applied: 50_000,
      flatCap: 97_500,
      incomeRateCap: 50_000,
      residenceIncomeBasedCap: AMPLE_RESIDENCE_INCOME_BASED,
    });
  });

  it('treats an explicit isTokuteiShutoku: true the same as the default for a 2014-2021 move-in', () => {
    const base = { moveInYear: 2018 as const, creditAmount: 400_000 };
    const explicit = applyHomeLoanTaxCredit(
      { ...base, isTokuteiShutoku: true },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );
    const defaulted = applyHomeLoanTaxCredit(
      base,
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(explicit.appliedToResidenceTax).toBe(136_500);
    expect(defaulted.appliedToResidenceTax).toBe(136_500);
  });

  it('ignores isTokuteiShutoku for the 2022+ band (no non-特定取得 variant — 5% / ¥97,500 either way)', () => {
    const tokutei = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 350_000, isTokuteiShutoku: true },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );
    const nonTokutei = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 350_000, isTokuteiShutoku: false },
      4_000_000,
      202_500,
      3_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(tokutei.appliedToResidenceTax).toBe(97_500);
    expect(nonTokutei.appliedToResidenceTax).toBe(97_500); // flag has no effect here
  });

  it('applies no spillover when no 所得割 is levied, whatever the statutory cap allows', () => {
    // 非課税, or a year that levies only 均等割: the spillover is deducted from the 所得割, so with
    // no 所得割 there is nothing for it to reduce. The statutory cap (5% × 1,000,000 = 50,000)
    // still has headroom, but none of it is usable and none of it is refunded.
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      1_500_000,
      50_000,
      1_000_000,
      0,
    );

    expect(result.appliedToIncomeTax).toBe(50_000);
    expect(result.appliedToResidenceTax).toBe(0);
    expect(result.unusedCredit).toBe(150_000); // 200,000 - 50,000, none absorbed by residence tax
    expect(result.residenceTaxSpilloverCap).toEqual({
      applied: 0,
      flatCap: 97_500,
      incomeRateCap: 50_000,
      residenceIncomeBasedCap: 0,
    });
    expect(result.warnings[0]).toContain('所得割');
  });

  it('caps the spillover at the 所得割 when that is below the statutory cap', () => {
    // 所得割 of 12,000 sits below both the ¥97,500 flat cap and the ¥50,000 rate cap, so it binds
    // and the credit is exhausted against it rather than the statutory headroom.
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      1_500_000,
      50_000,
      1_000_000,
      12_000,
    );

    expect(result.appliedToResidenceTax).toBe(12_000);
    expect(result.unusedCredit).toBe(138_000); // 200,000 - 50,000 - 12,000
    expect(result.residenceTaxSpilloverCap?.applied).toBe(12_000);
  });

  it('lets the statutory cap bind when the 所得割 is the larger of the two', () => {
    // Mirror of the test above with the ceilings swapped: a 所得割 above the ¥50,000 rate cap
    // leaves the statutory cap binding, so the 所得割 clamp must not reduce the spillover.
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      1_500_000,
      50_000,
      1_000_000,
      80_000,
    );

    expect(result.appliedToResidenceTax).toBe(50_000);
    expect(result.residenceTaxSpilloverCap?.applied).toBe(50_000);
  });

  it('rejects when net income exceeds the band eligibility limit', () => {
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      20_000_001, // over the ¥20M limit for 2022+ band
      1_000_000,
      18_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.availableCredit).toBe(0);
    expect(result.appliedToIncomeTax).toBe(0);
    expect(result.warnings[0]).toContain('eligibility limit');
  });

  it('accepts at-limit income', () => {
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2024, creditAmount: 200_000 },
      20_000_000,
      1_000_000,
      18_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(200_000);
  });

  it('uses the higher ¥30M limit for the 2014-2021 band', () => {
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2018, creditAmount: 100_000 },
      25_000_000, // over 20M but under the 30M limit for this band
      2_000_000,
      22_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.appliedToIncomeTax).toBe(100_000);
  });

  it('rejects unsupported (pre-2014) move-ins with a warning', () => {
    const result = applyHomeLoanTaxCredit(
      { moveInYear: 2013, creditAmount: 200_000 },
      8_000_000,
      572_500,
      5_000_000,
      AMPLE_RESIDENCE_INCOME_BASED,
    );

    expect(result.availableCredit).toBe(0);
    expect(result.warnings[0]).toContain('No home loan tax credit rules');
  });

  it('treats zero or negative credit amounts as no credit', () => {
    for (const creditAmount of [0, -1000]) {
      const result = applyHomeLoanTaxCredit(
        { moveInYear: 2024, creditAmount },
        8_000_000,
        500_000,
        5_000_000,
        AMPLE_RESIDENCE_INCOME_BASED,
      );

      expect(result.availableCredit).toBe(0);
      expect(result.appliedToIncomeTax).toBe(0);
      expect(result.appliedToResidenceTax).toBe(0);
    }
  });
});

describe('earliestEligibleMoveInYear (move-in dropdown floor)', () => {
  it('returns the 10-year floor for the current era (2026 → 2017)', () => {
    // 10-year credits: 2017 move-in is in its final year (2017+9). 13-year credits
    // (2019+) are all ≥ 2017, so they don't push the floor lower.
    expect(earliestEligibleMoveInYear(2026)).toBe(2017);
    expect(earliestEligibleMoveInYear(2027)).toBe(2018);
    expect(earliestEligibleMoveInYear(2028)).toBe(2019);
  });

  it('keeps 2019-2021 move-ins eligible while their 13-year credit still runs', () => {
    // In 2029 the 10-year floor is 2020, but a 2019 13-year credit runs through 2031,
    // so the floor must stay at 2019 (not drop the still-eligible 13-year cohort).
    expect(earliestEligibleMoveInYear(2029)).toBe(2019);
    expect(earliestEligibleMoveInYear(2031)).toBe(2019); // 2019 + 12 = 2031, last year
    expect(earliestEligibleMoveInYear(2032)).toBe(2020); // 2019's credit has now ended
  });

  it('never returns a year before the cohort data starts (2014)', () => {
    // Far-past tax years would compute a floor below 2014; clamp to the earliest band.
    expect(earliestEligibleMoveInYear(2015)).toBe(2014);
  });
});

describe('homeLoanCreditDistinguishesTokuteiShutoku (drives the 特定取得 checkbox)', () => {
  it('is true only for the 2014-2021 cohort', () => {
    for (const year of [2014, 2017, 2018, 2020, 2021]) {
      expect(homeLoanCreditDistinguishesTokuteiShutoku(year)).toBe(true);
    }
  });

  it('is false for 2022+ move-ins (5% / ¥97,500 regardless of 特定取得)', () => {
    for (const year of [2022, 2024, 2026]) {
      expect(homeLoanCreditDistinguishesTokuteiShutoku(year)).toBe(false);
    }
  });

  it('is false for unsupported (pre-2014) move-ins', () => {
    expect(homeLoanCreditDistinguishesTokuteiShutoku(2013)).toBe(false);
  });
});
