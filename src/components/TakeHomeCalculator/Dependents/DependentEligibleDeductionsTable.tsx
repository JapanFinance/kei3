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

import type { OtherDependent } from '../../../types/dependents';
import { calculateDependentDeductions } from '../../../utils/dependentDeductions';
import { formatJPY } from '../../../utils/formatters';

interface DependentEligibleDeductionsTableProps {
  dependent: OtherDependent;
  incomeYear: number;
}

/**
 * Live preview table of eligible national income tax and residence tax deductions for a
 * non-spouse dependent in `DependentForm`.
 */
export const DependentEligibleDeductionsTable: React.FC<DependentEligibleDeductionsTableProps> = ({
  dependent,
  incomeYear,
}) => {
  // Non-spouse deductions do not depend on taxpayer income.
  const results = calculateDependentDeductions([dependent], incomeYear, 0);
  const rows: React.ReactNode[] = [];

  if (results.nationalTax.dependentDeduction > 0 || results.residenceTax.dependentDeduction > 0) {
    rows.push(
      <TableRow key="dependent">
        <TableCell>Dependent Deduction (扶養控除)</TableCell>
        <TableCell align="right">{formatJPY(results.nationalTax.dependentDeduction)}</TableCell>
        <TableCell align="right">{formatJPY(results.residenceTax.dependentDeduction)}</TableCell>
      </TableRow>,
    );
  }

  if (
    results.nationalTax.specificRelativeDeduction > 0 ||
    results.residenceTax.specificRelativeDeduction > 0
  ) {
    rows.push(
      <TableRow key="specific-relative">
        <TableCell>Specific Relative Special Deduction (特定親族特別控除)</TableCell>
        <TableCell align="right">
          {formatJPY(results.nationalTax.specificRelativeDeduction)}
        </TableCell>
        <TableCell align="right">
          {formatJPY(results.residenceTax.specificRelativeDeduction)}
        </TableCell>
      </TableRow>,
    );
  }

  if (results.nationalTax.disabilityDeduction > 0 || results.residenceTax.disabilityDeduction > 0) {
    rows.push(
      <TableRow key="disability">
        <TableCell>Disability Deduction (障害者控除)</TableCell>
        <TableCell align="right">{formatJPY(results.nationalTax.disabilityDeduction)}</TableCell>
        <TableCell align="right">{formatJPY(results.residenceTax.disabilityDeduction)}</TableCell>
      </TableRow>,
    );
  }

  return (
    <Box sx={{ mt: 1 }}>
      <Typography variant="subtitle2" gutterBottom>
        Eligible Deductions:
      </Typography>
      <Paper variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Deduction Type</TableCell>
              <TableCell align="right">Income Tax</TableCell>
              <TableCell align="right">Residence Tax</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length > 0 ? (
              rows
            ) : (
              <TableRow>
                <TableCell colSpan={3} align="center">
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    No deductions available
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
};
