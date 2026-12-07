// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import { DetailedTooltip, SimpleTooltip } from '../../ui/Tooltips';
import type { AdditionalDeductionInfo } from '../additionalDeductionInfo';

/** The recurring look of a deduction-card title: name plus its info tooltip on one line. */
export const cardTitleSx = {
  fontSize: '0.95rem',
  fontWeight: 600,
  mb: 1,
  display: 'flex',
  alignItems: 'center',
} as const;

/**
 * Shared style for the live "Deduction: …" readouts under each card: a muted line whose bold
 * figures are lifted to the primary colour so they stand out. Keeping the emphasis on the line
 * (via `& strong`) lets the content stay plain `<strong>` markup, and scopes the recolour here rather than
 * globally — where it would clobber intentionally-coloured text elsewhere.
 */
export const readoutSx = {
  mt: 1.5,
  fontSize: '0.85rem',
  color: 'text.secondary',
  '& strong': { color: 'text.primary', fontWeight: 600 },
} as const;

export const SectionHeader: React.FC<{ children: React.ReactNode; tooltip?: string }> = ({
  children,
  tooltip,
}) => (
  <Typography
    sx={{
      fontSize: '0.95rem',
      fontWeight: 700,
      display: 'flex',
      alignItems: 'center',
      mb: 1,
    }}
  >
    {children}
    {tooltip && <SimpleTooltip>{tooltip}</SimpleTooltip>}
  </Typography>
);

/**
 * Info icon + popover shown next to a computed deduction readout, explaining how the amount was
 * derived and linking the official source. These deductions are computed for the user, so the
 * explanation lives next to the result (not in a "how to calculate" accordion like the home loan
 * credit, whose accordion explains how to derive the figure the user must enter).
 */
export const DeductionCalcTooltip: React.FC<{ info: AdditionalDeductionInfo }> = ({ info }) => {
  return (
    <DetailedTooltip title={info.name} icon={SIMPLE_TOOLTIP_ICON}>
      <Box>
        <Typography variant="body2">{info.explanation}</Typography>
        <Box sx={{ mt: 1 }}>
          <a
            href={info.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--mui-palette-primary-main)', textDecoration: 'underline' }}
          >
            {info.sourceLabel}
          </a>
        </Box>
      </Box>
    </DetailedTooltip>
  );
};
