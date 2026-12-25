// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { normalizeBlueFilerDeduction } from '../data/blueFilerDeduction';
import { PROVIDER_DEFINITIONS } from '../data/employeesHealthInsurance/providerRateData';
import { LATTER_STAGE_REGION_OPTIONS } from '../data/latterStageElderlyParams';
import { NATIONAL_HEALTH_INSURANCE_REGION_OPTIONS } from '../data/nationalHealthInsurance/nhiParamsData';
import {
  DEFAULT_PROVIDER_REGION,
  NATIONAL_HEALTH_INSURANCE_ID,
  DEPENDENT_COVERAGE_ID,
  CUSTOM_PROVIDER_ID,
  LATTER_STAGE_ELDERLY_ID,
  getProviderDisplayName,
  isDependentCoverageEligible,
  isEmployeeHealthProvider,
  type HealthInsuranceProviderId,
} from '../types/healthInsurance';
import type { IncomeStream } from '../types/incomeStreams';
import {
  DEFAULT_INCOME_YEAR,
  isSupportedIncomeYear,
  type IncomeYearAdjustment,
  type TakeHomeFormState,
} from '../types/tax';
import { isLatterStageElderly } from '../types/taxpayerAge';
import { formatJPY } from '../utils/formatters';
import { earliestEligibleMoveInYear } from '../utils/homeLoanTaxCredit';
import { dependentTestAnnualIncome, totalAnnualIncomeFromStreams } from '../utils/incomeStreams';

export function selectDefaultRegion(regions: readonly string[]): string {
  return regions.includes('Tokyo')
    ? 'Tokyo'
    : regions.length > 0
      ? regions[0]!
      : DEFAULT_PROVIDER_REGION;
}

/** A selectable region for a provider: its key and the label shown in the dropdown. */
export interface RegionOption {
  id: string;
  displayName: string;
}

/**
 * The regions selectable for a given health insurance provider, in dropdown order. NHI
 * regions carry official display names; employee providers use the region key as its own
 * label. Dependent coverage and the custom provider are region-less by design (empty list).
 * Pure and colocated with the reducer so the same list drives both the region dropdown (via a
 * `useMemo` in InputForm) and the reducer's region defaulting ({@link defaultRegionForProvider})
 * and validation ({@link reduceRegionChanged}), rather than the two drifting apart.
 */
export function regionOptionsFor(provider: HealthInsuranceProviderId): RegionOption[] {
  if (isEmployeeHealthProvider(provider)) {
    return Object.keys(PROVIDER_DEFINITIONS[provider].regions).map(regionKey => ({
      id: regionKey,
      displayName: regionKey,
    }));
  }

  switch (provider) {
    case NATIONAL_HEALTH_INSURANCE_ID:
      return NATIONAL_HEALTH_INSURANCE_REGION_OPTIONS;
    case LATTER_STAGE_ELDERLY_ID:
      return LATTER_STAGE_REGION_OPTIONS;
    case DEPENDENT_COVERAGE_ID:
    case CUSTOM_PROVIDER_ID:
      return [];
    default: {
      const unhandledProvider: never = provider;
      throw new Error(`Unhandled health insurance provider: ${JSON.stringify(unhandledProvider)}`);
    }
  }
}

/**
 * The region a provider defaults to when it becomes selected (on an explicit provider change,
 * or as a side effect of an income-mode change that forces a provider): Tokyo if offered, else
 * the first listed region. Region-less providers (dependent coverage, custom) have no options,
 * so {@link selectDefaultRegion} returns the {@link DEFAULT_PROVIDER_REGION} sentinel.
 */
function defaultRegionForProvider(provider: HealthInsuranceProviderId): string {
  return selectDefaultRegion(regionOptionsFor(provider).map(option => option.id));
}

/**
 * Whether the form state includes employment income — salary mode, or advanced mode
 * with at least one employment-type stream. Determines eligibility for employee health
 * insurance providers.
 */
