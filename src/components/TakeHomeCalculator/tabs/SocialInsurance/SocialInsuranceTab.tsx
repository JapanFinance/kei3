// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import InsuranceIcon from '@mui/icons-material/HealthAndSafety';
import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useState } from 'react';

import { getCustomProviderRates } from '../../../../data/employeesHealthInsurance/providerRates';
import { findSMRBracket } from '../../../../data/employeesHealthInsurance/smrBrackets';
import {
  NATIONAL_HEALTH_INSURANCE_ID,
  CUSTOM_PROVIDER_ID,
  LATTER_STAGE_ELDERLY_ID,
} from '../../../../types/healthInsurance';
import type { BonusIncomeStream } from '../../../../types/incomeStreams';
import type { TakeHomeInputs, TakeHomeResults } from '../../../../types/tax';
import { isLongTermCareCategory2Insured } from '../../../../types/taxpayerAge';
import { detectCaps } from '../../../../utils/capDetection';
import { formatJPY } from '../../../../utils/formatters';
import { calculateEmployeesHealthInsuranceBonusBreakdown } from '../../../../utils/healthInsuranceCalculator';
import { findPensionBracket } from '../../../../utils/pensionCalculator';
import { totalSocialInsurancePaid } from '../../../../utils/taxCalculations';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip, SimpleTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import AnnualIncomeTooltip from '../shared/AnnualIncomeTooltip';
import IncomeOverviewRows from '../shared/IncomeOverview/IncomeOverviewRows';
import { SalaryBreakdownTooltip, BonusBreakdownTooltip } from './EmploymentInsuranceRateTooltip';
import { HealthInsuranceSection } from './HealthInsuranceSection';
import LongTermCareCategory1PremiumTooltip from './LongTermCareCategory1PremiumTooltip';
import { NHICalculationBaseTooltip } from './NHICalculationBaseTooltip';
import { PensionSection } from './PensionSection';

interface SocialInsuranceTabProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
}

