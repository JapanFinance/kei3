// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Typography from '@mui/material/Typography';
import React from 'react';

import { RELATIONSHIPS } from '../../../../types/dependents';
import type { BonusIncomeStream } from '../../../../types/incomeStreams';
import type { TakeHomeInputs, TakeHomeResults } from '../../../../types/tax';
import {
  isSubjectToEmployeesPension,
  isSubjectToNationalPension,
} from '../../../../types/taxpayerAge';
import type { CapStatus } from '../../../../utils/capDetection';
import { formatJPY } from '../../../../utils/formatters';
import {
  calculatePensionBonusBreakdown,
  type StandardMonthlyRemunerationBracket,
} from '../../../../utils/pensionCalculator';
import { CapIndicator } from '../../../ui/CapIndicator';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip, SimpleTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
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

interface PensionSectionProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
  bonuses: BonusIncomeStream[];
  isLatterStage: boolean;
  isNationalHealthInsurance: boolean;
  rawMonthlyRemuneration: number;
  pensionBrackets: readonly StandardMonthlyRemunerationBracket[];
  capStatus: CapStatus;
  isMobile: boolean;
  showFamilyPensionBreakdown: boolean;
  onToggleFamilyPensionBreakdown: () => void;
}

export const PensionSection: React.FC<PensionSectionProps> = ({
  results,
  inputs,
  bonuses,
  isLatterStage,
  isNationalHealthInsurance,
  rawMonthlyRemuneration,
  pensionBrackets,
  capStatus,
  isMobile,
  showFamilyPensionBreakdown,
  onToggleFamilyPensionBreakdown,
}) => {
  const isIncomeBasedProvider = isNationalHealthInsurance || isLatterStage;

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

  const familyBreakdown = results.familyNationalPensionBreakdown;
  const familyTotal = results.familyNationalPension;
  const hasFamilyNationalPension =
    familyTotal !== undefined &&
    familyTotal > 0 &&
    familyBreakdown !== undefined &&
    familyBreakdown.length > 0;

  const firstPensionBracket = pensionBrackets[0]!;
  const lastPensionBracket = pensionBrackets[pensionBrackets.length - 1]!;
  const pensionGradeSublabel =
    firstPensionBracket.grade === lastPensionBracket.grade
      ? `(SMR Grade ${firstPensionBracket.grade})`
      : `(SMR Grade ${firstPensionBracket.grade} → ${lastPensionBracket.grade})`;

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
                onToggle: onToggleFamilyPensionBreakdown,
                controlsId: FAMILY_NATIONAL_PENSION_ID,
              }}
              labelSuffix={
                <DetailedTooltip title="Family National Pension" icon={SIMPLE_TOOLTIP_ICON}>
                  <Typography variant="body2" sx={{ mb: 1, fontSize: '0.85rem' }}>
                    Contributions actually paid on behalf of a spouse or relative who shares living
                    expenses (生計を一にする配偶者その他の親族) are deductible under the Social
                    Insurance Deduction (社会保険料控除). Living at the same registered address is
                    not required (e.g. a university student living apart qualifies).
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1, fontSize: '0.85rem' }}>
                    Each family member's amount reflects either the standard full-year Category 1
                    contribution or the custom amount entered in the Household dialog (e.g. for
                    partial-year enrollment, advance payments (前納), additional pension
                    (付加保険料), or back-payments (追納)). Claiming the deduction requires
                    attaching the deduction certificate (社会保険料（国民年金保険料）控除証明書) at
                    year-end adjustment or tax filing.
                  </Typography>
                  <SourceLinks
                    sources={[
                      {
                        href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm',
                        label: 'NTA: Social Insurance Deduction (国税庁: 社会保険料控除 No.1130)',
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
            {isNationalHealthInsurance && (nationalPensionDue || hasFamilyNationalPension) && (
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
            sublabel={employeesPensionDue ? pensionGradeSublabel : undefined}
            labelSuffix={
              employeesPensionDue ? (
                <Box component="span" sx={{ display: 'flex', alignItems: 'center' }}>
                  <DetailedTooltip title="Pension Contribution">
                    <PensionPremiumTooltip
                      inputs={inputs}
                      monthlyRemuneration={rawMonthlyRemuneration}
                      pensionBrackets={pensionBrackets}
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
          <ResultRow label="Annual Contribution" value={formatJPY(familyTotal)} type="subtotal" />
        </Box>
      )}
    </>
  );
};