export function hasEmploymentIncome(
  state: Pick<TakeHomeFormState, 'incomeMode' | 'incomeStreams'>,
): boolean {
  return (
    state.incomeMode === 'salary' ||
    state.incomeStreams.some(
      s => s.type === 'salary' || s.type === 'bonus' || s.type === 'stockCompensation',
    )
  );
}

/** A selectable health insurance provider: its id and the label shown in the dropdown. */
export interface HealthInsuranceProviderOption {
  id: HealthInsuranceProviderId;
  displayName: string;
}

const nhiProviderOption: HealthInsuranceProviderOption = {
  id: NATIONAL_HEALTH_INSURANCE_ID,
  displayName: getProviderDisplayName(NATIONAL_HEALTH_INSURANCE_ID),
};

const dependentProviderOption: HealthInsuranceProviderOption = {
  id: DEPENDENT_COVERAGE_ID,
  displayName: getProviderDisplayName(DEPENDENT_COVERAGE_ID),
};

const customProviderOption: HealthInsuranceProviderOption = {
  id: CUSTOM_PROVIDER_ID,
  displayName: getProviderDisplayName(CUSTOM_PROVIDER_ID),
};

const latterStageProviderOption: HealthInsuranceProviderOption = {
  id: LATTER_STAGE_ELDERLY_ID,
  displayName: getProviderDisplayName(LATTER_STAGE_ELDERLY_ID),
};

const employeeProviderOptions: HealthInsuranceProviderOption[] = (
  Object.keys(PROVIDER_DEFINITIONS) as (keyof typeof PROVIDER_DEFINITIONS)[]
).map(id => ({ id, displayName: getProviderDisplayName(id) }));

/**
 * The health insurance providers selectable for a given form state, in dropdown order.
 * From age 75 only the 後期高齢者医療制度 is offered. Below that, employment income can use
 * an employee provider, National Health Insurance, or a custom provider; dependent coverage
 * ("None") is offered only while the income the dependent test is judged on
 * ({@link dependentTestAnnualIncome}) is under the eligibility threshold; non-employment income
 * is limited to NHI (plus dependent coverage when eligible). Pure and colocated with the reducer so the same list drives both the
 * dropdown (via a `useMemo` in InputForm) and the reducer's provider-validity cascade
 * ({@link applyProviderValidity}), rather than the two drifting apart.
 */
export function availableProvidersFor(
  state: Pick<TakeHomeFormState, 'incomeMode' | 'incomeStreams' | 'ageRange'>,
): HealthInsuranceProviderOption[] {
  // From age 75 everyone is in the 後期高齢者医療制度 regardless of employment, so it is
  // the only coverage on offer.
  if (isLatterStageElderly(state.ageRange)) {
    return [latterStageProviderOption];
  }
  const dependentEligible = isDependentCoverageEligible(
    dependentTestAnnualIncome(state.incomeStreams),
    state.ageRange,
  );
  if (hasEmploymentIncome(state)) {
    return dependentEligible
      ? [
          ...employeeProviderOptions,
          dependentProviderOption,
          nhiProviderOption,
          customProviderOption,
        ]
      : [...employeeProviderOptions, nhiProviderOption, customProviderOption];
  }
  return dependentEligible ? [dependentProviderOption, nhiProviderOption] : [nhiProviderOption];
}

/** The single income stream that mirrors `annualIncome` in salary mode. */
function salaryModeStreams(amount: number): IncomeStream[] {
  return [{ id: 'simple-salary', type: 'salary', amount, frequency: 'annual' }];
}

/**
 * Constrains `T` to actual keys of {@link TakeHomeFormState}. Used below so
 * {@link CascadeManagedField} fails to compile — rather than silently going stale — if
 * one of its field names is ever renamed or removed from `TakeHomeFormState`.
 */
type AssertFormFields<T extends keyof TakeHomeFormState> = T;

