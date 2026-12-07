// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React from 'react';

import type { TakeHomeResults, TakeHomeInputs } from '../../../../types/tax';
import { formatJPY } from '../../../../utils/formatters';
import {
  incomeTaxPaid,
  residenceTaxPaid,
  totalSocialInsurancePaid,
} from '../../../../utils/taxCalculations';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import IncomeOverviewRows from '../shared/IncomeOverview/IncomeOverviewRows';
import { IncomeTaxSection } from './IncomeTaxSection';
import { ResidenceTaxSection } from './ResidenceTaxSection';

interface TaxesTabProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
}

const TaxesTab: React.FC<TaxesTabProps> = ({ results, inputs }) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const totalSocialInsurance = totalSocialInsurancePaid(results);
  // Almost taxable income but before applying the basic deduction
  const subtotalIncome =
    results.totalNetIncome - totalSocialInsurance - results.dcPlanContributions;
  const totalIncomeTax = incomeTaxPaid(results);
  const totalResidenceTax = residenceTaxPaid(results);
  const totalTaxes = totalIncomeTax + totalResidenceTax;

  return (
    <Box>
      <Typography
        variant="h6"
        sx={{
          mb: 1,
          color: 'warning.main',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          fontSize: isMobile ? '1.1rem' : '1.25rem',
        }}
      >
        <AccountBalanceIcon sx={{ mr: 1, fontSize: isMobile ? 20 : 24, color: 'warning.main' }} />
        Tax Calculation Details
      </Typography>

      {/* Income Overview */}
      <Box sx={{ mb: 1 }}>
        <IncomeOverviewRows results={results} inputs={inputs} />

        {results.dcPlanContributions > 0 && (
          <ResultRow
            label={
              <span>
                iDeCo / DC / Mutual Aid Deduction
                <DetailedTooltip
                  title="Small Enterprise Mutual Aid Contribution Deduction (小規模企業共済等掛金控除)"
                  icon={SIMPLE_TOOLTIP_ICON}
                >
                  <Box>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Contributions to iDeCo (individual defined contribution pension), employee
                      contributions to corporate defined contribution plans (企業型DC), and Small
                      Enterprise Mutual Aid (小規模企業共済) are deducted in full from income for
                      both income tax and residence tax. Employer contributions cannot be included
                      in this deduction.
                    </Typography>
                    <SourceLinks
                      sources={[
                        {
                          href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1135.htm',
                          label: '小規模企業共済等掛金控除 (NTA)',
                        },
                        {
                          href: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/nenkin/nenkin/kyoshutsu/gaiyou.html',
                          label: '確定拠出年金制度の概要 (MHLW)',
                        },
                      ]}
                    />
                  </Box>
                </DetailedTooltip>
              </span>
            }
            value={formatJPY(-results.dcPlanContributions)}
            type="default"
          />
        )}

        <ResultRow
          label="Social Insurance Deduction"
          value={formatJPY(-totalSocialInsurance)}
          type="default"
        />
        <ResultRow
          label="Subtotal Taxable Income"
          value={formatJPY(subtotalIncome)}
          type="subtotal"
        />
      </Box>

      {/* Income Tax Calculation */}
      <IncomeTaxSection
        results={results}
        incomeYear={inputs.incomeYear}
        totalSocialInsurance={totalSocialInsurance}
        totalIncomeTax={totalIncomeTax}
      />

      {/* Residence Tax Calculation */}
      <ResidenceTaxSection
        results={results}
        incomeYear={inputs.incomeYear}
        totalResidenceTax={totalResidenceTax}
      />

      {/* Total */}
      <Box sx={{ mt: 2 }}>
        <ResultRow label="Total Taxes" value={formatJPY(totalTaxes)} type="total" />
      </Box>
    </Box>
  );
};

export default TaxesTab;
