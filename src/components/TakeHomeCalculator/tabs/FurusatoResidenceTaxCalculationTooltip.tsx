// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import { DECLARATION_SPECIAL_CREDIT_RATIOS } from '../../../data/furusatoNozei';
import { Rate } from '../../../data/rate';
import type { FurusatoNozeiDetails } from '../../../types/tax';
import { formatJPY } from '../../../utils/formatters';
import { FURUSATO_OUT_OF_POCKET_COST } from '../../../utils/residenceTax';
import ReferenceTable from '../../ui/ReferenceTable';
import SourceLinks, { type Source } from '../../ui/SourceLinks';
import { DetailedTooltip } from '../../ui/Tooltips';
import {
  buildFurusatoSpecialDeductionRateRows,
  getFurusatoSpecialDeductionRateHighlightIndex,
} from './referenceTableHighlight';

const RESIDENCE_TAX_CALCULATION_SOURCES: Source[] = [
  {
    href: 'https://www.city.chiyoda.lg.jp/koho/kurashi/zekin/juminze/furusatonozei-seido-shinkoku.html',
    label: 'ふるさと納税の制度と申告手続き (Chiyoda Ward)',
  },
];

const renderRateHeader = (english: string, japanese: string) => (
  <>
    {english}
    <Box
      component="span"
      sx={{ display: 'block', fontWeight: 400, fontSize: '0.75rem', whiteSpace: 'nowrap' }}
    >
      ({japanese})
    </Box>
  </>
);

const SPECIAL_RATE_HEADER = renderRateHeader('Special Rate', '特例控除割合');
const ONE_STOP_RATIO_HEADER = renderRateHeader('One-Stop Ratio', '申告特例控除割合');

const renderStackedLabel = (english: string, subtext: string) => (
  <>
    {english}
    <Box component="span" sx={{ display: 'block', fontSize: '0.75rem', color: 'text.secondary' }}>
      {subtext}
    </Box>
  </>
);

/** Formats a subtracted adjustment without producing `-¥0`. */
const formatSubtracted = (amount: number): string => formatJPY(amount > 0 ? -amount : 0);

interface FurusatoResidenceTaxCalculationTooltipProps {
  furusatoNozei: FurusatoNozeiDetails;
}

export const FurusatoResidenceTaxCalculationTooltip: React.FC<
  FurusatoResidenceTaxCalculationTooltipProps
