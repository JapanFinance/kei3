// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { PROVIDER_DEFINITIONS } from '../data/employeesHealthInsurance/providerRateData';
import { NATIONAL_HEALTH_INSURANCE_REGIONS } from '../data/nationalHealthInsurance/nhiParamsData';
import {
  takeHomeFormReducer,
  availableProvidersFor,
  regionOptionsFor,
  normalizeInitialFormState,
} from '../state/takeHomeFormReducer';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import {
  DEFAULT_PROVIDER,
  DEFAULT_PROVIDER_REGION,
  NATIONAL_HEALTH_INSURANCE_ID,
  DEPENDENT_COVERAGE_ID,
  CUSTOM_PROVIDER_ID,
  DEPENDENT_INCOME_THRESHOLD,
  LATTER_STAGE_ELDERLY_ID,
} from '../types/healthInsurance';
import { DEFAULT_REPORTED_DIVIDENDS_TAXATION } from '../types/incomeStreams';
import type { TakeHomeFormState } from '../types/tax';
import { DEFAULT_INCOME_YEAR } from '../types/tax';
import { resolveEffectiveNHIRegion } from '../utils/nhiHousehold';

const baseState: TakeHomeFormState = {
  ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  annualIncome: 5_000_000,
  incomeYear: DEFAULT_INCOME_YEAR,
  incomeMode: 'salary',
  incomeStreams: [{ id: 'default-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
  savedIncomeStreams: [],
  blueFilerDeduction: 0,
  reportedDividendsTaxation: DEFAULT_REPORTED_DIVIDENDS_TAXATION,
  longTermCareCategory1ManualEntry: false,
  longTermCareCategory1Premium: 0,
  ageRange: 'age20to39',
  region: 'Tokyo',
  healthInsuranceProvider: DEFAULT_PROVIDER,
  nationalPensionExemption: false,
  dependents: [],
  dcPlanContributions: 0,
  manualSocialInsuranceEntry: false,
  manualSocialInsuranceAmount: 0,
};

describe('takeHomeFormReducer', () => {
  describe('setField', () => {
    it('updates the named field and leaves everything else untouched', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'setField',
        field: 'dcPlanContributions',
        value: 23_000,
      });

      expect(result.dcPlanContributions).toBe(23_000);
      expect(result).toEqual({ ...baseState, dcPlanContributions: 23_000 });
    });

    it('updates nationalPensionExemption without cascading into other fields', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'setField',
        field: 'nationalPensionExemption',
        value: true,
      });

      expect(result).toEqual({ ...baseState, nationalPensionExemption: true });
    });

    it('does not cascade into other fields (e.g. setting a plain field directly)', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'setField',
        field: 'manualSocialInsuranceAmount',
        value: 50_000,
      });

      expect(result.manualSocialInsuranceAmount).toBe(50_000);
      expect(result.healthInsuranceProvider).toBe(baseState.healthInsuranceProvider);
      expect(result.region).toBe(baseState.region);
    });

    it('is a type error to setField a cascade-managed field, forcing the semantic action instead', () => {
      // This test is a compile-time check: the assertions below just confirm the calls were
      // reached, since the point is that each @ts-expect-error above them is required to compile.
      // @ts-expect-error 'incomeMode' has its own cascade (incomeModeChanged) and is
      // excluded from SetFieldAction so this bypass can't compile.
      takeHomeFormReducer(baseState, { type: 'setField', field: 'incomeMode', value: 'salary' });
      // @ts-expect-error 'healthInsuranceProvider' has its own cascade (providerChanged).
      // oxfmt-ignore
      takeHomeFormReducer(baseState, { type: 'setField', field: 'healthInsuranceProvider', value: 'KyokaiKenpo' });
      // @ts-expect-error 'region' has its own cascade (regionChanged), which validates against the provider.
      takeHomeFormReducer(baseState, { type: 'setField', field: 'region', value: 'Osaka' });
      // @ts-expect-error 'annualIncome' has its own cascade (annualIncomeChanged).
      takeHomeFormReducer(baseState, { type: 'setField', field: 'annualIncome', value: 1 });
      // @ts-expect-error 'incomeStreams' has its own cascade (incomeStreamsChanged).
      takeHomeFormReducer(baseState, { type: 'setField', field: 'incomeStreams', value: [] });
      // @ts-expect-error 'savedIncomeStreams' is managed by incomeModeChanged.
      takeHomeFormReducer(baseState, { type: 'setField', field: 'savedIncomeStreams', value: [] });
      // @ts-expect-error 'ageRange' has its own cascade (ageRangeChanged), which re-checks
      // dependent-coverage eligibility against the age-dependent income threshold.
      takeHomeFormReducer(baseState, { type: 'setField', field: 'ageRange', value: 'age40to59' });
      // @ts-expect-error 'incomeYear' has its own cascade (incomeYearChanged), which validates
      // supported years and clamps year-bounded fields like homeLoanTaxCredit.moveInYear.
      takeHomeFormReducer(baseState, { type: 'setField', field: 'incomeYear', value: 2027 });
      // @ts-expect-error 'incomeYearAdjustments' is managed by incomeYearChanged / dismiss.
      // oxfmt-ignore
      takeHomeFormReducer(baseState, { type: 'setField', field: 'incomeYearAdjustments', value: [] });

      expect(true).toBe(true);
    });
  });

  describe('ageRangeChanged', () => {
    it('updates the age range and leaves a valid provider untouched', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'ageRangeChanged',
        ageRange: 'age60to64',
      });

      expect(result).toEqual({ ...baseState, ageRange: 'age60to64' });
    });

    it('switches dependent coverage to NHI when the age change lowers the income threshold', () => {
      // 1.5M is eligible at 60-64 (threshold 1.8M) but not at 40-59 (threshold 1.3M).
      const state: TakeHomeFormState = {
        ...baseState,
        annualIncome: 1_500_000,
        incomeStreams: [
          { id: 'default-salary', type: 'salary', amount: 1_500_000, frequency: 'annual' },
        ],
        ageRange: 'age60to64',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
      };

      const result = takeHomeFormReducer(state, {
        type: 'ageRangeChanged',
        ageRange: 'age40to59',
      });

      expect(result.ageRange).toBe('age40to59');
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('keeps dependent coverage across age changes within the same threshold band', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        annualIncome: 1_200_000,
        incomeStreams: [
          { id: 'default-salary', type: 'salary', amount: 1_200_000, frequency: 'annual' },
        ],
        ageRange: 'age18to19',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
      };

      const result = takeHomeFormReducer(state, {
        type: 'ageRangeChanged',
        ageRange: 'age40to59',
      });

      expect(result.healthInsuranceProvider).toBe(DEPENDENT_COVERAGE_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });
  });

  describe('incomeModeChanged', () => {
    it('resets to KyokaiKenpo and its default region when switching to salary mode', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 5_000_000 }],
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
        region: NATIONAL_HEALTH_INSURANCE_REGIONS[0]!,
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'salary',
      });

      expect(result.incomeMode).toBe('salary');
      expect(result.healthInsuranceProvider).toBe('KyokaiKenpo');

      const kyokaiRegions = Object.keys(PROVIDER_DEFINITIONS['KyokaiKenpo'].regions);

      expect(kyokaiRegions).toContain(result.region);
      expect(result.region).toBe('Tokyo');
    });

    it('leaves health insurance provider and region untouched when switching to advanced mode', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      expect(result.incomeMode).toBe('advanced');
      expect(result.healthInsuranceProvider).toBe(baseState.healthInsuranceProvider);
      expect(result.region).toBe(baseState.region);
    });

    it('syncs the streams to a single annual salary stream when switching to salary mode', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 5_000_000 }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'salary',
      });

      expect(result.incomeStreams).toEqual([
        { id: 'simple-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' },
      ]);
    });

    it('saves the current streams when leaving advanced mode', () => {
      // Total (7M) is deliberately distinct from baseState's 5M default so the saved and
      // synced streams below are clearly attributable to this state, not a default.
      const advancedStreams: TakeHomeFormState['incomeStreams'] = [
        { id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' },
        { id: 'b1', type: 'bonus', amount: 2_000_000, month: 5 },
      ];
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        annualIncome: 7_000_000,
        incomeStreams: advancedStreams,
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'salary',
      });

      expect(result.savedIncomeStreams).toEqual(advancedStreams);
      expect(result.incomeStreams).toEqual([
        { id: 'simple-salary', type: 'salary', amount: 7_000_000, frequency: 'annual' },
      ]);
    });

    it('restores the saved streams when entering advanced mode and their total still matches', () => {
      const savedStreams: TakeHomeFormState['incomeStreams'] = [
        { id: 's1', type: 'salary', amount: 4_000_000, frequency: 'annual' },
        { id: 'b1', type: 'bonus', amount: 1_000_000, month: 5 },
      ];
      const state: TakeHomeFormState = { ...baseState, savedIncomeStreams: savedStreams };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      expect(result.incomeStreams).toEqual(savedStreams);
    });

    it('matches saved-stream totals with monthly salaries annualized and commuting allowance excluded', () => {
      const savedStreams: TakeHomeFormState['incomeStreams'] = [
        { id: 's1', type: 'salary', amount: 400_000, frequency: 'monthly' },
        { id: 'c1', type: 'commutingAllowance', amount: 10_000, frequency: 'monthly' },
        { id: 'b1', type: 'bonus', amount: 200_000, month: 11 },
      ];
      const state: TakeHomeFormState = { ...baseState, savedIncomeStreams: savedStreams };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      // Saved streams total ¥5,000,000 (400,000 × 12 + 200,000; commuting allowance
      // excluded), which equals the annual income, so they are restored unchanged.
      expect(result.incomeStreams).toEqual(savedStreams);
    });

    it('keeps the current salary stream when entering advanced mode from salary with a stale saved total', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        annualIncome: 6_000_000,
        // Simple-mode invariant: the stream mirrors the annual income
        incomeStreams: [
          { id: 'simple-salary', type: 'salary', amount: 6_000_000, frequency: 'annual' },
        ],
        savedIncomeStreams: [{ id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      expect(result.incomeStreams).toEqual([
        { id: 'simple-salary', type: 'salary', frequency: 'annual', amount: 6_000_000 },
      ]);
    });

    it('falls back to the current streams when entering advanced mode with nothing saved', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      expect(result.incomeStreams).toEqual(baseState.incomeStreams);
    });

    it('switches an employee provider to NHI when entering advanced mode restores non-employment streams', () => {
      const savedStreams: TakeHomeFormState['incomeStreams'] = [
        { id: 'b1', type: 'business', amount: 5_000_000 },
      ];
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'salary',
        healthInsuranceProvider: 'KyokaiKenpo',
        region: 'Tokyo',
        annualIncome: 5_000_000,
        incomeStreams: [
          { id: 'simple-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' },
        ],
        savedIncomeStreams: savedStreams,
      };

      const result = takeHomeFormReducer(state, { type: 'incomeModeChanged', mode: 'advanced' });

      // The saved business stream (total 5M, matching annualIncome) is restored, so there is
      // no longer employment income and KyokaiKenpo is no longer offered — cascade to NHI.
      expect(result.incomeStreams).toEqual(savedStreams);
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });
  });

  describe('providerChanged', () => {
    it('defaults to Tokyo (or the first available region) for an employee provider', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: 'KantoItsKenpo',
      });

      expect(result.healthInsuranceProvider).toBe('KantoItsKenpo');

      const regions = Object.keys(PROVIDER_DEFINITIONS['KantoItsKenpo'].regions);

      expect(regions).toContain(result.region);
    });

    it('defaults to a National Health Insurance region when switching to NHI', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: NATIONAL_HEALTH_INSURANCE_ID,
      });

      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('clears the region to the sentinel default when switching to dependent coverage', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: DEPENDENT_COVERAGE_ID,
      });

      expect(result.healthInsuranceProvider).toBe(DEPENDENT_COVERAGE_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });

    it('clears the region to the sentinel default for the region-less custom provider', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: CUSTOM_PROVIDER_ID,
      });

      expect(result.healthInsuranceProvider).toBe(CUSTOM_PROVIDER_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });
  });

  describe('regionChanged', () => {
    it('sets a region that belongs to the current provider', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
        region: 'Tokyo',
      };
      const target = NATIONAL_HEALTH_INSURANCE_REGIONS.find(r => r !== 'Tokyo')!;

      const result = takeHomeFormReducer(state, { type: 'regionChanged', region: target });

      expect(result.region).toBe(target);
    });

    it('clamps to the provider default when the region does not belong to the provider', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
        region: 'Tokyo',
      };

      const result = takeHomeFormReducer(state, {
        type: 'regionChanged',
        region: 'NotARealRegion',
      });

      // Not an NHI region → clamped back to the NHI default rather than stored as-is.
      expect(result.region).not.toBe('NotARealRegion');
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('clamps to the sentinel default for a region-less provider (dependent coverage)', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
      };

      const result = takeHomeFormReducer(state, { type: 'regionChanged', region: 'Tokyo' });

      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });
  });

  describe('regionOptionsFor', () => {
    it('returns the National Health Insurance region options', () => {
      expect(regionOptionsFor(NATIONAL_HEALTH_INSURANCE_ID).map(o => o.id)).toEqual(
        NATIONAL_HEALTH_INSURANCE_REGIONS,
      );
    });

    it('returns an employee provider’s regions keyed by region name', () => {
      expect(regionOptionsFor('KyokaiKenpo').map(o => o.id)).toEqual(
        Object.keys(PROVIDER_DEFINITIONS['KyokaiKenpo'].regions),
      );
    });

    it('returns no regions for the region-less providers (dependent coverage and custom)', () => {
      expect(regionOptionsFor(DEPENDENT_COVERAGE_ID)).toEqual([]);
      expect(regionOptionsFor(CUSTOM_PROVIDER_ID)).toEqual([]);
    });
  });

  describe('annualIncomeChanged', () => {
    it('auto-switches from dependent coverage to NHI when income crosses the eligibility threshold', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_000_000,
      };

      const result = takeHomeFormReducer(state, {
        type: 'annualIncomeChanged',
        value: DEPENDENT_INCOME_THRESHOLD,
      });

      expect(result.annualIncome).toBe(DEPENDENT_INCOME_THRESHOLD);
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('keeps dependent coverage selected when the new income is still under the threshold', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_000_000,
      };

      const result = takeHomeFormReducer(state, {
        type: 'annualIncomeChanged',
        value: DEPENDENT_INCOME_THRESHOLD - 1,
      });

      expect(result.annualIncome).toBe(DEPENDENT_INCOME_THRESHOLD - 1);
      expect(result.healthInsuranceProvider).toBe(DEPENDENT_COVERAGE_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });

    it('does not touch the provider when a non-dependent-coverage provider is selected', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'annualIncomeChanged',
        value: 20_000_000,
      });

      expect(result.annualIncome).toBe(20_000_000);
      expect(result.healthInsuranceProvider).toBe(baseState.healthInsuranceProvider);
      expect(result.region).toBe(baseState.region);
    });

    it('syncs the single stream to the new amount in salary mode', () => {
      const result = takeHomeFormReducer(baseState, {
        type: 'annualIncomeChanged',
        value: 6_000_000,
      });

      expect(result.incomeStreams).toEqual([
        { id: 'simple-salary', type: 'salary', amount: 6_000_000, frequency: 'annual' },
      ]);
    });

    it('is ignored in advanced mode, where annualIncome is derived from the streams', () => {
      const advancedStreams: TakeHomeFormState['incomeStreams'] = [
        { id: 's1', type: 'salary', amount: 4_000_000, frequency: 'annual' },
        { id: 'b1', type: 'bonus', amount: 1_000_000, month: 5 },
      ];
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        annualIncome: 5_000_000,
        incomeStreams: advancedStreams,
      };

      const result = takeHomeFormReducer(state, { type: 'annualIncomeChanged', value: 6_000_000 });

      // The action is a no-op: annualIncome stays stream-derived and the streams are untouched,
      // so the two never desync.
      expect(result).toBe(state);
      expect(result.annualIncome).toBe(5_000_000);
      expect(result.incomeStreams).toEqual(advancedStreams);
    });
  });

  describe('incomeStreamsChanged', () => {
    it('sets the streams and recomputes the annual income (monthly salary annualized, commuting allowance excluded)', () => {
      const streams: TakeHomeFormState['incomeStreams'] = [
        { id: 's1', type: 'salary', amount: 300_000, frequency: 'monthly' },
        { id: 'c1', type: 'commutingAllowance', amount: 15_000, frequency: 'monthly' },
        { id: 'b1', type: 'bonus', amount: 1_200_000, month: 11 },
      ];
      const state: TakeHomeFormState = { ...baseState, incomeMode: 'advanced' };

      const result = takeHomeFormReducer(state, { type: 'incomeStreamsChanged', streams });

      expect(result.incomeStreams).toEqual(streams);
      expect(result.annualIncome).toBe(300_000 * 12 + 1_200_000);
    });

    it('counts public pension streams at face value in the annual income, and offers only NHI without employment streams', () => {
      const state: TakeHomeFormState = { ...baseState, incomeMode: 'advanced' };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [
          {
            id: 'p1',
            type: 'publicPension',
            payerDomicile: 'domestic',
            foreignTax: 0,
            amount: 2_400_000,
          },
        ],
      });

      expect(result.annualIncome).toBe(2_400_000);
      // Pension income is not employment income, so the employee provider is no longer offered.
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
    });

    it('auto-switches from dependent coverage to NHI when the new stream total crosses the eligibility threshold', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_000_000,
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 1_000_000 }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [{ id: 'm1', type: 'miscellaneous', amount: DEPENDENT_INCOME_THRESHOLD }],
      });

      expect(result.annualIncome).toBe(DEPENDENT_INCOME_THRESHOLD);
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('keeps dependent coverage when the new stream total stays under the threshold', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_000_000,
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 1_000_000 }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [{ id: 'm1', type: 'miscellaneous', amount: DEPENDENT_INCOME_THRESHOLD - 1 }],
      });

      expect(result.annualIncome).toBe(DEPENDENT_INCOME_THRESHOLD - 1);
      expect(result.healthInsuranceProvider).toBe(DEPENDENT_COVERAGE_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });

    it('drops dependent coverage when a commuting allowance pushes the 年間収入 over the threshold', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_200_000,
        incomeStreams: [{ id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [
          { id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' },
          { id: 'c1', type: 'commutingAllowance', amount: 10_000, frequency: 'monthly' },
        ],
      });

      // The allowance stays out of annual income but counts toward the 年間収入 the
      // dependent test is judged on: 1,200,000 + 120,000 is over the 1,300,000 threshold.
      expect(result.annualIncome).toBe(1_200_000);
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('keeps dependent coverage for the same salary without a commuting allowance', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 1_200_000,
        incomeStreams: [{ id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' }],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [{ id: 's1', type: 'salary', amount: 1_250_000, frequency: 'annual' }],
      });

      expect(result.annualIncome).toBe(1_250_000);
      expect(result.healthInsuranceProvider).toBe(DEPENDENT_COVERAGE_ID);
      expect(result.region).toBe(DEFAULT_PROVIDER_REGION);
    });

    it('switches an employee provider to NHI and resets the region when the last employment stream is removed', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: 'KyokaiKenpo',
        region: 'Tokyo',
        annualIncome: 10_000_000,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 6_000_000, frequency: 'annual' },
          { id: 'b1', type: 'business', amount: 4_000_000 },
        ],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [{ id: 'b1', type: 'business', amount: 4_000_000 }],
      });

      // Only business income remains, so employee providers are no longer offered.
      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('switches a custom provider to NHI and resets the region when the last employment stream is removed', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: CUSTOM_PROVIDER_ID,
        region: DEFAULT_PROVIDER_REGION,
        annualIncome: 10_000_000,
        customEHIRates: { healthInsuranceRate: 5, longTermCareRate: 1 },
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 6_000_000, frequency: 'annual' },
          { id: 'b1', type: 'business', amount: 4_000_000 },
        ],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [{ id: 'b1', type: 'business', amount: 4_000_000 }],
      });

      expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      // The region was the custom-provider sentinel; it is reset to a real NHI region.
      expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
    });

    it('preserves the selected employee provider when an employment stream still remains', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeMode: 'advanced',
        healthInsuranceProvider: 'KyokaiKenpo',
        region: 'Tokyo',
        annualIncome: 10_000_000,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: 6_000_000, frequency: 'annual' },
          { id: 'b1', type: 'business', amount: 4_000_000 },
        ],
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeStreamsChanged',
        streams: [
          { id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' },
          { id: 'b1', type: 'business', amount: 4_000_000 },
        ],
      });

      // Salary income remains, so KyokaiKenpo is still offered and is left untouched.
      expect(result.healthInsuranceProvider).toBe('KyokaiKenpo');
      expect(result.region).toBe('Tokyo');
    });
  });

  describe('availableProvidersFor', () => {
    it('offers employee providers, NHI, and custom (but not dependent coverage) for employment income over the threshold', () => {
      const ids = availableProvidersFor(baseState).map(option => option.id);

      expect(ids).toEqual([
        ...Object.keys(PROVIDER_DEFINITIONS),
        NATIONAL_HEALTH_INSURANCE_ID,
        CUSTOM_PROVIDER_ID,
      ]);
      expect(ids).not.toContain(DEPENDENT_COVERAGE_ID);
    });

    it('adds dependent coverage for employment income under the threshold', () => {
      const ids = availableProvidersFor({
        ...baseState,
        incomeStreams: [
          {
            id: 'simple-salary',
            type: 'salary',
            amount: DEPENDENT_INCOME_THRESHOLD - 1,
            frequency: 'annual',
          },
        ],
      }).map(option => option.id);

      expect(ids).toEqual([
        ...Object.keys(PROVIDER_DEFINITIONS),
        DEPENDENT_COVERAGE_ID,
        NATIONAL_HEALTH_INSURANCE_ID,
        CUSTOM_PROVIDER_ID,
      ]);
    });

    it('withholds dependent coverage once a commuting allowance carries the 年間収入 over', () => {
      const salaryUnderThreshold: TakeHomeFormState['incomeStreams'] = [
        {
          id: 's1',
          type: 'salary',
          amount: DEPENDENT_INCOME_THRESHOLD - 100_000,
          frequency: 'annual',
        },
      ];
      const advanced = { ...baseState, incomeMode: 'advanced' as const };

      expect(
        availableProvidersFor({ ...advanced, incomeStreams: salaryUnderThreshold }).map(o => o.id),
      ).toContain(DEPENDENT_COVERAGE_ID);

      // 100,000 short of the threshold, but a 10,000/month allowance is 120,000 over the year.
      expect(
        availableProvidersFor({
          ...advanced,
          incomeStreams: [
            ...salaryUnderThreshold,
            { id: 'c1', type: 'commutingAllowance', amount: 10_000, frequency: 'monthly' },
          ],
        }).map(o => o.id),
      ).not.toContain(DEPENDENT_COVERAGE_ID);
    });

    it('limits non-employment income to NHI, adding dependent coverage only under the threshold', () => {
      const overThreshold = availableProvidersFor({
        ...baseState,
        incomeMode: 'advanced',
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 5_000_000 }],
      });

      expect(overThreshold.map(option => option.id)).toEqual([NATIONAL_HEALTH_INSURANCE_ID]);

      const underThreshold = availableProvidersFor({
        ...baseState,
        incomeMode: 'advanced',
        incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 1_000_000 }],
      });

      expect(underThreshold.map(option => option.id)).toEqual([
        DEPENDENT_COVERAGE_ID,
        NATIONAL_HEALTH_INSURANCE_ID,
      ]);
    });

    it('counts investment receipts toward the 年間収入 whatever their tax election', () => {
      const advanced = { ...baseState, incomeMode: 'advanced' as const };
      const salary = (amount: number) => ({
        id: 's1',
        type: 'salary' as const,
        amount,
        frequency: 'annual' as const,
      });
      const providerIds = (streams: TakeHomeFormState['incomeStreams']) =>
        availableProvidersFor({ ...advanced, incomeStreams: streams }).map(o => o.id);

      // 1,000,000 of salary is under the threshold; 300,000 of dividends carries the 年間収入 to
      // it whether the dividends are withheld or reported — the test is a social-insurance rule,
      // not a matter of the tax election.
      expect(providerIds([salary(1_000_000)])).toContain(DEPENDENT_COVERAGE_ID);

      for (const isReported of [false, true]) {
        expect(
          providerIds([
            salary(1_000_000),
            {
              id: 'd1',
              type: 'dividends',
              shareType: 'listed',
              paymentChannel: 'domestic',
              isReported,
              issuerDomicile: 'domestic',
              foreignTax: 0,
              amount: 300_000,
            },
          ]),
        ).not.toContain(DEPENDENT_COVERAGE_ID);
      }

      // A year's capital gains count when positive; a losing year lowers nothing.
      const gains = (amount: number) => ({
        id: 'g1',
        type: 'withholdingAccount' as const,
        capitalGains: amount,
        dividends: 0,
        foreignDividends: 0,
        foreignTax: 0,
        reportsCapitalGains: false,
        reportsDividends: false,
      });

      expect(providerIds([salary(1_000_000), gains(300_000)])).not.toContain(DEPENDENT_COVERAGE_ID);
      expect(providerIds([salary(1_290_000), gains(-300_000)])).toContain(DEPENDENT_COVERAGE_ID);
    });
  });
});

