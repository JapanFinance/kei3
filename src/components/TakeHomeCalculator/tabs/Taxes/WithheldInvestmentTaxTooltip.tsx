// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import React from 'react';

import type { WithholdingOnlyInvestmentIncome } from '../../../../types/incomeStreams';
import { formatJPY } from '../../../../utils/formatters';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip } from '../../../ui/Tooltips';

/**
 * The amounts the withholding is charged on, as label and amount pairs: each withholding designated
 * account at its own base (its dividends after the foreign tax, with its loss netted against them,
 * never below zero), then the dividends outside an account less the foreign tax withheld on them,
 * and the interest, taxed in full. Listing the accounts one by one is what makes the rows add up
 * to the taxed amount when a loss in one account exceeds its dividends while another account has
 * dividends.
 */
const accountLabel = (account: WithholdingOnlyInvestmentIncome['accounts'][number]) =>
  `Account ${account.position} (${[
    account.capitalGains !== 0 && `sales ${formatJPY(account.capitalGains)}`,
    account.dividends !== 0 && `dividends ${formatJPY(account.dividends)}`,
    account.foreignTax && `foreign tax ${formatJPY(account.foreignTax)}`,
  ]
    .filter(Boolean)
    .join(', ')})`;

const withheldBaseRows = (
  base: WithholdingOnlyInvestmentIncome,
): [label: string, amount: number][] => [
  ...base.accounts.map((account): [string, number] => [accountLabel(account), account.base]),
  ...(base.dividends !== 0
    ? [['Dividends (other accounts)', base.dividends] as [string, number]]
    : []),
  ...(base.dividendsForeignTax
    ? [['Less foreign tax on those dividends', -base.dividendsForeignTax] as [string, number]]
    : []),
  ...(base.interest !== 0 ? [['Interest paid in Japan', base.interest] as [string, number]] : []),
];

/**
 * Tooltip for the two rows of tax withheld on investment income left to withholding: what the
 * withholding settles and the amounts it was taken from. One component for both rows, so the
 * income-tax and residence-tax rows tell the same story.
 */
export const WithheldInvestmentTaxTooltip: React.FC<{
  withheld: WithholdingOnlyInvestmentIncome;
}> = ({ withheld }) => (
  <DetailedTooltip title="Tax Withheld on Investment Income">
    <Box>
      <Typography variant="body2" sx={{ mb: 1 }}>
        Investment income left to withholding (申告不要): the payer withholds 15.315% income tax and
        5% residence tax, which settles the tax in full. The amount is not reported on a tax return
        and is in no assessed figure above.
      </Typography>
      <Typography variant="body2" sx={{ mb: 1 }}>
        In a withholding designated account, the year's net loss on sales is offset against the
        dividends received into the account before withholding, so a loss can bring the tax on the
        dividends down to nothing. Accounts are not combined with each other, so a loss left over in
        one account does not reduce the tax on dividends in another.
      </Typography>
      {/* 措法9条の2③, 措令4条の5⑫ */}
      {withheld.foreignTax !== undefined && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          On dividends from a foreign company or fund, the withholding is charged on the dividends
          after the foreign tax withheld abroad. Left to withholding, that foreign tax is not
          credited against Japanese tax.
        </Typography>
      )}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
        <tbody>
          {withheldBaseRows(withheld).map(([label, amount]) => (
            <tr key={label}>
              <td style={{ padding: '2px 0' }}>{label}:</td>
              <td style={{ padding: '2px 0', textAlign: 'right' }}>{formatJPY(amount)}</td>
            </tr>
          ))}
          <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
            <td style={{ padding: '4px 0', fontWeight: 600 }}>Taxed amount:</td>
            <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
              {formatJPY(withheld.taxedAmount)}
            </td>
          </Box>
          <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
            <td style={{ padding: '4px 0', fontWeight: 600 }}>Income tax withheld (15.315%):</td>
            <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
              {formatJPY(withheld.tax.national)}
            </td>
          </Box>
          <tr>
            <td style={{ padding: '4px 0', fontWeight: 600 }}>Residence tax withheld (5%):</td>
            <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
              {formatJPY(withheld.tax.residence)}
            </td>
          </tr>
        </tbody>
      </table>
      <SourceLinks
        sources={[
          {
            href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1463.htm',
            label: 'Tax on the sale of shares (株式等を譲渡したときの課税) - NTA',
          },
          {
            href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1330.htm',
            label: 'Dividend income (配当所得) - NTA',
          },
          {
            href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1310.htm',
            label: 'Interest income (利子所得) - NTA',
          },
        ]}
      />
    </Box>
  </DetailedTooltip>
);