/**
 * Fields managed by a semantic action (below) because changing them triggers cascade
 * logic beyond a plain overwrite. Excluded from {@link SetFieldAction} so a caller can't
 * bypass the cascade by dispatching a bare `setField` for one of these — e.g.
 * `dispatch({ type: 'setField', field: 'healthInsuranceProvider', value: ... })` would
 * update the provider but skip the region reset that `providerChanged` performs, and a bare
 * `region` write would skip the validity check `regionChanged` performs against the current
 * provider's options. `incomeStreams` and `savedIncomeStreams` are kept in sync with
 * `annualIncome` and `incomeMode` by their semantic actions, so a bare overwrite would break
 * that invariant.
 */
type CascadeManagedField = AssertFormFields<
  | 'incomeYear'
  | 'incomeYearAdjustments'
  | 'annualIncome'
  | 'incomeMode'
  | 'healthInsuranceProvider'
  | 'region'
  | 'incomeStreams'
  | 'savedIncomeStreams'
  | 'ageRange'
>;

/**
 * Generic field setter for every field *without* its own cascade (see
 * {@link CascadeManagedField}). The mapped union over `keyof TakeHomeFormState` keeps
 * `field` and `value` correlated at every call site (e.g. you can't pass a `string` for
 * `dependents`), which is the whole point of moving off the stringly-typed fake-event
 * pattern. The `-?` strips the optionality that homomorphic mapped types would
 * otherwise copy from optional fields (e.g. `customEHIRates?`) onto this mapped type's
 * own properties — left in place, indexing by `[...]` would leak `undefined` into the
 * union and break the `switch (action.type)` narrowing below.
 */
type SetFieldAction = {
  [K in Exclude<keyof TakeHomeFormState, CascadeManagedField>]-?: {
    type: 'setField';
    field: K;
    value: TakeHomeFormState[K];
  };
}[Exclude<keyof TakeHomeFormState, CascadeManagedField>];

/**
 * Income mode changed: resets health insurance provider/region for salary mode, and
 * syncs the income streams to the new mode — saving the
 * advanced-mode streams when leaving advanced, and restoring or resetting them when
 * entering it (see {@link reduceIncomeModeChanged}).
 */
interface IncomeModeChangedAction {
  type: 'incomeModeChanged';
  mode: TakeHomeFormState['incomeMode'];
}

/** Health insurance provider changed: resets region to the new provider's default. */
interface ProviderChangedAction {
  type: 'providerChanged';
  provider: TakeHomeFormState['healthInsuranceProvider'];
}

/**
 * Region changed: validates the chosen region against the current provider's options
 * ({@link regionOptionsFor}) and clamps to the provider's default if it isn't one, so a
 * region that doesn't belong to the selected provider can never be stored.
 */
interface RegionChangedAction {
  type: 'regionChanged';
  region: TakeHomeFormState['region'];
}

/**
 * Age range changed: re-checks the provider-validity invariant, because the
 * dependent-coverage income threshold is age-dependent ({@link isDependentCoverageEligible})
 * — e.g. moving from 60-64 to 40-59 at an income between the two thresholds strands
 * dependent coverage.
 */
interface AgeRangeChangedAction {
  type: 'ageRangeChanged';
  ageRange: TakeHomeFormState['ageRange'];
}

/**
 * Annual income changed: in the simple (non-advanced) modes, syncs the single income stream
 * to the new amount and re-checks the provider-validity invariant — which, for an income
 * change, means switching dependent coverage to National Health Insurance once the income
 * exceeds the eligibility threshold.
 */
interface AnnualIncomeChangedAction {
  type: 'annualIncomeChanged';
  value: TakeHomeFormState['annualIncome'];
}

/**
 * Income streams changed (advanced mode): recomputes the total annual income from the
 * streams, then reconciles the provider-validity invariant the same way
 * {@link AnnualIncomeChangedAction} does — e.g. removing the last employment stream switches
 * an employee provider to National Health Insurance.
 */
interface IncomeStreamsChangedAction {
  type: 'incomeStreamsChanged';
  streams: IncomeStream[];
}

/**
 * Income year changed: validates against supported years and reconciles any year-bounded
 * fields (e.g. disabling `homeLoanTaxCredit` when `moveInYear` is outside the eligible range).
 */
