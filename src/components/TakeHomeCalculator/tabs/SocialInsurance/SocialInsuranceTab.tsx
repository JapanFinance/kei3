// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import InsuranceIcon from '@mui/icons-material/HealthAndSafety';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useState } from 'react';

import { getCustomProviderRates } from '../../../../data/employeesHealthInsurance/providerRates';
import { findSMRBracket } from '../../../../data/employeesHealthInsurance/smrBrackets';
import { RELATIONSHIPS } from '../../../../types/dependents';
import {
  NATIONAL_HEALTH_INSURANCE_ID,
  CUSTOM_PROVIDER_ID,
  LATTER_STAGE_ELDERLY_ID,
} from '../../../../types/healthInsurance';
import type { BonusIncomeStream } from '../../../../types/incomeStreams';
import type { TakeHomeInputs, TakeHomeResults } from '../../../../types/tax';
import {
  isLongTermCareCategory2Insured,
  isSubjectToEmployeesPension,
  isSubjectToNationalPension,
} from '../../../../types/taxpayerAge';
import { detectCaps, type CapStatus } from '../../../../utils/capDetection';
import { formatJPY } from '../../../../utils/formatters';
import { calculateEmployeesHealthInsuranceBonusBreakdown } from '../../../../utils/healthInsuranceCalculator';
import {
  calculatePensionBonusBreakdown,
  findPensionBracket,
} from '../../../../utils/pensionCalculator';
import { totalSocialInsurancePaid } from '../../../../utils/taxCalculations';
import { CapIndicator } from '../../../ui/CapIndicator';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip, SimpleTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import AnnualIncomeTooltip from '../shared/AnnualIncomeTooltip';
import IncomeOverviewRows from '../shared/IncomeOverview/IncomeOverviewRows';
import { SalaryBreakdownTooltip, BonusBreakdownTooltip } from './EmploymentInsuranceRateTooltip';
import HealthInsuranceBonusTooltip from './HealthInsuranceBonusTooltip';
import HealthInsurancePremiumTooltip, {
  NHIPortionTooltip,
  NHICalculationBaseTooltip,
} from './HealthInsurancePremiumTooltip';
import LatterStageElderlyPremiumTooltip from './LatterStageElderlyPremiumTooltip';
import LongTermCareCategory1PremiumTooltip from './LongTermCareCategory1PremiumTooltip';
import NationalPensionTooltip from './NationalPensionTooltip';
import PensionBonusTooltip from './PensionBonusTooltip';
import PensionPremiumTooltip from './PensionPremiumTooltip';

type PensionKind = 'latterStageElderly' | 'nationalPension' | 'employeesPension';

interface PensionSectionCopy {
  title: string;
  /** Note for the annual row when no contribution is due at the selected age. */
  noContributionNote?: string;
}

const PENSION_SECTION_COPY: Record<PensionKind, PensionSectionCopy> = {
  latterStageElderly: {
    title: 'Pension',
    noContributionNote:
      "At the selected age there are no compulsory pension contributions: Employees' Pension (厚生年金保険) enrollment ends at age 70 and National Pension (国民年金) enrollment at age 60.",
  },
  nationalPension: {
    title: 'National Pension',
    noContributionNote:
      'At the selected age there is no compulsory National Pension (国民年金) contribution: enrollment covers ages 20-59.',
  },
  employeesPension: {
    title: "Employees' Pension",
  },
};

