// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import React, { useState } from 'react';

import type { TemporaryIncomeStream } from '../../../../types/incomeStreams';
import { formatJPY } from '../../../../utils/formatters';
import { validateIncomeStream } from '../../../../utils/incomeStreams';
import SourceLinks from '../../../ui/SourceLinks';
import { SpinnerNumberField } from '../../../ui/SpinnerNumberField';
import { INCOME_STREAM_CATALOG } from '../incomeStreamCatalog';
import {
  createStreamId,
  guidanceBoxSx,
  IncomeStreamFormShell,
  NTA_TAX_ANSWERS,
  type StreamTypeFormProps,
} from './streamFormShared';

export const TemporaryIncomeStreamForm: React.FC<StreamTypeFormProps<'temporary'>> = ({
  initialData,
  onSave,
  onCancel,
}) => {
  const info = INCOME_STREAM_CATALOG.temporary;
  const [grossReceipts, setGrossReceipts] = useState<number>(initialData?.grossReceipts ?? 0);
  const [directExpenses, setDirectExpenses] = useState<number>(initialData?.directExpenses ?? 0);

  const draftStream: TemporaryIncomeStream = {
    id: createStreamId(initialData),
    type: 'temporary',
    grossReceipts,
    directExpenses,
  };

  const validationError = validateIncomeStream(draftStream);
  const netBeforeDeduction = grossReceipts - directExpenses;

  const handleSave = () => {
    if (validationError) return;
    onSave(draftStream);
  };

  return (
    <IncomeStreamFormShell
      type="temporary"
      isEditing={!!initialData}
      onSave={handleSave}
      onCancel={onCancel}
    >
      <Stack spacing={2}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Non-recurring income that is not payment for work, ongoing business, or asset sales — such
          as lump-sum life insurance maturity or cancellation payouts, prizes, sweepstakes, or
          gambling winnings.
        </Typography>

        <SpinnerNumberField
          inputProps={{ autoFocus: true }}
          label={info.amountLabel}
          value={grossReceipts}
          onChange={setGrossReceipts}
          min={0}
          sx={{ width: '100%' }}
          helperText={info.amountHelperText}
        />

        <SpinnerNumberField
          label="Direct Expenses (収入を得るために支出した金額)"
          value={directExpenses}
          onChange={setDirectExpenses}
          min={0}
          sx={{ width: '100%' }}
          error={!!validationError}
          helperText={
            validationError ??
            'Costs directly required to obtain the payout (e.g. premiums paid on a policy; ¥0 for prizes or gifts).'
          }
        />

        {(grossReceipts > 0 || directExpenses > 0) && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {netBeforeDeduction >= 0
              ? 'Net gain before special deduction: '
              : 'Net loss before special deduction: '}
            <Box
              component="span"
              sx={{
                fontWeight: 600,
                color: netBeforeDeduction < 0 ? 'warning.main' : 'text.primary',
              }}
            >
              {formatJPY(netBeforeDeduction)}
            </Box>
          </Typography>
        )}

        <Box sx={guidanceBoxSx}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
            Temporary Income Calculation Rules
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
            All temporary income in the calendar year (including Furusato Nozei return gifts) shares
            a single <strong>¥500,000 annual special deduction (特別控除)</strong>, and half (½) of
            any positive net balance is included in aggregate net income (総所得金額).
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
            Multiple temporary income entries in the same year are pooled together for internal
            offsetting (内部通算), so a loss from one payout can reduce a gain from another. An
            overall temporary income loss cannot offset other income categories.
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Note: Quasi-financial products (金融類似商品), such as single-premium endowment or
            savings insurance policies maturing or cancelled within 5 years, are taxed separately at
            source and should not be entered here.
          </Typography>
        </Box>

        <SourceLinks
          sources={[
            NTA_TAX_ANSWERS.temporaryIncome,
            NTA_TAX_ANSWERS.temporaryIncomeInternalOffsetting,
            NTA_TAX_ANSWERS.lifeInsuranceMaturity,
            NTA_TAX_ANSWERS.quasiFinancialProducts,
          ]}
        />
      </Stack>
    </IncomeStreamFormShell>
  );
};
