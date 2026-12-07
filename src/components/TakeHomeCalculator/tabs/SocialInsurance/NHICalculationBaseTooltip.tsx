// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import React from 'react';

import { calculateResidenceTaxBasicDeduction } from '../../../../data/residenceTaxBasicDeduction';
import type { NHIHouseholdMember } from '../../../../types/healthInsurance';
import type { TakeHomeResults, TakeHomeInputs } from '../../../../types/tax';
import { isLongTermCareCategory2Insured } from '../../../../types/taxpayerAge';
import { formatJPY } from '../../../../utils/formatters';
import { premiumCalculationBase } from '../../../../utils/healthInsuranceCalculator';
import SourceLinks from '../../../ui/SourceLinks';

export interface NHICalculationBaseTooltipProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
}

const formatMemberLabel = (relationship: string, isTaxpayer: boolean): string => {
  if (isTaxpayer) return 'Taxpayer';
  switch (relationship) {
    case 'spouse':
      return 'Spouse';
    case 'child':
      return 'Child';
    case 'parent':
      return 'Parent';
    default:
      return 'Other Dependent';
  }
};

/**
 * Tooltip explaining how the National Health Insurance calculation base
 * is determined across all household members.
 */
export const NHICalculationBaseTooltip: React.FC<NHICalculationBaseTooltipProps> = ({
  results,
  inputs,
}) => {
  const household = results.nhiHousehold;
  const isLtc = isLongTermCareCategory2Insured(inputs.ageRange);
  const totalBase = household
    ? household.calculationBase
    : premiumCalculationBase(results.totalNetIncome);

  const members: NHIHouseholdMember[] = household?.members ?? [
    {
      id: 'taxpayer',
      relationship: 'taxpayer',
      isTaxpayer: true,
      isSameHousehold: true,
      isHouseholdHead: true,
      isNHIInsured: true,
      isLtcCat2: isLtc,
      isPreschool: false,
      isChildSupportExempt: false,
      isElderly65Plus: false,
      netIncome: results.totalNetIncome,
      basicDeduction: calculateResidenceTaxBasicDeduction(results.totalNetIncome),
      calculationBase: premiumCalculationBase(results.totalNetIncome),
      grossEmploymentIncome: 0,
      netPublicPensionIncome: 0,
      elderlyPensionSpecialDeduction: 0,
    },
  ];

  const insuredMembers = members.filter(m => m.isNHIInsured);
  const nonInsuredHead = members.find(m => m.isHouseholdHead && !m.isNHIInsured);

  return (
    <Box sx={{ minWidth: { xs: 0, sm: 340 }, maxWidth: { xs: '100vw', sm: 460 } }}>
      <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 1 }}>
        Each insured person's calculation base is their total net income (総所得金額等) minus the
        residence tax basic deduction, floored at ¥0.
      </Typography>
      <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 1.5 }}>
        The household calculation base is the sum of all enrolled members' individual calculation
        bases. Unused deductions from one member cannot offset another member's income.
      </Typography>

      <Paper variant="outlined" sx={{ mb: 1.5, overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>Member</TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                Net Income
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                Basic Ded.
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                Base
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {insuredMembers.map(m => (
              <TableRow key={m.id}>
                <TableCell>
                  {formatMemberLabel(m.relationship, m.isTaxpayer)}
                  {m.isLtcCat2 && (
                    <Typography
                      variant="caption"
                      sx={{ color: 'text.secondary', display: 'block', fontSize: '0.75rem' }}
                    >
                      Age 40–64 (LTC)
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="right">{formatJPY(m.netIncome)}</TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary' }}>
                  {m.netIncome > 0
                    ? `-${formatJPY(Math.min(m.netIncome, m.basicDeduction))}`
                    : '¥0'}
                </TableCell>
                <TableCell align="right">
                  <strong>{formatJPY(m.calculationBase)}</strong>
                </TableCell>
              </TableRow>
            ))}
            {nonInsuredHead && (
              <TableRow key="non-insured-head" sx={{ opacity: 0.7 }}>
                <TableCell>
                  {formatMemberLabel(nonInsuredHead.relationship, nonInsuredHead.isTaxpayer)} (Head)
                  <Typography
                    variant="caption"
                    sx={{ color: 'text.secondary', display: 'block', fontSize: '0.75rem' }}
                  >
                    Not NHI
                  </Typography>
                </TableCell>
                <TableCell align="right">{formatJPY(nonInsuredHead.netIncome)}</TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary' }}>
                  —
                </TableCell>
                <TableCell align="right">¥0</TableCell>
              </TableRow>
            )}
            <TableRow sx={{ bgcolor: 'action.hover' }}>
              <TableCell colSpan={3}>
                <strong>Household Total Base</strong>
              </TableCell>
              <TableCell align="right">
                <strong>{formatJPY(totalBase)}</strong>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Paper>

      {household && household.ltcInsuredCount > 0 && (
        <Box sx={{ mb: 1, p: 1, bgcolor: 'action.hover', borderRadius: 1 }}>
          <Typography variant="body2" sx={{ fontSize: '0.8rem' }}>
            <strong>Long-Term Care Base (介護納付金分):</strong>{' '}
            {formatJPY(household.ltcCalculationBase)} (assessed only on the{' '}
            {household.ltcInsuredCount} member(s) aged 40–64).
          </Typography>
        </Box>
      )}

      <SourceLinks
        sources={[
          {
            href: 'https://www.hokeniryo.metro.tokyo.lg.jp/kenkou/kokuho/aramashi/index.html',
            label:
              'Tokyo Bureau of Public Health: National Health Insurance Guide (東京都保健医療局: 国民健康保険のあらまし)',
          },
        ]}
      />
    </Box>
  );
};
