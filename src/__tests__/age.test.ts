// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { NATIONAL_PENSION_AGE_BAND } from '../data/nationalPensionContribution';
import {
  PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
  calculateNetPublicPensionIncome,
} from '../data/publicPensionDeduction';
import { assertAgeRangesDoNotCrossBands, ageRangeCoversBand } from '../types/age';
import type { Dependent } from '../types/dependents';
import {
  DEPENDENT_AGE_BANDS,
  SPOUSE_AGE_BANDS,
  dependentAgeCoversBand,
  dependentAgeRangeBounds,
  isDependentSubjectToNationalPension,
} from '../types/dependents';
import { EMPTY_PERSONAL_CIRCUMSTANCES } from '../types/tax';
import {
  STATUTORY_AGE_BANDS,
  TAXPAYER_AGE_RANGES,
  taxpayerAgeRangeBounds,
} from '../types/taxpayerAge';
import { calculateDependentNetPublicPensionIncome } from '../utils/dependentDeductions';
import { calculateNetIncomeComponents } from '../utils/taxCalculations';

const YEAR = 2026;
const GROSS_PENSION = 1_300_000;

describe('ageRangeCoversBand', () => {
  it('covers a band only when every age in the interval falls inside it', () => {
    const forties = { minAgeInclusive: 40, maxAgeExclusive: 50 };

    expect(ageRangeCoversBand(forties, { minAgeInclusive: 40, maxAgeExclusive: 50 })).toBe(true);
    expect(ageRangeCoversBand(forties, { minAgeInclusive: 20 })).toBe(true);
    expect(ageRangeCoversBand(forties, {})).toBe(true);
    // A band starting mid-interval holds for the oldest in it but not the youngest.
    expect(ageRangeCoversBand(forties, { minAgeInclusive: 45 })).toBe(false);
    expect(ageRangeCoversBand(forties, { maxAgeExclusive: 45 })).toBe(false);
  });
});

describe('age-range bounds', () => {
  it('gives every taxpayer choice a contiguous interval, together covering every age', () => {
    let expectedMinAge = 0;
    for (const ageRange of TAXPAYER_AGE_RANGES) {
      const { minAgeInclusive, maxAgeExclusive } = taxpayerAgeRangeBounds(ageRange);

      expect(minAgeInclusive).toBe(expectedMinAge);
      expect(maxAgeExclusive).toBeGreaterThan(minAgeInclusive);

      expectedMinAge = maxAgeExclusive;
    }

    expect(expectedMinAge).toBe(Infinity);
  });

  it('gives each dependent choice the interval its label states', () => {
    expect(dependentAgeRangeBounds('under6')).toEqual({ minAgeInclusive: 0, maxAgeExclusive: 6 });
    expect(dependentAgeRangeBounds('6to15')).toEqual({ minAgeInclusive: 6, maxAgeExclusive: 16 });
    expect(dependentAgeRangeBounds('19')).toEqual({ minAgeInclusive: 19, maxAgeExclusive: 20 });
    expect(dependentAgeRangeBounds('20to22')).toEqual({ minAgeInclusive: 20, maxAgeExclusive: 23 });
    // A spouse's ranges overlap a non-spouse dependent's rather than continuing them.
    expect(dependentAgeRangeBounds('under20')).toEqual({ minAgeInclusive: 0, maxAgeExclusive: 20 });
    expect(dependentAgeRangeBounds('20to39')).toEqual({ minAgeInclusive: 20, maxAgeExclusive: 40 });
    expect(dependentAgeRangeBounds('40to59')).toEqual({ minAgeInclusive: 40, maxAgeExclusive: 60 });
    expect(dependentAgeRangeBounds('60to64')).toEqual({ minAgeInclusive: 60, maxAgeExclusive: 65 });
    expect(dependentAgeRangeBounds('70to74')).toEqual({
      minAgeInclusive: 70,
      maxAgeExclusive: 75,
    });
    expect(dependentAgeRangeBounds('75plus')).toEqual({
      minAgeInclusive: 75,
      maxAgeExclusive: Infinity,
    });
  });
});

describe('assertAgeRangesDoNotCrossBands', () => {
  it('rejects an interval that spans a band boundary', () => {
    expect(() =>
      assertAgeRangesDoNotCrossBands(
        'Test category',
        { age60to69: { minAgeInclusive: 60, maxAgeExclusive: 70 } },
        { elderly: { minAgeInclusive: 65 } },
      ),
    ).toThrow(/age60to69 .* crosses the elderly band/);
  });

  it('accepts intervals that stop at every band boundary', () => {
    expect(() =>
      assertAgeRangesDoNotCrossBands(
        'Test category',
        {
          age60to64: { minAgeInclusive: 60, maxAgeExclusive: 65 },
          age65plus: { minAgeInclusive: 65, maxAgeExclusive: Infinity },
        },
        { elderly: { minAgeInclusive: 65 } },
      ),
    ).not.toThrow();
  });
});