interface IncomeYearChangedAction {
  type: 'incomeYearChanged';
  incomeYear: TakeHomeFormState['incomeYear'];
}

/** Clears pending notices for inputs reconciled by an income-year switch. */
interface DismissIncomeYearAdjustmentsAction {
  type: 'dismissIncomeYearAdjustments';
}

export type FormAction =
  | SetFieldAction
  | IncomeYearChangedAction
  | DismissIncomeYearAdjustmentsAction
  | IncomeModeChangedAction
  | ProviderChangedAction
  | RegionChangedAction
  | AgeRangeChangedAction
  | AnnualIncomeChangedAction
  | IncomeStreamsChangedAction;

/**
 * Enforces the invariant that `healthInsuranceProvider` is one of the providers
 * {@link availableProvidersFor} offers for the current state. When it isn't — e.g. the last
 * employment stream was removed while an employee/custom provider was selected, or dependent
 * coverage is selected once income crosses the threshold — falls back to National Health
 * Insurance if available, otherwise the first offered provider, and resets the region to that
 * provider's default (as `providerChanged` does). Every income/stream/mode change routes
 * through this one check against the same selector the dropdown renders, so the selected value
 * and the offered options can't disagree; it replaces a correcting effect that used to run a
 * render later in InputForm. `availableProvidersFor` always offers NHI below age 75 and the
 * 後期高齢者医療制度 at 75+, so a fallback always exists; the empty-list guard only satisfies
 * the type of `available[0]`.
 */
function clearNHIHouseholdRegionOverride(state: TakeHomeFormState): TakeHomeFormState {
  if (state.nhiHouseholdRegion === undefined) {
    return state;
  }
  const { nhiHouseholdRegion: _, ...rest } = state;
  return rest;
}

function applyProviderValidity(state: TakeHomeFormState): TakeHomeFormState {
  const available = availableProvidersFor(state);
  if (available.some(option => option.id === state.healthInsuranceProvider)) {
    return state;
  }
  const fallback =
    available.find(option => option.id === NATIONAL_HEALTH_INSURANCE_ID) ?? available[0];
  if (!fallback) {
    return state;
  }
  const base =
    fallback.id === NATIONAL_HEALTH_INSURANCE_ID ? clearNHIHouseholdRegionOverride(state) : state;
  return {
    ...base,
    healthInsuranceProvider: fallback.id,
    region: defaultRegionForProvider(fallback.id),
  };
}

function reconcileHomeLoanTaxCredit(
  homeLoanTaxCredit: TakeHomeFormState['homeLoanTaxCredit'],
  incomeYear: number,
): TakeHomeFormState['homeLoanTaxCredit'] {
  if (!homeLoanTaxCredit) {
    return homeLoanTaxCredit;
  }
  const minMoveInYear = earliestEligibleMoveInYear(incomeYear);
  return homeLoanTaxCredit.moveInYear < minMoveInYear || homeLoanTaxCredit.moveInYear > incomeYear
    ? undefined
    : homeLoanTaxCredit;
}

function clearAdjustmentNotice(
  state: TakeHomeFormState,
  field?: keyof TakeHomeFormState,
): TakeHomeFormState {
  const existing = state.incomeYearAdjustments;
  if (!existing) {
    return state;
  }
  const remaining = field === undefined ? [] : existing.filter(adj => adj.field !== field);
  if (remaining.length === existing.length) {
    return state;
  }
  if (remaining.length === 0) {
    const { incomeYearAdjustments: _, ...rest } = state;
    return rest;
  }
  return { ...state, incomeYearAdjustments: remaining };
}

