// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import React, { type Dispatch } from 'react';

import { HEALTH_INSURANCE_RATE_PERCENT_DECIMALS } from '../../../data/employeesHealthInsurance/providerRateData';
import {
  availableProvidersFor,
  regionOptionsFor,
  type FormAction,
} from '../../../state/takeHomeFormReducer';
import {
  CUSTOM_PROVIDER_ID,
  DEFAULT_PROVIDER_REGION,
  getDependentIncomeThreshold,
  isDependentCoverageEligible,
  NATIONAL_HEALTH_INSURANCE_ID,
  type LongTermCareCategory1Estimate,
} from '../../../types/healthInsurance';
import type { TakeHomeFormState } from '../../../types/tax';
import { isLongTermCareCategory1Insured } from '../../../types/taxpayerAge';
import { countDependentsWithinEligibilityIncome } from '../../../utils/dependentDeductions';
import { formatJPY } from '../../../utils/formatters';
import { dependentTestAnnualIncome } from '../../../utils/incomeStreams';
import {
  calculateNationalPensionFullExemptionThreshold,
  NATIONAL_PENSION_FULL_EXEMPTION_BASE,
  NATIONAL_PENSION_FULL_EXEMPTION_PER_PERSON,
} from '../../../utils/pensionCalculator';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { DetailedTooltip, SimpleTooltip } from '../../ui/Tooltips';
import LongTermCareCategory1PremiumTooltip from '../tabs/SocialInsurance/LongTermCareCategory1PremiumTooltip';
import { fieldLabelSx, sharedInputSx } from './inputFormStyles';

interface SocialInsuranceConfigSectionProps {
  inputs: TakeHomeFormState;
  dispatch: Dispatch<FormAction>;
  taxpayerNetIncome: number;
  longTermCareCategory1Estimate?: LongTermCareCategory1Estimate | undefined;
}

