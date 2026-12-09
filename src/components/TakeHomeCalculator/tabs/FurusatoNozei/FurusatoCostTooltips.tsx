// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import {
  FURUSATO_AVERAGE_GIFT_COST_RATE,
  FURUSATO_AVERAGE_SHIPPING_COST_RATE,
} from '../../../../data/furusatoNozei';
import type { FurusatoNozeiDetails } from '../../../../types/furusatoNozei';
import type { TakeHomeResultsWithFurusato } from '../../../../types/tax';
import { formatJPY } from '../../../../utils/formatters';
import { isFurusatoFixedCapBinding, isHighOutOfPocketCost } from '../../../../utils/furusatoNozei';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import SourceLinks, { type Source } from '../../../ui/SourceLinks';
import { DetailedTooltip } from '../../../ui/Tooltips';
import { ONE_STOP_INELIGIBILITY_LABELS } from './FurusatoOneStopTooltip';
import { MIC_FY2025_SURVEY_SOURCE } from './FurusatoTemporaryIncomeTooltip';

const GIFT_VALUE_SOURCES: Source[] = [
  MIC_FY2025_SURVEY_SOURCE,
  {
    href: 'https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/archive/#ac03',
    label: 'MIC Furusato Nozei status survey',
  },
];

export const FurusatoIncomeTaxTooltip: React.FC<{ activeFurusato: FurusatoNozeiDetails }> = ({
  activeFurusato,
}) => {
  const exceedsNationalCeiling =
    activeFurusato.donationAmount > activeFurusato.nationalDonationIncomeCeiling;

  return (
    <DetailedTooltip title="Income Tax Reduction" icon={SIMPLE_TOOLTIP_ICON}>
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          This reduction is received when filing a tax return including the Furusato Nozei
          donations. It is applied in the form of a donation deduction that reduces taxable income.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>Donation Deduction (寄付金控除):</strong>{' '}
          {formatJPY(activeFurusato.nationalDonationDeduction)}{' '}
          {exceedsNationalCeiling
            ? `(capped at 40% of total net income: ${formatJPY(activeFurusato.nationalDonationIncomeCeiling)}, minus ¥2,000)`
            : '(donation amount minus 2,000 yen)'}
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          The income tax reduction is calculated as the difference in income tax with and without
          this donation deduction.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          With the One-Stop Exception system (ワンストップ特例制度), this reduction is applied to
          residence tax instead of income tax.
        </Typography>
        <Box sx={{ mt: 1 }}>
          <a
            href="https://wiki.japanfinance.org/tax/residence/furusato-nozei/"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--mui-palette-primary-main)',
              textDecoration: 'underline',
              fontSize: '0.95em',
            }}
          >
            More about Furusato Nozei
          </a>
        </Box>
      </Box>
    </DetailedTooltip>
  );
};

export const FurusatoResidenceTaxSummaryTooltip: React.FC<{
  activeFurusato: FurusatoNozeiDetails;
  cityAdjustmentCredit: number;
  prefecturalAdjustmentCredit: number;
}> = ({ activeFurusato, cityAdjustmentCredit, prefecturalAdjustmentCredit }) => {
  const oneStop = activeFurusato.oneStop;
  const isOneStopEligible = oneStop?.eligible === true;
  const exceedsResidenceCeiling =
    activeFurusato.donationAmount > activeFurusato.calculationBreakdown.donationIncomeCeiling;

  return (
    <DetailedTooltip title="Residence Tax Reduction" icon={SIMPLE_TOOLTIP_ICON}>
      <Box>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          Tax Credits vs. Realized Reduction
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          The total tax credits shown on the residence tax notice may differ slightly from the
          effective tax reduction due to rounding in the calculation process.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>Basic Deduction (基本控除):</strong>{' '}
          {formatJPY(activeFurusato.residenceTaxDonationBasicDeduction)} (10% of{' '}
          {exceedsResidenceCeiling
            ? `eligible donation capped at 30% of total net income (${formatJPY(activeFurusato.calculationBreakdown.donationIncomeCeiling)}), minus 2,000 yen`
            : 'donation amount minus 2,000 yen'}
          )
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>Special Deduction (特例控除):</strong>{' '}
          {formatJPY(activeFurusato.residenceTaxSpecialDeduction)} (remaining amount to keep
          out-of-pocket cost at 2,000 yen, up to a limit)
        </Typography>
        {isOneStopEligible && (
          <Typography variant="body2" sx={{ mb: 1 }}>
            <strong>Declaration Special Credit (申告特例控除)</strong>{' '}
            <Box component="span" sx={{ fontStyle: 'italic', color: 'text.secondary' }}>
              (One-Stop only)
            </Box>
            : {formatJPY(oneStop.residenceTaxDeclarationSpecialCredit)} (shifts the income tax
            portion into residence tax)
          </Typography>
        )}
        <Typography variant="body2" sx={{ mb: 1 }}>
          The residence tax reduction is calculated as the difference in residence tax with and
          without the above tax credits.
        </Typography>
        {(cityAdjustmentCredit > 0 || prefecturalAdjustmentCredit > 0) && (
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
            On the annual residence tax notification (住民税決定通知書), the tax credit line
            (税額控除額) combines Furusato Nozei credits with Adjustment Credit (調整控除:{' '}
            {formatJPY(cityAdjustmentCredit)} municipal, {formatJPY(prefecturalAdjustmentCredit)}{' '}
            prefectural) and any Home Loan or Foreign Tax credits.
          </Typography>
        )}
      </Box>
    </DetailedTooltip>
  );
};

