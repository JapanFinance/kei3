// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import {
  FURUSATO_AVERAGE_ECONOMIC_BENEFIT_RATE,
  FURUSATO_AVERAGE_GIFT_COST_RATE,
  FURUSATO_AVERAGE_SHIPPING_COST_RATE,
} from '../../../data/furusatoNozei';
import { formatJPY } from '../../../utils/formatters';
import type { FurusatoTemporaryIncome } from '../../../utils/furusatoNozei';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks, { type Source } from '../../ui/SourceLinks';
import { DetailedTooltip } from '../../ui/Tooltips';

export const MIC_FY2025_SURVEY_SOURCE: Source = {
  href: 'https://www.soumu.go.jp/main_content/001085011.pdf',
  label: '令和8年度調査結果 (MIC FY2025 survey — 26.5% goods, 5.7% shipping)',
};

const NTA_DELIVERY_YEAR_SOURCE: Source = {
  href: 'https://www.nta.go.jp/law/shitsugi/shotoku/03/08.htm',
  label: '返礼品の収入計上時期 (NTA Q&A — Year of receipt)',
};

const RETURN_GIFT_VALUATION_SOURCES: Source[] = [
  {
    href: 'https://www.kfs.go.jp/service/JP/126/02/index.html',
    label: '令和4年2月7日裁決 (National Tax Tribunal — Procurement & shipping valuation)',
  },
  {
    href: 'https://www.nta.go.jp/about/organization/ntc/soshoshiryo/kazei/2024/pdf/13940.pdf',
    label: '横浜地裁 令和6年2月14日判決 (順号13940 — Procurement valuation upheld)',
  },
  {
    href: 'https://www.nta.go.jp/about/organization/ntc/soshoshiryo/kazei/2024/pdf/14061.pdf',
    label: '東京高裁 令和6年12月11日判決 (順号14061 — Appeal affirmed)',
  },
  NTA_DELIVERY_YEAR_SOURCE,
  MIC_FY2025_SURVEY_SOURCE,
];

const TEMPORARY_INCOME_SOURCES: Source[] = [
  {
    href: 'https://www.nta.go.jp/law/shitsugi/shotoku/02/37.htm',
    label: '「ふるさと納税」の返礼品と一時所得 (NTA Q&A — Classification)',
  },
  NTA_DELIVERY_YEAR_SOURCE,
  {
    href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm',
    label: '一時所得 (NTA Tax Answer No. 1490)',
  },
];

export const FurusatoReturnGiftValueTooltip: React.FC = () => {
  const giftsPct = FURUSATO_AVERAGE_GIFT_COST_RATE.toPercent(1);
  const shippingPct = FURUSATO_AVERAGE_SHIPPING_COST_RATE.toPercent(1);
  const combinedPct = FURUSATO_AVERAGE_ECONOMIC_BENEFIT_RATE.toPercent(1);

  return (
    <DetailedTooltip title="Return Gift Valuation" icon={SIMPLE_TOOLTIP_ICON}>
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>Procurement Cost & Shipping:</strong> For tax purposes, the fair market value
          (時価) of return gifts (返礼品) is based on each municipality's procurement cost
          (返礼品調達価格), capped by statute at 30% of the donation. Where procurement and delivery
          are contracted together, the National Tax Tribunal held that shipping cost is included in
          the economic benefit, whereas municipalities that contract and pay delivery separately
          typically exclude shipping from their reported procurement cost.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>Default Estimate:</strong> Unless a custom value is entered, this calculator uses
          the MIC nationwide averages ({giftsPct} gifts + {shippingPct} shipping = {combinedPct}{' '}
          combined) as a conservative economic benefit estimate. Actual amounts depend on each
          municipality's valuation for the gifts received. Enter a custom value (including ¥0 for
          donations without return gifts or gifts delivered in another year) to override the
          estimate.
        </Typography>
        <Typography variant="body2">
          <strong>Delivery Year:</strong> Return gift value is recognized in the calendar year the
          gifts are delivered, not the year the donation is made.
        </Typography>
        <SourceLinks sources={RETURN_GIFT_VALUATION_SOURCES} />
      </Box>
    </DetailedTooltip>
  );
};

interface FurusatoTemporaryIncomeTooltipProps {
  temporaryIncome: FurusatoTemporaryIncome;
  hasCost: boolean;
  isCustomDonation?: boolean;
}

