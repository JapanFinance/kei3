// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React from 'react';

import { getNHIParamsForMonth } from '../../../../data/nationalHealthInsurance/nhiParamsData';
import { getNHIPremiumReductionThresholdsForMonth } from '../../../../data/nationalHealthInsurance/nhiPremiumReduction';
import type { NHIPremiumReductionRatio } from '../../../../types/healthInsurance';
import type { TakeHomeResults, TakeHomeInputs } from '../../../../types/tax';
import { formatJPY, formatPercent } from '../../../../utils/formatters';
import {
  calculateNationalHealthInsurancePortion,
  getNHIPremiumReductionRatioForMonth,
  premiumCalculationBase,
  nationalHealthInsurancePortionDiffers,
  type NationalHealthInsurancePortion,
  type NationalHealthInsurancePortionKey,
} from '../../../../utils/healthInsuranceCalculator';
import SourceLinks from '../../../ui/SourceLinks';

const PORTION_LABELS: Record<NationalHealthInsurancePortionKey, string> = {
  medical: 'Medical Portion',
  elderlySupport: 'Elderly Support Portion',
  longTermCare: 'Long-Term Care Portion',
  childSupport: 'Child Support Portion',
};

/** Display names for the 均等割額・平等割額の軽減 tiers, keyed by reduction ratio. */
const REDUCTION_TIER_LABELS: Record<NHIPremiumReductionRatio, string> = {
  0.7: '7割軽減',
  0.5: '5割軽減',
  0.2: '2割軽減',
  0: '',
};

interface NHIPortionTooltipProps {
  portion: NationalHealthInsurancePortionKey;
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
}

const renderPerCapitaFormula = (calc: NationalHealthInsurancePortion) => {
  const reductionFactor =
    calc.reductionRatio > 0 ? (
      <>
        {' × '}
        {Math.round((1 - calc.reductionRatio) * 100)}%<sup>†</sup>
      </>
    ) : null;

  // Case 1: Child support exemption (children through age 18 exempt from child support levy)
  if (calc.childSupportExemptCount > 0) {
    const nonExemptCount = Math.max(0, calc.insuredCount - calc.childSupportExemptCount);
    return (
      <>
        {formatJPY(calc.perCapitaFull)}
        {reductionFactor}
        {` × ${nonExemptCount} adult${nonExemptCount !== 1 ? 's' : ''}`}
        {` (${calc.childSupportExemptCount} under 19 exempt)`}
        {' = '}
        {formatJPY(calc.perCapita)}
      </>
    );
  }

  // Case 2: Preschool children discount (50% reduction for preschool age under 6)
  if (calc.preschoolCount > 0) {
    const adultCount = Math.max(0, calc.insuredCount - calc.preschoolCount);
    return (
      <>
        {adultCount > 0 && (
          <>
            {formatJPY(calc.perCapitaFull)}
            {reductionFactor}
            {` × ${adultCount} adult${adultCount !== 1 ? 's' : ''}`}
            {' + '}
          </>
        )}
        {formatJPY(calc.perCapitaFull)}
        {reductionFactor}
        {` × 50% × ${calc.preschoolCount} preschooler${calc.preschoolCount > 1 ? 's' : ''}`}
        {' = '}
        {formatJPY(calc.perCapita)}
      </>
    );
  }

  // Case 3: Standard formula C * A = Y
  const count = calc.insuredCount;
  return (
    <>
      {formatJPY(calc.perCapitaFull)}
      {reductionFactor}
      {count > 1 ? ` × ${count} members` : count === 1 ? ' × 1 member' : ''}
      {' = '}
      {formatJPY(calc.perCapita)}
    </>
  );
};

