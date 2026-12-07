// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import EditIcon from '@mui/icons-material/Edit';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Slider from '@mui/material/Slider';
import { useTheme } from '@mui/material/styles';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import React, { type Dispatch } from 'react';

import type { FormAction } from '../../../state/takeHomeFormReducer';
import type { IncomeMode } from '../../../types/incomeStreams';
import type { TakeHomeFormState } from '../../../types/tax';
import { formatJPY } from '../../../utils/formatters';
import { totalCommutingAllowanceFromStreams } from '../../../utils/incomeStreams';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { sharedInputSx } from './inputFormStyles';

interface IncomeInputCardProps {
  inputs: TakeHomeFormState;
  dispatch: Dispatch<FormAction>;
  isMobile: boolean;
  onOpenIncomeModal: () => void;
}

export const IncomeInputCard: React.FC<IncomeInputCardProps> = ({
  inputs,
  dispatch,
  isMobile,
  onOpenIncomeModal,
}) => {
  const theme = useTheme();

  const handleIncomeModeChange = (_: React.MouseEvent<HTMLElement>, newMode: IncomeMode | null) => {
    if (newMode === null) return;
    dispatch({ type: 'incomeModeChanged', mode: newMode });
  };

  const handleAnnualIncomeChange = (newIncome: number) => {
    dispatch({ type: 'annualIncomeChanged', value: newIncome });
  };

  const handleSliderChange = (_: Event, value: number) => {
    handleAnnualIncomeChange(value);
  };

  const totalNontaxableBenefits =
    inputs.incomeMode === 'advanced' ? totalCommutingAllowanceFromStreams(inputs.incomeStreams) : 0;

  return (
    <Card variant="outlined">
      <CardContent sx={{ p: 2, pt: 1, '&:last-child': { pb: 2 } }}>
        <Typography
          sx={{
            fontSize: '0.97rem',
            fontWeight: 500,
            textAlign: 'center',
            mb: 1,
          }}
        >
          Income
        </Typography>

        {/* Income Mode Toggle */}
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
          <ToggleButtonGroup
            value={inputs.incomeMode}
            exclusive
            onChange={handleIncomeModeChange}
            aria-label="income mode"
            size="small"
            fullWidth
          >
            <ToggleButton value="salary">Salary only</ToggleButton>
            <ToggleButton value="advanced">Advanced</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        {/* Income Input or Advanced Details */}
        {inputs.incomeMode === 'advanced' ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  px: 1,
                }}
              >
                <Typography variant="body1">Total Annual Income</Typography>
                <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                  {formatJPY(inputs.annualIncome)}
                </Typography>
              </Box>

              {totalNontaxableBenefits > 0 && (
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    px: 1,
                  }}
                >
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    Total Nontaxable Benefits
                  </Typography>
                  <Typography
                    variant="subtitle1"
                    sx={{ color: 'text.secondary', fontWeight: 'medium' }}
                  >
                    {formatJPY(totalNontaxableBenefits)}
                  </Typography>
                </Box>
              )}
            </Box>

            <Badge
              badgeContent={inputs.incomeStreams.length}
              color="primary"
              sx={{
                width: '100%',
                '& .MuiBadge-badge': {
                  right: -3,
                  top: 3,
                  border: `2px solid ${theme.palette.background.paper}`,
                  padding: '0 4px',
                },
              }}
            >
              <Button
                variant="outlined"
                startIcon={<EditIcon />}
                onClick={onOpenIncomeModal}
                fullWidth
              >
                Edit Income/Benefits
              </Button>
            </Badge>
          </Box>
        ) : (
          <Box
            sx={{
              flex: '1 1 0',
              width: '100%',
              minWidth: 180, // Prevents shrinking too much
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <SpinnerNumberField
              id="annualIncome"
              name="annualIncome"
              value={inputs.annualIncome}
              onChange={handleAnnualIncomeChange}
              label="Gross Annual Salary"
              step={10_000}
              shiftStep={100_000}
              helperText={
                isMobile
                  ? 'Input amount directly for ¥20M+ salaries.'
                  : 'For salaries over 20 million yen, input the amount directly.'
              }
              sx={sharedInputSx}
            />
          </Box>
        )}

        {/* Annual Income Slider - Only show in salary mode */}
        {inputs.incomeMode !== 'advanced' && (
          <Box sx={{ px: 1, mb: { xs: 0.3, sm: 0.5 }, mt: 0.5 }}>
            <Slider
              value={inputs.annualIncome}
              onChange={handleSliderChange}
              aria-label="Annual income"
              getAriaValueText={value => formatJPY(value)}
              min={0}
              max={20000000}
              step={10000}
              valueLabelDisplay="off"
              marks={[
                { value: 0, label: '¥0' },
                { value: 5000000, label: '¥5M' },
                { value: 10000000, label: '¥10M' },
                { value: 15000000, label: '¥15M' },
                { value: 20000000, label: '¥20M' },
              ]}
              sx={{
                mt: 0,
                mb: { xs: 0.3, sm: 0.7 },
              }}
            />
          </Box>
        )}
      </CardContent>
    </Card>
  );
};
