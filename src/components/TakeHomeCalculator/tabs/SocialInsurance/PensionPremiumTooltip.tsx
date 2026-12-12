// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import { alpha } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React from 'react';

import { NATIONAL_HEALTH_INSURANCE_ID } from '../../../../types/healthInsurance';
import type { TakeHomeInputs } from '../../../../types/tax';
import { formatJPY, formatMonthShort } from '../../../../utils/formatters';
import {
  EMPLOYEES_PENSION_RATE,
  calculateEmployeesPensionPremium,
  getEmployeesPensionBracketsForMonth,
  type StandardMonthlyRemunerationBracket,
} from '../../../../utils/pensionCalculator';
import SMRTableTooltip from './SMRTableTooltip';

interface PensionPremiumTooltipProps {
  inputs: TakeHomeInputs;
  /** The remuneration the premium was charged on, before it was graded. */
  monthlyRemuneration: number;
  /** The 12 monthly SMR brackets (Jan–Dec) applied in the calculation. */
  pensionBrackets: readonly StandardMonthlyRemunerationBracket[];
}

const getIncomeRange = (row: StandardMonthlyRemunerationBracket) =>
  `${formatJPY(row.minIncomeInclusive)} - ${row.maxIncomeExclusive === Infinity ? '∞' : formatJPY(row.maxIncomeExclusive)}`;

const getCurrentRowSummary = (row: StandardMonthlyRemunerationBracket) => {
  const isCapped = row.maxIncomeExclusive === Infinity;
  const baseSummary = `Grade: ${row.grade} (SMR: ${formatJPY(row.smrAmount)})`;

  if (isCapped) {
    return `${baseSummary} (Maximum Cap)`;
  }

  return baseSummary;
};

const headerCellStyle = {
  padding: '2px 8px 2px 0',
  borderBottom: '1px solid var(--mui-palette-divider)',
  fontWeight: 'normal' as const,
};

