// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { TemporaryIncomeResults } from '../../../types/tax';
import { formatJPY } from '../../../utils/formatters';
import SourceLinks from '../../ui/SourceLinks';
import { DetailedTooltip } from '../../ui/Tooltips';

interface NetTemporaryIncomeTooltipProps {
  temporaryIncome: TemporaryIncomeResults;
}

/**
 * Tooltip for the "Taxable Temporary Income" row: shows how pooled temporary income entries
 * become taxable temporary income via direct expenses, the ¥500,000 annual special deduction
 * (特別控除), pre-halving ordinary loss netting (所令198条), and ½ inclusion.
 * Shared by the Taxes and Social Insurance tabs.
 */
const NetTemporaryIncomeTooltip: React.FC<NetTemporaryIncomeTooltipProps> = ({
  temporaryIncome,
}) => {
  const {
    grossReceipts,
    directExpenses,
    gainBeforeDeduction,
    specialDeduction,
    netIncome,
    lossOffsetBeforeHalving = 0,
    taxableAmount,
  } = temporaryIncome;

  const hasLossRuleNote = gainBeforeDeduction < 0 || lossOffsetBeforeHalving > 0;

  return (
    <DetailedTooltip title="Temporary Income" iconAriaLabel="temporary income info">
      <Box>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          Calculation Breakdown
        </Typography>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '0.9rem',
            marginBottom: '8px',
          }}
        >
          <tbody>
            <tr>
              <td style={{ padding: '2px 0' }}>Gross Receipts:</td>
              <td
                style={{
                  padding: '2px 0 2px 12px',
                  textAlign: 'right',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {formatJPY(grossReceipts)}
              </td>
            </tr>
            {directExpenses > 0 && (
              <>
                <tr>
                  <td style={{ padding: '2px 0' }}>Direct Expenses:</td>
                  <Box
                    component="td"
                    sx={{
                      padding: '2px 0 2px 12px',
                      textAlign: 'right',
                      color: 'error.main',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    -{formatJPY(directExpenses)}
                  </Box>
                </tr>
                <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                  <td style={{ padding: '2px 0', fontWeight: 500 }}>
                    Net Before Special Deduction:
                  </td>
                  <td
                    style={{
                      padding: '2px 0 2px 12px',
                      textAlign: 'right',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatJPY(gainBeforeDeduction)}
                  </td>
                </Box>
              </>
            )}
            {specialDeduction > 0 && (
              <tr>
                <td style={{ padding: '2px 0' }}>Special Deduction (特別控除):</td>
                <Box
                  component="td"
                  sx={{
                    padding: '2px 0 2px 12px',
                    textAlign: 'right',
                    color: 'error.main',
                    whiteSpace: 'nowrap',
                  }}
                >
                  -{formatJPY(specialDeduction)}
                </Box>
              </tr>
            )}
            <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
              <td style={{ padding: '4px 0', fontWeight: 500 }}>
                Net Temporary Income (一時所得の金額):
              </td>
              <td
                style={{
                  padding: '4px 0 4px 12px',
                  textAlign: 'right',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
              >
                {formatJPY(netIncome)}
              </td>
            </Box>
            {lossOffsetBeforeHalving > 0 && (
              <tr>
                <td style={{ padding: '2px 0' }}>Ordinary Loss Offset (損益通算):</td>
                <Box
                  component="td"
                  sx={{
                    padding: '2px 0 2px 12px',
                    textAlign: 'right',
                    color: 'error.main',
                    whiteSpace: 'nowrap',
                  }}
                >
                  -{formatJPY(lossOffsetBeforeHalving)}
                </Box>
              </tr>
            )}
            <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
              <td style={{ padding: '4px 0', fontWeight: 600 }}>Taxable Temporary Income (½):</td>
              <td
                style={{
                  padding: '4px 0 4px 12px',
                  textAlign: 'right',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                {formatJPY(taxableAmount)}
              </td>
            </Box>
          </tbody>
        </table>

        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
          Special Deduction &amp; ½ Inclusion
        </Typography>
        <Typography variant="body2" sx={{ mb: hasLossRuleNote ? 1.5 : 1 }}>
          All temporary income in the calendar year shares a single ¥500,000 annual special
          deduction (特別控除). Half (½) of any positive net temporary income is added to aggregate
          net income (総所得金額).
        </Typography>

        {gainBeforeDeduction < 0 && (
          <Box sx={{ mb: lossOffsetBeforeHalving > 0 ? 1.5 : 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
              Temporary Income Losses
            </Typography>
            <Typography variant="body2">
              A temporary income loss can internally offset other temporary income (内部通算) in the
              same year, but an overall temporary income loss cannot offset other income categories
              (損益通算).
            </Typography>
          </Box>
        )}

        {lossOffsetBeforeHalving > 0 && (
          <Box sx={{ mb: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
              Loss Netting Order (所令198条)
            </Typography>
            <Typography variant="body2">
              Operating losses from business or real estate income offset net temporary income
              before the ½ inclusion is applied.
            </Typography>
          </Box>
        )}

        <SourceLinks
          sources={[
            {
              href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm',
              label: '一時所得 - NTA',
            },
            ...(hasLossRuleNote
              ? [
                  {
                    href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2250.htm',
                    label: '損益通算 - NTA',
                  },
                ]
              : []),
          ]}
        />
      </Box>
    </DetailedTooltip>
  );
};

export default NetTemporaryIncomeTooltip;
