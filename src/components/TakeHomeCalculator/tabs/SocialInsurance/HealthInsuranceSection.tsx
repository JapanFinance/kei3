// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { TakeHomeInputs, TakeHomeResults } from '../../../../types/tax';
import type { CapStatus } from '../../../../utils/capDetection';
import { formatJPY } from '../../../../utils/formatters';
import type {
  EmployeesHealthInsuranceBonusBreakdownItem,
  NationalHealthInsurancePortionKey,
} from '../../../../utils/healthInsuranceCalculator';
import { CapIndicator } from '../../../ui/CapIndicator';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import { DetailedTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import HealthInsuranceBonusTooltip from './HealthInsuranceBonusTooltip';
import HealthInsurancePremiumTooltip from './HealthInsurancePremiumTooltip';
import LatterStageElderlyPremiumTooltip from './LatterStageElderlyPremiumTooltip';
import { NHIPortionTooltip } from './NHIPortionTooltip';

const NHI_PORTION_META: readonly {
  portion: NationalHealthInsurancePortionKey;
  label: string;
  tooltipTitle: string;
  capContributionType:
    | 'medical portion'
    | 'elderly support portion'
    | 'long-term care portion'
    | 'child support portion';
}[] = [
  {
    portion: 'medical',
    label: 'Medical Portion',
    tooltipTitle: '🏥 Medical Portion (医療分)',
    capContributionType: 'medical portion',
  },
  {
    portion: 'elderlySupport',
    label: 'Elderly Support Portion',
    tooltipTitle: '👥 Elderly Support Portion (後期高齢者支援金分)',
    capContributionType: 'elderly support portion',
  },
  {
    portion: 'longTermCare',
    label: 'Long-term Care Portion',
    tooltipTitle: '🏠 Long-Term Care Portion (介護分)',
    capContributionType: 'long-term care portion',
  },
  {
    portion: 'childSupport',
    label: 'Child Support Portion',
    tooltipTitle: '👶 Child Support Portion (子ども・子育て支援納付金分)',
    capContributionType: 'child support portion',
  },
];

type NHIPortionValues = Record<
  NationalHealthInsurancePortionKey,
  { value: number; show: boolean; capped: boolean }
>;

const NHIPortionRows: React.FC<{
  rows: NHIPortionValues;
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
  capStatus: CapStatus;
}> = ({ rows, results, inputs, capStatus }) => (
  <>
    {NHI_PORTION_META.map(meta => {
      const row = rows[meta.portion];
      return (
        row.show && (
          <ResultRow
            key={meta.portion}
            label={meta.label}
            labelSuffix={
              <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                <DetailedTooltip title={meta.tooltipTitle}>
                  <NHIPortionTooltip portion={meta.portion} results={results} inputs={inputs} />
                </DetailedTooltip>
                {row.capped && (
                  <CapIndicator
                    capStatus={capStatus}
                    iconOnly
                    contributionType={meta.capContributionType}
                  />
                )}
              </Box>
            }
            value={formatJPY(row.value)}
            type="indented"
          />
        )
      );
    })}
  </>
);

interface HealthInsuranceSectionProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
  isLatterStage: boolean;
  isNationalHealthInsurance: boolean;
  householdNHI: TakeHomeResults['nhiHousehold'];
  rawMonthlyRemuneration: number;
  healthSMR: number;
  healthGrade: number;
  healthInsuranceBreakdown: EmployeesHealthInsuranceBonusBreakdownItem[] | undefined;
  capStatus: CapStatus;
  isMobile: boolean;
}

export const HealthInsuranceSection: React.FC<HealthInsuranceSectionProps> = ({
  results,
  inputs,
  isLatterStage,
  isNationalHealthInsurance,
  householdNHI,
  rawMonthlyRemuneration,
  healthSMR,
  healthGrade,
  healthInsuranceBreakdown,
  capStatus,
  isMobile,
}) => {
  return (
    <>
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
            <NHIPortionRows
              rows={{
                medical: {
                  value: results.nhiBreakdown?.medicalPortion ?? 0,
                  show: true,
                  capped: Boolean(capStatus.healthInsuranceCapDetails?.medicalCapped),
                },
                elderlySupport: {
                  value: results.nhiBreakdown?.elderlySupportPortion ?? 0,
                  show: true,
                  capped: Boolean(capStatus.healthInsuranceCapDetails?.supportCapped),
                },
                longTermCare: {
                  value: results.nhiBreakdown?.longTermCarePortion ?? 0,
                  show:
                    (results.nhiHousehold?.householdPortions.longTermCare ??
                      results.nhiBreakdown?.longTermCarePortion ??
                      0) > 0,
                  capped: Boolean(capStatus.healthInsuranceCapDetails?.ltcCapped),
                },
                childSupport: {
                  value: results.nhiBreakdown?.childSupportPortion ?? 0,
                  show:
                    (results.nhiHousehold?.householdPortions.childSupport ??
                      results.nhiBreakdown?.childSupportPortion ??
                      0) > 0,
                  capped: Boolean(capStatus.healthInsuranceCapDetails?.childSupportCapped),
                },
              }}
              results={results}
              inputs={inputs}
              capStatus={capStatus}
            />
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
      {householdNHI &&
        (() => {
          const portions = householdNHI.householdPortions;
          const caps = householdNHI.householdCaps;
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

          const householdRows: NHIPortionValues = {
            medical: {
              value: portions.medical,
              show: portions.medical > 0,
              capped: caps.medicalCapped,
            },
            elderlySupport: {
              value: portions.elderlySupport,
              show: portions.elderlySupport > 0,
              capped: caps.elderlySupportCapped,
            },
            longTermCare: {
              value: portions.longTermCare,
              show: portions.longTermCare > 0,
              capped: caps.longTermCareCapped,
            },
            childSupport: {
              value: portions.childSupport,
              show: portions.childSupport > 0,
              capped: caps.childSupportCapped,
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
                Household: {householdNHI.insuredCount} insured member(s) (
                {householdNHI.effectiveRegion})
              </Typography>
              <NHIPortionRows
                rows={householdRows}
                results={results}
                inputs={inputs}
                capStatus={householdCapStatus}
              />
              <ResultRow
                label="Household NHI Premium"
                value={formatJPY(results.householdNHIPremiumPaidByTaxpayer ?? 0)}
                type="subtotal"
              />
            </Box>
          );
        })()}
    </>
  );
};