const PensionPremiumTooltip: React.FC<PensionPremiumTooltipProps> = ({
  inputs,
  monthlyRemuneration,
  pensionBrackets,
}) => {
  if (inputs.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID) {
    throw new Error('Wrong tooltip used for National Health Insurance');
  }

  const groups: {
    startMonth: number;
    endMonth: number;
    bracket: StandardMonthlyRemunerationBracket;
    premium: number;
  }[] = [];
  for (let i = 0; i < pensionBrackets.length; i++) {
    const bracket = pensionBrackets[i]!;
    const last = groups[groups.length - 1];
    if (
      last &&
      last.bracket.grade === bracket.grade &&
      last.bracket.smrAmount === bracket.smrAmount
    ) {
      last.endMonth = i;
    } else {
      groups.push({
        startMonth: i,
        endMonth: i,
        bracket,
        premium: calculateEmployeesPensionPremium(bracket.smrAmount),
      });
    }
  }

  const bracketsVary = groups.length > 1;
  const yearEndBracket = pensionBrackets[pensionBrackets.length - 1]!;
  const yearEndBrackets = getEmployeesPensionBracketsForMonth(inputs.incomeYear, 11);
  // The row of the year-end grade; every grade has its own amount.
  const currentRow =
    yearEndBrackets.find(bracket => bracket.smrAmount === yearEndBracket.smrAmount) || null;

  const columns = [
    {
      header: 'Grade',
      render: (row: StandardMonthlyRemunerationBracket) => row.grade,
      align: 'left' as const,
    },
    {
      header: 'Monthly Remuneration',
      render: getIncomeRange,
      align: 'left' as const,
    },
    {
      header: 'Pension SMR',
      getValue: (row: StandardMonthlyRemunerationBracket) => row.smrAmount,
    },
  ];

  const employeeRate = EMPLOYEES_PENSION_RATE.dividedBy(2);
  const annualTotal = groups.reduce(
    (sum, g) => sum + g.premium * (g.endMonth - g.startMonth + 1),
    0,
  );

  return (
    <Box sx={{ minWidth: { xs: 0, sm: 400 }, maxWidth: { xs: '100vw', sm: 500 } }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
        Employees Pension Insurance Calculation
      </Typography>

      <Box
        sx={{
          mb: 0.5,
          p: 0,
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 1,
          overflow: 'hidden',
        }}
      >
        {/* Supporting Details */}
        <Box
          sx={{
            p: 1.5,
            bgcolor: 'action.hover',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Box
            sx={{ display: 'flex', justifyContent: 'space-between', mb: bracketsVary ? 0 : 0.5 }}
          >
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Monthly Remuneration
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 500 }}>
              {formatJPY(monthlyRemuneration)}
            </Typography>
          </Box>
          {bracketsVary ? (
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Employee Rate
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 500 }}>
                {employeeRate.toPercent()} of SMR
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Standard Monthly Remuneration
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 500 }}>
                {formatJPY(yearEndBracket.smrAmount)}
              </Typography>
            </Box>
          )}
        </Box>

        {/* Main Calculation Highlight */}
        <Box
          sx={{
            p: 1.5,
            bgcolor: theme => alpha(theme.palette.primary.main, 0.12),
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
          }}
        >
          {bracketsVary ? (
            <>
              <Typography
                variant="subtitle2"
                sx={{ color: 'primary.main', fontWeight: 600, mb: 0.5 }}
              >
                Salary Contribution ({inputs.incomeYear})
              </Typography>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr>
                    <th style={{ ...headerCellStyle, textAlign: 'left' }}>Months</th>
                    <th style={{ ...headerCellStyle, textAlign: 'right' }}>Grade</th>
                    <th style={{ ...headerCellStyle, textAlign: 'right' }}>SMR</th>
                    <th style={{ ...headerCellStyle, textAlign: 'right' }}>Monthly</th>
                    <th style={{ ...headerCellStyle, textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g, idx) => {
                    const count = g.endMonth - g.startMonth + 1;
                    const label =
                      g.startMonth === g.endMonth
                        ? formatMonthShort(g.startMonth)
                        : `${formatMonthShort(g.startMonth)}–${formatMonthShort(g.endMonth)}`;
                    return (
                      <tr key={idx}>
                        <td style={{ padding: '2px 8px 2px 0' }}>{label}</td>
                        <td style={{ padding: '2px 8px 2px 0', textAlign: 'right' }}>
                          {g.bracket.grade}
                        </td>
                        <td style={{ padding: '2px 8px 2px 0', textAlign: 'right' }}>
                          {formatJPY(g.bracket.smrAmount)}
                        </td>
                        <td style={{ padding: '2px 8px 2px 0', textAlign: 'right' }}>
                          {formatJPY(g.premium)}
                        </td>
                        <td style={{ padding: '2px 8px 2px 0', textAlign: 'right' }}>
                          {formatJPY(g.premium * count)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td
                      colSpan={4}
                      style={{
                        padding: '2px 8px 2px 0',
                        textAlign: 'right',
                        borderTop: '1px solid var(--mui-palette-divider)',
                        fontWeight: 600,
                      }}
                    >
                      Annual Total
                    </td>
                    <td
                      style={{
                        padding: '2px 8px 2px 0',
                        textAlign: 'right',
                        borderTop: '1px solid var(--mui-palette-divider)',
                        fontWeight: 600,
                      }}
                    >
                      {formatJPY(annualTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </>
          ) : (
            <>
              <Typography
                variant="subtitle2"
                sx={{ color: 'primary.main', fontWeight: 600, mb: 0.5 }}
              >
                Monthly Pension Contribution
              </Typography>

              <Typography
                sx={{
                  textAlign: 'center',
                  width: '100%',
                  my: 0.5,
                  fontSize: '1.1rem',
                  fontWeight: 500,
                }}
              >
                {formatJPY(yearEndBracket.smrAmount)}
                <Box component="span" sx={{ mx: 1, color: 'text.secondary' }}>
                  ×
                </Box>
                {employeeRate.toPercent()}
                <Box component="span" sx={{ mx: 1, color: 'text.secondary' }}>
                  =
                </Box>
                <Box component="span" sx={{ fontWeight: 700, color: 'primary.main' }}>
                  {formatJPY(groups[0]!.premium)}
                </Box>
              </Typography>
            </>
          )}
        </Box>
      </Box>

      <Typography
        variant="caption"
        sx={{ color: 'text.secondary', fontStyle: 'italic', display: 'block', mb: 1 }}
      >
        The employer also pays {employeeRate.toPercent()} of SMR.
      </Typography>

      {bracketsVary && (
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
          The statutory SMR cap increases from September billing (deducted from October paychecks
          under next-month collection, 翌月徴収).
        </Typography>
      )}

      <SMRTableTooltip
        title="Employees Pension (厚生年金) SMR Table"
        description="Standard Monthly Remuneration (SMR or 標準報酬月額) is determined by the below table."
        tableData={yearEndBrackets}
        columns={columns}
        currentRow={currentRow}
        tableContainerDataAttr="data-pension-table-container"
        currentRowId="current-pension-row"
        getCurrentRowSummary={getCurrentRowSummary}
        officialSourceLink={{
          url: 'https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/index.html',
          text: '厚生年金保険料額表 (Japan Pension Service)',
        }}
      />
    </Box>
  );
};

export default PensionPremiumTooltip;
