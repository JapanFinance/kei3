// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { alpha, type Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React, { type Dispatch } from 'react';

import type { FormAction } from '../../../state/takeHomeFormReducer';
import { INCOME_YEAR_OPTIONS, type IncomeYearOption } from '../../../types/tax';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import { DetailedTooltip } from '../../ui/Tooltips';
import { fieldLabelSx, sharedInputSx } from './inputFormStyles';

const VISUALLY_HIDDEN_SX = {
  position: 'absolute',
  width: 1,
  height: 1,
  p: 0,
  m: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

const BETA_BADGE_SX = (theme: Theme) => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  px: 0.65,
  py: 0.1,
  borderRadius: 1,
  fontSize: '0.72rem',
  fontWeight: 700,
  lineHeight: 1.2,
  border: '1px solid',
  borderColor: alpha(theme.palette.warning.main, 0.5),
  bgcolor: alpha(theme.palette.warning.main, 0.14),
  color: 'warning.dark',
  ...theme.applyStyles('dark', {
    borderColor: alpha(theme.palette.warning.light, 0.45),
    bgcolor: alpha(theme.palette.warning.main, 0.22),
    color: 'warning.light',
  }),
});

function renderYearContent(option: IncomeYearOption) {
  if (!option.preliminary) {
    return option.year;
  }

  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
      <span>{option.year}</span>
      <Box component="span" aria-hidden="true" sx={BETA_BADGE_SX}>
        β
      </Box>
      <Box component="span" sx={VISUALLY_HIDDEN_SX}>
        (preliminary)
      </Box>
    </Box>
  );
}

interface IncomeYearSelectorProps {
  incomeYear: number;
  dispatch: Dispatch<FormAction>;
}

export const IncomeYearSelector: React.FC<IncomeYearSelectorProps> = ({ incomeYear, dispatch }) => (
  <Box
    sx={{
      display: 'flex',
      flexDirection: { xs: 'column', sm: 'row' },
      alignItems: 'center',
      gap: { xs: 0.25, sm: 0.75 },
    }}
  >
    <Typography component="div" sx={fieldLabelSx}>
      <span id="incomeYear-label">Year</span>
      <DetailedTooltip
        title="Income Year"
        icon={SIMPLE_TOOLTIP_ICON}
        iconAriaLabel="About income year"
      >
        <Typography variant="body2" sx={{ mb: 1 }}>
          The calendar year in which the income is earned, not the year when an income tax return is
          filed or residence tax is billed. Fiscal-year social insurance rates (April–March) are
          blended across January–March and April–December.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          A year marked <strong>β</strong> is preliminary because some rates or tax reform
          provisions for that year are not yet finalized or implemented.
        </Typography>
        <Typography variant="body2">
          For 2027, official FY2027 social insurance rates (such as Kyokai Kenpo, Employment
          Insurance, National Health Insurance, Long-Term Care Category 1 rates) and any FY2027 Tax
          Reform changes are typically published between February and May. Until available, those
          parameters fall back to the latest available figures.
        </Typography>
      </DetailedTooltip>
    </Typography>
    <Select
      id="incomeYear"
      name="incomeYear"
      labelId="incomeYear-label"
      value={incomeYear}
      onChange={e => dispatch({ type: 'incomeYearChanged', incomeYear: e.target.value })}
      size="small"
      renderValue={selected => {
        const option = INCOME_YEAR_OPTIONS.find(o => o.year === selected);
        return option ? renderYearContent(option) : selected;
      }}
      sx={{ ...sharedInputSx, minWidth: 96 }}
    >
      {INCOME_YEAR_OPTIONS.map(option => (
        <MenuItem key={option.year} value={option.year}>
          {renderYearContent(option)}
        </MenuItem>
      ))}
    </Select>
  </Box>
);
