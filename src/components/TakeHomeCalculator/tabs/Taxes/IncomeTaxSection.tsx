// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Typography from '@mui/material/Typography';
import React, { useState } from 'react';

import { getNationalBasicDeductionTiers } from '../../../../data/nationalBasicDeduction';
import type { TakeHomeResults, TakeHomeInputs } from '../../../../types/tax';
import { formatJPY } from '../../../../utils/formatters';
import { applyDeductionSpillover } from '../../../../utils/investmentIncome';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import HighlightedRowValue from '../../../ui/HighlightedRowValue';
import ReferenceTable from '../../../ui/ReferenceTable';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import {
  buildNationalBasicDeductionRows,
  getNationalBasicDeductionHighlightIndex,
  buildNationalIncomeTaxBracketRows,
  getNationalIncomeTaxBracketHighlightIndex,
} from '../shared/referenceTableHighlight';
import AdditionalDeductionsTooltip from './AdditionalDeductionsTooltip';
import { DependentDeductionTooltip } from './DependentDeductionTooltip';
import {
  ForeignTaxCreditTooltip,
  ForeignTaxPaidTooltip,
  IncomeTaxCreditTooltip,
  SurtaxCreditTooltip,
  hasForeignTaxCreditDetails,
} from './ForeignTaxCreditTooltips';
import { HighIncomeMinimumTaxTooltip } from './HighIncomeMinimumTaxTooltip';
import { WithheldInvestmentTaxTooltip } from './WithheldInvestmentTaxTooltip';

const INCOME_TAX_FOREIGN_CREDIT_ID = 'income-tax-foreign-tax-credit-details';

/** A credit shown as a reduction, with a zero shown as ¥0 rather than as a negative zero. */
const formatReduction = (amount: number): string => formatJPY(amount > 0 ? -amount : 0);

interface IncomeTaxSectionProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
  totalSocialInsurance: number;
  totalIncomeTax: number;
}