export const FurusatoTaxReturnCostTooltip: React.FC<{
  activeFurusato: FurusatoNozeiDetails;
  results: TakeHomeResultsWithFurusato;
  taxReturnOutOfPocketCost: number;
  tempIncomeTotalCost: number;
  tempIncomeSocialInsurance: number;
  hasPositiveTemporaryIncomeCost: boolean;
  formattedTempIncomeCost: string;
  formattedOutOfPocketTotal: string;
  hasHighOneStopCost: boolean;
}> = ({
  activeFurusato,
  results,
  taxReturnOutOfPocketCost,
  tempIncomeTotalCost,
  tempIncomeSocialInsurance,
  hasPositiveTemporaryIncomeCost,
  formattedTempIncomeCost,
  formattedOutOfPocketTotal,
  hasHighOneStopCost,
}) => {
  const tempIncome = activeFurusato.giftTemporaryIncome;
  const donationAmount = activeFurusato.donationAmount;
  const limit = activeFurusato.limit;
  const isOverLimit = donationAmount > limit;
  const overLimitAmount = Math.max(0, donationAmount - limit);
  const donationOutOfPocketCost = taxReturnOutOfPocketCost - tempIncomeTotalCost;
  const hasHighDonationCost = isHighOutOfPocketCost(donationOutOfPocketCost);
  const tempIncomeCostLabel =
    tempIncomeSocialInsurance !== 0
      ? 'additional tax and social insurance'
      : 'income and residence tax';

  const exceedsResidenceCeiling =
    donationAmount > activeFurusato.calculationBreakdown.donationIncomeCeiling;
  const exceedsNationalCeiling = donationAmount > activeFurusato.nationalDonationIncomeCeiling;
  const fixedCapBinding = isFurusatoFixedCapBinding(activeFurusato.calculationBreakdown);

  const foreignTaxCredit = results.foreignTaxCredit?.credit;
  const hasForeignTaxCredit =
    foreignTaxCredit !== undefined &&
    foreignTaxCredit.incomeTax +
      foreignTaxCredit.reconstructionSurtax +
      foreignTaxCredit.prefecture +
      foreignTaxCredit.city >
      0;

  const oneStop = activeFurusato.oneStop;
  const oneStopIneligibilityReasons = oneStop && !oneStop.eligible ? oneStop.ineligibleReasons : [];
  const oneStopReasonsText = oneStopIneligibilityReasons
    .map(reason => ONE_STOP_INELIGIBILITY_LABELS[reason])
    .join('; ');
  const oneStopIneligibleNotice =
    oneStopIneligibilityReasons.length > 0 ? (
      <Typography variant="body2" sx={{ mt: 1 }}>
        The One-Stop system (ワンストップ特例制度) cannot be used to avoid this here because filing
        a tax return is required ({oneStopReasonsText}).
      </Typography>
    ) : null;
  const oneStopFallbackNotice =
    oneStopIneligibleNotice ??
    (hasHighOneStopCost ? (
      <Typography variant="body2" sx={{ mt: 1 }}>
        Even under the One-Stop system (ワンストップ特例制度), the Home Loan Tax Credit spillover
        leaves insufficient remaining residence tax (所得割) to absorb the full Furusato Nozei
        credit.
      </Typography>
    ) : (
      <Typography variant="body2" sx={{ fontWeight: 600, mt: 1 }}>
        This issue is avoided by using the One-Stop system (ワンストップ特例制度).
      </Typography>
    ));

  return (
    <DetailedTooltip
      title="High Out-of-Pocket Cost"
      icon={<WarningIcon fontSize="small" color="warning" />}
      iconSx={{ color: 'warning.main' }}
      iconAriaLabel="High out-of-pocket cost warning"
    >
      <Box>
        {!hasHighDonationCost && hasPositiveTemporaryIncomeCost ? (
          <>
            <Typography variant="body2">
              The {tempIncome.isEstimated ? 'estimated ' : ''}out-of-pocket cost is higher than the
              expected ≈2,000 yen because{' '}
              {(tempIncome.priorTemporaryIncome ?? 0) > 0
                ? 'total temporary income (一時所得, including the return gifts)'
                : 'the return gifts'}{' '}
              {tempIncome.isEstimated ? 'are estimated to create' : 'create'} taxable temporary
              income (一時所得) exceeding the ¥500,000 annual special deduction, adding{' '}
              {formattedTempIncomeCost} in {tempIncomeCostLabel} (on top of the{' '}
              {formatJPY(donationOutOfPocketCost)} base donation cost).
            </Typography>
            <Typography variant="body2" sx={{ mt: 1 }}>
              Filing a tax return is required when taxable temporary income arises, so the One-Stop
              system (ワンストップ特例制度) cannot be used.
            </Typography>
          </>
        ) : (
          <>
            {isOverLimit ? (
              <>
                <Typography variant="body2">
                  The entered donation ({formatJPY(donationAmount)}) exceeds the calculated limit (
                  {formatJPY(limit)}) by {formatJPY(overLimitAmount)}, so the residence tax Special
                  Deduction (特例控除) has reached its{' '}
                  {fixedCapBinding ? 'statutory fixed cap' : 'statutory 20% income-based cap'} (
                  {formatJPY(activeFurusato.calculationBreakdown.maxSpecialDeduction)}).
                </Typography>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Under a tax return, excess donations still receive the 10% residence tax Basic
                  Deduction (up to 30% of total net income:{' '}
                  {formatJPY(activeFurusato.calculationBreakdown.donationIncomeCeiling)}) and the
                  national income tax Donation Deduction (up to 40% of total net income:{' '}
                  {formatJPY(activeFurusato.nationalDonationIncomeCeiling)}).
                  {(exceedsResidenceCeiling || exceedsNationalCeiling) &&
                    ' The entered amount also exceeds one or more of these net-income ceilings.'}
                </Typography>
              </>
            ) : hasForeignTaxCredit ? (
              activeFurusato.incomeTaxReduction === 0 ? (
                <>
                  <Typography variant="body2">
                    The out-of-pocket cost is higher than the expected ≈2,000 yen because the
                    Foreign Tax Credit already reduces Japanese national income tax to ¥0. As a
                    result, the donation deduction cannot reduce it further.
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    Any unused foreign tax credit can be carried forward for up to 3 years. Note
                    that the One-Stop system (ワンストップ特例制度) cannot be used when claiming the
                    Foreign Tax Credit, as filing a tax return is required.
                  </Typography>
                </>
              ) : (
                <>
                  <Typography variant="body2">
                    The out-of-pocket cost is higher than the expected ≈2,000 yen. Applying the
                    donation deduction lowers the Japanese income tax base, which reduces the
                    allowable Foreign Tax Credit limit.
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    Any unused foreign tax credit can be carried forward for up to 3 years. Note
                    that the One-Stop system (ワンストップ特例制度) cannot be used when claiming the
                    Foreign Tax Credit, as filing a tax return is required.
                  </Typography>
                </>
              )
            ) : results.homeLoanTaxCredit && activeFurusato.incomeTaxReduction === 0 ? (
              <>
                <Typography variant="body2">
                  The out-of-pocket cost is higher than the expected ≈2,000 yen because the Home
                  Loan Tax Credit already reduces Japanese national income tax to ¥0, and any
                  spillover into residence tax has reached its statutory cap.
                </Typography>
                {oneStopFallbackNotice}
              </>
            ) : results.highIncomeMinimumTax ? (
              <>
                <Typography variant="body2">
                  The out-of-pocket cost is higher than the expected ≈2,000 yen because the Minimum
                  Tax on High Income Taxpayers (特定の基準所得金額の課税の特例) sets a statutory tax
                  floor on baseline income. Because baseline income does not subtract donation
                  deductions, any reduction in baseline income tax is offset yen-for-yen by an
                  increase in the minimum tax addition.
                </Typography>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Note that filing a tax return is required when this minimum tax applies, so the
                  One-Stop system (ワンストップ特例制度) cannot be used.
                </Typography>
              </>
            ) : (
              <>
                <Typography variant="body2">
                  The out-of-pocket cost is higher than the expected ≈2,000 yen. This happens when
                  filing a tax return if taxable income changes income tax brackets after applying
                  the Furusato Nozei donation deduction.
                </Typography>
                {oneStopFallbackNotice}
              </>
            )}
            {hasPositiveTemporaryIncomeCost && (
              <Typography variant="body2" sx={{ mt: 1 }}>
                In addition, {tempIncome.isEstimated ? 'estimated ' : ''}taxable temporary income
                from the return gifts adds {formattedTempIncomeCost} in {tempIncomeCostLabel} (
                {formatJPY(donationOutOfPocketCost)} base donation cost + {formattedTempIncomeCost}{' '}
                gift temporary income effect = {formattedOutOfPocketTotal} total).
              </Typography>
            )}
          </>
        )}
      </Box>
    </DetailedTooltip>
  );
};

