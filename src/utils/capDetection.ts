// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getRegionalRatesForMonth } from '../data/employeesHealthInsurance/providerRates';
import { findSMRBracket } from '../data/employeesHealthInsurance/smrBrackets';
import type { FurusatoNozeiDetails } from '../types/furusatoNozei';
import {
  NATIONAL_HEALTH_INSURANCE_ID,
  CUSTOM_PROVIDER_ID,
  DEPENDENT_COVERAGE_ID,
  LATTER_STAGE_ELDERLY_ID,
  isEmployeeHealthProvider,
} from '../types/healthInsurance';
import type { TakeHomeResults } from '../types/tax';
import { isSubjectToEmployeesPension, isSubjectToNationalPension } from '../types/taxpayerAge';
import { isFurusatoFixedCapBinding } from './furusatoNozei';
import type { EmployeesHealthInsuranceBonusBreakdownItem } from './healthInsuranceCalculator';
import { findPensionBracketForMonth } from './pensionCalculator';

export interface CapStatus {
  healthInsuranceCapped: boolean;
  pensionCapped: boolean;
  pensionFixed?: boolean;
  healthInsuranceBonusCapped?: boolean;
  healthInsuranceCapDetails?:
    | {
        medicalCapped?: boolean;
        supportCapped?: boolean;
        ltcCapped?: boolean;
        childSupportCapped?: boolean;
      }
    | undefined;
  furusatoNozeiCapped?: boolean;
  furusatoNozeiFixedCap?: number | undefined;
}

/**
 * Determines if health insurance, pension, and Furusato Nozei limits are capped for the given results.
 * All necessary context is now included in the results object.
 */
export function detectCaps(
  results: TakeHomeResults & { furusatoNozei?: FurusatoNozeiDetails | undefined },
  year: number,
  healthInsuranceBonusBreakdown?: EmployeesHealthInsuranceBonusBreakdownItem[],
): CapStatus {
  // The remuneration the premiums were graded on: salary and commuting allowance over the year,
  // divided once, as the calculation divides them. Business income and bonuses are not part of it.
  const monthlyRemuneration = (results.salaryIncome + (results.commutingAllowance ?? 0)) / 12;

  const isNationalPension = results.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID;
  // Check pension cap; a 70+ employee pays no premium at all, so nothing can be capped.
  const pensionCapped = isSubjectToEmployeesPension(results.ageRange)
    ? checkPensionCap(isNationalPension, monthlyRemuneration, year)
    : false;
  // Check health insurance cap
  const healthInsuranceCapInfo = checkHealthInsuranceCap(results, monthlyRemuneration, year);

  // Check health insurance bonus cap
  let healthInsuranceBonusCapped = false;
  if (healthInsuranceBonusBreakdown && healthInsuranceBonusBreakdown.length > 0) {
    // If any bonus payment was capped (standard amount < rounded amount), then the cumulative cap was hit.
    healthInsuranceBonusCapped = healthInsuranceBonusBreakdown.some(item => {
      const roundedAmount = Math.floor(item.bonusAmount / 1000) * 1000;
      return item.standardBonusAmount < roundedAmount;
    });
  }

  const furusatoBreakdown = results.furusatoNozei?.calculationBreakdown;
  const furusatoNozeiCapped =
    furusatoBreakdown !== undefined && isFurusatoFixedCapBinding(furusatoBreakdown);

  return {
    healthInsuranceCapped: healthInsuranceCapInfo.capped,
    pensionCapped,
    // "Fixed amount" only applies while National Pension contributions are actually due.
    pensionFixed: isNationalPension && isSubjectToNationalPension(results.ageRange),
    healthInsuranceBonusCapped,
    healthInsuranceCapDetails: healthInsuranceCapInfo.details,
    furusatoNozeiCapped,
    ...(furusatoNozeiCapped && {
      furusatoNozeiFixedCap: furusatoBreakdown.specialDeductionFixedCap,
    }),
  };
}

/**
 * Whether the pension premium is charged on the top grade in every month of the calendar year:
 * the same per-month lookup the premium calculation graded the remuneration with.
 */
function checkPensionCap(
  isNationalPension: boolean,
  monthlyRemuneration: number,
  year: number,
): boolean {
  if (isNationalPension) {
    // National pension is a fixed amount, so never "capped" based on income
    return false;
  }

  for (let month = 0; month < 12; month++) {
    if (
      findPensionBracketForMonth(monthlyRemuneration, year, month).maxIncomeExclusive !== Infinity
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Checks if health insurance contributions are at the maximum
 * @param results - The results of the tax calculations
 * @param monthlyRemuneration - The monthly remuneration, as needed for EHI/EPI calculations
 * @returns An object containing the cap status and details
 */
function checkHealthInsuranceCap(
  results: TakeHomeResults,
  monthlyRemuneration: number,
  year: number,
): {
  capped: boolean;
  details?: {
    medicalCapped?: boolean;
    supportCapped?: boolean;
    ltcCapped?: boolean;
    childSupportCapped?: boolean;
  };
} {
  const provider = results.healthInsuranceProvider;

  if (isEmployeeHealthProvider(provider) || provider === CUSTOM_PROVIDER_ID) {
    // The SMR brackets are the same for every provider and year, so only the premium needs
    // rates, and a provider without rates for the region has no premium to cap.
    const hasRates =
      provider === CUSTOM_PROVIDER_ID
        ? results.customEHIRates !== undefined
        : getRegionalRatesForMonth(provider, results.region, year, 3) !== undefined;
    if (!hasRates) {
      return { capped: false };
    }

    // The top grade has no upper bound; the lookup is the one the premium calculation used.
    return { capped: findSMRBracket(monthlyRemuneration).maxIncomeExclusive === Infinity };
  }

  switch (provider) {
    case LATTER_STAGE_ELDERLY_ID:
      // 後期高齢者医療: the calendar-year medical portion blends two fiscal years, so it stops
      // rising with income only once both fiscal years' 賦課限度額 are reached. With only the
      // current fiscal year capped, the previous fiscal year's third still grows with income,
      // so no badge is shown. calculateLatterStageElderlyPremium decides this, where both
      // fiscal years' caps are already at hand.
      return { capped: results.latterStageBreakdown?.medicalCapped === true };
    case NATIONAL_HEALTH_INSURANCE_ID: {
      if (results.nhiHousehold?.paymentAttribution === 'none') {
        return { capped: false };
      }
      // Whether a portion has stopped rising with income is decided where the premium is
      // calculated, which holds both fiscal years' 賦課限度額 (see
      // calculateNationalHealthInsurancePremiumWithBreakdown), as it is for 後期高齢者医療.
      const medicalCapped = results.nhiBreakdown?.medicalCapped === true;
      const supportCapped = results.nhiBreakdown?.elderlySupportCapped === true;
      const ltcCapped = results.nhiBreakdown?.longTermCareCapped === true;
      const childSupportCapped = results.nhiBreakdown?.childSupportCapped === true;

      return {
        capped: medicalCapped || supportCapped || ltcCapped || childSupportCapped,
        details: {
          medicalCapped,
          supportCapped,
          ltcCapped,
          childSupportCapped,
        },
      };
    }
    case DEPENDENT_COVERAGE_ID:
      // Dependent coverage charges no premium, so nothing can be capped.
      return { capped: false };
    default: {
      const unhandledProvider: never = provider;
      throw new Error(`Unhandled health insurance provider: ${JSON.stringify(unhandledProvider)}`);
    }
  }
}