describe('75+ provider forcing', () => {
  it('offers only the latter-stage provider at 75+', () => {
    const options = availableProvidersFor({ ...baseState, ageRange: 'age75plus' });

    expect(options.map(o => o.id)).toEqual([LATTER_STAGE_ELDERLY_ID]);
  });

  it('forces the latter-stage provider when the age changes to 75+', () => {
    const result = takeHomeFormReducer(baseState, {
      type: 'ageRangeChanged',
      ageRange: 'age75plus',
    });

    expect(result.healthInsuranceProvider).toBe(LATTER_STAGE_ELDERLY_ID);
    expect(result.region).toBe('Tokyo');
  });

  it('falls back to National Health Insurance when leaving 75+', () => {
    const state: TakeHomeFormState = {
      ...baseState,
      ageRange: 'age75plus',
      healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
      region: 'Tokyo',
    };

    const result = takeHomeFormReducer(state, {
      type: 'ageRangeChanged',
      ageRange: 'age65to69',
    });

    // Latter-stage coverage is no longer offered below 75; the cascade falls back to NHI.
    expect(result.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
    expect(NATIONAL_HEALTH_INSURANCE_REGIONS).toContain(result.region);
  });

  it('keeps the latter-stage provider and prefecture across income-mode changes at 75+', () => {
    // A non-default prefecture, so a reset to the provider default (Tokyo) would be visible.
    const state: TakeHomeFormState = {
      ...baseState,
      ageRange: 'age75plus',
      healthInsuranceProvider: LATTER_STAGE_ELDERLY_ID,
      region: 'Osaka',
    };

    const toAdvanced = takeHomeFormReducer(state, { type: 'incomeModeChanged', mode: 'advanced' });

    expect(toAdvanced.incomeMode).toBe('advanced');
    expect(toAdvanced.healthInsuranceProvider).toBe(LATTER_STAGE_ELDERLY_ID);
    expect(toAdvanced.region).toBe('Osaka');

    const backToSalary = takeHomeFormReducer(toAdvanced, {
      type: 'incomeModeChanged',
      mode: 'salary',
    });

    expect(backToSalary.incomeMode).toBe('salary');
    expect(backToSalary.healthInsuranceProvider).toBe(LATTER_STAGE_ELDERLY_ID);
    expect(backToSalary.region).toBe('Osaka');
  });

  it('resets an NHI municipality to a prefecture when forcing 75+', () => {
    // An NHI region key that is not a prefecture key: if the cascade left it in place, the
    // latter-stage lookup would find no parameters and silently return a ¥0 premium.
    const state: TakeHomeFormState = {
      ...baseState,
      incomeMode: 'advanced',
      incomeStreams: [{ id: 'm', type: 'miscellaneous', amount: 5_000_000 }],
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo-Chiyoda',
    };

    const result = takeHomeFormReducer(state, {
      type: 'ageRangeChanged',
      ageRange: 'age75plus',
    });

    expect(result.healthInsuranceProvider).toBe(LATTER_STAGE_ELDERLY_ID);
    expect(regionOptionsFor(LATTER_STAGE_ELDERLY_ID).map(o => o.id)).toContain(result.region);
    expect(result.region).toBe('Tokyo');
  });

  it('lists every prefecture as a latter-stage region', () => {
    const ids = regionOptionsFor(LATTER_STAGE_ELDERLY_ID).map(o => o.id);

    expect(ids).toHaveLength(47);
    expect(ids).toContain('Tokyo');
    expect(ids).toContain('Okinawa');
  });

  describe('nhiHouseholdRegion synchronization and fallback', () => {
    it('lets non-NHI region changes fall through to resolveEffectiveNHIRegion until explicitly overridden', () => {
      const osakaEHI = takeHomeFormReducer(baseState, {
        type: 'regionChanged',
        region: 'Osaka',
      });

      expect(osakaEHI.nhiHouseholdRegion).toBeUndefined();
      expect(
        resolveEffectiveNHIRegion(
          osakaEHI.healthInsuranceProvider,
          osakaEHI.region,
          osakaEHI.nhiHouseholdRegion,
        ),
      ).toBe('Osaka');
    });

    it('does not stamp Tokyo onto nhiHouseholdRegion on a round trip through NHI without picking a municipality', () => {
      const toNHI = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: NATIONAL_HEALTH_INSURANCE_ID,
      });

      expect(toNHI.nhiHouseholdRegion).toBeUndefined();

      const backToEHI = takeHomeFormReducer(toNHI, {
        type: 'providerChanged',
        provider: 'KyokaiKenpo',
      });
      const toOsaka = takeHomeFormReducer(backToEHI, {
        type: 'regionChanged',
        region: 'Osaka',
      });

      expect(toOsaka.nhiHouseholdRegion).toBeUndefined();
      expect(
        resolveEffectiveNHIRegion(
          toOsaka.healthInsuranceProvider,
          toOsaka.region,
          toOsaka.nhiHouseholdRegion,
        ),
      ).toBe('Osaka');
    });

    it('preserves an explicitly chosen NHI municipality across a switch to EHI and clears stale overrides when returning to NHI', () => {
      const onNHI = takeHomeFormReducer(baseState, {
        type: 'providerChanged',
        provider: NATIONAL_HEALTH_INSURANCE_ID,
      });
      const setagayaNHI = takeHomeFormReducer(onNHI, {
        type: 'regionChanged',
        region: 'Tokyo-Setagaya',
      });

      expect(setagayaNHI.nhiHouseholdRegion).toBe('Tokyo-Setagaya');

      const toEHI = takeHomeFormReducer(setagayaNHI, {
        type: 'providerChanged',
        provider: 'KyokaiKenpo',
      });

      expect(toEHI.region).toBe('Tokyo');
      expect(toEHI.nhiHouseholdRegion).toBe('Tokyo-Setagaya');
      expect(
        resolveEffectiveNHIRegion(
          toEHI.healthInsuranceProvider,
          toEHI.region,
          toEHI.nhiHouseholdRegion,
        ),
      ).toBe('Tokyo-Setagaya');

      // Auto-cascade to NHI via applyProviderValidity clears the stale override alongside resetting region
      const cascadedToNHI = takeHomeFormReducer(
        { ...toEHI, incomeMode: 'advanced' },
        {
          type: 'incomeStreamsChanged',
          streams: [{ id: 'b1', type: 'business', amount: 5_000_000 }],
        },
      );

      expect(cascadedToNHI.healthInsuranceProvider).toBe(NATIONAL_HEALTH_INSURANCE_ID);
      expect(cascadedToNHI.region).toBe('Tokyo');
      expect(cascadedToNHI.nhiHouseholdRegion).toBeUndefined();
    });
  });

  describe('incomeYearChanged', () => {
    it('switches incomeYear between supported years without recording a notice when nothing adjusts', () => {
      const to2027 = takeHomeFormReducer(baseState, {
        type: 'incomeYearChanged',
        incomeYear: 2027,
      });

      expect(to2027.incomeYear).toBe(2027);
      expect(to2027.incomeYearAdjustments).toBeUndefined();

      const backTo2026 = takeHomeFormReducer(to2027, {
        type: 'incomeYearChanged',
        incomeYear: 2026,
      });

      expect(backTo2026.incomeYear).toBe(2026);
      expect(backTo2026.incomeYearAdjustments).toBeUndefined();
    });

    it('falls back to DEFAULT_INCOME_YEAR when given an unsupported year', () => {
      const state2027: TakeHomeFormState = { ...baseState, incomeYear: 2027 };

      const result = takeHomeFormReducer(state2027, {
        type: 'incomeYearChanged',
        incomeYear: 2024,
      });

      expect(result.incomeYear).toBe(DEFAULT_INCOME_YEAR);
    });

    it('disables homeLoanTaxCredit when moveInYear is after the new income year (2027 → 2026) and records notice', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2027,
        homeLoanTaxCredit: { moveInYear: 2027, creditAmount: 200_000 },
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeYearChanged',
        incomeYear: 2026,
      });

      expect(result.incomeYear).toBe(2026);
      expect(result.homeLoanTaxCredit).toBeUndefined();
      expect(result.incomeYearAdjustments).toEqual([
        {
          field: 'homeLoanTaxCredit',
          label: 'Home loan tax credit',
          to: 'Disabled',
          reason: 'a 2027 move-in is after income year 2026',
        },
      ]);
    });

    it('disables homeLoanTaxCredit when credit period ended before the new income year (2026 → 2027) and records notice', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2026,
        homeLoanTaxCredit: { moveInYear: 2017, creditAmount: 200_000 },
      };

      const result = takeHomeFormReducer(state, {
        type: 'incomeYearChanged',
        incomeYear: 2027,
      });

      expect(result.incomeYear).toBe(2027);
      expect(result.homeLoanTaxCredit).toBeUndefined();
      expect(result.incomeYearAdjustments).toEqual([
        {
          field: 'homeLoanTaxCredit',
          label: 'Home loan tax credit',
          to: 'Disabled',
          reason: 'credit period for a 2017 move-in ended before 2027',
        },
      ]);
    });

    it('preserves an in-range homeLoanTaxCredit across year changes without recording a notice', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2026,
        homeLoanTaxCredit: { moveInYear: 2022, creditAmount: 200_000 },
      };

      const to2027 = takeHomeFormReducer(state, {
        type: 'incomeYearChanged',
        incomeYear: 2027,
      });

      expect(to2027.homeLoanTaxCredit).toEqual({ moveInYear: 2022, creditAmount: 200_000 });
      expect(to2027.incomeYearAdjustments).toBeUndefined();
    });

    it('clears prior incomeYearAdjustments on subsequent year switch, dismiss action, or field edit', () => {
      const adjusted = takeHomeFormReducer(
        {
          ...baseState,
          incomeYear: 2026,
          homeLoanTaxCredit: { moveInYear: 2017, creditAmount: 200_000 },
        },
        { type: 'incomeYearChanged', incomeYear: 2027 },
      );

      expect(adjusted.incomeYearAdjustments).toHaveLength(1);

      // Unrelated setField keeps the notice intact
      const afterUnrelatedEdit = takeHomeFormReducer(adjusted, {
        type: 'setField',
        field: 'dcPlanContributions',
        value: 20_000,
      });

      expect(afterUnrelatedEdit.incomeYearAdjustments).toHaveLength(1);

      // Editing homeLoanTaxCredit clears its notice
      const afterLoanEdit = takeHomeFormReducer(adjusted, {
        type: 'setField',
        field: 'homeLoanTaxCredit',
        value: { moveInYear: 2020, creditAmount: 200_000 },
      });

      expect(afterLoanEdit.incomeYearAdjustments).toBeUndefined();

      // Explicit dismiss clears the notice
      const afterDismiss = takeHomeFormReducer(adjusted, {
        type: 'dismissIncomeYearAdjustments',
      });

      expect(afterDismiss.incomeYearAdjustments).toBeUndefined();

      // Switching back to 2026 with no further reconciliation clears the stale notice
      const afterNextYear = takeHomeFormReducer(adjusted, {
        type: 'incomeYearChanged',
        incomeYear: 2026,
      });

      expect(afterNextYear.incomeYearAdjustments).toBeUndefined();
    });

    it('clears out-of-range homeLoanTaxCredit on initial state without notice', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2099,
        homeLoanTaxCredit: { moveInYear: 2099, creditAmount: 150_000 },
      };

      const normalized = normalizeInitialFormState(state);

      expect(normalized.incomeYear).toBe(DEFAULT_INCOME_YEAR);
      expect(normalized.homeLoanTaxCredit).toBeUndefined();
      expect(normalized.incomeYearAdjustments).toBeUndefined();
    });

    it('normalizes blueFilerDeduction across the 2026/2027 tier transition and records a notice', () => {
      const state2026With550k: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2026,
        blueFilerDeduction: 550_000,
      };
      const to2027 = takeHomeFormReducer(state2026With550k, {
        type: 'incomeYearChanged',
        incomeYear: 2027,
      });

      expect(to2027.blueFilerDeduction).toBe(650_000);
      expect(to2027.incomeYearAdjustments).toEqual([
        {
          field: 'blueFilerDeduction',
          label: 'Blue Return special deduction',
          from: '¥550,000',
          to: '¥650,000',
          reason: '¥550,000 tier replaced by ¥650,000 in 2027; requires e-Tax',
        },
      ]);

      const afterEdit = takeHomeFormReducer(to2027, {
        type: 'setField',
        field: 'blueFilerDeduction',
        value: 100_000,
      });

      expect(afterEdit.incomeYearAdjustments).toBeUndefined();

      const state2027With750k: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2027,
        blueFilerDeduction: 750_000,
      };
      const to2026 = takeHomeFormReducer(state2027With750k, {
        type: 'incomeYearChanged',
        incomeYear: 2026,
      });

      expect(to2026.blueFilerDeduction).toBe(650_000);
      expect(to2026.incomeYearAdjustments).toEqual([
        {
          field: 'blueFilerDeduction',
          label: 'Blue Return special deduction',
          from: '¥750,000',
          to: '¥650,000',
          reason: '¥750,000 tier starts in 2027',
        },
      ]);
    });

    it('normalizes blueFilerDeduction on initial state without recording a notice', () => {
      const state: TakeHomeFormState = {
        ...baseState,
        incomeYear: 2027,
        blueFilerDeduction: 550_000,
      };

      const normalized = normalizeInitialFormState(state);

      expect(normalized.blueFilerDeduction).toBe(650_000);
      expect(normalized.incomeYearAdjustments).toBeUndefined();
    });
  });
});
