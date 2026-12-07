// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { DependentDeductionResults } from '../../../../types/dependents';
import { formatJPY } from '../../../../utils/formatters';
import SourceLinks from '../../../ui/SourceLinks';

interface DependentDeductionTooltipProps {
  deductions: DependentDeductionResults;
  taxType: 'national' | 'residence';
}

export const DependentDeductionTooltip: React.FC<DependentDeductionTooltipProps> = ({
  deductions,
  taxType,
}) => {
  const isNational = taxType === 'national';
  const rows = deductions.breakdown.filter(b =>
    isNational ? b.nationalTaxAmount > 0 : b.residenceTaxAmount > 0,
  );
  const total = isNational ? deductions.nationalTax.total : deductions.residenceTax.total;
  const getAmount = (item: (typeof deductions.breakdown)[number]) =>
    isNational ? item.nationalTaxAmount : item.residenceTaxAmount;

  return (
    <Box sx={{ minWidth: { xs: 0, sm: 350 }, maxWidth: { xs: '100vw', sm: 500 } }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
        Applied Deductions Breakdown
      </Typography>
      {rows.length > 0 ? (
        <TableContainer component={Box} sx={{ mb: 2 }}>
          <Table
            size="small"
            sx={{ '& .MuiTableCell-root': { padding: '2px 6px', fontSize: '0.95em' } }}
          >
            <TableHead>
              <TableRow>
                <TableCell>Dependent / Type</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((item, index) => (
                <TableRow key={index}>
                  <TableCell>
                    <div style={{ fontWeight: 500 }}>{item.deductionType}</div>
                  </TableCell>
                  <TableCell align="right">{formatJPY(getAmount(item))}</TableCell>
                </TableRow>
              ))}
              <TableRow sx={{ backgroundColor: 'action.hover' }}>
                <TableCell sx={{ fontWeight: 600 }}>Total</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600 }}>
                  {formatJPY(total)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Typography variant="body2" sx={{ mb: 2, fontStyle: 'italic' }}>
          No dependent deductions applied.
        </Typography>
      )}
      {isNational ? (
        <SourceLinks
          heading="Official Sources (NTA)"
          sources={[
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm',
              label: '扶養控除 (Dependent Deduction)',
            },
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1177.htm',
              label: '特定親族特別控除 (Specific Relative Special Deduction)',
            },
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm',
              label: '配偶者控除 (Spouse Deduction)',
            },
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm',
              label: '配偶者特別控除 (Spouse Special Deduction)',
            },
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm',
              label: '障害者控除 (Disability Deduction)',
            },
          ]}
        />
      ) : (
        <SourceLinks
          sources={[
            {
              href: 'https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/shotokukojo/jintekikojo.html',
              label: '人的控除 (Residence tax deduction amounts - Nerima City)',
            },
            {
              href: 'https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/seido/8zeiseikaisei.html',
              label: '令和7年度税制改正 (2025 Tax Reform - Nerima City)',
            },
          ]}
        />
      )}
    </Box>
  );
};