> = ({ furusatoNozei }) => {
  const breakdown = furusatoNozei.calculationBreakdown;
  const oneStop = furusatoNozei.oneStop;
  const isOneStopEligible = oneStop?.eligible === true;
  const highlightIndex = getFurusatoSpecialDeductionRateHighlightIndex(
    breakdown.adjustedTaxableIncome,
    breakdown.isSeparateTaxationRate,
  );

  const eligibleDonation = Math.min(furusatoNozei.limit, breakdown.donationIncomeCeiling);
  const deductibleDonation = Math.max(eligibleDonation - FURUSATO_OUT_OF_POCKET_COST, 0);
  const uncappedSpecialDeduction = Math.round(
    deductibleDonation * breakdown.specialDeductionRate.toDecimal(),
  );
  const specialDeductionDiffersFromMin =
    furusatoNozei.residenceTaxSpecialDeduction !==
    Math.min(uncappedSpecialDeduction, breakdown.maxSpecialDeduction);
  const declarationFractionLabel =
    isOneStopEligible && !oneStop.declarationSpecialCreditRatio.equals(Rate.ZERO)
      ? (DECLARATION_SPECIAL_CREDIT_RATIOS.find(band =>
          band.ratio.equals(oneStop.declarationSpecialCreditRatio),
        )?.fractionLabel ?? oneStop.declarationSpecialCreditRatio.toPercent(3))
      : undefined;

  return (
    <DetailedTooltip
      title="Residence Tax Credit Calculation"
      iconAriaLabel="Residence tax credit calculation breakdown"
    >
      <Box sx={{ maxHeight: { sm: '75vh' }, overflowY: { sm: 'auto' }, pr: { sm: 0.5 } }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          1. Adjusted Taxable Income
        </Typography>
        <Box
          component="table"
          sx={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '0.85rem',
            fontVariantNumeric: 'tabular-nums',
            mb: 1,
            '& td': { py: '2px', px: 0 },
            '& td:first-of-type': { pr: 1 },
            '& td:last-of-type': { textAlign: 'right', whiteSpace: 'nowrap' },
          }}
        >
          <tbody>
            <tr>
              <td>{renderStackedLabel('Residence taxable income', '課税総所得金額')}</td>
              <td>{formatJPY(breakdown.residenceTaxableIncome)}</td>
            </tr>
            <tr>
              <td>{renderStackedLabel('Personal deduction difference', '人的控除額の差')}</td>
              <td>{formatSubtracted(breakdown.personalDeductionDifference)}</td>
            </tr>
            {breakdown.basicDeductionAdjustment > 0 && (
              <tr>
                <td>{renderStackedLabel('Basic deduction adjustment', '基礎控除 − ¥480,000')}</td>
                <td>{formatSubtracted(breakdown.basicDeductionAdjustment)}</td>
              </tr>
            )}
            <Box
              component="tr"
              sx={{ borderTop: '1px solid', borderColor: 'divider', '& td': { py: '4px' } }}
            >
              <Box component="td" sx={{ fontWeight: 600 }}>
                Adjusted taxable income:
              </Box>
              <td>
                <Box
                  component="span"
                  sx={
                    highlightIndex !== undefined
                      ? {
                          bgcolor: 'action.selected',
                          color: 'text.primary',
                          fontWeight: 600,
                          px: 0.5,
                          borderRadius: 0.5,
                        }
                      : { fontWeight: 600 }
                  }
                >
                  {formatJPY(breakdown.adjustedTaxableIncome)}
                </Box>
              </td>
            </Box>
          </tbody>
        </Box>

        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          2. Statutory Rate Lookup
        </Typography>
        {breakdown.isSeparateTaxationRate && (
          <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, p: 0.75, mb: 1 }}>
            <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
              Aggregate taxable income is ¥0 or offset by the personal deduction difference
              adjustment while investment income is reported under separate taxation (申告分離課税),
              so the statutory separate-taxation rate{' '}
              <strong>{breakdown.specialDeductionRate.toPercent(3)}</strong> (90% −
              separate-taxation income tax rate × 1.021) applies instead of the aggregate table
              below.
            </Typography>
          </Box>
        )}
        <ReferenceTable
          headers={
            isOneStopEligible
              ? ['Adjusted Income (¥)', SPECIAL_RATE_HEADER, ONE_STOP_RATIO_HEADER]
              : ['Adjusted Income (¥)', SPECIAL_RATE_HEADER]
          }
          rows={buildFurusatoSpecialDeductionRateRows(isOneStopEligible)}
          highlightedRow={highlightIndex}
        />
        <Box sx={{ mt: 0.5, mb: 1 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
            Upper bounds inclusive.
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
            特例控除割合 = 90% − (income tax rate × 1.021, including 2.1% reconstruction surtax /
            復興特別所得税).
          </Typography>
          {isOneStopEligible && (
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
              * 申告特例控除割合 = (income tax rate × 1.021) ÷ 特例控除割合, capped at the 33% band
              above ¥9M.
            </Typography>
          )}
        </Box>

        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          3. Credit Calculation &amp; Caps
        </Typography>
        <Box sx={{ p: 1, bgcolor: 'action.hover', borderRadius: 1 }}>
          <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.75 }}>
            <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>
              Deductible Donation
            </Box>
            {eligibleDonation >= FURUSATO_OUT_OF_POCKET_COST
              ? `${formatJPY(eligibleDonation)} − ¥2,000 = `
              : `max(${formatJPY(eligibleDonation)} − ¥2,000, ¥0) = `}
            <strong>{formatJPY(deductibleDonation)}</strong>
            <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
              Donation ceiling (30% × total net income, 総所得金額等):{' '}
              {formatJPY(breakdown.donationIncomeCeiling)}
            </Box>
          </Typography>
          <Typography variant="body2" sx={{ fontSize: '0.85rem', mb: 0.75 }}>
            <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>
              Basic Deduction (基本控除)
            </Box>
            10% × {formatJPY(deductibleDonation)} ={' '}
            <strong>{formatJPY(furusatoNozei.residenceTaxDonationBasicDeduction)}</strong>
          </Typography>
          <Typography
            variant="body2"
            sx={{ fontSize: '0.85rem', mb: isOneStopEligible ? 0.75 : 0 }}
          >
            <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>
              Special Deduction (特例控除)
            </Box>
            {formatJPY(deductibleDonation)} × {breakdown.specialDeductionRate.toPercent(3)} ={' '}
            {formatJPY(uncappedSpecialDeduction)}
            <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
              20% cap (20% × {formatJPY(breakdown.residenceTaxIncomeBasedForCap)} 所得割):{' '}
              {formatJPY(breakdown.maxSpecialDeduction)}
            </Box>
            <Box component="span" sx={{ display: 'block' }}>
              Applied credit: min({formatJPY(uncappedSpecialDeduction)},{' '}
              {formatJPY(breakdown.maxSpecialDeduction)}) ={' '}
              <strong>{formatJPY(furusatoNozei.residenceTaxSpecialDeduction)}</strong>
              {specialDeductionDiffersFromMin && (
                <>
                  {' '}
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    (rounded up for municipal/prefectural split)
                  </Box>
                </>
              )}
            </Box>
          </Typography>
          {isOneStopEligible && (
            <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
              <Box component="span" sx={{ display: 'block', fontWeight: 600 }}>
                Declaration Special Credit (申告特例控除 — One-Stop only)
              </Box>
              {declarationFractionLabel ? (
                <>
                  特例控除 × 申告特例控除割合 ({declarationFractionLabel}) ={' '}
                  <strong>{formatJPY(oneStop.residenceTaxDeclarationSpecialCredit)}</strong>
                </>
              ) : (
                <>
                  <strong>{formatJPY(oneStop.residenceTaxDeclarationSpecialCredit)}</strong>{' '}
                  <Box component="span" sx={{ color: 'text.secondary' }}>
                    (no deductible donation above ¥2,000)
                  </Box>
                </>
              )}
            </Typography>
          )}
        </Box>

        <SourceLinks sources={RESIDENCE_TAX_CALCULATION_SOURCES} />
      </Box>
    </DetailedTooltip>
  );
};
