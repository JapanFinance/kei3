// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Rate } from '../../data/rate';
import type { DependentDeductionResults } from '../../types/dependents';
import {
  ZERO_FURUSATO_CALCULATION_BREAKDOWN,
  type FurusatoNozeiDetails,
} from '../../types/furusatoNozei';
import {
  DEFAULT_PROVIDER,
  type LatterStageElderlyBreakdown,
  type NationalHealthInsuranceBreakdown,
} from '../../types/healthInsurance';
import type { ResidenceTaxDetails } from '../../types/residenceTax';
import type { TakeHomeResultsWithFurusato } from '../../types/tax';
import { calculateFurusatoTemporaryIncome } from '../../utils/furusatoNozei';

export const EMPTY_DEPENDENT_DEDUCTIONS: DependentDeductionResults = {
  nationalTax: {
    spouseDeduction: 0,
    spouseSpecialDeduction: 0,
    dependentDeduction: 0,
    specificRelativeDeduction: 0,
    disabilityDeduction: 0,
    total: 0,
  },
  residenceTax: {
    spouseDeduction: 0,
    spouseSpecialDeduction: 0,
    dependentDeduction: 0,
    specificRelativeDeduction: 0,
    disabilityDeduction: 0,
    total: 0,
  },
  qualifiedDependentsCount: 0,
  statutoryDifference: 0,
  breakdown: [],
};

/**
 * Builds a complete {@link ResidenceTaxDetails} with every amount zeroed, so a test can
 * name only the figures it asserts on.
 */
export const makeResidenceTaxDetails = (
  overrides: Partial<ResidenceTaxDetails> = {},
): ResidenceTaxDetails => ({
  taxableIncome: 0,
  cityProportion: Rate.ZERO,
  prefecturalProportion: Rate.ZERO,
  residenceTaxRate: Rate.ZERO,
  basicDeduction: 0,
  personalDeductionDifference: 0,
  city: { cityTaxableIncome: 0, cityAdjustmentCredit: 0, cityIncomeTax: 0, cityPerCapitaTax: 0 },
  prefecture: {
    prefecturalTaxableIncome: 0,
    prefecturalAdjustmentCredit: 0,
    prefecturalIncomeTax: 0,
    prefecturalPerCapitaTax: 0,
  },
  perCapitaTax: 0,
  forestEnvironmentTax: 0,
  totalResidenceTax: 0,
  ...overrides,
});

/** Builds a complete {@link FurusatoNozeiDetails} with every amount zeroed. */
export const makeFurusatoNozeiDetails = (
  overrides: Partial<FurusatoNozeiDetails> = {},
): FurusatoNozeiDetails => {
  const limit = overrides.limit ?? 0;
  const donationAmount = overrides.donationAmount ?? limit;
  const basic = overrides.residenceTaxDonationBasicDeduction ?? 0;
  const special = overrides.residenceTaxSpecialDeduction ?? 0;
  const totalCredit = basic + special;
  const municipalTaxCredit = overrides.municipalTaxCredit ?? Math.round(totalCredit * 0.6);
  const prefecturalTaxCredit = overrides.prefecturalTaxCredit ?? Math.round(totalCredit * 0.4);
  const nationalDonationIncomeCeiling =
    overrides.nationalDonationIncomeCeiling ??
    Math.max(donationAmount, overrides.calculationBreakdown?.donationIncomeCeiling ?? 0);
  const nationalDonationDeduction =
    overrides.nationalDonationDeduction ??
    (donationAmount > 0
      ? Math.max(0, Math.min(donationAmount, nationalDonationIncomeCeiling) - 2_000)
      : 0);
  const giftTemporaryIncome =
    overrides.giftTemporaryIncome ?? calculateFurusatoTemporaryIncome(donationAmount);

  return {
    limit,
    donationAmount,
    nationalDonationDeduction,
    nationalDonationIncomeCeiling,
    incomeTaxReduction: 0,
    residenceTaxDonationBasicDeduction: basic,
    residenceTaxSpecialDeduction: special,
    municipalTaxCredit,
    prefecturalTaxCredit,
    residenceTaxReduction: 0,
    calculationBreakdown: ZERO_FURUSATO_CALCULATION_BREAKDOWN,
    giftTemporaryIncome,
    ...overrides,
  };
};

/** Builds a complete {@link NationalHealthInsuranceBreakdown} with zeroed defaults. */
export const makeNHIBreakdown = (
  overrides: Partial<NationalHealthInsuranceBreakdown> = {},
): NationalHealthInsuranceBreakdown => {
  const medicalPortion = overrides.medicalPortion ?? 0;
  const elderlySupportPortion = overrides.elderlySupportPortion ?? 0;
  const longTermCarePortion = overrides.longTermCarePortion ?? 0;
  const childSupportPortion = overrides.childSupportPortion ?? 0;
  return {
    medicalPortion,
    elderlySupportPortion,
    longTermCarePortion,
    childSupportPortion,
    total:
      overrides.total ??
      medicalPortion + elderlySupportPortion + longTermCarePortion + childSupportPortion,
    reductionRatios: { prevFY: 0, currFY: 0 },
    medicalCapped: false,
    elderlySupportCapped: false,
    longTermCareCapped: false,
    childSupportCapped: false,
    ...overrides,
  };
};

/** Builds a complete {@link LatterStageElderlyBreakdown} with zeroed defaults. */
export const makeLatterStageBreakdown = (
  overrides: Partial<LatterStageElderlyBreakdown> = {},
): LatterStageElderlyBreakdown => {
  const medicalPortion = overrides.medicalPortion ?? 0;
  const childSupportPortion = overrides.childSupportPortion ?? 0;
  return {
    medicalPortion,
    childSupportPortion,
    total: overrides.total ?? medicalPortion + childSupportPortion,
    medicalCapped: false,
    ...overrides,
  };
};

/**
 * Builds a complete {@link TakeHomeResultsWithFurusato} for component and cap-detection tests, with
 * every required field present and zeroed. Overrides replace whole fields, so pass a
 * {@link makeResidenceTaxDetails} or {@link makeFurusatoNozeiDetails} result to vary the
 * nested details.
 */
export const makeTakeHomeResults = (
  overrides: Partial<TakeHomeResultsWithFurusato> = {},
): TakeHomeResultsWithFurusato => ({
  annualIncome: 0,
  hasEmploymentIncome: false,
  nationalIncomeTax: 0,
  residenceTax: makeResidenceTaxDetails(),
  healthInsurance: 0,
  pensionPayments: 0,
  takeHomeIncome: 0,
  grossEmploymentIncome: 0,
  netBusinessAndMiscIncome: 0,
  totalNetIncome: 0,
  furusatoNozei: makeFurusatoNozeiDetails(),
  additionalDeductions: { national: 0, residence: 0, items: [] },
  dependentDeductions: EMPTY_DEPENDENT_DEDUCTIONS,
  dcPlanContributions: 0,
  salaryIncome: 0,
  bonusIncome: 0,
  healthInsuranceProvider: DEFAULT_PROVIDER,
  region: 'Tokyo',
  ageRange: 'age20to39',
  ...overrides,
});
