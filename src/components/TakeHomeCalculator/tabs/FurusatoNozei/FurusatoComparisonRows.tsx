// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { useTheme, type SxProps, type Theme } from '@mui/material/styles';
import React from 'react';

export const CELL_PADDING_SX = { py: 0.75, px: 1, verticalAlign: 'middle' } as const;

export type SxObject = Exclude<SxProps<Theme>, readonly unknown[] | ((theme: Theme) => unknown)>;

const DISABLED_CELL_VALUE = (
  <Box component="span" aria-label="Unavailable">
    —
  </Box>
);

interface ComparisonRowProps {
  label: React.ReactNode;
  labelSuffix?: React.ReactNode;
  disclosure?: {
    expanded: boolean;
    onToggle: () => void;
    controlsId: string;
  };
  oneStopValue: React.ReactNode;
  taxReturnValue: React.ReactNode;
  oneStopDisabled?: boolean;
  oneStopTint?: string | undefined;
  taxReturnTint?: string | undefined;
  variant?: 'default' | 'subtotal' | 'final';
  oneStopSx?: SxObject;
  taxReturnSx?: SxObject;
  labelSx?: SxObject;
  rowSx?: SxObject;
}

export const ComparisonRow: React.FC<ComparisonRowProps> = ({
  label,
  labelSuffix,
  disclosure,
  oneStopValue,
  taxReturnValue,
  oneStopDisabled = false,
  oneStopTint,
  taxReturnTint,
  variant = 'default',
  oneStopSx,
  taxReturnSx,
  labelSx,
  rowSx,
}) => {
  const theme = useTheme();

  const baseRowSx: SxObject | undefined =
    variant === 'subtotal'
      ? { borderTop: 1, borderColor: 'divider' }
      : variant === 'final'
        ? { borderTop: 2, borderColor: 'divider' }
        : undefined;

  const baseLabelSx: SxObject =
    variant === 'final'
      ? {
          px: 1,
          pl: 1,
          py: 1.25,
          verticalAlign: 'middle',
          textAlign: 'left',
          fontSize: '1.1rem',
          fontWeight: 700,
        }
      : variant === 'subtotal'
        ? {
            ...CELL_PADDING_SX,
            textAlign: 'left',
            pl: 2.5,
            fontSize: '1rem',
            fontWeight: 500,
            color: 'primary.main',
          }
        : {
            ...CELL_PADDING_SX,
            textAlign: 'left',
            pl: 2.5,
            fontSize: '0.95rem',
            fontWeight: 400,
            color: 'text.secondary',
          };

  const baseValueSx: SxObject =
    variant === 'final'
      ? {
          px: 1,
          py: 1.25,
          verticalAlign: 'middle',
          textAlign: 'right',
          fontSize: '1.1rem',
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }
      : variant === 'subtotal'
        ? {
            ...CELL_PADDING_SX,
            textAlign: 'right',
            fontSize: '1rem',
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }
        : {
            ...CELL_PADDING_SX,
            textAlign: 'right',
            fontSize: '0.95rem',
            whiteSpace: 'nowrap',
          };

  const oneStopBg = variant === 'final' ? undefined : oneStopTint;
  const taxReturnBg = variant === 'final' ? undefined : taxReturnTint;

  const labelContent =
    disclosure || labelSuffix ? (
      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
        {disclosure ? (
          <ButtonBase
            onClick={disclosure.onToggle}
            aria-expanded={disclosure.expanded}
            aria-controls={disclosure.expanded ? disclosure.controlsId : undefined}
            sx={{
              font: 'inherit',
              color: 'inherit',
              textAlign: 'left',
              borderRadius: 1,
              ml: '-1.5em',
              pl: '1.5em',
              position: 'relative',
              '@media (hover: hover)': { '&:hover': { color: 'text.primary' } },
            }}
          >
            <ExpandMoreIcon
              aria-hidden
              fontSize="inherit"
              sx={{
                position: 'absolute',
                left: 0,
                transition: theme.transitions.create('transform', {
                  duration: theme.transitions.duration.shortest,
                }),
                transform: disclosure.expanded ? 'rotate(0deg)' : 'rotate(-90deg)',
              }}
            />
            {label}
          </ButtonBase>
        ) : (
          label
        )}
        {labelSuffix}
      </Box>
    ) : (
      label
    );

  const rowCells = (
    <>
      <Box component="th" scope="row" sx={{ ...baseLabelSx, ...labelSx }}>
        {labelContent}
      </Box>
      <Box
        component="td"
        data-col="oneStop"
        sx={{
          ...baseValueSx,
          ...(oneStopBg ? { bgcolor: oneStopBg } : {}),
          ...(oneStopDisabled ? { color: 'text.disabled' } : oneStopSx),
        }}
      >
        {oneStopDisabled ? DISABLED_CELL_VALUE : oneStopValue}
      </Box>
      <Box
        component="td"
        data-col="taxReturn"
        sx={{
          ...baseValueSx,
          ...(taxReturnBg ? { bgcolor: taxReturnBg } : {}),
          ...taxReturnSx,
        }}
      >
        {taxReturnValue}
      </Box>
    </>
  );

  if (baseRowSx || rowSx) {
    return (
      <Box component="tr" sx={{ ...baseRowSx, ...rowSx }}>
        {rowCells}
      </Box>
    );
  }

  return <tr>{rowCells}</tr>;
};

interface ComparisonDetailRowProps {
  label: React.ReactNode;
  oneStopValue: React.ReactNode;
  taxReturnValue: React.ReactNode;
  oneStopDisabled?: boolean;
  oneStopTint?: string | undefined;
  taxReturnTint?: string | undefined;
  isSubtotal?: boolean;
}

export const ComparisonDetailRow: React.FC<ComparisonDetailRowProps> = ({
  label,
  oneStopValue,
  taxReturnValue,
  oneStopDisabled = false,
  oneStopTint,
  taxReturnTint,
  isSubtotal = false,
}) => {
  const valueSx = {
    ...CELL_PADDING_SX,
    textAlign: 'right',
    whiteSpace: 'nowrap',
    fontSize: '0.8rem',
    color: 'text.secondary',
    fontWeight: isSubtotal ? 600 : 500,
  } as const;

  return (
    <tr>
      <Box
        component="th"
        scope="row"
        sx={{
          ...CELL_PADDING_SX,
          textAlign: 'left',
          pl: 3.5,
          fontSize: '0.8rem',
          color: 'text.secondary',
          fontWeight: isSubtotal ? 500 : 400,
        }}
      >
        {label}
      </Box>
      <Box
        component="td"
        data-col="oneStop"
        sx={{
          ...valueSx,
          ...(oneStopTint ? { bgcolor: oneStopTint } : {}),
          ...(oneStopDisabled ? { color: 'text.disabled' } : {}),
        }}
      >
        {oneStopDisabled ? DISABLED_CELL_VALUE : oneStopValue}
      </Box>
      <Box
        component="td"
        data-col="taxReturn"
        sx={{
          ...valueSx,
          ...(taxReturnTint ? { bgcolor: taxReturnTint } : {}),
        }}
      >
        {taxReturnValue}
      </Box>
    </tr>
  );
};
