// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Collapse from '@mui/material/Collapse';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React from 'react';

import {
  FURUSATO_AVERAGE_ECONOMIC_BENEFIT_RATE,
  FURUSATO_OUT_OF_POCKET_COST,
} from '../../../../data/furusatoNozei';
import type { FurusatoNozeiDetails, FurusatoNozeiPlan } from '../../../../types/furusatoNozei';
import { formatJPY } from '../../../../utils/formatters';
import { calculateFurusatoTemporaryIncome } from '../../../../utils/furusatoNozei';
import { SpinnerNumberField } from '../../../ui/SpinnerNumberField';
import { FurusatoReturnGiftValueTooltip } from './FurusatoTemporaryIncomeTooltip';

const GIFT_BENEFIT_INPUT_ID = 'furusato-gift-benefit-input';

interface FurusatoPlanningControlsProps {
  activeFurusato: FurusatoNozeiDetails;
  furusatoPlan?: FurusatoNozeiPlan | undefined;
  onFurusatoPlanChange?: ((plan: FurusatoNozeiPlan) => void) | undefined;
  hasPositiveTemporaryIncomeCost: boolean;
  showGiftBenefitEditor: boolean;
  onShowGiftBenefitEditorChange: React.Dispatch<React.SetStateAction<boolean>>;
}