const PortionBreakdown: React.FC<{
  label: string;
  calculationBase: number;
  calc: NationalHealthInsurancePortion;
  /** The figure the breakdown arrives at, shown after the equals sign. */
  premium: number;
  isNotPaidByTaxpayer?: boolean;
}> = ({ label, calculationBase, calc, premium, isNotPaidByTaxpayer }) => (
  <Box sx={{ mb: 0.5 }}>
    {label && (
      <Typography
        variant="body2"
        sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'text.secondary', mb: 0.3 }}
      >
        {label}
      </Typography>
    )}
    <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.3 }}>
      Income-based (所得割): <strong>{formatPercent(calc.rate)}</strong>
      {' × '}
      {formatJPY(calculationBase)}
      {' = '}
      {formatJPY(calc.incomeBased)}
    </Typography>
    <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.3 }}>
      Per-capita (均等割): {renderPerCapitaFormula(calc)}
    </Typography>
    {calc.householdFlatFull > 0 && (
      <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.3 }}>
        Household flat rate (平等割):{' '}
        {calc.reductionRatio > 0 ? (
          <>
            {formatJPY(calc.householdFlatFull)} × {Math.round((1 - calc.reductionRatio) * 100)}%
            <sup>†</sup> = {formatJPY(calc.householdFlat)}
          </>
        ) : (
          formatJPY(calc.householdFlat)
        )}
      </Typography>
    )}
    <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.3 }}>
      Subtotal: {formatJPY(calc.uncapped)} (cap: {formatJPY(calc.cap)})
    </Typography>
    <Typography
      variant="body2"
      sx={{
        fontSize: '0.85rem',
        fontWeight: 600,
        color: calc.isCapped ? 'warning.main' : 'success.main',
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        flexWrap: 'wrap',
      }}
    >
      = <strong>{formatJPY(premium)}</strong>
      {isNotPaidByTaxpayer && (
        <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 0.5 }}>
          (Not paid by taxpayer)
        </Typography>
      )}
      {calc.isCapped && (
        <Box
          component="span"
          sx={{
            px: 0.5,
            py: 0.2,
            borderRadius: 0.5,
            bgcolor: 'warning.light',
            fontSize: '0.75rem',
            fontWeight: 600,
            color: 'warning.contrastText',
          }}
        >
          🔒 CAPPED
        </Box>
      )}
    </Typography>
  </Box>
);

/**
 * Explains one National Health Insurance portion: each fiscal year's premium from the same
 * function the premium calculation used, and the calculation's own figure for the calendar year
 * as the total, so the tooltip cannot arrive at a total the row beside it does not show.
 */
