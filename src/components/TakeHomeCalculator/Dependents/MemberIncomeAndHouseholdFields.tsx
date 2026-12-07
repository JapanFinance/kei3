// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import InputLabel from '@mui/material/InputLabel';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import React from 'react';

import {
  DISABILITY_LEVELS,
  type DependentAgeRange,
  type DependentIncome,
  type DisabilityLevel,
  type HouseholdMemberHealthInsurance,
  type SpouseAgeRange,
} from '../../../types/dependents';
import type { HealthInsuranceProviderId } from '../../../types/healthInsurance';
import { calculateDependentNetIncomeComponents } from '../../../utils/dependentDeductions';
import { formatJPY } from '../../../utils/formatters';
import { getAutoHealthInsuranceLabel } from '../../../utils/nhiHousehold';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { SimpleTooltip } from '../../ui/Tooltips';
import { describeIncomeAdjustmentDeduction } from './incomeAdjustmentNote';

const incomeInputSx = {
  maxWidth: { xs: 125, sm: 160 },
  '& .MuiInputBase-input': {
    fontSize: { xs: '0.8125rem', sm: '0.875rem' },
    px: { xs: 0.75, sm: 1.5 },
  },
};

export interface MemberIncomeAndHouseholdFieldsProps {
  /** Keeps form control IDs and label associations unique when spouse and dependent forms coexist. */
  idPrefix: 'dep' | 'spouse';
  /** Drives role-specific helper and tooltip copy ('the spouse' vs 'this member' / 'this person'). */
  isSpouse: boolean;
  incomeYear: number;
  ageRange: DependentAgeRange | SpouseAgeRange;
  income: DependentIncome;
  disability: DisabilityLevel;
  isSameHousehold: boolean;
  isClaimedAsDependent: boolean;
  healthInsurance: HouseholdMemberHealthInsurance;
  isHouseholdHead: boolean;
  isTaxpayerNHI: boolean;
  taxpayerHealthInsuranceProvider?: HealthInsuranceProviderId | undefined;
  manualSocialInsuranceEntry: boolean;
  onIncomeChange: (income: DependentIncome) => void;
  onHealthInsuranceChange: (value: HouseholdMemberHealthInsurance) => void;
  onHouseholdHeadChange: (checked: boolean) => void;
  onDisabilityChange: (value: DisabilityLevel) => void;
}

/**
 * Shared two-column section for a spouse or dependent: gross/net income table (給与・公的年金等・その他),
 * household health insurance & 世帯主 card, and disability status selector.
 */
