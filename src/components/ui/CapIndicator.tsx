// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { CapStatus } from '../../utils/capDetection';
import { formatJPY } from '../../utils/formatters';
import { ANNUAL_CUMULATIVE_STANDARD_BONUS_AMOUNT_CAP } from '../../utils/healthInsuranceCalculator';
import { DetailedTooltip } from './Tooltips';

interface CapIndicatorProps {
  capStatus: CapStatus;
  iconOnly?: boolean;
  contributionType:
    | 'pension'
    | 'health insurance'
    | 'medical portion'
    | 'elderly support portion'
    | 'long-term care portion'
    | 'child support portion'
    | 'health insurance bonus'
    | 'furusato nozei';
}

/**
 * Visual indicator that shows when health insurance and pension contributions are capped or fixed
 */
export const CapIndicator: React.FC<CapIndicatorProps> = ({
  capStatus,
  iconOnly = false,
  contributionType,
}) => {
  // Determine if this specific contribution type is capped or fixed
  let isIndicatorActive: boolean;
  let isNationalPension = false;
  const isNationalHealthInsurance = !!capStatus.pensionFixed;

  switch (contributionType) {
    case 'pension':
      isNationalPension = !!capStatus.pensionFixed;
      isIndicatorActive = capStatus.pensionCapped || isNationalPension;
      break;
    case 'health insurance':
      isIndicatorActive = capStatus.healthInsuranceCapped || isNationalHealthInsurance;
      break;
    case 'medical portion':
      isIndicatorActive = !!capStatus.healthInsuranceCapDetails?.medicalCapped;
      break;
    case 'elderly support portion':
      isIndicatorActive = !!capStatus.healthInsuranceCapDetails?.supportCapped;
      break;
    case 'long-term care portion':
      isIndicatorActive = !!capStatus.healthInsuranceCapDetails?.ltcCapped;
      break;
    case 'child support portion':
      isIndicatorActive = !!capStatus.healthInsuranceCapDetails?.childSupportCapped;
      break;
    case 'health insurance bonus':
      isIndicatorActive = !!capStatus.healthInsuranceBonusCapped;
      break;
    case 'furusato nozei':
      isIndicatorActive = !!capStatus.furusatoNozeiCapped;
      break;
    default: {
      const unhandled: never = contributionType;
      throw new Error(`Unhandled contribution type: ${JSON.stringify(unhandled)}`);
    }
  }

  if (!isIndicatorActive) {
    return null;
  }

  // Determine label and tooltip
  const isFurusatoNozei = contributionType === 'furusato nozei';
  const labelText = isNationalPension ? 'Fixed' : 'Capped';
  const tooltipTitle = isFurusatoNozei
    ? 'Furusato Nozei Cap Applied'
    : isNationalPension
      ? 'Contribution Fixed'
      : 'Contribution Cap Applied';

  const tooltipContent = (
    <Box>
      <Typography variant="body2" sx={{ mb: 1 }}>
        {isFurusatoNozei
          ? `The residence tax Special Deduction (特例控除) has reached its statutory fixed cap${capStatus.furusatoNozeiFixedCap !== undefined ? ` (${formatJPY(capStatus.furusatoNozeiFixedCap)})` : ''}.`
          : isNationalPension
            ? `This ${contributionType} contribution is fixed and does not increase with income.`
            : contributionType === 'health insurance bonus'
              ? `Total bonus income subject to health insurance premiums is capped at ${formatJPY(ANNUAL_CUMULATIVE_STANDARD_BONUS_AMOUNT_CAP)} per year.`
              : `This ${contributionType} contribution has reached its maximum amount.`}
      </Typography>
      <Typography variant="body2" sx={{ fontStyle: 'italic' }}>
        {isFurusatoNozei
          ? '💡 Additional residence tax will not increase the Special Deduction cap.'
          : isNationalPension || isNationalHealthInsurance
            ? '💡 Additional income will not change this amount.'
            : contributionType === 'health insurance bonus'
              ? '💡 Additional bonus income will not increase this amount.'
              : `💡 Additional salary income will not increase this amount.`}
      </Typography>
    </Box>
  );

  if (iconOnly) {
    return (
      <DetailedTooltip
        title={tooltipTitle}
        icon={
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 20,
              height: 20,
              borderRadius: '50%',
              border: '1px solid',
              borderColor: 'warning.main',
            }}
          >
            <VerticalAlignTopIcon
              sx={{
                fontSize: 14,
                color: 'warning.main',
              }}
            />
          </Box>
        }
        iconSx={{ p: 0, ml: 0.5 }}
      >
        {tooltipContent}
      </DetailedTooltip>
    );
  }

  return (
    <DetailedTooltip
      title={tooltipTitle}
      icon={
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            px: 1,
            py: 0.5,
            borderRadius: 1,
            border: '1px solid',
            borderColor: 'warning.main',
            color: 'warning.main',
            fontSize: '0.75rem',
            height: 24,
          }}
        >
          <VerticalAlignTopIcon sx={{ fontSize: 14 }} />
          <Typography variant="body2" sx={{ fontSize: '0.75rem', fontWeight: 500 }}>
            {labelText}
          </Typography>
        </Box>
      }
      iconSx={{ p: 0, ml: 0.5 }}
    >
      {tooltipContent}
    </DetailedTooltip>
  );
};

export default CapIndicator;