export const FurusatoTemporaryIncomeTooltip: React.FC<FurusatoTemporaryIncomeTooltipProps> = ({
  temporaryIncome,
  hasCost,
  isCustomDonation = false,
}) => {
  const giftsPct = FURUSATO_AVERAGE_GIFT_COST_RATE.toPercent(1);
  const shippingPct = FURUSATO_AVERAGE_SHIPPING_COST_RATE.toPercent(1);
  const hasNetTempIncome = temporaryIncome.netTemporaryIncome > 0;
  const approxPrefix = temporaryIncome.isEstimated ? '≈ ' : '';

  return (
    <DetailedTooltip
      title="Temporary Income from Furusato Nozei"
      icon={hasCost ? <WarningIcon fontSize="small" color="warning" /> : SIMPLE_TOOLTIP_ICON}
      {...(hasCost && {
        iconSx: { color: 'warning.main' },
        iconAriaLabel: 'Taxable temporary income warning',
      })}
    >
      <Box>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Return gifts (返礼品) received from municipalities are classified as{' '}
          <strong>Temporary Income (一時所得)</strong> in the calendar year delivered. The Furusato
          Nozei donation itself is not deductible as an expense against temporary income because it
          is claimed separately as a donation deduction/credit.
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          When taxable temporary income arises (total temporary income exceeding the ¥500,000 annual
          special deduction), filing a tax return is required, so the One-Stop Exception
          (ワンストップ特例制度) does not apply to that year's donations.
        </Typography>
        <Box sx={{ pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {temporaryIncome.isEstimated
              ? 'Estimated Temporary Income'
              : 'Temporary Income Calculation'}
          </Typography>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <tbody>
              {temporaryIncome.isEstimated ? (
                <>
                  <tr>
                    <td style={{ padding: '2px 0' }}>Value of gifts received ({giftsPct}):</td>
                    <td style={{ padding: '2px 0', textAlign: 'right' }}>
                      ≈ {formatJPY(temporaryIncome.giftsValue)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '2px 0' }}>Estimated shipping ({shippingPct}):</td>
                    <td style={{ padding: '2px 0', textAlign: 'right' }}>
                      ≈ {formatJPY(temporaryIncome.shippingCost)}
                    </td>
                  </tr>
                  <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                    <td style={{ padding: '4px 0', fontWeight: 600 }}>
                      Estimated economic benefit:
                    </td>
                    <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                      ≈ {formatJPY(temporaryIncome.economicBenefit)}
                    </td>
                  </Box>
                </>
              ) : (
                <tr>
                  <td style={{ padding: '4px 0', fontWeight: 600 }}>Entered economic benefit:</td>
                  <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                    {formatJPY(temporaryIncome.economicBenefit)}
                  </td>
                </tr>
              )}
              <tr>
                <td style={{ padding: '2px 0' }}>Annual special deduction (特別控除):</td>
                <td style={{ padding: '2px 0', textAlign: 'right' }}>
                  {formatJPY(-temporaryIncome.specialDeduction)}
                </td>
              </tr>
              <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                <td style={{ padding: '4px 0', fontWeight: 600 }}>Net temporary income:</td>
                <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                  {hasNetTempIncome
                    ? `${approxPrefix}${formatJPY(temporaryIncome.netTemporaryIncome)}`
                    : formatJPY(0)}
                </td>
              </Box>
              {hasNetTempIncome && (
                <tr>
                  <td style={{ padding: '2px 0', fontWeight: 600 }}>
                    Taxable temporary income (½):
                  </td>
                  <Box
                    component="td"
                    sx={{
                      padding: '2px 0',
                      textAlign: 'right',
                      fontWeight: 600,
                      ...(hasCost && { color: 'warning.main' }),
                    }}
                  >
                    {approxPrefix}
                    {formatJPY(temporaryIncome.taxableTemporaryIncome)}
                  </Box>
                </tr>
              )}
            </tbody>
          </table>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
            {hasNetTempIncome
              ? temporaryIncome.isEstimated
                ? `Half (½) of positive net temporary income is added to aggregate net income (総所得金額). Calculated assuming ${isCustomDonation ? 'the entered donation amount' : 'donations at the limit'}, no other temporary income, and delivery within the same tax year.`
                : 'Half (½) of positive net temporary income is added to aggregate net income (総所得金額). Calculated from the entered return-gift economic benefit assuming no other temporary income.'
              : `The ¥500,000 special deduction (特別控除) is shared across all temporary income in the calendar year. Half (½) of any excess is added to aggregate net income (総所得金額).`}
          </Typography>
        </Box>
        <SourceLinks sources={TEMPORARY_INCOME_SOURCES} />
      </Box>
    </DetailedTooltip>
  );
};