export const MemberIncomeAndHouseholdFields: React.FC<MemberIncomeAndHouseholdFieldsProps> = ({
  idPrefix,
  isSpouse,
  incomeYear,
  ageRange,
  income,
  disability,
  isSameHousehold,
  isClaimedAsDependent,
  healthInsurance,
  isHouseholdHead,
  isTaxpayerNHI,
  taxpayerHealthInsuranceProvider,
  manualSocialInsuranceEntry,
  onIncomeChange,
  onHealthInsuranceChange,
  onHouseholdHeadChange,
  onDisabilityChange,
}) => {
  const {
    netEmploymentIncome,
    netPublicPensionIncome,
    incomeAdjustmentDeduction,
    pensionIncomeAdjustmentDeduction,
    totalNetIncome,
  } = calculateDependentNetIncomeComponents({ income, ageRange, disability }, incomeYear);
  const incomeAdjustmentNote = describeIncomeAdjustmentDeduction(
    incomeAdjustmentDeduction,
    pensionIncomeAdjustmentDeduction,
  );

  const hiLabelId = `${idPrefix}-hi-label`;
  const disabilityLabelId = `${idPrefix}-disability-label`;
  const disabilitySelectId = `${idPrefix}-disability-select`;

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        gap: 2,
        alignItems: 'stretch',
      }}
    >
      {/* Income Information */}
      <Box
        sx={{
          flex: {
            md: isSameHousehold || isClaimedAsDependent ? '1 1 56%' : 1,
          },
          minWidth: 0,
        }}
      >
        <Typography
          variant="subtitle2"
          sx={{
            display: 'flex',
            alignItems: 'center',
            minHeight: 28,
            mb: 1,
          }}
        >
          Income Information
          <SimpleTooltip>
            Enter income amounts to calculate total net income (合計所得金額) to determine deduction
            eligibility and National Health Insurance premiums (if applicable). Survivor and
            disability pensions (遺族年金・障害年金) are non-taxable and are not included.
          </SimpleTooltip>
        </Typography>

        <Paper
          variant="outlined"
          sx={{
            overflowX: 'auto',
            '& .MuiTableCell-root': {
              px: { xs: 0.75, sm: 2 },
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
            },
          }}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>Category</TableCell>
                <TableCell align="right">Gross (収入)</TableCell>
                <TableCell align="right">Net (所得)</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {/* Employment Income Row */}
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  Employment
                  <br />
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    給与
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <SpinnerNumberField
                    value={income.grossEmploymentIncome}
                    onChange={(value: number) =>
                      onIncomeChange({
                        ...income,
                        grossEmploymentIncome: value,
                      })
                    }
                    step={10_000}
                    shiftStep={100_000}
                    size="small"
                    hideSpinner
                    inputProps={{ style: { textAlign: 'right' } }}
                    sx={incomeInputSx}
                  />
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2" sx={{ fontSize: 'inherit' }}>
                    {formatJPY(netEmploymentIncome)}
                    {incomeAdjustmentNote && <SimpleTooltip>{incomeAdjustmentNote}</SimpleTooltip>}
                  </Typography>
                </TableCell>
              </TableRow>

              {/* Public Pension Income Row */}
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  Public Pension
                  <br />
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    公的年金等
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <SpinnerNumberField
                    value={income.grossPublicPensionIncome}
                    onChange={(value: number) =>
                      onIncomeChange({
                        ...income,
                        grossPublicPensionIncome: value,
                      })
                    }
                    step={10_000}
                    shiftStep={100_000}
                    size="small"
                    hideSpinner
                    inputProps={{ style: { textAlign: 'right' } }}
                    sx={incomeInputSx}
                  />
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2" sx={{ fontSize: 'inherit' }}>
                    {formatJPY(netPublicPensionIncome)}
                  </Typography>
                </TableCell>
              </TableRow>

              {/* Other Income Row */}
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  Other
                  <br />
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    その他
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: 'inherit' }}>
                    —
                  </Typography>
                </TableCell>
                <TableCell align="right">
                  <SpinnerNumberField
                    value={income.otherNetIncome}
                    onChange={(value: number) =>
                      onIncomeChange({
                        ...income,
                        otherNetIncome: value,
                      })
                    }
                    step={10_000}
                    shiftStep={100_000}
                    size="small"
                    hideSpinner
                    inputProps={{ style: { textAlign: 'right' } }}
                    sx={incomeInputSx}
                  />
                </TableCell>
              </TableRow>

              {/* Total Row */}
              <TableRow sx={{ backgroundColor: 'action.hover' }}>
                <TableCell colSpan={2}>
                  <strong>Total (合計所得金額)</strong>
                </TableCell>
                <TableCell align="right">
                  <Typography variant="body2" sx={{ fontWeight: 'bold', fontSize: 'inherit' }}>
                    {formatJPY(totalNetIncome)}
                  </Typography>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Paper>
      </Box>

      {/* Right Column: Household & Health Insurance and/or Disability Status */}
      {(isSameHousehold || isClaimedAsDependent) && (
        <Box
          sx={{
            flex: { md: '1 1 44%' },
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {/* Household & Health Insurance Status */}
          {isSameHousehold && (
            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              <Typography
                variant="subtitle2"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  minHeight: 28,
                  mb: 1,
                }}
              >
                Household & Health Insurance
              </Typography>
              <Paper
                variant="outlined"
                sx={{
                  p: 1.5,
                  backgroundColor: 'background.default',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                }}
              >
                {ageRange === '75plus' ? (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Aged 75+: Enrolled in Medical System for the Elderly (後期高齢者医療制度); not
                    enrolled in National Health Insurance.
                  </Typography>
                ) : (
                  <FormControl fullWidth size="small" disabled={manualSocialInsuranceEntry}>
                    <InputLabel id={hiLabelId}>Health Insurance</InputLabel>
                    <Select
                      labelId={hiLabelId}
                      label="Health Insurance"
                      value={healthInsurance}
                      disabled={manualSocialInsuranceEntry}
                      onChange={e => onHealthInsuranceChange(e.target.value)}
                    >
                      <MenuItem value="auto">
                        {getAutoHealthInsuranceLabel(
                          taxpayerHealthInsuranceProvider,
                          isTaxpayerNHI,
                        )}
                      </MenuItem>
                      <MenuItem value="nhi">National Health Insurance (国民健康保険)</MenuItem>
                      <MenuItem value="non_nhi">Employees' Health Insurance (社会保険等)</MenuItem>
                    </Select>
                    {!manualSocialInsuranceEntry && (
                      <FormHelperText>
                        Health insurance system covering {isSpouse ? 'the spouse' : 'this member'}.
                      </FormHelperText>
                    )}
                  </FormControl>
                )}

                <FormControlLabel
                  disabled={manualSocialInsuranceEntry}
                  control={
                    <Switch
                      checked={isHouseholdHead}
                      disabled={manualSocialInsuranceEntry}
                      onChange={e => onHouseholdHeadChange(e.target.checked)}
                    />
                  }
                  label={
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      Household head (世帯主)
                      <SimpleTooltip>
                        {`Check if ${isSpouse ? 'the spouse' : 'this person'} is registered as the household head (世帯主) on the municipal resident record (住民票). By default, the taxpayer is assumed to be the household head. Under National Health Insurance, a non-enrolled head acts as a deemed head (擬制世帯主) whose income is included for low-income premium reductions.`}
                      </SimpleTooltip>
                    </Box>
                  }
                  sx={{ m: 0 }}
                />
                {manualSocialInsuranceEntry && (
                  <FormHelperText sx={{ mx: 0, mt: 0 }}>
                    Disabled while Enter Social Insurance Manually is enabled.
                  </FormHelperText>
                )}
              </Paper>
            </Box>
          )}

          {/* Disability Status */}
          {isClaimedAsDependent && (
            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              <Typography
                id={disabilityLabelId}
                variant="subtitle2"
                component="label"
                htmlFor={disabilitySelectId}
                sx={{
                  display: 'block',
                  mb: 0.5,
                }}
              >
                Disability Status
              </Typography>
              <FormControl fullWidth size="small">
                <Select
                  id={disabilitySelectId}
                  labelId={disabilityLabelId}
                  value={disability}
                  onChange={e => onDisabilityChange(e.target.value)}
                >
                  {DISABILITY_LEVELS.map(level => (
                    <MenuItem key={level.value} value={level.value}>
                      {level.label}
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  See{' '}
                  <Link
                    href="https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    NTA disability deduction guide
                  </Link>
                </FormHelperText>
              </FormControl>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};
