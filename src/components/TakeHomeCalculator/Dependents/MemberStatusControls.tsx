// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import React from 'react';

import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks from '../../ui/SourceLinks';
import { DetailedTooltip } from '../../ui/Tooltips';

interface SameRegisteredAddressSwitchProps {
  checked: boolean;
  isSpouse: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Shared "Same registered address" (住民票上の同一世帯) toggle with statutory NHI & cohabitation
 * deduction guidance tailored for a spouse or non-spouse dependent.
 */
export const SameRegisteredAddressSwitch: React.FC<SameRegisteredAddressSwitchProps> = ({
  checked,
  isSpouse,
  onChange,
}) => (
  <FormControlLabel
    control={<Switch checked={checked} onChange={e => onChange(e.target.checked)} />}
    label={
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        Same registered address
        <DetailedTooltip title="Same Municipal Household (同一世帯)" icon={SIMPLE_TOOLTIP_ICON}>
          <Typography variant="body2" sx={{ mb: 1 }}>
            Registered under the same municipal resident record (住民票上の同一世帯).
          </Typography>
          {isSpouse ? (
            <>
              <Typography variant="body2" sx={{ mb: 1 }}>
                National Health Insurance (国民健康保険) calculates premiums across all enrolled
                members registered in the same household.
              </Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Uncheck if registered at a separate address (e.g. for work relocation). Spousal tax
                deductions are not affected as long as living expenses are shared.
              </Typography>
            </>
          ) : (
            <>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Determines whether National Health Insurance calculations can include this person
                and their income.
              </Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Also qualifies elderly dependent relatives (70+) for the cohabiting elderly relative
                deduction (同居老親等) and disabled persons for the cohabiting special disability
                deduction (同居特別障害者).
              </Typography>
            </>
          )}
          <SourceLinks
            sources={[
              {
                href: 'https://www.hokeniryo.metro.tokyo.lg.jp/kenkou/kokuho/aramashi/index.html',
                label:
                  'Tokyo Bureau of Public Health: National Health Insurance Guide (東京都保健医療局: 国民健康保険のあらまし)',
              },
              isSpouse
                ? {
                    href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180_qa.htm',
                    label: 'NTA: Spouses living apart (国税庁:「生計を一にする」の意義)',
                  }
                : {
                    href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm',
                    label: 'NTA: Dependent Deductions (国税庁: 扶養控除)',
                  },
            ]}
          />
        </DetailedTooltip>
      </Box>
    }
    sx={{ m: 0 }}
  />
);

interface MemberNoImpactNoticeProps {
  isSpouse: boolean;
  manualSocialInsuranceEntry: boolean;
  isEligibleForNP: boolean;
}

/**
 * Notice shown when a spouse or dependent is neither claimed for tax deductions nor in the same
 * registered household (and has no taxpayer-paid National Pension contribution).
 */
export const MemberNoImpactNotice: React.FC<MemberNoImpactNoticeProps> = ({
  isSpouse,
  manualSocialInsuranceEntry,
  isEligibleForNP,
}) => {
  const subjectClause = isSpouse
    ? 'The spouse is neither claimed for tax deductions'
    : 'This person is neither claimed as a dependent';

  return (
    <Paper variant="outlined" sx={{ p: 2, bgcolor: 'action.hover' }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {manualSocialInsuranceEntry
          ? `${subjectClause} nor registered at the same address. As a result, they will have no effect on taxes or social insurance.`
          : `${subjectClause} nor registered at the same address for National Health Insurance. As a result, they will have no effect on taxes or social insurance${isEligibleForNP ? ' unless the taxpayer pays their National Pension.' : '.'}`}
      </Typography>
    </Paper>
  );
};