export const SocialInsuranceConfigSection: React.FC<SocialInsuranceConfigSectionProps> = ({
  inputs,
  dispatch,
  taxpayerNetIncome,
  longTermCareCategory1Estimate,
}) => {
  // The stored field names the manual side, so that its false default means "estimate".
  const useLongTermCareEstimate = !inputs.longTermCareCategory1ManualEntry;

  // Check if dependent coverage is eligible based on income and age
  const isDependentEligible = isDependentCoverageEligible(
    dependentTestAnnualIncome(inputs.incomeStreams),
    inputs.ageRange,
  );

  const updateCustomEHIRate = (
    field: 'healthInsuranceRate' | 'longTermCareRate',
    rateValue: number,
  ) => {
    const currentRates = inputs.customEHIRates || { healthInsuranceRate: 0, longTermCareRate: 0 };
    dispatch({
      type: 'setField',
      field: 'customEHIRates',
      value: { ...currentRates, [field]: rateValue },
    });
  };

  // Available health insurance providers for the current income type and eligibility. The
  // reducer keeps `healthInsuranceProvider` within this list (see availableProvidersFor and
  // its provider-validity cascade), so no correcting effect is needed here.
  const availableProviders = React.useMemo(() => availableProvidersFor(inputs), [inputs]);

  const isHealthInsuranceProviderDropdownDisabled = availableProviders.length <= 1;

  // Regions selectable for the currently selected provider. The reducer keeps `region` within
  // this list (see regionOptionsFor and the regionChanged cascade), so the dropdown and the
  // stored value share one definition of "valid region".
  const derivedProviderRegions = React.useMemo(
    () => regionOptionsFor(inputs.healthInsuranceProvider),
    [inputs.healthInsuranceProvider],
  );

  // True if the only derived region is the DEFAULT_PROVIDER_REGION
  const isEffectivelySingleDefaultRegion =
    derivedProviderRegions.length === 1 &&
    derivedProviderRegions[0]?.id === DEFAULT_PROVIDER_REGION;

  // Region dropdown is disabled if:
  // 1. No health insurance providers are available at all.
  // 2. The selected provider has no regions listed in its data.
  // 3. The selected provider has only one region (this includes the case where it's DEFAULT_PROVIDER_REGION).
  const isRegionDropdownEffectivelyDisabled =
    availableProviders.length === 0 ||
    derivedProviderRegions.length === 0 || // Covers case where provider has no regions in data
    derivedProviderRegions.length === 1; // Covers case where provider has only one region (e.g., only Tokyo, or only DEFAULT)

  // Menu items to display in the region dropdown.
  const regionMenuItemsToDisplay = React.useMemo(() => {
    if (isEffectivelySingleDefaultRegion) {
      return []; // Don't show "DEFAULT" as a selectable option if it's the only one
    }
    return derivedProviderRegions; // This is an array of region options
  }, [derivedProviderRegions, isEffectivelySingleDefaultRegion]);

  // The National Pension full exemption toggle is rendered only while the income test
  // passes; the engine re-checks eligibility, so a stale `true` above the threshold is a
  // no-op rather than an error state.
  const pensionExemptionThreshold = React.useMemo(
    () =>
      calculateNationalPensionFullExemptionThreshold(
        countDependentsWithinEligibilityIncome(inputs.dependents, inputs.incomeYear),
      ),
    [inputs.dependents, inputs.incomeYear],
  );
  const isPensionExemptionEligible = taxpayerNetIncome <= pensionExemptionThreshold;

  return (
    <Box sx={{ mt: { xs: 0.5, sm: 1 }, mb: { xs: 0.2, sm: 0.5 } }}>
      {/* Manual Social Insurance Entry Switch */}
      <Box sx={{ mb: 1 }}>
        <FormControlLabel
          control={
            <Switch
              checked={inputs.manualSocialInsuranceEntry}
              onChange={e =>
                dispatch({
                  type: 'setField',
                  field: 'manualSocialInsuranceEntry',
                  value: e.target.checked,
                })
              }
              name="manualSocialInsuranceEntry"
              color="primary"
              size="small"
            />
          }
          label={
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.95rem', fontWeight: 500 }}>
                Enter Social Insurance Manually
              </Typography>
              <SimpleTooltip>
                Manually enter the total social insurance amount paid in the year (e.g. Health
                Insurance + Pension + Employment Insurance). This option should be used only when
                the automatic calculation does not reflect the taxpayer's actual payments. Employees
                generally can find this amount on their annual withholding statement (源泉徴収票) as
                the item labelled 社会保険料等の金額. Any household National Health Insurance or
                family National Pension contributions paid by the taxpayer should be included in
                this total; household social insurance inputs are disabled while manual entry is
                enabled.
              </SimpleTooltip>
            </Box>
          }
        />
      </Box>

      {inputs.manualSocialInsuranceEntry ? (
        <Box sx={{ mt: 1 }}>
          <SpinnerNumberField
            id="manualSocialInsuranceAmount"
            name="manualSocialInsuranceAmount"
            value={inputs.manualSocialInsuranceAmount}
            onChange={value =>
              dispatch({ type: 'setField', field: 'manualSocialInsuranceAmount', value })
            }
            label="Total Social Insurance Amount"
            helperText="Include household National Health Insurance or family National Pension paid by the taxpayer."
            step={1000}
            shiftStep={10000}
            min={0}
            sx={{ ...sharedInputSx, width: '100%' }}
          />
        </Box>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 1, sm: 1.5 }, mt: 1 }}>
          <FormControl fullWidth>
            <Typography gutterBottom sx={{ ...fieldLabelSx, mb: 0.2 }}>
              <span id="healthInsuranceProvider-label">Health Insurance Provider</span>
              <SimpleTooltip>
                The health insurance provider affects premium calculations. Employment income
                workers are usually enrolled in employee health insurance, but some may be enrolled
                in National Health Insurance depending on factors such as employer size, work hours,
                and income thresholds.
              </SimpleTooltip>
            </Typography>
            <Select
              id="healthInsuranceProvider"
              name="healthInsuranceProvider"
              labelId="healthInsuranceProvider-label"
              value={inputs.healthInsuranceProvider}
              onChange={e => dispatch({ type: 'providerChanged', provider: e.target.value })}
              disabled={isHealthInsuranceProviderDropdownDisabled}
              fullWidth
              sx={sharedInputSx}
            >
              {availableProviders.map(provider => (
                <MenuItem
                  key={provider.id}
                  value={provider.id}
                  sx={provider.id === CUSTOM_PROVIDER_ID ? { fontStyle: 'italic' } : {}}
                >
                  {provider.displayName}
                </MenuItem>
              ))}
            </Select>
            {isHealthInsuranceProviderDropdownDisabled && (
              <FormHelperText>
                {availableProviders.length > 0
                  ? `Only ${availableProviders[0]!.displayName} available for this configuration.`
                  : 'No health insurance providers available.'}
              </FormHelperText>
            )}
            {!isHealthInsuranceProviderDropdownDisabled && isDependentEligible && (
              <FormHelperText>
                {`If covered as a dependent under employee health insurance, select "None". This is only available if prospective annual income, including any commuting allowance and investment income (dividends and interest before withholding, and a year's capital gains), is below ${formatJPY(getDependentIncomeThreshold(inputs.ageRange))}.`}
              </FormHelperText>
            )}
          </FormControl>

          {inputs.healthInsuranceProvider === CUSTOM_PROVIDER_ID ? (
            <Box sx={{ display: 'flex', gap: 2 }}>
              <FormControl fullWidth>
                <Typography gutterBottom sx={fieldLabelSx}>
                  Health Insurance
                  <SimpleTooltip>
                    Enter the employee's share of the health insurance premium rate (usually half of
                    the total rate). Look for 健康保険料率 or 一般保険料率 on the provider's
                    website. This should include the 調整保険料率 and the Childcare Support
                    Contribution (子ども・子育て支援金率).
                  </SimpleTooltip>
                </Typography>
                <SpinnerNumberField
                  id="customHealthInsuranceRate"
                  name="customHealthInsuranceRate"
                  value={inputs.customEHIRates?.healthInsuranceRate ?? 0}
                  onChange={value => updateCustomEHIRate('healthInsuranceRate', value)}
                  label="Rate (%)"
                  step={0.1}
                  shiftStep={1.0}
                  prefix=""
                  suffix="%"
                  max={100}
                  decimalScale={HEALTH_INSURANCE_RATE_PERCENT_DECIMALS}
                  sx={sharedInputSx}
                />
              </FormControl>
              <FormControl fullWidth>
                <Typography gutterBottom sx={fieldLabelSx}>
                  Long-term Care
                  <SimpleTooltip>
                    Enter the employee's share of the Long-term Care premium rate (usually half of
                    the total rate). This only applies to ages 40-64. Look for 介護保険料率 on the
                    provider's website.
                  </SimpleTooltip>
                </Typography>
                <SpinnerNumberField
                  id="customLongTermCareRate"
                  name="customLongTermCareRate"
                  value={inputs.customEHIRates?.longTermCareRate ?? 0}
                  onChange={value => updateCustomEHIRate('longTermCareRate', value)}
                  label="Rate (%)"
                  step={0.1}
                  shiftStep={1.0}
                  prefix=""
                  suffix="%"
                  max={100}
                  decimalScale={HEALTH_INSURANCE_RATE_PERCENT_DECIMALS}
                  sx={sharedInputSx}
                />
              </FormControl>
            </Box>
          ) : (
            <FormControl>
              <Autocomplete
                id="region"
                options={regionMenuItemsToDisplay}
                value={
                  // Empty-option fallback for when the dropdown is disabled and
                  // `regionMenuItemsToDisplay` is empty (single-default or region-less provider).
                  regionMenuItemsToDisplay.find(option => option.id === inputs.region) ||
                  regionMenuItemsToDisplay[0] || { id: '', displayName: '' }
                }
                onChange={(_, newValue) => {
                  dispatch({ type: 'regionChanged', region: newValue.id });
                }}
                getOptionLabel={option => option.displayName}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                disabled={isRegionDropdownEffectivelyDisabled}
                renderInput={params => (
                  <TextField
                    {...params}
                    label="Local Region (Municipality/Prefecture)"
                    helperText={
                      isRegionDropdownEffectivelyDisabled
                        ? 'This provider does not have different rates for different regions'
                        : 'Premium rates depend on the region'
                    }
                  />
                )}
                noOptionsText="No matching regions"
                clearOnBlur
                disableClearable
                selectOnFocus
                handleHomeEndKeys
                sx={sharedInputSx}
              />
            </FormControl>
          )}

          {inputs.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID &&
            isPensionExemptionEligible && (
              <Box>
                <FormControlLabel
                  control={
                    <Switch
                      checked={inputs.nationalPensionExemption}
                      onChange={e =>
                        dispatch({
                          type: 'setField',
                          field: 'nationalPensionExemption',
                          value: e.target.checked,
                        })
                      }
                      name="nationalPensionExemption"
                      color="primary"
                      size="small"
                    />
                  }
                  label={
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Typography sx={{ fontSize: '0.95rem', fontWeight: 500 }}>
                        National Pension Full Exemption
                      </Typography>
                      <SimpleTooltip>
                        {`The National Pension system offers income-based contribution exemptions ` +
                          `(国民年金保険料免除制度). Full exemption (全額免除) applies when the ` +
                          `previous year's income is at or below (number of dependents + 1) × ` +
                          `${formatJPY(NATIONAL_PENSION_FULL_EXEMPTION_PER_PERSON)} + ` +
                          `${formatJPY(NATIONAL_PENSION_FULL_EXEMPTION_BASE)}. An application to the ` +
                          `municipal office or pension office is required — the exemption is not ` +
                          `applied automatically. Fully exempted periods accrue one half of the ` +
                          `normal basic pension amount. This calculator assumes current income is the same ` +
                          `as the previous year.`}
                      </SimpleTooltip>
                    </Box>
                  }
                />
                <FormHelperText sx={{ mt: -0.5 }}>
                  {`Eligible due to net income ≤ ${formatJPY(pensionExemptionThreshold)}.`}
                </FormHelperText>
              </Box>
            )}

          {isLongTermCareCategory1Insured(inputs.ageRange) && (
            <FormControl fullWidth>
              <Typography gutterBottom sx={{ ...fieldLabelSx, mb: 0.2 }}>
                Age 65+ Long-term Care Insurance
                <DetailedTooltip
                  title="Age 65+ Long-term Care Insurance"
                  icon={SIMPLE_TOOLTIP_ICON}
                >
                  <LongTermCareCategory1PremiumTooltip estimate={longTermCareCategory1Estimate} />
                </DetailedTooltip>
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                <SpinnerNumberField
                  id="longTermCareCategory1Premium"
                  name="longTermCareCategory1Premium"
                  value={
                    useLongTermCareEstimate
                      ? (longTermCareCategory1Estimate?.total ?? 0)
                      : inputs.longTermCareCategory1Premium
                  }
                  onChange={value => {
                    // The number formatter reports the value it is given, so while the field
                    // is displaying the estimate it would store the estimate over whatever
                    // amount was entered before.
                    if (useLongTermCareEstimate) return;
                    dispatch({
                      type: 'setField',
                      field: 'longTermCareCategory1Premium',
                      value,
                    });
                  }}
                  label={useLongTermCareEstimate ? 'Annual Premium (estimate)' : 'Annual Premium'}
                  step={1000}
                  shiftStep={10000}
                  min={0}
                  disabled={useLongTermCareEstimate}
                  sx={{ ...sharedInputSx, flex: 1, minWidth: 0 }}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={useLongTermCareEstimate}
                      onChange={e =>
                        dispatch({
                          type: 'setField',
                          field: 'longTermCareCategory1ManualEntry',
                          value: !e.target.checked,
                        })
                      }
                      name="longTermCareCategory1ManualEntry"
                      color="primary"
                      size="small"
                    />
                  }
                  label={<Typography sx={{ fontSize: '0.9rem' }}>Estimate</Typography>}
                  sx={{ mr: 0, mt: 0.9, whiteSpace: 'nowrap' }}
                />
              </Box>
            </FormControl>
          )}
        </Box>
      )}
    </Box>
  );
};