const FAMILY_NATIONAL_PENSION_ID = 'family-national-pension-breakdown';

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

  const nationalPensionDue = isSubjectToNationalPension(inputs.ageRange);
  const employeesPensionDue = isSubjectToEmployeesPension(inputs.ageRange);

  const pensionCopy =
    PENSION_SECTION_COPY[
      isLatterStage
        ? 'latterStageElderly'
        : isNationalHealthInsurance
          ? 'nationalPension'
          : 'employeesPension'
    ];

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
      {!isNationalHealthInsurance &&
        results.householdNHIPremiumPaidByTaxpayer !== undefined &&
        results.householdNHIPremiumPaidByTaxpayer > 0 &&
        results.nhiHousehold && (
          <ResultRow
            label="NHI Calculation Base"
            labelSuffix={
              <DetailedTooltip title="NHI Calculation Base">
                <NHICalculationBaseTooltip results={results} inputs={inputs} />
              </DetailedTooltip>
            }
            value={formatJPY(results.nhiHousehold.calculationBase)}
            type="default"
          />
        )}

      {/* Health Insurance */}
      <Box sx={{ mt: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
            {isLatterStage
              ? 'Medical System for the Elderly (75+)'
              : isNationalHealthInsurance
                ? 'National Health Insurance'
                : "Employees' Health Insurance"}
            {isNationalHealthInsurance && (
              <DetailedTooltip title="Health Insurance Premium" icon={SIMPLE_TOOLTIP_ICON}>
                <HealthInsurancePremiumTooltip
                  inputs={inputs}
                  monthlyRemuneration={rawMonthlyRemuneration}
                  standardMonthlyRemuneration={healthSMR}
                />
              </DetailedTooltip>
            )}
            {isLatterStage && (
              <DetailedTooltip
                title="Medical System for the Elderly Premium"
                icon={SIMPLE_TOOLTIP_ICON}
              >
                <LatterStageElderlyPremiumTooltip />
              </DetailedTooltip>
            )}
          </Typography>
        </Box>
        {isLatterStage ? (
          <>
            <ResultRow
              label="Medical Portion"
              labelSuffix={
                capStatus.healthInsuranceCapped ? (
                  <CapIndicator
                    capStatus={capStatus}
                    contributionType="health insurance"
                    iconOnly={isMobile}
                  />
                ) : undefined
              }
              value={formatJPY(results.latterStageBreakdown?.medicalPortion ?? 0)}
              type="indented"
            />
            {results.latterStageBreakdown !== undefined &&
              results.latterStageBreakdown.childSupportPortion > 0 && (
                <ResultRow
                  label="Child Support Portion"
                  value={formatJPY(results.latterStageBreakdown.childSupportPortion)}
                  type="indented"
                />
              )}
            <ResultRow
              label="Annual Premium"
              value={formatJPY(results.healthInsurance)}
              type="subtotal"
            />
          </>
        ) : isNationalHealthInsurance ? (
          <>
            {results.nhiHousehold &&
              (results.nhiHousehold.insuredCount > 1 ||
                results.nhiHousehold.paymentAttribution === 'none') && (
                <Typography
                  variant="caption"
                  sx={{ color: 'text.secondary', display: 'block', mb: 1 }}
                >
                  Household: {results.nhiHousehold.insuredCount} insured member(s)
                  {results.nhiHousehold.paymentAttribution === 'none'
                    ? ' (Paid separately / not by taxpayer)'
                    : ''}
                </Typography>
              )}
            <ResultRow
              label="Medical Portion"
              labelSuffix={
                <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                  <DetailedTooltip title="🏥 Medical Portion (医療分)">
                    <NHIPortionTooltip portion="medical" results={results} inputs={inputs} />
                  </DetailedTooltip>
                  {capStatus.healthInsuranceCapDetails?.medicalCapped && (
                    <CapIndicator
                      capStatus={capStatus}
                      iconOnly
                      contributionType="medical portion"
                    />
                  )}
                </Box>
              }
              value={formatJPY(results.nhiBreakdown?.medicalPortion ?? 0)}
              type="indented"
            />
            <ResultRow
              label="Elderly Support Portion"
              labelSuffix={
                <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                  <DetailedTooltip title="👥 Elderly Support Portion (後期高齢者支援金分)">
                    <NHIPortionTooltip portion="elderlySupport" results={results} inputs={inputs} />
                  </DetailedTooltip>
                  {capStatus.healthInsuranceCapDetails?.supportCapped && (
                    <CapIndicator
                      capStatus={capStatus}
                      iconOnly
                      contributionType="elderly support portion"
                    />
                  )}
                </Box>
              }
              value={formatJPY(results.nhiBreakdown?.elderlySupportPortion ?? 0)}
              type="indented"
            />
            {(results.nhiHousehold?.householdPortions.longTermCare ??
              results.nhiBreakdown?.longTermCarePortion ??
              0) > 0 && (
              <ResultRow
                label="Long-term Care Portion"
                labelSuffix={
                  <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                    <DetailedTooltip title="🏠 Long-Term Care Portion (介護分)">
                      <NHIPortionTooltip portion="longTermCare" results={results} inputs={inputs} />
                    </DetailedTooltip>
                    {capStatus.healthInsuranceCapDetails?.ltcCapped && (
                      <CapIndicator
                        capStatus={capStatus}
                        iconOnly
                        contributionType="long-term care portion"
                      />
                    )}
                  </Box>
                }
                value={formatJPY(results.nhiBreakdown?.longTermCarePortion ?? 0)}
                type="indented"
              />
            )}
            {(results.nhiHousehold?.householdPortions.childSupport ??
              results.nhiBreakdown?.childSupportPortion ??
              0) > 0 && (
              <ResultRow
                label="Child Support Portion"
                labelSuffix={
                  <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                    <DetailedTooltip title="👶 Child Support Portion (子ども・子育て支援納付金分)">
                      <NHIPortionTooltip portion="childSupport" results={results} inputs={inputs} />
                    </DetailedTooltip>
                    {capStatus.healthInsuranceCapDetails?.childSupportCapped && (
                      <CapIndicator
                        capStatus={capStatus}
                        iconOnly
                        contributionType="child support portion"
                      />
                    )}
                  </Box>
                }
                value={formatJPY(results.nhiBreakdown?.childSupportPortion ?? 0)}
                type="indented"
              />
            )}
            <ResultRow
              label="Annual Premium"
              value={formatJPY(results.healthInsurance)}
              type="subtotal"
            />
          </>
        ) : (
          // Employee Health Insurance
          <>
            <ResultRow
              label="Salary Premium"
              sublabel={`(SMR Grade ${healthGrade})`}
              labelSuffix={
                <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                  <DetailedTooltip title="Health Insurance Premium">
                    <HealthInsurancePremiumTooltip
                      inputs={inputs}
                      monthlyRemuneration={rawMonthlyRemuneration}
                      standardMonthlyRemuneration={healthSMR}
                    />
                  </DetailedTooltip>
                  {capStatus.healthInsuranceCapped && (
                    <CapIndicator
                      capStatus={capStatus}
                      contributionType="health insurance"
                      iconOnly={isMobile}
                    />
                  )}
                </Box>
              }
              value={formatJPY(results.healthInsurance - (results.healthInsuranceOnBonus ?? 0))}
              type="indented"
            />
            {results.healthInsuranceOnBonus !== undefined && results.healthInsuranceOnBonus > 0 && (
              <ResultRow
                label="Bonus Premium"
                labelSuffix={
                  <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                    <DetailedTooltip title="Bonus Health Insurance Premium">
                      <HealthInsuranceBonusTooltip
                        inputs={inputs}
                        breakdown={healthInsuranceBreakdown}
                      />
                    </DetailedTooltip>
                    {capStatus.healthInsuranceBonusCapped && (
                      <CapIndicator
                        capStatus={capStatus}
                        contributionType="health insurance bonus"
                        iconOnly={isMobile}
                      />
                    )}
                  </Box>
                }
                value={formatJPY(results.healthInsuranceOnBonus)}
                type="indented"
              />
            )}
            <ResultRow
              label="Annual Premium"
              value={formatJPY(results.healthInsurance)}
              type="subtotal"
            />
          </>
        )}
      </Box>

      {/* Household National Health Insurance (when taxpayer is not on NHI but pays for household) */}
      {!isNationalHealthInsurance &&
        results.householdNHIPremiumPaidByTaxpayer !== undefined &&
        results.householdNHIPremiumPaidByTaxpayer > 0 &&
        results.nhiHousehold &&
        (() => {
          const portions = results.nhiHousehold.householdPortions;
          const caps = results.nhiHousehold.householdCaps;
          const householdCapStatus: CapStatus = {
            healthInsuranceCapped:
              caps.medicalCapped ||
              caps.elderlySupportCapped ||
              caps.longTermCareCapped ||
              caps.childSupportCapped,
            pensionCapped: false,
            pensionFixed: true,
            healthInsuranceBonusCapped: false,
            healthInsuranceCapDetails: {
              medicalCapped: caps.medicalCapped,
              supportCapped: caps.elderlySupportCapped,
              ltcCapped: caps.longTermCareCapped,
              childSupportCapped: caps.childSupportCapped,
            },
          };

          return (
            <Box sx={{ mt: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  National Health Insurance
                </Typography>
              </Box>
              <Typography
                variant="caption"
                sx={{ color: 'text.secondary', display: 'block', mb: 1 }}
              >
                Household: {results.nhiHousehold.insuredCount} insured member(s) (
                {results.nhiHousehold.effectiveRegion})
              </Typography>
              {portions.medical > 0 && (
                <ResultRow
                  label="Medical Portion"
                  labelSuffix={
                    <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                      <DetailedTooltip title="🏥 Medical Portion (医療分)">
                        <NHIPortionTooltip portion="medical" results={results} inputs={inputs} />
                      </DetailedTooltip>
                      {caps.medicalCapped && (
                        <CapIndicator
                          capStatus={householdCapStatus}
                          iconOnly
                          contributionType="medical portion"
                        />
                      )}
                    </Box>
                  }
                  value={formatJPY(portions.medical)}
                  type="indented"
                />
              )}
              {portions.elderlySupport > 0 && (
                <ResultRow
                  label="Elderly Support Portion"
                  labelSuffix={
                    <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                      <DetailedTooltip title="👥 Elderly Support Portion (後期高齢者支援金分)">
                        <NHIPortionTooltip
                          portion="elderlySupport"
                          results={results}
                          inputs={inputs}
                        />
                      </DetailedTooltip>
                      {caps.elderlySupportCapped && (
                        <CapIndicator
                          capStatus={householdCapStatus}
                          iconOnly
                          contributionType="elderly support portion"
                        />
                      )}
                    </Box>
                  }
                  value={formatJPY(portions.elderlySupport)}
                  type="indented"
                />
              )}
              {portions.longTermCare > 0 && (
                <ResultRow
                  label="Long-term Care Portion"
                  labelSuffix={
                    <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                      <DetailedTooltip title="🏠 Long-Term Care Portion (介護分)">
                        <NHIPortionTooltip
                          portion="longTermCare"
                          results={results}
                          inputs={inputs}
                        />
                      </DetailedTooltip>
                      {caps.longTermCareCapped && (
                        <CapIndicator
                          capStatus={householdCapStatus}
                          iconOnly
                          contributionType="long-term care portion"
                        />
                      )}
                    </Box>
                  }
                  value={formatJPY(portions.longTermCare)}
                  type="indented"
                />
              )}
              {portions.childSupport > 0 && (
                <ResultRow
                  label="Child Support Portion"
                  labelSuffix={
                    <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                      <DetailedTooltip title="👶 Child Support Portion (子ども・子育て支援納付金分)">
                        <NHIPortionTooltip
                          portion="childSupport"
                          results={results}
                          inputs={inputs}
                        />
                      </DetailedTooltip>
                      {caps.childSupportCapped && (
                        <CapIndicator
                          capStatus={householdCapStatus}
                          iconOnly
                          contributionType="child support portion"
                        />
                      )}
                    </Box>
                  }
                  value={formatJPY(portions.childSupport)}
                  type="indented"
                />
              )}
              <ResultRow
                label="Household NHI Premium"
                value={formatJPY(results.householdNHIPremiumPaidByTaxpayer)}
                type="subtotal"
              />
            </Box>
          );
        })()}

      {/* Pension Payments */}
      {(() => {
        const familyBreakdown = results.familyNationalPensionBreakdown;
        const familyTotal = results.familyNationalPension;
        const hasFamilyNationalPension =
          familyTotal !== undefined &&
          familyTotal > 0 &&
          familyBreakdown !== undefined &&
          familyBreakdown.length > 0;

        const taxpayerPensionTooltip =
          !(isNationalHealthInsurance && nationalPensionDue) &&
          pensionCopy.noContributionNote !== undefined ? (
            <SimpleTooltip>{pensionCopy.noContributionNote}</SimpleTooltip>
          ) : undefined;

        const familyNationalPensionRows = hasFamilyNationalPension
          ? (() => {
              const counts = new Map<string, number>();
              for (const item of familyBreakdown) {
                counts.set(item.relationship, (counts.get(item.relationship) ?? 0) + 1);
              }
              const indices = new Map<string, number>();

              return (
                <>
                  <ResultRow
                    label="Family"
                    disclosure={{
                      expanded: showFamilyPensionBreakdown,
                      onToggle: () => setShowFamilyPensionBreakdown(open => !open),
                      controlsId: FAMILY_NATIONAL_PENSION_ID,
                    }}
                    labelSuffix={
                      <DetailedTooltip title="Family National Pension" icon={SIMPLE_TOOLTIP_ICON}>
                        <Typography variant="body2" sx={{ mb: 1, fontSize: '0.85rem' }}>
                          Contributions actually paid on behalf of a spouse or relative who shares
                          living expenses (生計を一にする配偶者その他の親族) are deductible under
                          the Social Insurance Deduction (社会保険料控除). Living at the same
                          registered address is not required (e.g. a university student living apart
                          qualifies).
                        </Typography>
                        <Typography variant="body2" sx={{ mb: 1, fontSize: '0.85rem' }}>
                          Each family member's amount reflects either the standard full-year
                          Category 1 contribution or the custom amount entered in the Household
                          dialog (e.g. for partial-year enrollment, advance payments (前納),
                          additional pension (付加保険料), or back-payments (追納)). Claiming the
                          deduction requires attaching the deduction certificate
                          (社会保険料（国民年金保険料）控除証明書) at year-end adjustment or tax
                          filing.
                        </Typography>
                        <SourceLinks
                          sources={[
                            {
                              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm',
                              label:
                                'NTA: Social Insurance Deduction (国税庁: 社会保険料控除 No.1130)',
                            },
                          ]}
                        />
                      </DetailedTooltip>
                    }
                    value={formatJPY(familyTotal)}
                    type="indented"
                  />
                  <Collapse in={showFamilyPensionBreakdown} id={FAMILY_NATIONAL_PENSION_ID}>
                    <Box sx={{ mb: 0.5 }}>
                      {familyBreakdown.map(item => {
                        const baseLabel =
                          RELATIONSHIPS.find(r => r.value === item.relationship)?.label ??
                          item.relationship;
                        const totalForRel = counts.get(item.relationship) ?? 1;
                        const nextIdx = (indices.get(item.relationship) ?? 0) + 1;
                        indices.set(item.relationship, nextIdx);
                        const memberLabel = totalForRel > 1 ? `${baseLabel} ${nextIdx}` : baseLabel;

                        return (
                          <ResultRow
                            key={item.id}
                            label={item.isCustomAmount ? `${memberLabel} (custom)` : memberLabel}
                            value={formatJPY(item.amount)}
                            type="detail"
                          />
                        );
                      })}
                    </Box>
                  </Collapse>
                </>
              );
            })()
          : null;

        return (
          <>
            <Box sx={{ mt: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  {pensionCopy.title}
                  {isNationalHealthInsurance &&
                    (nationalPensionDue || hasFamilyNationalPension) && (
                      <DetailedTooltip title="Pension Contribution" icon={SIMPLE_TOOLTIP_ICON}>
                        <NationalPensionTooltip
                          year={inputs.incomeYear}
                          exemption={results.nationalPensionExemption}
                        />
                      </DetailedTooltip>
                    )}
                </Typography>
              </Box>
              {!isIncomeBasedProvider && (
                <ResultRow
                  label="Monthly Contribution"
                  sublabel={employeesPensionDue ? `(SMR Grade ${pensionGrade})` : undefined}
                  labelSuffix={
                    employeesPensionDue ? (
                      <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                        <DetailedTooltip title="Pension Contribution">
                          <PensionPremiumTooltip
                            inputs={inputs}
                            monthlyRemuneration={rawMonthlyRemuneration}
                            standardMonthlyRemuneration={pensionSMR}
                          />
                        </DetailedTooltip>
                        {(capStatus.pensionCapped || capStatus.pensionFixed) && (
                          <CapIndicator
                            capStatus={capStatus}
                            contributionType="pension"
                            iconOnly={isMobile}
                          />
                        )}
                      </Box>
                    ) : (
                      <SimpleTooltip>
                        At the selected age there is no compulsory Employees' Pension (厚生年金保険)
                        contribution: enrollment ends at age 70.
                      </SimpleTooltip>
                    )
                  }
                  value={formatJPY(
                    Math.round((results.pensionPayments - (results.pensionOnBonus ?? 0)) / 12),
                  )}
                  type="indented"
                />
              )}
              {results.pensionOnBonus !== undefined && results.pensionOnBonus > 0 && (
                <ResultRow
                  label="Bonus Contribution"
                  labelSuffix={
                    <DetailedTooltip title="Bonus Pension Contribution">
                      <PensionBonusTooltip breakdown={calculatePensionBonusBreakdown(bonuses)} />
                    </DetailedTooltip>
                  }
                  value={formatJPY(results.pensionOnBonus)}
                  type="indented"
                />
              )}
              {isNationalHealthInsurance && hasFamilyNationalPension ? (
                <>
                  <ResultRow
                    label="Taxpayer"
                    labelSuffix={taxpayerPensionTooltip}
                    value={formatJPY(results.pensionPayments)}
                    type="indented"
                  />
                  {familyNationalPensionRows}
                  <ResultRow
                    label="Annual Contribution"
                    value={formatJPY(results.pensionPayments + familyTotal)}
                    type="subtotal"
                  />
                </>
              ) : (
                <ResultRow
                  label="Annual Contribution"
                  labelSuffix={taxpayerPensionTooltip}
                  value={formatJPY(results.pensionPayments)}
                  type="subtotal"
                />
              )}
            </Box>

            {!isNationalHealthInsurance && hasFamilyNationalPension && (
              <Box sx={{ mt: 1 }}>
                <Typography variant="h6" sx={{ fontSize: '1.1rem', fontWeight: 600 }}>
                  National Pension
                  <DetailedTooltip title="Pension Contribution" icon={SIMPLE_TOOLTIP_ICON}>
                    <NationalPensionTooltip year={inputs.incomeYear} />
                  </DetailedTooltip>
                </Typography>
                {familyNationalPensionRows}
                <ResultRow
                  label="Annual Contribution"
                  value={formatJPY(familyTotal)}
                  type="subtotal"
                />
              </Box>
            )}
          </>
        );
      })()}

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