function setAndValidateIncomeYear(
  state: TakeHomeFormState,
  candidateYear: number,
  recordAdjustments: boolean,
): TakeHomeFormState {
  const nextYear = isSupportedIncomeYear(candidateYear) ? candidateYear : DEFAULT_INCOME_YEAR;
  const reconciledHomeLoan = reconcileHomeLoanTaxCredit(state.homeLoanTaxCredit, nextYear);
  const normalizedBlueFiler = normalizeBlueFilerDeduction(state.blueFilerDeduction, nextYear);

  const adjustments: IncomeYearAdjustment[] = [];
  if (recordAdjustments && state.homeLoanTaxCredit && reconciledHomeLoan === undefined) {
    adjustments.push({
      field: 'homeLoanTaxCredit',
      label: 'Home loan tax credit',
      to: 'Disabled',
      reason:
        state.homeLoanTaxCredit.moveInYear > nextYear
          ? `a ${state.homeLoanTaxCredit.moveInYear} move-in is after income year ${nextYear}`
          : `credit period for a ${state.homeLoanTaxCredit.moveInYear} move-in ended before ${nextYear}`,
    });
  }
  if (recordAdjustments && normalizedBlueFiler !== state.blueFilerDeduction) {
    adjustments.push({
      field: 'blueFilerDeduction',
      label: 'Blue Return special deduction',
      from: formatJPY(state.blueFilerDeduction),
      to: formatJPY(normalizedBlueFiler),
      reason:
        state.blueFilerDeduction === 550_000
          ? '¥550,000 tier replaced by ¥650,000 in 2027; requires e-Tax'
          : state.blueFilerDeduction === 750_000
            ? '¥750,000 tier starts in 2027'
            : `not available for income year ${nextYear}`,
    });
  }

  const base = recordAdjustments ? clearAdjustmentNotice(state) : state;

  if (
    nextYear === state.incomeYear &&
    reconciledHomeLoan === state.homeLoanTaxCredit &&
    normalizedBlueFiler === state.blueFilerDeduction &&
    adjustments.length === 0
  ) {
    return base;
  }

  const { homeLoanTaxCredit: _, ...baseWithoutHomeLoan } = base;
  return {
    ...baseWithoutHomeLoan,
    incomeYear: nextYear,
    blueFilerDeduction: normalizedBlueFiler,
    ...(reconciledHomeLoan !== undefined ? { homeLoanTaxCredit: reconciledHomeLoan } : {}),
    ...(adjustments.length > 0 ? { incomeYearAdjustments: adjustments } : {}),
  };
}

/**
 * Normalizes a freshly-constructed form state (App's hardcoded defaults, or any state
 * restored from elsewhere) so it satisfies invariants before the first
 * render, then hands it to the reducer which maintains those invariants from there. Passed as
 * the `init` argument to `useReducer`. Centralizing mount-time normalization here gives any
 * future invariant a single entry point instead of a re-introduced mount effect.
 */
export function normalizeInitialFormState(state: TakeHomeFormState): TakeHomeFormState {
  return applyProviderValidity(setAndValidateIncomeYear(state, state.incomeYear, false));
}

function reduceIncomeModeChanged(
  state: TakeHomeFormState,
  action: IncomeModeChangedAction,
): TakeHomeFormState {
  const newState = { ...state, incomeMode: action.mode };

  // Leaving advanced mode: save the streams so a round trip back can restore them
  if (state.incomeMode === 'advanced') {
    newState.savedIncomeStreams = state.incomeStreams;
  }

  switch (action.mode) {
    case 'salary':
      // At 75+ the provider is age-determined (後期高齢者医療制度), not income-determined. The
      // mode-based default would be rejected by applyProviderValidity and replaced with the
      // default region, discarding the selected prefecture.
      if (!isLatterStageElderly(state.ageRange)) {
        newState.healthInsuranceProvider = 'KyokaiKenpo';
        newState.region = defaultRegionForProvider(newState.healthInsuranceProvider);
      }
      newState.incomeStreams = salaryModeStreams(state.annualIncome);
      break;
    case 'advanced': {
      // Entering advanced mode: restore the saved advanced streams if they still total the
      // current annual income; otherwise keep the current salary-mode stream.
      const saved = state.savedIncomeStreams;
      newState.incomeStreams =
        saved.length > 0 && totalAnnualIncomeFromStreams(saved) === state.annualIncome
          ? saved
          : state.incomeStreams;
      break;
    }
    default: {
      // Exhaustiveness: a new IncomeMode must add its own routing branch here rather than
      // silently inheriting the advanced-mode behavior.
      const unhandledMode: never = action.mode;
      throw new Error(`Unhandled income mode: ${JSON.stringify(unhandledMode)}`);
    }
  }

  // Salary mode forces a valid provider above; but entering advanced mode carries
  // the provider over, and restored/kept streams may lack employment income — reconcile it.
  return applyProviderValidity(newState);
}