describe('the 65 boundary of the public pension deduction', () => {
  it('is stated once, by the module that owns the deduction table', () => {
    expect(STATUTORY_AGE_BANDS.publicPensionDeductionElderly).toBe(
      PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
    );
    expect(SPOUSE_AGE_BANDS.publicPensionDeductionElderly).toBe(
      PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
    );
    expect(DEPENDENT_AGE_BANDS.publicPensionDeductionElderly).toBe(
      PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
    );
  });

  const pensionOnly = (ageRange: Dependent['ageRange']) => ({
    ageRange,
    income: {
      grossEmploymentIncome: 0,
      grossPublicPensionIncome: GROSS_PENSION,
      otherNetIncome: 0,
    },
    disability: 'none' as const,
  });

  // At ¥1,300,000 gross the 公的年金等控除 is ¥600,000 under 65 and its ¥1,100,000 minimum from 65.
  const NET_UNDER_65 = 700_000;
  const NET_65_PLUS = 200_000;

  it('gives the taxpayer and a dependent the same net pension income on either side of it', () => {
    const taxpayerNetPension = (ageRange: 'age60to64' | 'age65to69') =>
      calculateNetIncomeComponents(
        [
          {
            type: 'publicPension',
            payerDomicile: 'domestic',
            foreignTax: 0,
            amount: GROSS_PENSION,
            id: 'p1',
          },
        ],
        YEAR,
        ageRange,
        [],
        EMPTY_PERSONAL_CIRCUMSTANCES,
      ).netPublicPensionIncome;

    expect(taxpayerNetPension('age60to64')).toBe(NET_UNDER_65);
    expect(taxpayerNetPension('age65to69')).toBe(NET_65_PLUS);

    expect(calculateDependentNetPublicPensionIncome(pensionOnly('23to39'), YEAR)).toBe(
      NET_UNDER_65,
    );
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('40to59'), YEAR)).toBe(
      NET_UNDER_65,
    );
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('60to64'), YEAR)).toBe(
      NET_UNDER_65,
    );
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('65to69'), YEAR)).toBe(NET_65_PLUS);
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('70to74'), YEAR)).toBe(NET_65_PLUS);
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('75plus'), YEAR)).toBe(NET_65_PLUS);

    // A spouse is read on the same band as a non-spouse dependent.
    expect(calculateDependentNetPublicPensionIncome(pensionOnly('20to39'), YEAR)).toBe(
      NET_UNDER_65,
    );
  });

  it('matches the deduction the calculation applies for the same gross amount', () => {
    expect(
      calculateNetPublicPensionIncome(
        GROSS_PENSION,
        { minAgeInclusive: 64, maxAgeExclusive: 65 },
        0,
        YEAR,
      ),
    ).toBe(NET_UNDER_65);
    expect(
      calculateNetPublicPensionIncome(
        GROSS_PENSION,
        { minAgeInclusive: 65, maxAgeExclusive: 66 },
        0,
        YEAR,
      ),
    ).toBe(NET_65_PLUS);
  });
});

