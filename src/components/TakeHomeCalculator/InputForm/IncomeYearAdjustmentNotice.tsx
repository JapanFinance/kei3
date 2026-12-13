// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import CloseIcon from '@mui/icons-material/Close';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import { alpha } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { IncomeYearAdjustment, IncomeYearAdjustmentField } from '../../../types/tax';

interface IncomeYearAdjustmentNoticeProps {
  incomeYear: number;
  adjustments: ReadonlyArray<IncomeYearAdjustment>;
  onDismiss: () => void;
  onEditField?: ((field: IncomeYearAdjustmentField) => void) | undefined;
}

/**
 * Dismissible inline notice displayed below the income-year selector when switching years
 * automatically reconciles one or more hidden/modal input values.
 */
export const IncomeYearAdjustmentNotice: React.FC<IncomeYearAdjustmentNoticeProps> = ({
  incomeYear,
  adjustments,
  onDismiss,
  onEditField,
}) => {
  if (adjustments.length === 0) {
    return null;
  }

  return (
    <Box
      role="status"
      aria-live="polite"
      sx={theme => ({
        mb: 1.5,
        px: 1.5,
        py: 1,
        borderRadius: 1.5,
        border: '1px solid',
        borderColor: alpha(theme.palette.info.main, 0.35),
        bgcolor: alpha(theme.palette.info.main, 0.08),
        ...theme.applyStyles('dark', {
          borderColor: alpha(theme.palette.info.light, 0.35),
          bgcolor: alpha(theme.palette.info.main, 0.14),
        }),
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: 'info.main' }}>
          {adjustments.length === 1 ? 'Input' : 'Inputs'} adjusted for {incomeYear}
        </Typography>
        <IconButton
          size="small"
          onClick={onDismiss}
          aria-label="Dismiss adjustment notice"
          sx={{ p: 0.25 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>
      <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25 }}>
        {adjustments.map(adj => (
          <Box component="li" key={adj.field} sx={{ fontSize: '0.8rem', lineHeight: 1.45 }}>
            <Typography component="span" variant="caption" sx={{ fontSize: 'inherit' }}>
              <strong>{adj.label}:</strong> {adj.from !== undefined ? `${adj.from} → ` : ''}
              {adj.to} ({adj.reason})
            </Typography>
            {onEditField && (
              <Button
                variant="text"
                size="small"
                onClick={() => onEditField(adj.field)}
                aria-label={`Edit ${adj.label}`}
                sx={{
                  minWidth: 'auto',
                  px: 0.5,
                  py: 0,
                  ml: 0.5,
                  verticalAlign: 'baseline',
                  fontSize: 'inherit',
                  lineHeight: 'inherit',
                }}
              >
                Edit
              </Button>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
};