function reduceAnnualIncomeChanged(
  state: TakeHomeFormState,
  action: AnnualIncomeChangedAction,
): TakeHomeFormState {
  // In advanced mode annualIncome is derived from the streams (via incomeStreamsChanged),
  // so a direct annualIncome change doesn't apply — ignore it rather than desync the two.
  // (The UI never dispatches this in advanced mode; this only guards against misuse.)
  if (state.incomeMode === 'advanced') {
    return state;
  }
  const newState = { ...state, annualIncome: action.value };
  // In salary mode the single income stream mirrors the annual income
  newState.incomeStreams = salaryModeStreams(action.value);
  // Reconcile the provider through the same selector the dropdown uses. In salary mode
  // this only ever fires for dependent coverage crossing the income threshold, but routing it
  // through applyProviderValidity keeps every path on one definition of "valid provider".
  return applyProviderValidity(newState);
}

function reduceRegionChanged(
  state: TakeHomeFormState,
  action: RegionChangedAction,
): TakeHomeFormState {
  const isValid = regionOptionsFor(state.healthInsuranceProvider).some(
    option => option.id === action.region,
  );
  const newRegion = isValid
    ? action.region
    : defaultRegionForProvider(state.healthInsuranceProvider);
  return {
    ...state,
    region: newRegion,
    ...(state.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID && {
      nhiHouseholdRegion: newRegion,
    }),
  };
}

function reduceIncomeStreamsChanged(
  state: TakeHomeFormState,
  action: IncomeStreamsChangedAction,
): TakeHomeFormState {
  const newState = { ...state, annualIncome: totalAnnualIncomeFromStreams(action.streams) };
  newState.incomeStreams = action.streams;
  // Removing the last employment stream (or dependent coverage crossing the income threshold)
  // can strand a provider that is no longer offered; correct it here so the returned state is
  // already valid.
  return applyProviderValidity(newState);
}

export function takeHomeFormReducer(
  state: TakeHomeFormState,
  action: FormAction,
): TakeHomeFormState {
  switch (action.type) {
    case 'setField':
      // TS can't correlate `action.field`/`action.value` across the mapped union once
      // destructured this way, even though every call site is checked individually.
      return clearAdjustmentNotice({ ...state, [action.field]: action.value }, action.field);

    case 'incomeYearChanged':
      return setAndValidateIncomeYear(state, action.incomeYear, true);

    case 'dismissIncomeYearAdjustments':
      return clearAdjustmentNotice(state);

    case 'incomeModeChanged':
      return reduceIncomeModeChanged(state, action);

    case 'providerChanged': {
      const newRegion = defaultRegionForProvider(action.provider);
      const base =
        action.provider === NATIONAL_HEALTH_INSURANCE_ID
          ? clearNHIHouseholdRegionOverride(state)
          : state;
      return {
        ...base,
        healthInsuranceProvider: action.provider,
        region: newRegion,
      };
    }

    case 'regionChanged':
      return reduceRegionChanged(state, action);

    case 'ageRangeChanged':
      return applyProviderValidity({ ...state, ageRange: action.ageRange });

    case 'annualIncomeChanged':
      return reduceAnnualIncomeChanged(state, action);

    case 'incomeStreamsChanged':
      return reduceIncomeStreamsChanged(state, action);

    default: {
      // Exhaustiveness check: if a new FormAction variant is added without a
      // matching case above, `action` won't narrow to `never` here and this
      // line fails to compile — turning a silent no-op into a build error.
      const unhandledAction: never = action;
      throw new Error(`Unhandled form action: ${JSON.stringify(unhandledAction)}`);
    }
  }
}