export const FurusatoOneStopCostTooltip: React.FC<{
  donationAmount: number;
  limit: number;
  taxReturnSavesCost: boolean;
  oneStopOutOfPocketCost: number;
  taxReturnOutOfPocketCost: number;
  isFixedCapBinding?: boolean | undefined;
  specialDeductionCap?: number | undefined;
}> = ({
  donationAmount,
  limit,
  taxReturnSavesCost,
  oneStopOutOfPocketCost,
  taxReturnOutOfPocketCost,
  isFixedCapBinding = false,
  specialDeductionCap,
}) => {
  const isOverLimit = donationAmount > limit;
  const overLimitAmount = Math.max(0, donationAmount - limit);

  return (
    <DetailedTooltip
      title="High One-Stop Out-of-Pocket Cost"
      icon={<WarningIcon fontSize="small" color="warning" />}
      iconSx={{ color: 'warning.main' }}
      iconAriaLabel="High One-Stop out-of-pocket cost warning"
    >
      <Box>
        {isOverLimit ? (
          <>
            <Typography variant="body2">
              The entered donation ({formatJPY(donationAmount)}) exceeds the calculated limit (
              {formatJPY(limit)}) by {formatJPY(overLimitAmount)}. Under One-Stop, both the Special
              Deduction (特例控除) and the Declaration Special Credit (申告特例控除) are capped once
              特例控除 hits{' '}
              {isFixedCapBinding && specialDeductionCap !== undefined
                ? `the ${formatJPY(specialDeductionCap)} statutory fixed cap`
                : '20% of 所得割'}
              , so excess donations only receive the 10% Basic Deduction (up to 30% of total net
              income).
            </Typography>
            {taxReturnSavesCost && (
              <Typography variant="body2" sx={{ fontWeight: 600, mt: 1 }}>
                Filing a tax return recovers the national income tax deduction on the excess
                donation, reducing out-of-pocket cost by{' '}
                {formatJPY(oneStopOutOfPocketCost - taxReturnOutOfPocketCost)}.
              </Typography>
            )}
          </>
        ) : (
          <Typography variant="body2">
            The One-Stop out-of-pocket cost is higher than the expected ≈2,000 yen because the Home
            Loan Tax Credit spillover leaves insufficient remaining residence tax (所得割) to absorb
            the full Furusato Nozei credit (Basic, Special, and Declaration Special credits).
          </Typography>
        )}
      </Box>
    </DetailedTooltip>
  );
};