export const FurusatoPlanningControls: React.FC<FurusatoPlanningControlsProps> = ({
  activeFurusato,
  furusatoPlan,
  onFurusatoPlanChange,
  hasPositiveTemporaryIncomeCost,
  showGiftBenefitEditor,
  onShowGiftBenefitEditorChange,
}) => {
  const theme = useTheme();

  const tempIncome = activeFurusato.giftTemporaryIncome;
  const isCustomDonation = furusatoPlan?.donationAmount !== undefined;
  const isCustomGiftBenefit =
    furusatoPlan?.giftEconomicBenefit !== undefined || !tempIncome.isEstimated;
  const donationAmount = activeFurusato.donationAmount;
  const limit = activeFurusato.limit;
  const isOverLimit = donationAmount > limit;
  const isUnderLimit = donationAmount < limit;
  const overLimitAmount = Math.max(0, donationAmount - limit);
  const underLimitAmount = Math.max(0, limit - donationAmount);
  const combinedPct = FURUSATO_AVERAGE_ECONOMIC_BENEFIT_RATE.toPercent(1);
  const autoGiftEstimate = tempIncome.isEstimated
    ? tempIncome
    : calculateFurusatoTemporaryIncome(donationAmount);

  const handleDonationAmountChange = (newValue: number) => {
    if (!onFurusatoPlanChange) return;
    if (newValue === limit) {
      if (!isCustomDonation) return;
      const { donationAmount: _removed, ...rest } = furusatoPlan;
      onFurusatoPlanChange(rest);
      return;
    }
    onFurusatoPlanChange({ ...furusatoPlan, donationAmount: newValue });
  };

  const handleResetDonationAmount = () => {
    if (!onFurusatoPlanChange) return;
    const { donationAmount: _removed, ...rest } = furusatoPlan ?? {};
    onFurusatoPlanChange(rest);
  };

  const handleGiftBenefitChange = (newValue: number) => {
    if (!onFurusatoPlanChange) return;
    onFurusatoPlanChange({ ...furusatoPlan, giftEconomicBenefit: newValue });
  };

  const handleResetGiftBenefit = () => {
    if (!onFurusatoPlanChange) return;
    const { giftEconomicBenefit: _removed, ...rest } = furusatoPlan ?? {};
    onFurusatoPlanChange(rest);
  };

  return (
    <Box
      sx={{
        p: 1.5,
        mb: 1.5,
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <SpinnerNumberField
          id="furusatoDonationAmount"
          name="furusatoDonationAmount"
          label="Annual Donation Total"
          value={donationAmount}
          onChange={handleDonationAmountChange}
          step={1_000}
          shiftStep={10_000}
          min={0}
          sx={{ flex: '1 1 140px', minWidth: 140 }}
        />
        <Button
          size="small"
          variant="text"
          disabled={!isCustomDonation}
          onClick={handleResetDonationAmount}
          sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
        >
          Reset to limit
        </Button>
      </Box>

      {isCustomDonation && (
        <Typography
          variant="caption"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            mt: 0.75,
            color: isOverLimit ? 'warning.main' : 'text.secondary',
            fontWeight: isOverLimit ? 600 : 400,
          }}
        >
          {isOverLimit ? (
            <>
              <WarningIcon aria-hidden sx={{ fontSize: '0.95rem', flexShrink: 0 }} />
              {`${formatJPY(overLimitAmount)} over limit`}
            </>
          ) : isUnderLimit ? (
            donationAmount <= FURUSATO_OUT_OF_POCKET_COST ? (
              `${formatJPY(underLimitAmount)} below limit (at or below ¥2,000 threshold — no tax reduction)`
            ) : (
              `${formatJPY(underLimitAmount)} below limit`
            )
          ) : (
            'Matches calculated limit'
          )}
        </Typography>
      )}

      <Box sx={{ mt: 1, pt: 1, borderTop: 1, borderColor: 'divider' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            flexWrap: 'wrap',
          }}
        >
          <Box sx={{ display: 'inline-flex', alignItems: 'center', minWidth: 0 }}>
            <ButtonBase
              onClick={() => onShowGiftBenefitEditorChange(open => !open)}
              aria-expanded={showGiftBenefitEditor}
              aria-controls={showGiftBenefitEditor ? GIFT_BENEFIT_INPUT_ID : undefined}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                textAlign: 'left',
                borderRadius: 1,
                py: 0.25,
                fontSize: '0.78rem',
                color: 'text.secondary',
                '@media (hover: hover)': { '&:hover': { color: 'text.primary' } },
              }}
            >
              <ExpandMoreIcon
                aria-hidden
                sx={{
                  fontSize: '1rem',
                  transition: theme.transitions.create('transform', {
                    duration: theme.transitions.duration.shortest,
                  }),
                  transform: showGiftBenefitEditor ? 'rotate(0deg)' : 'rotate(-90deg)',
                }}
              />
              <span>
                {isCustomGiftBenefit ? (
                  <>
                    Return gifts: <strong>{formatJPY(tempIncome.economicBenefit)}</strong> (custom)
                  </>
                ) : (
                  <>
                    Return gifts: Estimated ({combinedPct} · ≈{' '}
                    {formatJPY(tempIncome.economicBenefit)})
                  </>
                )}
              </span>
            </ButtonBase>
            <FurusatoReturnGiftValueTooltip />
          </Box>

          {isCustomGiftBenefit ? (
            <Button
              size="small"
              variant="text"
              onClick={handleResetGiftBenefit}
              sx={{ py: 0, minWidth: 0, fontSize: '0.78rem', whiteSpace: 'nowrap' }}
            >
              {`Use estimate (≈ ${formatJPY(autoGiftEstimate.economicBenefit)})`}
            </Button>
          ) : (
            !showGiftBenefitEditor && (
              <Button
                size="small"
                variant="text"
                onClick={() => onShowGiftBenefitEditorChange(true)}
                color={hasPositiveTemporaryIncomeCost ? 'warning' : 'primary'}
                sx={{
                  py: 0,
                  minWidth: 0,
                  fontSize: '0.78rem',
                  whiteSpace: 'nowrap',
                  '@container (max-width: 459px)': { display: 'none' },
                }}
              >
                Customize
              </Button>
            )
          )}
        </Box>

        <Collapse in={showGiftBenefitEditor} id={GIFT_BENEFIT_INPUT_ID}>
          <Box sx={{ mt: 1.25 }}>
            <SpinnerNumberField
              id="furusatoGiftEconomicBenefit"
              name="furusatoGiftEconomicBenefit"
              label="Value of Gifts Received This Year"
              value={tempIncome.economicBenefit}
              onChange={handleGiftBenefitChange}
              step={1_000}
              shiftStep={10_000}
              min={0}
              helperText="Procurement cost of return gifts."
              sx={{ width: '100%' }}
            />
          </Box>
        </Collapse>
      </Box>
    </Box>
  );
};