export const IncomeTaxSection: React.FC<IncomeTaxSectionProps> = ({
  results,
  inputs,
  totalSocialInsurance,
  totalIncomeTax,
}) => {
  const [showIncomeTaxForeignCredit, setShowIncomeTaxForeignCredit] = useState(false);

  const basicDeductionTiers = getNationalBasicDeductionTiers(inputs.incomeYear);

  // Investment income reported under 申告分離課税 is taxed inside the calculation below; the
  // amounts left to withholding are settled by the tax withheld at source, which is shown as a
  // row of its own under each tax and counted in that tax's total, as on the Summary tab. The
  // foreign tax paid is a row of its own under income tax in the same way.
  const separateInvestment = results.investmentIncome?.reported?.separate;
  const separateInvestmentNetTotal = separateInvestment
    ? separateInvestment.netIncome.capitalGains + separateInvestment.netIncome.dividends
    : 0;
  // Deductions spilled over from 総所得金額 onto the 申告分離課税 classes (措法8条の4③三,
  // 37条の10⑥五), computed before the ¥1,000 taxable-income floor (通則法118条①) so the
  // rounding remainder is not misattributed to leftover deductions.
  const separateAfterDeductions = separateInvestment
    ? applyDeductionSpillover(
        {
          aggregate: results.totalNetIncome - separateInvestmentNetTotal,
          dividends: separateInvestment.netIncome.dividends,
          capitalGains: separateInvestment.netIncome.capitalGains,
        },
        totalSocialInsurance +
          results.dcPlanContributions +
          (results.nationalIncomeTaxBasicDeduction ?? 0) +
          results.dependentDeductions.nationalTax.total +
          results.additionalDeductions.national +
          (results.personalDeductions?.national ?? 0),
      )
    : undefined;
  const separateDeductionSpillover = separateAfterDeductions
    ? separateInvestmentNetTotal -
      separateAfterDeductions.capitalGains -
      separateAfterDeductions.dividends
    : 0;
  const withheldInvestment = results.investmentIncome?.withheld;
  const withheldNational = withheldInvestment?.tax.national ?? 0;
  const foreignTaxCredit = results.foreignTaxCredit;
  // The Foreign Tax Credit rows appear whenever foreign tax was paid, even when none of it is
  // credited, so a figure entered in the hope of a credit is always answered; with no foreign tax
  // they stay out of the way.
  const showForeignTaxCredit = results.foreignTaxPaid !== undefined;
  const withheldForeignTax = withheldInvestment?.foreignTax;
  const foreignTaxCreditDetails = hasForeignTaxCreditDetails(foreignTaxCredit)
    ? foreignTaxCredit
    : undefined;
  const hasHomeLoanResidenceSpillover = (results.homeLoanTaxCredit?.appliedToResidenceTax ?? 0) > 0;

  // Which reference-table row applies to this taxpayer (undefined → highlight nothing). Basic
  // deductions key off 合計所得金額; the income-tax bracket off the (already 1,000-floored) taxable
  // income. Guard on a positive value so a zero-income result doesn't highlight a misleading row.
  const nationalBasicDeductionHighlight =
    results.totalNetIncome > 0
      ? getNationalBasicDeductionHighlightIndex(basicDeductionTiers, results.totalNetIncome)
      : undefined;
  const incomeTaxBracketHighlight =
    results.taxableIncomeForNationalIncomeTax !== undefined &&
    results.taxableIncomeForNationalIncomeTax > 0
      ? getNationalIncomeTaxBracketHighlightIndex(results.taxableIncomeForNationalIncomeTax)
      : undefined;

  return (
    <Box sx={{ mb: 1 }}>
      <Typography variant="h6" sx={{ mb: 1, fontSize: '1.1rem', fontWeight: 600 }}>
        Income Tax Calculation
      </Typography>

      <ResultRow
        label={
          <span>
            Basic Deduction
            <DetailedTooltip title="National Income Tax Basic Deduction">
              <Box sx={{ minWidth: { xs: 0, sm: 320 }, maxWidth: { xs: '100vw', sm: 420 } }}>
                <HighlightedRowValue label="Net income" value={results.totalNetIncome} />
                <ReferenceTable
                  headers={['Net Income (¥)', 'Deduction Amount']}
                  highlightedRow={nationalBasicDeductionHighlight}
                  rows={buildNationalBasicDeductionRows(basicDeductionTiers)}
                />
                <SourceLinks
                  heading="Official Sources (NTA)"
                  sources={[
                    {
                      href: 'https://www.nta.go.jp/users/gensen/2025kiso/index.htm#a-01',
                      label: '令和７年度税制改正による所得税の基礎控除の見直し等について',
                    },
                    {
                      href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm',
                      label: '基礎控除',
                    },
                  ]}
                />
              </Box>
            </DetailedTooltip>
          </span>
        }
        value={formatJPY(-(results.nationalIncomeTaxBasicDeduction ?? 0))}
        type="detail"
      />

      {results.dependentDeductions.nationalTax.total > 0 && (
        <ResultRow
          label={
            <span>
              Dependent Deductions
              <DetailedTooltip title="Dependent-Related Deductions (National Tax)">
                <DependentDeductionTooltip
                  deductions={results.dependentDeductions}
                  taxType="national"
                />
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(-results.dependentDeductions.nationalTax.total)}
          type="detail"
        />
      )}

      {results.additionalDeductions.national + (results.personalDeductions?.national ?? 0) > 0 && (
        <ResultRow
          label={
            <span>
              Other Deductions
              <AdditionalDeductionsTooltip
                deductions={results.additionalDeductions}
                personalDeductions={results.personalDeductions}
                incomeYear={inputs.incomeYear}
                taxType="national"
              />
            </span>
          }
          value={formatJPY(
            -(results.additionalDeductions.national + (results.personalDeductions?.national ?? 0)),
          )}
          type="detail"
        />
      )}

      {results.taxableIncomeForNationalIncomeTax !== undefined && (
        <ResultRow
          label={
            <span>
              Taxable Income
              <DetailedTooltip
                title="Taxable Income for National Income Tax"
                icon={SIMPLE_TOOLTIP_ICON}
              >
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    Taxable Income Calculation
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    Taxable income is calculated by subtracting all applicable deductions from net
                    income.
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    <strong>Formula:</strong> Net Income - Applicable Deductions = Taxable Income
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    <strong>Rounding:</strong> The taxable income is rounded down to the nearest
                    1,000 yen before applying tax rates.
                  </Typography>
                  <SourceLinks
                    sources={[
                      {
                        href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm',
                        label: '所得税の税率 - NTA',
                      },
                    ]}
                  />
                </Box>
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(results.taxableIncomeForNationalIncomeTax)}
          type="detail-subtotal"
        />
      )}

      {results.nationalIncomeTaxBase !== undefined && (
        <ResultRow
          label={
            <span>
              Base Income Tax
              <DetailedTooltip title="Base Income Tax">
                <Box>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    This is the income tax calculated using the standard progressive tax brackets,
                    before applying the special reconstruction surtax.
                  </Typography>
                  <Box sx={{ mt: 1 }}>
                    <HighlightedRowValue
                      label="Taxable income"
                      value={results.taxableIncomeForNationalIncomeTax}
                    />
                    <ReferenceTable
                      headers={['Taxable Income (¥)', 'Tax Rate', 'Deduction (¥)']}
                      highlightedRow={incomeTaxBracketHighlight}
                      rows={buildNationalIncomeTaxBracketRows()}
                    />
                    <SourceLinks
                      sources={[
                        {
                          href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm',
                          label: '所得税の税率 - NTA',
                        },
                      ]}
                    />
                  </Box>
                </Box>
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(results.nationalIncomeTaxBase)}
          type="detail"
        />
      )}

      {separateInvestment && (
        <ResultRow
          label={
            <span>
              Tax on Investment Income (separate)
              <DetailedTooltip title="Income Tax on Investment Income under Separate Taxation">
                <Box>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    A flat 15% of the taxable investment income. The taxable amount is the net
                    investment income reported under separate taxation, less any income deductions
                    too large for the other income to absorb. The deductions are subtracted from the
                    other income first, as in the Taxable Income row above, and only the part left
                    over is subtracted from the investment income. The reconstruction surtax below
                    applies to this and the base income tax together.
                  </Typography>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                    <tbody>
                      <tr>
                        <td style={{ padding: '2px 0' }}>Net investment income (separate):</td>
                        <td style={{ padding: '2px 0', textAlign: 'right' }}>
                          {formatJPY(separateInvestmentNetTotal)}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ padding: '2px 0' }}>
                          Deductions left over from other income:
                        </td>
                        <Box
                          component="td"
                          sx={{
                            padding: '2px 0',
                            textAlign: 'right',
                            ...(separateDeductionSpillover > 0 && { color: 'error.main' }),
                          }}
                        >
                          {formatReduction(separateDeductionSpillover)}
                        </Box>
                      </tr>
                      <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                        <td style={{ padding: '4px 0', fontWeight: 600 }}>
                          Taxable (¥1,000 floor):
                        </td>
                        <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                          {formatJPY(
                            separateInvestment.taxable.capitalGains +
                              separateInvestment.taxable.dividends,
                          )}
                        </td>
                      </Box>
                      <Box component="tr" sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                        <td style={{ padding: '4px 0', fontWeight: 600 }}>Tax at 15%:</td>
                        <td style={{ padding: '4px 0', textAlign: 'right', fontWeight: 600 }}>
                          {formatJPY(separateInvestment.nationalIncomeTaxBase)}
                        </td>
                      </Box>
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
                    ]}
                  />
                </Box>
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(separateInvestment.nationalIncomeTaxBase)}
          type="detail"
        />
      )}

      {results.homeLoanTaxCredit && results.homeLoanTaxCredit.appliedToIncomeTax > 0 && (
        <ResultRow
          label={
            <span>
              Home Loan Tax Credit
              <DetailedTooltip
                title="Home Loan Tax Credit — Income Tax Portion"
                icon={
                  !hasHomeLoanResidenceSpillover && results.homeLoanTaxCredit.unusedCredit > 0 ? (
                    <WarningIcon fontSize="small" color="warning" />
                  ) : (
                    SIMPLE_TOOLTIP_ICON
                  )
                }
                {...(!hasHomeLoanResidenceSpillover && results.homeLoanTaxCredit.unusedCredit > 0
                  ? {
                      iconAriaLabel: `Home loan tax credit warning: ${formatJPY(results.homeLoanTaxCredit.unusedCredit)} could not be applied`,
                    }
                  : {
                      iconAriaLabel: 'Home loan tax credit details',
                    })}
              >
                <Box>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    A tax credit (税額控除) for homeowners with a home loan. It reduces the base
                    income tax before the reconstruction surtax is calculated.
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 0.5 }}>
                    <strong>Applied to income tax:</strong>{' '}
                    {formatJPY(results.homeLoanTaxCredit.appliedToIncomeTax)}
                  </Typography>
                  {results.homeLoanTaxCredit.appliedToResidenceTax > 0 && (
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      The available credit amount is larger than the income tax. The remainder
                      spills over to residence tax. See the <strong>Home Loan Tax Credit</strong>{' '}
                      line under Residence Tax (below) for the spillover cap and any amount that
                      cannot be claimed.
                    </Typography>
                  )}
                  {/* With no spillover there is no Residence Tax row to carry the warning, so
                      the lost credit is disclosed here instead. */}
                  {!hasHomeLoanResidenceSpillover && results.homeLoanTaxCredit.unusedCredit > 0 && (
                    <Typography variant="body2" sx={{ mb: 1, color: 'warning.main' }}>
                      The available credit amount (
                      {formatJPY(results.homeLoanTaxCredit.availableCredit)}) is larger than the
                      income tax, but the remainder cannot spill over to residence tax:{' '}
                      {results.homeLoanTaxCredit.residenceTaxSpilloverCap
                        ?.residenceIncomeBasedCap === 0
                        ? 'no income-based portion (所得割) is levied this year, and the credit does not reduce the per-capita portion (均等割)'
                        : 'there is no taxable total income (所得税の課税総所得金額等) for the spillover cap to be computed from'}
                      . {formatJPY(results.homeLoanTaxCredit.unusedCredit)} cannot be applied and is
                      lost.
                    </Typography>
                  )}
                  <SourceLinks
                    sources={[
                      {
                        href: 'https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/keisubetsu/juutaku.htm',
                        label: '住宅借入金等特別控除 - NTA',
                      },
                      {
                        href: 'https://www.mlit.go.jp/jutakukentiku/house/jutakukentiku_house_tk2_000017.html',
                        label: '住宅ローン減税 - 国土交通省 (MLIT)',
                      },
                    ]}
                  />
                </Box>
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(-results.homeLoanTaxCredit.appliedToIncomeTax)}
          type="detail"
        />
      )}

      {results.highIncomeMinimumTax && (
        <ResultRow
          label={
            <span>
              Minimum Tax on High Income
              <HighIncomeMinimumTaxTooltip minimumTax={results.highIncomeMinimumTax} />
            </span>
          }
          value={formatJPY(results.highIncomeMinimumTax.additionalIncomeTax)}
          type="detail"
        />
      )}

      {results.reconstructionSurtax !== undefined && (
        <ResultRow
          label={
            <span>
              Reconstruction Surtax (2.1%)
              <DetailedTooltip title="Special Reconstruction Surtax" icon={SIMPLE_TOOLTIP_ICON}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    復興特別所得税
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    A temporary surtax of 2.1% on the base income tax after the home loan tax credit
                    and before the foreign tax credit (基準所得税額), rounded down to the yen.
                    Originally introduced to help fund reconstruction efforts after the 2011 Great
                    East Japan Earthquake and tsunami.
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    <strong>Rate:</strong> 2.1% of the base income tax after the home loan tax
                    credit (基準所得税額)
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    <strong>Period:</strong> January 1, 2013 - December 31, 2037 (25 years)
                  </Typography>
                  <SourceLinks
                    sources={[
                      {
                        href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm',
                        label: '所得税の税率 - NTA',
                      },
                      {
                        href: 'https://www.nta.go.jp/publication/pamph/shotoku/fukko_tokubetsu/index.htm',
                        label: '個人の方に係る復興特別所得税のあらまし - NTA',
                      },
                    ]}
                  />
                </Box>
              </DetailedTooltip>
            </span>
          }
          value={formatJPY(results.reconstructionSurtax)}
          type="detail"
        />
      )}

      {showForeignTaxCredit && (
        <ResultRow
          label="Foreign Tax Credit"
          {...(foreignTaxCreditDetails && {
            disclosure: {
              expanded: showIncomeTaxForeignCredit,
              onToggle: () => setShowIncomeTaxForeignCredit(open => !open),
              controlsId: INCOME_TAX_FOREIGN_CREDIT_ID,
            },
          })}
          labelSuffix={
            <ForeignTaxCreditTooltip
              credit={foreignTaxCredit}
              withheldForeignTax={withheldForeignTax}
            />
          }
          value={formatReduction(
            (foreignTaxCredit?.credit.incomeTax ?? 0) +
              (foreignTaxCredit?.credit.reconstructionSurtax ?? 0),
          )}
          type="detail"
        />
      )}
      {showForeignTaxCredit && foreignTaxCreditDetails && (
        <Collapse in={showIncomeTaxForeignCredit} id={INCOME_TAX_FOREIGN_CREDIT_ID}>
          <Box sx={{ ml: 2, mb: 1 }}>
            <ResultRow
              label={
                <span>
                  Income tax credit
                  <IncomeTaxCreditTooltip
                    credit={foreignTaxCreditDetails}
                    withheldForeignTax={withheldForeignTax}
                  />
                </span>
              }
              value={formatReduction(foreignTaxCreditDetails.credit.incomeTax)}
              type="detail"
            />
            <ResultRow
              label={
                <span>
                  Surtax credit
                  <SurtaxCreditTooltip
                    credit={foreignTaxCreditDetails}
                    reconstructionSurtax={results.reconstructionSurtax ?? 0}
                  />
                </span>
              }
              value={formatReduction(foreignTaxCreditDetails.credit.reconstructionSurtax)}
              type="detail"
            />
          </Box>
        </Collapse>
      )}

      {withheldInvestment && (
        <ResultRow
          label={
            <span>
              Withheld on Investment Income
              <WithheldInvestmentTaxTooltip withheld={withheldInvestment} />
            </span>
          }
          value={formatJPY(withheldNational)}
          type="detail"
        />
      )}

      {results.foreignTaxPaid !== undefined && (
        <ResultRow
          label={
            <span>
              Foreign Tax Paid
              <ForeignTaxPaidTooltip
                foreignTaxPaid={results.foreignTaxPaid}
                credit={foreignTaxCredit}
                withheldForeignTax={withheldForeignTax}
              />
            </span>
          }
          value={formatJPY(results.foreignTaxPaid)}
          type="detail"
        />
      )}

      <ResultRow
        label={
          <span>
            Total Income Tax
            <DetailedTooltip title="Total Income Tax Calculation">
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                  {separateInvestment
                    ? 'Total Income Tax = Base Income Tax + Tax on Investment Income (separate) (− Tax Credits) + Reconstruction Surtax'
                    : 'Total Income Tax = Base Income Tax (− Tax Credits) + Reconstruction Surtax'}
                  {showForeignTaxCredit && ' − Foreign Tax Credit'}
                  {withheldInvestment && ' + Withheld on Investment Income'}
                  {results.foreignTaxPaid !== undefined && ' + Foreign Tax Paid'}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  <strong>Rounding:</strong> The sum of base income tax and surtax, after the tax
                  credits, is rounded down to the nearest 100 yen for the final amount.
                </Typography>
                <SourceLinks
                  sources={[
                    {
                      href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm',
                      label: '所得税の税率 - NTA',
                    },
                  ]}
                />
              </Box>
            </DetailedTooltip>
          </span>
        }
        value={formatJPY(totalIncomeTax)}
        type="subtotal"
      />
    </Box>
  );
};
