// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import { useTheme } from '@mui/material/styles';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useState } from 'react';

import { SIMPLE_TOOLTIP_ICON, DETAILED_TOOLTIP_ICON } from './constants';

/**
 * Default styles for tooltip icon buttons.
 * Ensures consistent appearance across mobile dialog and desktop tooltip.
 */
const DEFAULT_ICON_BUTTON_SX = {
  p: 0.25,
  ml: 0.3,
  color: 'text.secondary',
  verticalAlign: 'middle',
} as const;

/**
 * Keep tall desktop tooltips inside the viewport: when neither bottom nor top has enough room
 * (e.g. a trigger near the vertical middle of a modal), flip to the side, and clamp along both
 * axes so content never clips off-screen instead of scrolling within `maxHeight`.
 */
const POPPER_MODIFIERS = [
  {
    name: 'flip',
    options: {
      fallbackPlacements: ['top', 'right', 'left'],
    },
  },
  {
    name: 'preventOverflow',
    options: {
      altAxis: true,
      padding: 16,
    },
  },
];

interface BaseTooltipProps {
  children: React.ReactNode;
  title?: string; // Optional: if provided, shows as dialog header on mobile
  icon: React.ReactNode; // Required: the icon to display
  iconSx?: object; // Optional: icon/button styling
  iconAriaLabel?: string; // Optional: aria-label for icon button (default: 'More information')
}

/**
 * Internal base component - not exported, used only by SimpleTooltip and DetailedTooltip.
 */
const BaseTooltip: React.FC<BaseTooltipProps> = ({
  children,
  title,
  icon,
  iconSx,
  iconAriaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const isTouchDevice = useMediaQuery('(hover: none)');
  const showDialog = isTouchDevice;
  const isNarrow = useMediaQuery(theme.breakpoints.down('sm'));
  const contentFontSize = isNarrow ? '0.85rem' : '1rem';

  const handleOpen = () => setOpen(true);
  const handleClose = () => setOpen(false);

  const tooltipContent = (
    <Box
      sx={{
        maxWidth: 420,
        maxHeight: '75vh',
        overflowY: 'auto',
        py: 1.5,
        px: 2,
        fontSize: contentFontSize,
      }}
    >
      {title && (
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          {title}
        </Typography>
      )}
      {children}
    </Box>
  );

  if (showDialog) {
    return (
      <>
        <IconButton
          onClick={handleOpen}
          size="small"
          sx={{
            ...DEFAULT_ICON_BUTTON_SX,
            ...iconSx,
          }}
          aria-label={iconAriaLabel || 'More information'}
        >
          {icon}
        </IconButton>

        <Dialog
          open={open}
          onClose={handleClose}
          maxWidth="sm"
          fullWidth
          slotProps={{
            paper: {
              sx: {
                m: 2,
                width: '100%',
                maxWidth: 'calc(100% - 32px)',
                borderRadius: 2,
              },
            },
          }}
        >
          {title && <DialogTitle sx={{ pb: 0, px: { xs: 2, sm: 3 } }}>{title}</DialogTitle>}
          <DialogContent
            dividers
            sx={{
              fontSize: contentFontSize,
              ...(title ? { px: { xs: 2, sm: 3 } } : { p: 2, pb: 1 }),
            }}
          >
            {children}
          </DialogContent>
          <DialogActions sx={{ p: 1, pr: 1.5, pb: 1.5 }}>
            <Button onClick={handleClose} variant="contained" color="primary">
              Close
            </Button>
          </DialogActions>
        </Dialog>
      </>
    );
  }

  return (
    <Tooltip
      title={tooltipContent}
      arrow
      slotProps={{
        popper: {
          modifiers: POPPER_MODIFIERS,
        },
        tooltip: {
          sx: {
            maxWidth: 420,
            p: 0,
            bgcolor: 'background.paper',
            color: 'text.primary',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: 1,
            '& .MuiTooltip-arrow': {
              color: 'background.paper',
              '&:before': {
                border: '1px solid',
                borderColor: 'divider',
              },
            },
          },
        },
      }}
    >
      <IconButton
        size="small"
        sx={{
          ...DEFAULT_ICON_BUTTON_SX,
          ...iconSx,
        }}
        aria-label={iconAriaLabel || 'More information'}
      >
        {icon}
      </IconButton>
    </Tooltip>
  );
};

// ============================================================================
// Public Components
// ============================================================================

interface SimpleTooltipProps {
  children: string; // Required: brief explanation
  icon?: React.ReactNode; // Optional: custom icon (default: HelpOutlineIcon)
  iconSx?: object; // Optional: icon/button styling
  iconAriaLabel?: string; // Optional: aria-label for icon button
}

/**
 * SimpleTooltip displays brief, single-line explanations with minimal UI overhead.
 *
 * **Desktop behavior:** Shows as a standard hover tooltip.
 *
 * **Mobile behavior:** Opens a compact dialog with the content only—no separate header
 * to conserve screen space on constrained devices.
 *
 * @example
 * ```tsx
 * <SimpleTooltip>People aged 40-64 are required to pay long-term care insurance.</SimpleTooltip>
 * ```
 */
export const SimpleTooltip: React.FC<SimpleTooltipProps> = ({
  children,
  icon,
  iconSx,
  iconAriaLabel,
}) => {
  return (
    <BaseTooltip
      icon={icon || SIMPLE_TOOLTIP_ICON}
      {...(iconSx && { iconSx })}
      {...(iconAriaLabel && { iconAriaLabel })}
    >
      {children}
    </BaseTooltip>
  );
};

interface DetailedTooltipProps {
  title: string; // Required: dialog header / tooltip title
  children: React.ReactNode; // Required: rich content (tables, links, etc.)
  icon?: React.ReactNode; // Optional: custom icon (default: CalculateIcon)
  iconSx?: object; // Optional: icon/button styling
  iconAriaLabel?: string; // Optional: aria-label for icon button
}

/**
 * DetailedTooltip displays complex explanations with rich content (tables, links, etc.).
 *
 * **Desktop behavior:** Shows as a standard hover tooltip with children displayed.
 *
 * **Mobile behavior:** Opens a full dialog with `title` as a meaningful header and
 * children as the body. This makes better use of mobile space and provides context.
 *
 * Defaults to `CalculateIcon` to visually indicate calculation/detailed information.
 *
 * @example
 * ```tsx
 * <DetailedTooltip title="Donation List">
 *   <Typography>Detailed explanation with <strong>rich content</strong></Typography>
 * </DetailedTooltip>
 * ```
 * @see DETAILED_TOOLTIP_ICON for the default icon used when `icon` prop is not provided.
 */
export const DetailedTooltip: React.FC<DetailedTooltipProps> = ({
  title,
  children,
  icon,
  iconSx,
  iconAriaLabel,
}) => {
  return (
    <BaseTooltip
      title={title}
      icon={icon || DETAILED_TOOLTIP_ICON}
      {...(iconSx && { iconSx })}
      {...(iconAriaLabel && { iconAriaLabel })}
    >
      {children}
    </BaseTooltip>
  );
};
