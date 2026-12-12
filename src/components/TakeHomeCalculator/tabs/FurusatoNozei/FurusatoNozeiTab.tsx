// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import VolunteerActivismIcon from '@mui/icons-material/VolunteerActivism';
import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import { alpha, useTheme } from '@mui/material/styles';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useState } from 'react';

import { ONE_STOP_MAX_MUNICIPALITIES } from '../../../../data/furusatoNozei';
import type { FurusatoNozeiDetails, FurusatoNozeiPlan } from '../../../../types/furusatoNozei';
import type { TakeHomeResultsWithFurusato } from '../../../../types/tax';
import type { CapStatus } from '../../../../utils/capDetection';
import { formatJPY } from '../../../../utils/formatters';
import {
  getFurusatoOneStopOutOfPocketCost,
  getFurusatoOutOfPocketCost,
  isFurusatoFixedCapBinding,
  isHighOutOfPocketCost,
  OUT_OF_POCKET_ROUNDING_MARGIN,
} from '../../../../utils/furusatoNozei';
import { CapIndicator } from '../../../ui/CapIndicator';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import { DetailedTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import { CELL_PADDING_SX, ComparisonDetailRow, ComparisonRow } from './FurusatoComparisonRows';
import {
  FurusatoGiftValueTooltip,
  FurusatoIncomeTaxTooltip,
  FurusatoOneStopCostTooltip,
  FurusatoResidenceTaxSummaryTooltip,
  FurusatoTaxReturnCostTooltip,
} from './FurusatoCostTooltips';
import { FurusatoOneStopTooltip } from './FurusatoOneStopTooltip';
import { FurusatoPlanningControls } from './FurusatoPlanningControls';
import { FurusatoResidenceTaxCalculationTooltip } from './FurusatoResidenceTaxCalculationTooltip';
import { FurusatoTemporaryIncomeTooltip } from './FurusatoTemporaryIncomeTooltip';

interface FurusatoNozeiTabProps {
  results: TakeHomeResultsWithFurusato;
  /** Active Furusato Nozei calculation (for custom plan or default at-limit). Defaults to `results.furusatoNozei`. */
  furusatoNozei?: FurusatoNozeiDetails | undefined;
  /** Current user-entered Furusato Nozei overrides (absent fields use automatic defaults). */
  furusatoPlan?: FurusatoNozeiPlan | undefined;
  /** Callback to update the user-entered Furusato Nozei donation/gift plan. */
  onFurusatoPlanChange?: ((plan: FurusatoNozeiPlan) => void) | undefined;
}

type FilingMethod = 'oneStop' | 'taxReturn';

const RESIDENCE_TAX_DETAILS_ID = 'furusato-residence-tax-details';
const TEMPORARY_INCOME_DETAILS_ID = 'furusato-temporary-income-details';

/** Formats a tax reduction as a negative amount, keeping zero as ¥0 rather than -¥0. */
const formatReduction = (amount: number): string => formatJPY(amount > 0 ? -amount : 0);

const netBenefitLabelColor = (warning: boolean) => (warning ? 'warning.dark' : 'success.dark');

const FurusatoNozeiTab: React.FC<FurusatoNozeiTabProps> = ({
  results,
  furusatoNozei,
  furusatoPlan,
  onFurusatoPlanChange,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const activeFurusato = furusatoNozei ?? results.furusatoNozei;
  const tempIncome = activeFurusato.giftTemporaryIncome;
  const [showResidenceTaxDetails, setShowResidenceTaxDetails] = useState(false);
  const [showTemporaryIncomeDetails, setShowTemporaryIncomeDetails] = useState(false);
  const [showGiftBenefitEditor, setShowGiftBenefitEditor] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<FilingMethod | null>(null);

  // If no Furusato Nozei data, show a message
  if (activeFurusato.limit <= 0) {
    return (
      <Box sx={{ textAlign: 'center', py: 4 }}>
        <VolunteerActivismIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 2 }} />
        <Typography variant="h6" sx={{ color: 'text.disabled', mb: 1 }}>
          No Furusato Nozei Data Available
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Furusato Nozei calculations are not available for this income level or configuration.
        </Typography>
      </Box>
    );
  }

  const isCustomDonation = furusatoPlan?.donationAmount !== undefined;
  const donationAmount = activeFurusato.donationAmount;
  const limit = activeFurusato.limit;
  const isFixedCapBinding = isFurusatoFixedCapBinding(activeFurusato.calculationBreakdown);
  const furusatoCapStatus: CapStatus = {
    healthInsuranceCapped: false,
    pensionCapped: false,
    furusatoNozeiCapped: isFixedCapBinding,
    furusatoNozeiFixedCap: activeFurusato.calculationBreakdown.specialDeductionFixedCap,
  };

  const effect = activeFurusato.temporaryIncomeEffect;
  const tempIncomeNationalTax = effect?.nationalIncomeTax ?? 0;
  const tempIncomeResidenceTax = effect?.residenceTax ?? 0;
  const tempIncomeSocialInsurance = effect?.socialInsurance ?? 0;
  const tempIncomeTotalCost = effect?.total ?? 0;
  const taxReturnOutOfPocketCost = getFurusatoOutOfPocketCost(activeFurusato);
  const hasTemporaryIncomeCost = tempIncomeTotalCost !== 0;
  const hasPositiveTemporaryIncomeCost = tempIncomeTotalCost > 0;
  const isEstimatedTempCost = hasTemporaryIncomeCost && tempIncome.isEstimated;
  const hasEffectBreakdown =
    tempIncomeNationalTax !== 0 || tempIncomeResidenceTax !== 0 || tempIncomeSocialInsurance !== 0;
  const hasHighTaxReturnCost = isHighOutOfPocketCost(taxReturnOutOfPocketCost);
  const taxReturnNetBenefit = tempIncome.giftsValue - taxReturnOutOfPocketCost;

  const oneStop = activeFurusato.oneStop;
  const isOneStopEligible = oneStop?.eligible === true;
  const maybeOneStopOutOfPocketCost = getFurusatoOneStopOutOfPocketCost(activeFurusato);
  const oneStopOutOfPocketCost = maybeOneStopOutOfPocketCost ?? 0;
  const hasHighOneStopCost =
    maybeOneStopOutOfPocketCost !== undefined && isHighOutOfPocketCost(maybeOneStopOutOfPocketCost);
  const oneStopNetBenefit = tempIncome.giftsValue - oneStopOutOfPocketCost;
  const oneStopSavesCost =
    isOneStopEligible &&
    oneStopOutOfPocketCost + OUT_OF_POCKET_ROUNDING_MARGIN < taxReturnOutOfPocketCost;
  const taxReturnSavesCost =
    isOneStopEligible &&
    taxReturnOutOfPocketCost + OUT_OF_POCKET_ROUNDING_MARGIN < oneStopOutOfPocketCost;
  const defaultMobileMethod: FilingMethod =
    oneStopOutOfPocketCost <= taxReturnOutOfPocketCost ? 'oneStop' : 'taxReturn';
  const mobileMethod: FilingMethod = isOneStopEligible
    ? (selectedMethod ?? defaultMobileMethod)
    : 'taxReturn';

  const municipalTaxCredit = activeFurusato.municipalTaxCredit;
  const prefecturalTaxCredit = activeFurusato.prefecturalTaxCredit;
  const cityAdjustmentCredit = results.residenceTax.city.cityAdjustmentCredit;
  const prefecturalAdjustmentCredit = results.residenceTax.prefecture.prefecturalAdjustmentCredit;

  const approxPrefix = tempIncome.isEstimated ? '≈ ' : '';
  const formattedTempIncomeCost = `${approxPrefix}${formatJPY(tempIncomeTotalCost)}`;
  const formattedOutOfPocketTotal = `${isEstimatedTempCost ? '≈ ' : ''}${formatJPY(taxReturnOutOfPocketCost)}`;
  const formattedOutOfPocketDeduction = `${isEstimatedTempCost ? '≈ ' : ''}${formatJPY(-taxReturnOutOfPocketCost)}`;

  const oneStopTint = oneStopSavesCost ? alpha(theme.palette.primary.main, 0.04) : undefined;
  const taxReturnTint = taxReturnSavesCost ? alpha(theme.palette.primary.main, 0.04) : undefined;
  const oneStopColumnBg = isOneStopEligible ? oneStopTint : theme.palette.action.hover;
  const desktopNetBenefitWarning = isOneStopEligible
    ? oneStopNetBenefit < 0 && taxReturnNetBenefit < 0
    : taxReturnNetBenefit < 0;
  const mobileNetBenefitWarning = isOneStopEligible
    ? (mobileMethod === 'oneStop' ? oneStopNetBenefit : taxReturnNetBenefit) < 0
    : taxReturnNetBenefit < 0;
  const netBenefitBg = (warning: boolean) =>
    alpha(warning ? theme.palette.warning.main : theme.palette.success.main, 0.07);
  const netBenefitLabel = tempIncome.isEstimated ? 'Net Estimated Benefit' : 'Net Benefit';

  return (
    <Box sx={{ containerType: 'inline-size' }}>
      <Typography
        variant="h6"
        sx={{
          mb: 1,
          color: 'secondary.main',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          fontSize: isMobile ? '1.1rem' : '1.25rem',
        }}
      >
        <VolunteerActivismIcon
          sx={{ mr: 1, fontSize: isMobile ? 20 : 24, color: 'secondary.main' }}
        />
        Furusato Nozei Details
      </Typography>

      {/* Limit */}
      <Box sx={{ mb: 1 }}>
        <ResultRow
          label="Furusato Nozei Limit"
          labelSuffix={
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
              <DetailedTooltip title="Donation Limit Explanation" icon={SIMPLE_TOOLTIP_ICON}>
                <Box>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    This limit is the maximum donation for which the out-of-pocket cost is only
                    2,000 yen, based on the input income and other options.
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    Actual limits may vary depending on the applicable deductions and municipality.
                  </Typography>
                  {results.investmentIncome?.reported?.separate && (
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Investment income reported under separate taxation (申告分離課税) raises the
                      limit through the residence tax it adds; with no other taxable income the
                      limit is set from its own 15% rate.
                    </Typography>
                  )}
                  {isFixedCapBinding &&
                    activeFurusato.calculationBreakdown.specialDeductionFixedCap !== undefined && (
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        For donations from 2027 onward, the residence tax Special Deduction
                        (特例控除) is subject to a statutory fixed cap of{' '}
                        {formatJPY(activeFurusato.calculationBreakdown.specialDeductionFixedCap)},
                        which limits the optimal donation once 20% of income-based residence tax
                        (所得割) exceeds that amount.
                      </Typography>
                    )}
                  <Typography variant="body2">
                    If deductions or tax credits not supported by this calculator are claimed, this
                    limit will not be accurate (it will likely be too high).
                  </Typography>
                  <Box sx={{ mt: 1 }}>
                    Use{' '}
                    <a
                      href="https://kaikei7.com/furusato_nouzei_keisan/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--mui-palette-primary-main)' }}
                    >
                      kaikei7
                    </a>{' '}
                    for calculations that support virtually all deductions and credits.
                  </Box>
                </Box>
              </DetailedTooltip>
              {isFixedCapBinding && (
                <CapIndicator
                  capStatus={furusatoCapStatus}
                  contributionType="furusato nozei"
                  iconOnly={isMobile}
                />
              )}
            </Box>
          }
          value={formatJPY(limit)}
          type="header"
        />
      </Box>

      {/* Donation & Return Gift Planning Controls */}
      <FurusatoPlanningControls
        activeFurusato={activeFurusato}
        furusatoPlan={furusatoPlan}
        onFurusatoPlanChange={onFurusatoPlanChange}
        hasPositiveTemporaryIncomeCost={hasPositiveTemporaryIncomeCost}
        showGiftBenefitEditor={showGiftBenefitEditor}
        onShowGiftBenefitEditorChange={setShowGiftBenefitEditor}
      />

      {/* Responsive One-Stop vs. Tax Return Comparison */}
      <Box sx={{ mb: 1.5, display: 'none', '@container (max-width: 459px)': { display: 'block' } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.5 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            Filing Method
          </Typography>
          <FurusatoOneStopTooltip oneStop={oneStop} />
        </Box>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={mobileMethod}
          onChange={(_event, next: FilingMethod | null) => {
            if (next && (isOneStopEligible || next === 'taxReturn')) {
              setSelectedMethod(next);
            }
          }}
          aria-label="Furusato Nozei filing method"
          sx={{
            '& .MuiToggleButton-root': {
              py: 0.75,
              px: 1,
              flexDirection: 'column',
              alignItems: 'center',
              lineHeight: 1.25,
            },
            '& .MuiToggleButton-root.Mui-selected': {
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              '&:hover': { bgcolor: 'primary.dark' },
            },
          }}
        >
          <ToggleButton value="oneStop" disabled={!isOneStopEligible}>
            <Box component="span" sx={{ fontWeight: 600, fontSize: '0.85rem' }}>
              One-Stop
            </Box>
            <Box
              component="span"
              sx={{
                fontSize: '0.72rem',
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.25,
                color: !isOneStopEligible
                  ? 'text.disabled'
                  : mobileMethod === 'oneStop'
                    ? 'inherit'
                    : hasHighOneStopCost
                      ? 'warning.main'
                      : 'text.secondary',
              }}
            >
              {isOneStopEligible ? (
                <>
                  {hasHighOneStopCost && (
                    <WarningIcon
                      aria-hidden
                      sx={{
                        fontSize: '0.85rem',
                        color: mobileMethod === 'oneStop' ? 'inherit' : 'warning.main',
                      }}
                    />
                  )}
                  Cost: {formatJPY(oneStopOutOfPocketCost)}
                </>
              ) : (
                'Unavailable'
              )}
            </Box>
          </ToggleButton>
          <ToggleButton value="taxReturn">
            <Box component="span" sx={{ fontWeight: 600, fontSize: '0.85rem' }}>
              Tax Return
            </Box>
            <Box
              component="span"
              sx={{
                fontSize: '0.72rem',
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.25,
                color:
                  mobileMethod === 'taxReturn'
                    ? 'inherit'
                    : hasHighTaxReturnCost
                      ? 'warning.main'
                      : 'text.secondary',
              }}
            >
              {hasHighTaxReturnCost && (
                <WarningIcon
                  aria-hidden
                  sx={{
                    fontSize: '0.85rem',
                    color: mobileMethod === 'taxReturn' ? 'inherit' : 'warning.main',
                  }}
                />
              )}
              Cost: {formattedOutOfPocketTotal}
            </Box>
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box sx={{ width: '100%', overflowX: 'auto' }}>
        <Typography variant="h6" sx={{ mb: 0.5, fontSize: '1.1rem', fontWeight: 600 }}>
          Cost Breakdown
        </Typography>
        <Box
          component="table"
          data-mobile-method={mobileMethod}
          sx={{
            borderCollapse: 'collapse',
            width: '100%',
            fontVariantNumeric: 'tabular-nums',
            '@container (max-width: 459px)': {
              '& thead': { display: 'none' },
              '& col[data-col]': { width: 'auto' },
              '& [data-col="oneStop"]': { bgcolor: 'transparent' },
              '& [data-col="taxReturn"]': { bgcolor: 'transparent' },
              ...(mobileMethod === 'oneStop'
                ? { '& [data-col="taxReturn"]': { display: 'none' } }
                : { '& [data-col="oneStop"]': { display: 'none' } }),
            },
          }}
        >
          <colgroup>
            <col />
            <Box component="col" data-col="oneStop" sx={{ width: '25%' }} />
            <Box component="col" data-col="taxReturn" sx={{ width: '25%' }} />
          </colgroup>
          <thead>
            <Box component="tr" sx={{ borderBottom: 1, borderColor: 'divider' }}>
              <th scope="col" aria-label="Item" />
              <Box
                component="th"
                scope="col"
                data-col="oneStop"
                sx={{
                  ...CELL_PADDING_SX,
                  verticalAlign: 'top',
                  textAlign: 'right',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  color: isOneStopEligible ? 'primary.main' : 'text.disabled',
                  bgcolor: oneStopColumnBg,
                  borderTopLeftRadius: 6,
                  borderTopRightRadius: 6,
                }}
              >
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
                  One-Stop
                  <FurusatoOneStopTooltip oneStop={oneStop} />
                </Box>
                <Typography
                  variant="caption"
                  sx={{
                    display: 'block',
                    color: isOneStopEligible ? 'text.secondary' : 'text.disabled',
                    fontWeight: 400,
                  }}
                >
                  {isOneStopEligible
                    ? `≤ ${ONE_STOP_MAX_MUNICIPALITIES} municipalities`
                    : 'Unavailable'}
                </Typography>
              </Box>
              <Box
                component="th"
                scope="col"
                data-col="taxReturn"
                sx={{
                  ...CELL_PADDING_SX,
                  verticalAlign: 'top',
                  textAlign: 'right',
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  ...(taxReturnSavesCost && {
                    color: 'primary.main',
                    bgcolor: taxReturnTint,
                    borderTopLeftRadius: 6,
                    borderTopRightRadius: 6,
                  }),
                }}
              >
                Tax Return
              </Box>
            </Box>
          </thead>
          <tbody>
            <ComparisonRow
              label="Donation Amount"
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={formatJPY(donationAmount)}
              taxReturnValue={formatJPY(donationAmount)}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
            <ComparisonRow
              label="Income Tax Reduction"
              labelSuffix={<FurusatoIncomeTaxTooltip activeFurusato={activeFurusato} />}
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={formatReduction(0)}
              oneStopSx={{ color: 'text.secondary' }}
              taxReturnValue={formatReduction(activeFurusato.incomeTaxReduction)}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
            <ComparisonRow
              label="Residence Tax Reduction"
              disclosure={{
                expanded: showResidenceTaxDetails,
                onToggle: () => setShowResidenceTaxDetails(open => !open),
                controlsId: RESIDENCE_TAX_DETAILS_ID,
              }}
              labelSuffix={
                <>
                  <FurusatoResidenceTaxSummaryTooltip
                    activeFurusato={activeFurusato}
                    cityAdjustmentCredit={cityAdjustmentCredit}
                    prefecturalAdjustmentCredit={prefecturalAdjustmentCredit}
                  />
                  <FurusatoResidenceTaxCalculationTooltip furusatoNozei={activeFurusato} />
                </>
              }
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={formatReduction(isOneStopEligible ? oneStop.residenceTaxReduction : 0)}
              taxReturnValue={formatReduction(activeFurusato.residenceTaxReduction)}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
          </tbody>
          {showResidenceTaxDetails && (
            <tbody id={RESIDENCE_TAX_DETAILS_ID}>
              <ComparisonDetailRow
                label="Municipal tax credit"
                oneStopDisabled={!isOneStopEligible}
                oneStopValue={formatReduction(isOneStopEligible ? oneStop.municipalTaxCredit : 0)}
                taxReturnValue={formatReduction(municipalTaxCredit)}
                oneStopTint={oneStopColumnBg}
                taxReturnTint={taxReturnTint}
              />
              <ComparisonDetailRow
                label="Prefectural tax credit"
                oneStopDisabled={!isOneStopEligible}
                oneStopValue={formatReduction(isOneStopEligible ? oneStop.prefecturalTaxCredit : 0)}
                taxReturnValue={formatReduction(prefecturalTaxCredit)}
                oneStopTint={oneStopColumnBg}
                taxReturnTint={taxReturnTint}
              />
            </tbody>
          )}
          <tbody>
            <ComparisonRow
              label={
                hasPositiveTemporaryIncomeCost ? (
                  <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>
                    Gift Temporary Income Effect
                  </Box>
                ) : (
                  'Gift Temporary Income Effect'
                )
              }
              {...(hasEffectBreakdown && {
                disclosure: {
                  expanded: showTemporaryIncomeDetails,
                  onToggle: () => setShowTemporaryIncomeDetails(open => !open),
                  controlsId: TEMPORARY_INCOME_DETAILS_ID,
                },
              })}
              labelSuffix={
                <FurusatoTemporaryIncomeTooltip
                  temporaryIncome={tempIncome}
                  hasCost={hasPositiveTemporaryIncomeCost}
                  isCustomDonation={isCustomDonation}
                  hasSocialInsuranceEffect={tempIncomeSocialInsurance !== 0}
                />
              }
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={formatJPY(0)}
              taxReturnValue={
                hasPositiveTemporaryIncomeCost ? (
                  <Box component="span" sx={{ color: 'warning.main', fontWeight: 700 }}>
                    {formattedTempIncomeCost}
                  </Box>
                ) : hasTemporaryIncomeCost ? (
                  formattedTempIncomeCost
                ) : (
                  formatJPY(0)
                )
              }
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
          </tbody>
          {hasEffectBreakdown && showTemporaryIncomeDetails && (
            <tbody id={TEMPORARY_INCOME_DETAILS_ID}>
              <ComparisonDetailRow
                label="Income tax & surtax"
                oneStopDisabled={!isOneStopEligible}
                oneStopValue={formatJPY(0)}
                taxReturnValue={formatJPY(tempIncomeNationalTax)}
                oneStopTint={oneStopColumnBg}
                taxReturnTint={taxReturnTint}
              />
              <ComparisonDetailRow
                label="Residence tax"
                oneStopDisabled={!isOneStopEligible}
                oneStopValue={formatJPY(0)}
                taxReturnValue={formatJPY(tempIncomeResidenceTax)}
                oneStopTint={oneStopColumnBg}
                taxReturnTint={taxReturnTint}
              />
              {tempIncomeSocialInsurance !== 0 && (
                <ComparisonDetailRow
                  label="Social insurance"
                  oneStopDisabled={!isOneStopEligible}
                  oneStopValue={formatJPY(0)}
                  taxReturnValue={formatJPY(tempIncomeSocialInsurance)}
                  oneStopTint={oneStopColumnBg}
                  taxReturnTint={taxReturnTint}
                />
              )}
            </tbody>
          )}
          <tbody>
            <ComparisonRow
              variant="subtotal"
              label="Out-of-Pocket Cost"
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={
                <Box
                  component="span"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                >
                  {hasHighOneStopCost && (
                    <FurusatoOneStopCostTooltip
                      donationAmount={donationAmount}
                      limit={limit}
                      taxReturnSavesCost={taxReturnSavesCost}
                      oneStopOutOfPocketCost={oneStopOutOfPocketCost}
                      taxReturnOutOfPocketCost={taxReturnOutOfPocketCost}
                      isFixedCapBinding={isFixedCapBinding}
                      specialDeductionCap={activeFurusato.calculationBreakdown.maxSpecialDeduction}
                    />
                  )}
                  {formatJPY(oneStopOutOfPocketCost)}
                </Box>
              }
              oneStopSx={{ color: hasHighOneStopCost ? 'warning.main' : 'primary.main' }}
              taxReturnValue={
                <Box
                  component="span"
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
                >
                  {hasHighTaxReturnCost && (
                    <FurusatoTaxReturnCostTooltip
                      activeFurusato={activeFurusato}
                      results={results}
                      taxReturnOutOfPocketCost={taxReturnOutOfPocketCost}
                      tempIncomeTotalCost={tempIncomeTotalCost}
                      tempIncomeSocialInsurance={tempIncomeSocialInsurance}
                      hasPositiveTemporaryIncomeCost={hasPositiveTemporaryIncomeCost}
                      formattedTempIncomeCost={formattedTempIncomeCost}
                      formattedOutOfPocketTotal={formattedOutOfPocketTotal}
                      hasHighOneStopCost={hasHighOneStopCost}
                    />
                  )}
                  {formattedOutOfPocketTotal}
                </Box>
              }
              taxReturnSx={{ color: hasHighTaxReturnCost ? 'warning.main' : 'primary.main' }}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
          </tbody>

          {/* Effective Return Analysis sharing exact column alignment */}
          <tbody aria-label="Effective Return Analysis">
            <tr>
              <Box
                component="th"
                colSpan={3}
                scope="colgroup"
                sx={{
                  textAlign: 'left',
                  pt: 2,
                  pb: 0.5,
                  px: 0,
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  color: 'text.primary',
                }}
              >
                Effective Return Analysis
              </Box>
            </tr>
            <ComparisonRow
              label="Value of Gifts Received"
              labelSuffix={<FurusatoGiftValueTooltip tempIncome={tempIncome} />}
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={`${approxPrefix}${formatJPY(tempIncome.giftsValue)}`}
              taxReturnValue={`${approxPrefix}${formatJPY(tempIncome.giftsValue)}`}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
            <ComparisonRow
              label="Out-of-Pocket Cost"
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={formatJPY(-oneStopOutOfPocketCost)}
              taxReturnValue={formattedOutOfPocketDeduction}
              oneStopTint={oneStopColumnBg}
              taxReturnTint={taxReturnTint}
            />
            <ComparisonRow
              variant="final"
              label={netBenefitLabel}
              oneStopDisabled={!isOneStopEligible}
              oneStopValue={`${approxPrefix}${formatJPY(oneStopNetBenefit)}`}
              oneStopSx={{ color: oneStopNetBenefit < 0 ? 'warning.main' : 'success.main' }}
              taxReturnValue={`${approxPrefix}${formatJPY(taxReturnNetBenefit)}`}
              taxReturnSx={{ color: taxReturnNetBenefit < 0 ? 'warning.main' : 'success.main' }}
              rowSx={{
                bgcolor: netBenefitBg(desktopNetBenefitWarning),
                '@container (max-width: 459px)': {
                  bgcolor: netBenefitBg(mobileNetBenefitWarning),
                },
              }}
              labelSx={{
                color: netBenefitLabelColor(desktopNetBenefitWarning),
                '@container (max-width: 459px)': {
                  color: netBenefitLabelColor(mobileNetBenefitWarning),
                },
              }}
            />
          </tbody>
        </Box>
      </Box>
    </Box>
  );
};

export default FurusatoNozeiTab;