export const NHIPortionTooltip: React.FC<NHIPortionTooltipProps> = ({
  portion,
  results,
  inputs,
}) => {
  const region = results.nhiHousehold?.effectiveRegion ?? inputs.region;
  const year = inputs.incomeYear;
  const prevFYData = getNHIParamsForMonth(region, year, 0); // Jan → previous FY
  const currFYData = getNHIParamsForMonth(region, year, 3); // Apr → current FY

  // Low-income reduction tier per fiscal year — reproduces the calculator's judgement.
  const reductionIncome = results.nhiHousehold
    ? results.nhiHousehold.reductionTestIncome
    : results.totalNetIncome;

  const prevReductionRatio =
    results.nhiHousehold?.reductionRatios.prevFY ??
    results.nhiBreakdown?.reductionRatios.prevFY ??
    getNHIPremiumReductionRatioForMonth(reductionIncome, year, 0);

  const currReductionRatio =
    results.nhiHousehold?.reductionRatios.currFY ??
    results.nhiBreakdown?.reductionRatios.currFY ??
    getNHIPremiumReductionRatioForMonth(reductionIncome, year, 3);

  const isTaxpayerOnlyNHIMember =
    results.nhiHousehold?.taxpayerMember.isNHIInsured && results.nhiHousehold.insuredCount === 1;

  const showHouseholdInfo =
    results.nhiHousehold !== undefined &&
    results.nhiHousehold.insuredCount > 0 &&
    !isTaxpayerOnlyNHIMember;

  if (!currFYData) {
    return (
      <Box>
        <Typography variant="body2">Rate data not available for {region}.</Typography>
      </Box>
    );
  }

  const isLtc = portion === 'longTermCare';
  const base = results.nhiHousehold
    ? isLtc
      ? results.nhiHousehold.ltcCalculationBase
      : results.nhiHousehold.calculationBase
    : premiumCalculationBase(results.totalNetIncome);

  const householdOptions = results.nhiHousehold
    ? {
        insuredCount: isLtc
          ? results.nhiHousehold.ltcInsuredCount
          : results.nhiHousehold.insuredCount,
        preschoolCount: isLtc ? 0 : results.nhiHousehold.preschoolCount,
        childSupportExemptCount:
          portion === 'childSupport' ? results.nhiHousehold.childSupportExemptCount : 0,
      }
    : undefined;

  const currCalc = calculateNationalHealthInsurancePortion(
    base,
    currFYData,
    portion,
    currReductionRatio,
    householdOptions,
  );
  if (!currCalc) {
    return (
      <Box>
        <Typography variant="body2">{PORTION_LABELS[portion]} data not available.</Typography>
      </Box>
    );
  }

  const isNotPaidByTaxpayer = results.nhiHousehold?.paymentAttribution === 'none';
  const statutoryHouseholdPortion =
    results.nhiHousehold?.householdPortions[portion] ??
    {
      medical: results.nhiBreakdown?.medicalPortion,
      elderlySupport: results.nhiBreakdown?.elderlySupportPortion,
      longTermCare: results.nhiBreakdown?.longTermCarePortion,
      childSupport: results.nhiBreakdown?.childSupportPortion,
    }[portion] ??
    0;

  // Show both fiscal years only when this portion's premium can differ between them. The
  // calculation blends every portion whenever any parameter differs, but a portion whose own
  // parameters are unchanged blends to its single-year premium.
  const blended =
    prevFYData !== undefined &&
    (nationalHealthInsurancePortionDiffers(prevFYData, currFYData, portion) ||
      prevReductionRatio !== currReductionRatio);

  const source = currFYData.source && (
    <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mt: 1 }}>
      Calculation parameters from{' '}
      <a
        href={currFYData.source}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: 'inherit' }}
      >
        {currFYData.regionName} NHI Rates
      </a>
    </Typography>
  );

  const hasReduction = currReductionRatio > 0 || (blended && prevReductionRatio > 0);

  const reductionTierDescription = (() => {
    if (blended && prevReductionRatio !== currReductionRatio) {
      const prevText = `${Math.round(prevReductionRatio * 100)}% (${REDUCTION_TIER_LABELS[prevReductionRatio]})`;
      const currText = `${Math.round(currReductionRatio * 100)}% (${REDUCTION_TIER_LABELS[currReductionRatio]})`;
      return `Jan–Mar ${prevText}, Jun–Dec ${currText}`;
    }
    const ratio = currReductionRatio > 0 ? currReductionRatio : prevReductionRatio;
    return `${Math.round(ratio * 100)}% (${REDUCTION_TIER_LABELS[ratio]})`;
  })();

  const reductionFootnote = hasReduction && (
    <Box sx={{ mt: 1, pt: 1, borderTop: '1px dashed', borderColor: 'divider' }}>
      <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 0.5 }}>
        <sup>†</sup> Reflects the statutory {reductionTierDescription} low-income reduction
        (均等割額の軽減) on per-capita and household flat-rate amounts, applied based on household
        total net income (総所得金額等).
      </Typography>
      <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 0.5 }}>
        {(() => {
          const thresholds = getNHIPremiumReductionThresholdsForMonth(year, 3);
          const insuredCount = results.nhiHousehold?.insuredCount ?? 1;
          const salaryEarnersCount = results.nhiHousehold?.salaryEarnersCounts.currFY ?? 1;
          const earnerAllowance =
            thresholds.perAdditionalSalaryEarner * Math.max(0, salaryEarnersCount - 1);
          const isHousehold = showHouseholdInfo || insuredCount > 1 || salaryEarnersCount > 1;
          const labelPrefix = isHousehold
            ? `Household (${insuredCount} insured, ${salaryEarnersCount} earner(s))`
            : 'Single-person';
          return (
            `${labelPrefix} thresholds for FY${year}: ` +
            `70% ≤ ${formatJPY(thresholds.baseAmount + earnerAllowance)}; ` +
            `50% ≤ ${formatJPY(thresholds.baseAmount + thresholds.fiftyPercentPerInsured * insuredCount + earnerAllowance)}; ` +
            `20% ≤ ${formatJPY(thresholds.baseAmount + thresholds.twentyPercentPerInsured * insuredCount + earnerAllowance)}.`
          );
        })()}
      </Typography>
      <SourceLinks
        sources={[
          {
            href: 'https://www.city.setagaya.lg.jp/02060/300.html',
            label: '国民健康保険料の軽減・減免 - 世田谷区',
          },
        ]}
      />
    </Box>
  );

  const household = results.nhiHousehold;
  const householdInfo = showHouseholdInfo && household && (
    <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 0.5 }}>
      Household: {household.insuredCount} insured member(s)
      {portion !== 'childSupport' &&
        portion !== 'longTermCare' &&
        household.preschoolCount > 0 &&
        ` (${household.preschoolCount} preschooler${household.preschoolCount > 1 ? 's' : ''} with 50% discount)`}
      {portion === 'childSupport' &&
        household.childSupportExemptCount > 0 &&
        ` (${household.childSupportExemptCount} under 19 exempt)`}
      {portion === 'longTermCare' && ` (${household.ltcInsuredCount} aged 40–64)`}
    </Typography>
  );

  if (blended) {
    const prevCalc = calculateNationalHealthInsurancePortion(
      base,
      prevFYData,
      portion,
      prevReductionRatio,
      householdOptions,
    );
    const prevFYLabel = `FY${year - 1}`;
    const currFYLabel = `FY${year}`;

    return (
      <Box sx={{ minWidth: { xs: 0, sm: 320 }, maxWidth: { xs: '100vw', sm: 440 } }}>
        <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 1 }}>
          NHI Calculation Base: {formatJPY(base)}
        </Typography>
        {householdInfo}

        <Box sx={{ mb: 1, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
          {prevCalc ? (
            <PortionBreakdown
              label={`${prevFYLabel} (Jan-Mar, 3⁄10 of annual):`}
              calculationBase={base}
              calc={prevCalc}
              premium={prevCalc.premium}
            />
          ) : (
            <Box>
              <Typography
                variant="body2"
                sx={{ fontSize: '0.8rem', fontWeight: 600, color: 'text.secondary', mb: 0.3 }}
              >
                {prevFYLabel} (Jan-Mar, 3⁄10 of annual):
              </Typography>
              <Typography
                variant="body2"
                sx={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'text.secondary' }}
              >
                Not applicable — this portion was introduced in {currFYLabel}
              </Typography>
            </Box>
          )}
        </Box>

        <Box sx={{ mb: 1, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
          <PortionBreakdown
            label={`${currFYLabel} (Jun-Dec, 7⁄10 of annual):`}
            calculationBase={base}
            calc={currCalc}
            premium={currCalc.premium}
          />
        </Box>

        <Box
          sx={{ p: 1, bgcolor: theme => alpha(theme.palette.primary.main, 0.12), borderRadius: 1 }}
        >
          <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
            Total: {formatJPY(prevCalc?.premium ?? 0)} × 3⁄10
            {' + '}
            {formatJPY(currCalc.premium)} × 7⁄10
            {' = '}
            <strong>{formatJPY(statutoryHouseholdPortion)}</strong>
            {isNotPaidByTaxpayer && (
              <Typography
                component="span"
                variant="caption"
                sx={{ color: 'text.secondary', display: 'block' }}
              >
                (Not paid by taxpayer)
              </Typography>
            )}
          </Typography>
        </Box>

        {source}
        {reductionFootnote}
      </Box>
    );
  }

  return (
    <Box sx={{ minWidth: { xs: 0, sm: 280 }, maxWidth: { xs: '100vw', sm: 400 } }}>
      <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 1 }}>
        NHI Calculation Base: {formatJPY(base)}
      </Typography>
      {householdInfo}

      <PortionBreakdown
        label=""
        calculationBase={base}
        calc={currCalc}
        premium={statutoryHouseholdPortion}
        isNotPaidByTaxpayer={isNotPaidByTaxpayer}
      />

      {source}
      {reductionFootnote}
    </Box>
  );
};
