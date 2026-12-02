// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Paper from '@mui/material/Paper';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import React, { useId, useState } from 'react';

import { getNationalPensionAnnualTotal } from '../../../data/nationalPensionContribution';
import { formatJPY } from '../../../utils/formatters';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks from '../../ui/SourceLinks';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { DetailedTooltip } from '../../ui/Tooltips';

interface NationalPensionPaymentCardProps {
  /** Whether the family member is a spouse (adjusts Category 3 vs Category 1 guidance). */
  isSpouse: boolean;
  taxpayerPaysNationalPension: boolean;
  customAmount?: number | undefined;
  incomeYear: number;
  disabled?: boolean | undefined;
  onChange: (updates: {
    taxpayerPaysNationalPension: boolean;
    nationalPensionCustomAmount?: number | undefined;
  }) => void;
}

/**
 * Control card for indicating whether the taxpayer pays a 20–59 family member's
 * National Pension (国民年金) contributions and claiming 社会保険料控除 (所法第74条第2項第1号).
 */
export const NationalPensionPaymentCard: React.FC<NationalPensionPaymentCardProps> = ({
  isSpouse,
  taxpayerPaysNationalPension,
  customAmount,
  incomeYear,
  disabled = false,
  onChange,
}) => {
  const inputId = useId();
  const statutoryTotal = getNationalPensionAnnualTotal(incomeYear);
  const isCustom = customAmount !== undefined;
  const [savedCustomAmount, setSavedCustomAmount] = useState<number | undefined>(customAmount);

  const handleTogglePaid = (checked: boolean) => {
    onChange({
      taxpayerPaysNationalPension: checked,
      nationalPensionCustomAmount: customAmount,
    });
  };

  const handleToggleCustom = (checked: boolean) => {
    onChange({
      taxpayerPaysNationalPension,
      nationalPensionCustomAmount: checked ? (savedCustomAmount ?? statutoryTotal) : undefined,
    });
  };

  const handleAmountChange = (value: number) => {
    if (!isCustom) return;
    setSavedCustomAmount(value);
    onChange({
      taxpayerPaysNationalPension,
      nationalPensionCustomAmount: value,
    });
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <Typography
        variant="subtitle2"
        sx={{
          display: 'flex',
          alignItems: 'center',
          minHeight: 28,
          mb: 1,
        }}
      >
        National Pension (国民年金)
        <DetailedTooltip
          title="Family Member's National Pension (国民年金)"
          icon={SIMPLE_TOOLTIP_ICON}
        >
          <Typography variant="body2" sx={{ mb: 1 }}>
            National Pension contributions paid by the taxpayer on behalf of a spouse or relative
            who shares living expenses (生計を一にする) are deductible as a social insurance
            deduction (社会保険料控除). Neither living at the same address nor claiming a dependent
            tax deduction is required.
          </Typography>
          {isSpouse ? (
            <Typography variant="body2" sx={{ mb: 1 }}>
              <strong>Category 3 note:</strong> A dependent spouse aged 20–59 supported by an
              employee under 65 (or 65–69 without old-age pension entitlement) enrolled in
              Employees' Pension (厚生年金) with annual income below ¥1.3M is normally a Category 3
              insured person (第3号被保険者) with ¥0 contribution. This toggle applies only when
              Category 1 contributions are actually paid (e.g. taxpayer on NHI, aged 65+ with
              old-age pension entitlement or 70+, spouse earning ≥ ¥1.3M outside Employees' Pension,
              or back-payments (追納)).
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ mb: 1 }}>
              <strong>Category 1 obligation:</strong> Children and other relatives aged 20–59 are
              never Category 3 — even when covered as dependents on Employee Health Insurance — and
              owe Category 1 contributions ({formatJPY(statutoryTotal)}/yr in {incomeYear}) unless
              granted a student deferral (学生納付特例) or exemption (免除・納付猶予). Claiming the
              deduction requires attaching the deduction certificate
              (社会保険料（国民年金保険料）控除証明書) at year-end adjustment or tax filing.
            </Typography>
          )}
          <Typography variant="body2" sx={{ mb: 1 }}>
            Switching on <strong>Custom</strong> allows entering partial-year payments (e.g. turning
            20 mid-year), advance payment discounts (前納・2年前納), additional pension (+¥400/mo,
            付加保険料), or back-payments of deferred periods (追納).
          </Typography>
          <SourceLinks
            sources={[
              {
                href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm',
                label: 'NTA: Social Insurance Deduction (国税庁: 社会保険料控除 No.1130)',
              },
              {
                href: 'https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html',
                label: 'Japan Pension Service: National Pension Contributions (国民年金保険料)',
              },
            ]}
          />
        </DetailedTooltip>
      </Typography>

      <Paper
        variant="outlined"
        sx={{
          p: 1.5,
          backgroundColor: 'background.default',
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          alignItems: { xs: 'stretch', sm: 'center' },
          justifyContent: 'space-between',
          gap: { xs: 1.25, sm: 2 },
        }}
      >
        <FormControlLabel
          disabled={disabled}
          control={
            <Switch
              checked={taxpayerPaysNationalPension}
              onChange={e => handleTogglePaid(e.target.checked)}
              disabled={disabled}
              size="small"
            />
          }
          label={<Typography variant="body2">Paid by taxpayer</Typography>}
          sx={{ m: 0, flexShrink: 0 }}
        />

        {taxpayerPaysNationalPension && (
          <Box sx={{ flex: 1, minWidth: 0, maxWidth: { sm: 460 } }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <SpinnerNumberField
                id={inputId}
                value={isCustom ? customAmount : statutoryTotal}
                onChange={handleAmountChange}
                label={isCustom ? 'Annual Contribution' : 'Annual Contribution (full year)'}
                step={1_000}
                shiftStep={10_000}
                min={0}
                size="small"
                disabled={disabled || !isCustom}
                sx={{ flex: 1, minWidth: 0 }}
              />
              <FormControlLabel
                disabled={disabled}
                control={
                  <Switch
                    checked={isCustom}
                    onChange={e => handleToggleCustom(e.target.checked)}
                    disabled={disabled}
                    size="small"
                  />
                }
                label={<Typography variant="body2">Custom</Typography>}
                sx={{ m: 0, whiteSpace: 'nowrap' }}
              />
            </Box>
            {!disabled && (
              <FormHelperText sx={{ mx: 0, mt: 0.5 }}>
                {isCustom
                  ? `Actual amount paid in ${incomeYear} (full-year standard: ${formatJPY(statutoryTotal)}).`
                  : `Full-year ${incomeYear} Category 1 contribution (${formatJPY(statutoryTotal)}).`}
              </FormHelperText>
            )}
          </Box>
        )}
      </Paper>
      {disabled && (
        <FormHelperText sx={{ mx: 0, mt: 0.5 }}>
          Disabled while Enter Social Insurance Manually is enabled. Include any family National
          Pension contributions paid by the taxpayer in Total Social Insurance Amount.
        </FormHelperText>
      )}
    </Box>
  );
};