export const FurusatoGiftValueTooltip: React.FC<{
  tempIncome: FurusatoNozeiDetails['giftTemporaryIncome'];
}> = ({ tempIncome }) => {
  const giftsPct = FURUSATO_AVERAGE_GIFT_COST_RATE.toPercent(1);
  const shippingPct = FURUSATO_AVERAGE_SHIPPING_COST_RATE.toPercent(1);

  return (
    <DetailedTooltip
      title={
        tempIncome.isEstimated ? 'Estimated Value of Gifts Received' : 'Value of Gifts Received'
      }
      icon={SIMPLE_TOOLTIP_ICON}
    >
      <Box>
        {tempIncome.isEstimated ? (
          <>
            <Typography variant="body2" sx={{ mb: 1 }}>
              Estimated at {giftsPct} of the donation amount based on the MIC Furusato Nozei status
              survey. Actual return value depends on the municipality and selected items, up to the
              statutory 30% procurement ceiling.
            </Typography>
            <Typography variant="body2">
              Delivery and shipping costs ({shippingPct} nationwide average) are excluded from the
              usable gift value shown here, though bundled shipping can count toward temporary
              income (see Return Gift Valuation above).
            </Typography>
            <SourceLinks sources={GIFT_VALUE_SOURCES} />
          </>
        ) : (
          <Typography variant="body2">
            Uses the custom return-gift economic benefit ({formatJPY(tempIncome.giftsValue)})
            entered for gifts delivered during this calendar year. Clear the custom value to return
            to the MIC survey estimate ({giftsPct} usable gift value, {shippingPct} shipping).
          </Typography>
        )}
      </Box>
    </DetailedTooltip>
  );
};