const SocialInsuranceTab: React.FC<SocialInsuranceTabProps> = ({ results, inputs }) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [showFamilyPensionBreakdown, setShowFamilyPensionBreakdown] = useState(false);

  const totalSocialInsurance = totalSocialInsurancePaid(results);

  // Determine if using National Health Insurance
  const isNationalHealthInsurance = inputs.healthInsuranceProvider === NATIONAL_HEALTH_INSURANCE_ID;
  const isLatterStage = inputs.healthInsuranceProvider === LATTER_STAGE_ELDERLY_ID;
  // NHI and the 後期高齢者医療制度 both assess premiums on net income rather than SMR.
  const isIncomeBasedProvider = isNationalHealthInsurance || isLatterStage;
  // Both assess it after the 地方税法 basic deduction, which steps down above ¥24,000,000 of
  // 合計所得金額 (see premiumCalculationBase in healthInsuranceCalculator).
  const premiumBaseDeduction = results.residenceTaxBasicDeduction ?? 0;
  const includeLTC = isLongTermCareCategory2Insured(inputs.ageRange);

  // Calculate Health Insurance Bonus Breakdown for Tooltip
  // We need to determine the rates here to pass to the breakdown calculator
  const bonuses = inputs.incomeStreams.filter(
    (s): s is BonusIncomeStream => s.type === 'bonus' && s.amount > 0,
  );
  let healthInsuranceBreakdown = undefined;

  if (bonuses.length > 0 && !isIncomeBasedProvider) {
    const provider = inputs.healthInsuranceProvider;
    const region = inputs.region;

    if (provider === CUSTOM_PROVIDER_ID) {
      healthInsuranceBreakdown = calculateEmployeesHealthInsuranceBonusBreakdown(
        bonuses,
        getCustomProviderRates(inputs.customEHIRates),
        includeLTC,
        inputs.incomeYear,
      );
    } else {
      healthInsuranceBreakdown = calculateEmployeesHealthInsuranceBonusBreakdown(
        bonuses,
        provider,
        region,
        inputs.incomeYear,
        includeLTC,
      );
    }
  }

  // Detect if any caps are applied
  const capStatus = detectCaps(results, inputs.incomeYear, healthInsuranceBreakdown);

  if (results.socialInsuranceOverride !== undefined) {
    return (
      <Box>
        <Typography
          variant="h6"
          sx={{
            mb: 1,
            color: 'primary.main',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            fontSize: isMobile ? '1.1rem' : '1.25rem',
          }}
        >
          <InsuranceIcon sx={{ mr: 1, fontSize: isMobile ? 20 : 24 }} />
          Social Insurance Details
        </Typography>

        <ResultRow
          label={
            <span>
              Annual Income
              <AnnualIncomeTooltip />
            </span>
          }
          value={formatJPY(results.annualIncome)}
          type="header"
        />

        <Box
          sx={{
            my: 2,
            p: 2,
            bgcolor: 'background.paper',
            borderRadius: 1,
            border: '1px dashed',
            borderColor: 'text.secondary',
          }}
        >
          <Typography variant="body2" align="center" sx={{ color: 'text.secondary' }}>
            Using manually entered social insurance amount.
            <br />
            Detailed breakdown is not available.
          </Typography>
        </Box>

        <ResultRow
          label="Total Social Insurance"
          value={formatJPY(totalSocialInsurance)}
          type="total"
        />
      </Box>
    );
  }

  // The amounts the premiums were charged on, from the calculation that charged them rather than
  // from the income streams it was given, so that every figure on this tab and in the tooltips it
  // opens is the calculation's own.
  const salaryIncome = results.salaryIncome;
  const bonusIncome = results.bonusIncome;
  const annualCommutingAllowance = results.commutingAllowance ?? 0;

  // The remuneration is summed over the year and divided once, as the calculation divides it.
  // Adding a twelfth of each income stream instead can land just under a bracket bound and show
  // a grade the premiums were not charged on: three yearly streams of 560,000, 194,000 and 2,000
  // come to 62,999.99999999999 a month rather than 63,000, which is grade 58,000 rather than
  // 68,000.
  const annualRemuneration = salaryIncome + annualCommutingAllowance;
  const monthlyCommutingAllowance = annualCommutingAllowance / 12;
  const rawMonthlyRemuneration = annualRemuneration / 12;

  // The grades the premiums were charged on, from the lookups the calculation used.
  const healthBracket = findSMRBracket(rawMonthlyRemuneration);
  const healthSMR = healthBracket.smrAmount;
  const healthGrade = healthBracket.grade;

  const pensionBracket = findPensionBracket(rawMonthlyRemuneration);
  const pensionSMR = pensionBracket.smrAmount;
  const pensionGrade = pensionBracket.grade;

  const householdNHI =
    !isNationalHealthInsurance &&
    results.householdNHIPremiumPaidByTaxpayer !== undefined &&
    results.householdNHIPremiumPaidByTaxpayer > 0 &&
    results.nhiHousehold
      ? results.nhiHousehold
      : undefined;

  return (
    <Box>
      <Typography
        variant="h6"
        sx={{
          mb: 1,
          color: 'primary.main',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          fontSize: isMobile ? '1.1rem' : '1.25rem',
        }}
      >
        <InsuranceIcon sx={{ mr: 1, fontSize: isMobile ? 20 : 24 }} />
        Social Insurance Details
      </Typography>

      {isIncomeBasedProvider ? (
        <>
          {/* For income-based providers, show the income calculation details regardless of employment status */}
          <IncomeOverviewRows results={results} inputs={inputs} />
          <ResultRow
            label="Basic Deduction"
            value={formatJPY(-premiumBaseDeduction)}
            type="default"
          />
          {isNationalHealthInsurance &&
            results.nhiHousehold &&
            results.nhiHousehold.insuredCount > 1 && (
              <>
                <ResultRow
                  label="Taxpayer Calculation Base"
                  value={formatJPY(results.nhiHousehold.taxpayerMember.calculationBase)}
                  type="subtotal"
                />
                <ResultRow
                  label="Other Enrolled Members"
                  value={formatJPY(
                    results.nhiHousehold.calculationBase -
                      results.nhiHousehold.taxpayerMember.calculationBase,
                  )}
                  type="default"
                />
              </>
            )}
          <ResultRow
            label={isNationalHealthInsurance ? 'NHI Calculation Base' : 'Premium Calculation Base'}
            labelSuffix={
              isNationalHealthInsurance ? (
                <DetailedTooltip title="NHI Calculation Base">
                  <NHICalculationBaseTooltip results={results} inputs={inputs} />
                </DetailedTooltip>
              ) : undefined
            }
            value={formatJPY(
              isNationalHealthInsurance && results.nhiHousehold
                ? results.nhiHousehold.calculationBase
                : Math.max(0, results.totalNetIncome - premiumBaseDeduction),
            )}
            type="subtotal"
          />
        </>
      ) : (
        <>
          {/* For Employees' Health Insurance, show the salary info, since that is the basis for calculations */}
          <ResultRow label="Annual Salary Income" value={formatJPY(salaryIncome)} type="header" />
          <ResultRow
            label="Monthly Remuneration"
            labelSuffix={
              monthlyCommutingAllowance > 0 ? (
                <DetailedTooltip title="Monthly Remuneration">
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      Breakdown
                    </Typography>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: '0.9rem',
                        marginBottom: '8px',
                      }}
                    >
                      <tbody>
                        <tr>
                          <td style={{ padding: '2px 0' }}>Base Monthly Salary:</td>
                          <td style={{ padding: '2px 0', textAlign: 'right', fontWeight: 500 }}>
                            {formatJPY(salaryIncome / 12)}
                          </td>
                        </tr>
                        <tr>
                          <td style={{ padding: '2px 0' }}>Monthly Commuting Allowance:</td>
                          <td style={{ padding: '2px 0', textAlign: 'right', fontWeight: 500 }}>
                            {formatJPY(monthlyCommutingAllowance)}
                          </td>
                        </tr>
                        <tr style={{ borderTop: '1px solid #ddd' }}>
                          <td style={{ padding: '4px 0', fontWeight: 600 }}>Total:</td>
                          <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                            {formatJPY(rawMonthlyRemuneration)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      Monthly remuneration includes base salary plus regular allowances (e.g.
                      commuting allowance, housing allowance).
                    </Typography>
                  </Box>
                </DetailedTooltip>
              ) : (
                <SimpleTooltip>
                  Monthly remuneration includes base salary plus regular allowances (such as
                  commuting or housing allowance). Enter allowances in the advanced income mode.
                </SimpleTooltip>
              )
            }
            value={formatJPY(rawMonthlyRemuneration)}
            type="default"
          />
          {bonusIncome > 0 && (
            <ResultRow label="Annual Bonus Income" value={formatJPY(bonusIncome)} type="default" />
          )}
        </>
      )}

      {/* For taxpayers on non-NHI systems (e.g. EHI) whose household members are on NHI,
          show the Household NHI Calculation Base alongside income and remuneration */}
      {householdNHI && (
        <ResultRow
          label="NHI Calculation Base"
          labelSuffix={
            <DetailedTooltip title="NHI Calculation Base">
              <NHICalculationBaseTooltip results={results} inputs={inputs} />
            </DetailedTooltip>
          }
          value={formatJPY(householdNHI.calculationBase)}
          type="default"
        />
      )}

      <HealthInsuranceSection
        results={results}
        inputs={inputs}
        isLatterStage={isLatterStage}
        isNationalHealthInsurance={isNationalHealthInsurance}
        householdNHI={householdNHI}
        rawMonthlyRemuneration={rawMonthlyRemuneration}
        healthSMR={healthSMR}
        healthGrade={healthGrade}
        healthInsuranceBreakdown={healthInsuranceBreakdown}
        capStatus={capStatus}
        isMobile={isMobile}
      />

      <PensionSection
        results={results}
        inputs={inputs}
        bonuses={bonuses}
        isLatterStage={isLatterStage}
        isNationalHealthInsurance={isNationalHealthInsurance}
        rawMonthlyRemuneration={rawMonthlyRemuneration}
        pensionSMR={pensionSMR}
        pensionGrade={pensionGrade}
        capStatus={capStatus}
        isMobile={isMobile}
        showFamilyPensionBreakdown={showFamilyPensionBreakdown}
        onToggleFamilyPensionBreakdown={() => setShowFamilyPensionBreakdown(open => !open)}
      />

      {/* Long-term Care Insurance (第1号被保険者, ages 65+) */}
      {results.longTermCareCategory1Premium !== undefined && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
            Age 65+ Long-term Care Insurance
            <DetailedTooltip title="Age 65+ Long-term Care Insurance" icon={SIMPLE_TOOLTIP_ICON}>
              <LongTermCareCategory1PremiumTooltip
                estimate={results.longTermCareCategory1Estimate}
              />
            </DetailedTooltip>
          </Typography>
          <ResultRow
            label={
              results.longTermCareCategory1Estimate ? 'Estimated Annual Premium' : 'Annual Premium'
            }
            value={`${results.longTermCareCategory1Estimate ? '≈ ' : ''}${formatJPY(
              results.longTermCareCategory1Premium,
            )}`}
            type="subtotal"
          />
        </Box>
      )}

      {/* Employment Insurance */}
      {results.hasEmploymentIncome && (
        <Box sx={{ mt: 1 }}>
          <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
            Employment Insurance
            <DetailedTooltip title="Employment Insurance" icon={SIMPLE_TOOLTIP_ICON}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                雇用保険
              </Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Insurance for unemployment and work-related benefits. This amount includes only the
                employment insurance premium paid by the employee. The rate is applied to the gross
                salary. The employer also contributes to employment insurance separately.
              </Typography>
              <SourceLinks
                sources={[
                  {
                    href: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html',
                    label: 'Employment Insurance Premium Rate (MHLW)',
                  },
                ]}
              />
            </DetailedTooltip>
          </Typography>
          <ResultRow
            label="Salary Premium"
            value={formatJPY(
              (results.employmentInsurance ?? 0) - (results.employmentInsuranceOnBonus ?? 0),
            )}
            type="indented"
            labelSuffix={
              <SalaryBreakdownTooltip annualWage={annualRemuneration} year={inputs.incomeYear} />
            }
          />
          {results.employmentInsuranceOnBonus !== undefined &&
            results.employmentInsuranceOnBonus > 0 && (
              <ResultRow
                label="Bonus Premium"
                value={formatJPY(results.employmentInsuranceOnBonus)}
                type="indented"
                labelSuffix={<BonusBreakdownTooltip bonuses={bonuses} year={inputs.incomeYear} />}
              />
            )}
          <ResultRow
            label="Annual Premium"
            value={formatJPY(results.employmentInsurance ?? 0)}
            type="subtotal"
          />
        </Box>
      )}

      {/* Total */}
      <Box sx={{ mt: 2 }}>
        <ResultRow
          label="Annual Social Insurance"
          value={formatJPY(totalSocialInsurance)}
          type="total"
        />
      </Box>
    </Box>
  );
};

export default SocialInsuranceTab;