describe('dependentAgeCoversBand', () => {
  it('answers spouse and non-spouse categories on the same bands', () => {
    expect(dependentAgeCoversBand('20to39', SPOUSE_AGE_BANDS.publicPensionDeductionElderly)).toBe(
      false,
    );
    expect(
      dependentAgeCoversBand('23to39', DEPENDENT_AGE_BANDS.publicPensionDeductionElderly),
    ).toBe(false);
    expect(
      dependentAgeCoversBand('40to59', DEPENDENT_AGE_BANDS.publicPensionDeductionElderly),
    ).toBe(false);
    expect(
      dependentAgeCoversBand('60to64', DEPENDENT_AGE_BANDS.publicPensionDeductionElderly),
    ).toBe(false);
    expect(
      dependentAgeCoversBand('65to69', DEPENDENT_AGE_BANDS.publicPensionDeductionElderly),
    ).toBe(true);
    expect(dependentAgeCoversBand('70to74', SPOUSE_AGE_BANDS.publicPensionDeductionElderly)).toBe(
      true,
    );
    expect(dependentAgeCoversBand('75plus', SPOUSE_AGE_BANDS.publicPensionDeductionElderly)).toBe(
      true,
    );
  });

  it('reads the 70 boundary of the elderly bands', () => {
    expect(dependentAgeCoversBand('65to69', DEPENDENT_AGE_BANDS.elderlyDependent)).toBe(false);
    expect(dependentAgeCoversBand('70to74', DEPENDENT_AGE_BANDS.elderlyDependent)).toBe(true);
    expect(dependentAgeCoversBand('75plus', DEPENDENT_AGE_BANDS.elderlyDependent)).toBe(true);
    expect(dependentAgeCoversBand('65to69', SPOUSE_AGE_BANDS.elderlySpouse)).toBe(false);
    expect(dependentAgeCoversBand('70to74', SPOUSE_AGE_BANDS.elderlySpouse)).toBe(true);
    expect(dependentAgeCoversBand('75plus', SPOUSE_AGE_BANDS.elderlySpouse)).toBe(true);
  });

  it('reads the 16 boundary of the 扶養控除 and the 19-23 band of the 特定 rules', () => {
    expect(dependentAgeCoversBand('under6', DEPENDENT_AGE_BANDS.dependentDeduction)).toBe(false);
    expect(dependentAgeCoversBand('6to15', DEPENDENT_AGE_BANDS.dependentDeduction)).toBe(false);
    expect(dependentAgeCoversBand('16to18', DEPENDENT_AGE_BANDS.dependentDeduction)).toBe(true);

    for (const band of [
      DEPENDENT_AGE_BANDS.specialDependent,
      DEPENDENT_AGE_BANDS.specificRelative,
    ]) {
      expect(dependentAgeCoversBand('16to18', band)).toBe(false);
      expect(dependentAgeCoversBand('19', band)).toBe(true);
      expect(dependentAgeCoversBand('20to22', band)).toBe(true);
      expect(dependentAgeCoversBand('23to39', band)).toBe(false);
    }
  });

  it('keeps the bands that coincide at 70 separate from one another', () => {
    const seventy = [
      DEPENDENT_AGE_BANDS.elderlyDependent,
      SPOUSE_AGE_BANDS.elderlySpouse,
      SPOUSE_AGE_BANDS.residenceTaxElderlySpouse,
    ];
    for (const band of seventy) {
      expect(band).toEqual({ minAgeInclusive: 70 });
    }

    // Each states its own provision, so amending one cannot silently move the others.
    expect(new Set(seventy).size).toBe(seventy.length);
  });

  it('reads the 23 boundary of the 所得金額調整控除 dependent condition', () => {
    expect(dependentAgeCoversBand('under6', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(true);
    expect(dependentAgeCoversBand('6to15', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(true);
    expect(dependentAgeCoversBand('16to18', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(true);
    expect(dependentAgeCoversBand('19', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(true);
    expect(dependentAgeCoversBand('20to22', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(true);
    expect(dependentAgeCoversBand('23to39', DEPENDENT_AGE_BANDS.dependentUnder23)).toBe(false);
  });

  it('shares the 20–60 National Pension band across taxpayer, spouse, and dependents', () => {
    expect(STATUTORY_AGE_BANDS.nationalPension).toBe(NATIONAL_PENSION_AGE_BAND);
    expect(SPOUSE_AGE_BANDS.nationalPension).toBe(NATIONAL_PENSION_AGE_BAND);
    expect(DEPENDENT_AGE_BANDS.nationalPension).toBe(NATIONAL_PENSION_AGE_BAND);

    // Spouse boundaries at 20 and 60
    expect(isDependentSubjectToNationalPension('under20')).toBe(false);
    expect(isDependentSubjectToNationalPension('20to39')).toBe(true);
    expect(isDependentSubjectToNationalPension('40to59')).toBe(true);
    expect(isDependentSubjectToNationalPension('60to64')).toBe(false);
    expect(isDependentSubjectToNationalPension('65to69')).toBe(false);

    // Non-spouse dependent boundaries at 20 and 60 (19 vs 20-22; 40-59 vs 60-64)
    expect(isDependentSubjectToNationalPension('16to18')).toBe(false);
    expect(isDependentSubjectToNationalPension('19')).toBe(false);
    expect(isDependentSubjectToNationalPension('20to22')).toBe(true);
    expect(isDependentSubjectToNationalPension('23to39')).toBe(true);

    // Both 40-59 and 60-64 stay inside 介護保険第2号 (40-64)
    expect(dependentAgeCoversBand('40to59', DEPENDENT_AGE_BANDS.longTermCareCategory2)).toBe(true);
    expect(dependentAgeCoversBand('60to64', DEPENDENT_AGE_BANDS.longTermCareCategory2)).toBe(true);
    expect(dependentAgeCoversBand('40to59', SPOUSE_AGE_BANDS.longTermCareCategory2)).toBe(true);
    expect(dependentAgeCoversBand('60to64', SPOUSE_AGE_BANDS.longTermCareCategory2)).toBe(true);
  });
});
