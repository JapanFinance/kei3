// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Typography from '@mui/material/Typography';
import React, { useState } from 'react';

import type { NonTaxableResidenceTaxStatus } from '../../../../types/residenceTax';
import type { TakeHomeResults, TakeHomeInputs } from '../../../../types/tax';
import { formatJPY } from '../../../../utils/formatters';
import {
  CITY_RESIDENCE_TAX_RATE,
  getResidenceTaxExemptionLimits,
  NON_TAXABLE_STATUS_INCOME_LIMIT,
  PREFECTURAL_RESIDENCE_TAX_RATE,
} from '../../../../utils/residenceTax';
import { SIMPLE_TOOLTIP_ICON } from '../../../ui/constants';
import HighlightedRowValue from '../../../ui/HighlightedRowValue';
import ReferenceTable from '../../../ui/ReferenceTable';
import SourceLinks from '../../../ui/SourceLinks';
import { DetailedTooltip, SimpleTooltip } from '../../../ui/Tooltips';
import { ResultRow } from '../../ResultRow';
import {
  buildResidenceBasicDeductionRows,
  getResidenceBasicDeductionHighlightIndex,
} from '../shared/referenceTableHighlight';
import AdditionalDeductionsTooltip from './AdditionalDeductionsTooltip';
import { DependentDeductionTooltip } from './DependentDeductionTooltip';
import { hasForeignTaxCreditDetails } from './ForeignTaxCreditTooltips';
import IncomeBasedPortionTooltip from './IncomeBasedPortionTooltip';
import MunicipalNonTaxableTooltip from './MunicipalNonTaxableTooltip';
import ResidenceTaxCreditTooltip from './ResidenceTaxCreditTooltip';
import { WithheldInvestmentTaxTooltip } from './WithheldInvestmentTaxTooltip';

const INCOME_BASED_SPLIT_ID = 'residence-tax-income-based-split';

/** Plural subjects naming each 地方税法第295条第1項第2号 status in the non-taxable message. */
const NON_TAXABLE_STATUS_LABELS: Record<
  Exclude<NonTaxableResidenceTaxStatus, 'incomeThreshold'>,
  string
> = {
  minor: 'people under 18 (未成年者)',
  disability: 'people with a disability (障害者)',
  widow: 'widowed or divorced women (寡婦)',
  singleParent: 'single parents (ひとり親)',
};

interface ResidenceTaxSectionProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
  totalResidenceTax: number;
}

export const ResidenceTaxSection: React.FC<ResidenceTaxSectionProps> = ({
  results,
  inputs,
  totalResidenceTax,
}) => {
  const [showIncomeBasedSplit, setShowIncomeBasedSplit] = useState(false);

  const withheldInvestment = results.investmentIncome?.withheld;
  const withheldResidence = withheldInvestment?.tax.residence ?? 0;
  const foreignTaxCredit = results.foreignTaxCredit;
  const foreignTaxCreditDetails = hasForeignTaxCreditDetails(foreignTaxCredit)
    ? foreignTaxCredit
    : undefined;
  const residenceSeparate = results.residenceTax.separate;

  const residenceBasicDeductionHighlight =
    results.totalNetIncome > 0
      ? getResidenceBasicDeductionHighlightIndex(results.totalNetIncome)
      : undefined;

  // Residence income-based portion (所得割). When a home loan credit spills over to residence tax
  // or the foreign tax credit reduces it, show the portion BEFORE those credits and each credit as
  // its own row so the line items sum to the total (otherwise the portion is already net of
  // them). The reductions are exact differences of the floored portions, so the rows reconcile.
  const residenceIncomeBasedPost =
    results.residenceTax.city.cityIncomeTax + results.residenceTax.prefecture.prefecturalIncomeTax;
  const residenceIncomeBasedBeforeForeignTaxCredit =
    results.residenceTaxIncomeBasedBeforeForeignTaxCredit ?? residenceIncomeBasedPost;
  const residenceIncomeBasedDisplayed =
    results.residenceTaxIncomeBasedBeforeHomeLoanCredit ??
    residenceIncomeBasedBeforeForeignTaxCredit;
  const homeLoanResidenceReduction =
    residenceIncomeBasedDisplayed - residenceIncomeBasedBeforeForeignTaxCredit;
  const foreignTaxResidenceReduction =
    residenceIncomeBasedBeforeForeignTaxCredit - residenceIncomeBasedPost;
  const residenceForeignTaxCredit = results.residenceTax.foreignTaxCredit;
  // The Municipal/Prefectural portion rows (and their merged Tax credit rows below) show the
  // adjustment credit AND the foreign tax credit together, ahead of the Home Loan Tax Credit row,
  // which differs from the calculation order (adjustment, then home loan, then foreign) but sums
  // to the same totals either way, since subtraction order doesn't affect the total. So the
  // header subtotal shown here needs to already be net of the foreign tax credit too, unlike
  // residenceIncomeBasedDisplayed above.
  const residenceIncomeBasedAfterTaxCredit =
    residenceIncomeBasedDisplayed - foreignTaxResidenceReduction;
  const taxableIncome = results.residenceTax.taxableIncome;
  const municipalPortionAggregate = CITY_RESIDENCE_TAX_RATE.taxOn(taxableIncome);
  const municipalPortionSeparate = residenceSeparate
    ? Math.round(residenceSeparate.cityIncomeTax)
    : undefined;
  const municipalPortionGross = municipalPortionAggregate + (municipalPortionSeparate ?? 0);
  const prefecturalPortionAggregate = PREFECTURAL_RESIDENCE_TAX_RATE.taxOn(taxableIncome);
  const prefecturalPortionSeparate = residenceSeparate
    ? Math.round(residenceSeparate.prefecturalIncomeTax)
    : undefined;
  const prefecturalPortionGross = prefecturalPortionAggregate + (prefecturalPortionSeparate ?? 0);

  return (
    <Box sx={{ mb: 1 }}>
      <Typography variant="h6" sx={{ mb: 1, fontSize: '1.1rem', fontWeight: 600 }}>
        Residence Tax Calculation
      </Typography>

      {/* When a non-taxable status zeroes the tax, the intermediate rows (deductions, taxable
          income, portions) describe a calculation that is not being performed — show only the
          total, whose tooltip states the exemption. */}
      {!results.residenceTax.nonTaxableStatus && (
        <>
          <ResultRow
            label={
              <span>
                Basic Deduction
                <DetailedTooltip title="Residence Tax Basic Deduction">
                  <>
                    <HighlightedRowValue label="Net income" value={results.totalNetIncome} />
                    <ReferenceTable
                      headers={['Net Income (¥)', 'Deduction Amount']}
                      highlightedRow={residenceBasicDeductionHighlight}
                      rows={buildResidenceBasicDeductionRows()}
                    />
                    <SourceLinks
                      sources={[
                        {
                          href: 'https://www.city.yokohama.lg.jp/kurashi/koseki-zei-hoken/zeikin/y-shizei/kojin-shiminzei-kenminzei/kaisei/R3zeiseikaisei.html#4',
                          label: '令和3年度税制改正 (2021 Tax Reform - Yokohama City)',
                        },
                      ]}
                    />
                  </>
                </DetailedTooltip>
              </span>
            }
            value={formatJPY(-(results.residenceTaxBasicDeduction ?? 0))}
            type="detail"
          />

          {results.dependentDeductions.residenceTax.total > 0 && (
            <ResultRow
              label={
                <span>
                  Dependent Deductions
                  <DetailedTooltip title="Dependent-Related Deductions (Residence Tax)">
                    <DependentDeductionTooltip
                      deductions={results.dependentDeductions}
                      taxType="residence"
                    />
                  </DetailedTooltip>
                </span>
              }
              value={formatJPY(-results.dependentDeductions.residenceTax.total)}
              type="detail"
            />
          )}

          {results.additionalDeductions.residence + (results.personalDeductions?.residence ?? 0) >
            0 && (
            <ResultRow
              label={
                <span>
                  Other Deductions
                  <AdditionalDeductionsTooltip
                    deductions={results.additionalDeductions}
                    personalDeductions={results.personalDeductions}
                    incomeYear={inputs.incomeYear}
                    taxType="residence"
                  />
                </span>
              }
              value={formatJPY(
                -(
                  results.additionalDeductions.residence +
                  (results.personalDeductions?.residence ?? 0)
                ),
              )}
              type="detail"
            />
          )}

          {results.taxableIncomeForResidenceTax !== undefined && (
            <ResultRow
              label={
                <span>
                  Taxable Income
                  <DetailedTooltip
                    title="Taxable Income for Residence Tax"
                    icon={SIMPLE_TOOLTIP_ICON}
                  >
                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                        Taxable Income Calculation
                      </Typography>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        Taxable income for residence tax is calculated by subtracting all applicable
                        deductions from net income.
                      </Typography>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        <strong>Formula:</strong> Net Income - Applicable Deductions = Taxable
                        Income
                      </Typography>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        <strong>Rounding:</strong> The taxable income is rounded down to the nearest
                        1,000 yen before applying tax rates.
                      </Typography>
                      <SourceLinks
                        sources={[
                          {
                            href: 'https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju',
                            label: '個人住民税 (Tokyo Bureau of Taxation)',
                          },
                        ]}
                      />
                    </Box>
                  </DetailedTooltip>
                </span>
              }
              value={formatJPY(results.taxableIncomeForResidenceTax)}
              type="detail-subtotal"
            />
          )}

          {/* Income-based portion breakdown */}
          <ResultRow
            label="Income-based Portion"
            disclosure={{
              expanded: showIncomeBasedSplit,
              onToggle: () => setShowIncomeBasedSplit(open => !open),
              controlsId: INCOME_BASED_SPLIT_ID,
            }}
            labelSuffix={
              <DetailedTooltip title="Income-based Residence Tax">
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                    Income-based Portion (所得割): 10% of Taxable Income
                    {residenceSeparate && ' + 5% of Taxable Investment Income'}
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    This portion is calculated as a percentage of taxable income and split between
                    municipal and prefectural governments.
                    {residenceSeparate &&
                      ' Investment income reported under separate taxation is taxed at 5% within the same portion: the net amount reported, less any deductions the other income could not use, floored to ¥1,000.'}
                  </Typography>
                  {residenceSeparate && (
                    <Box sx={{ mb: 1 }}>
                      <HighlightedRowValue
                        label="Taxable investment income (separate)"
                        value={
                          residenceSeparate.taxableCapitalGains + residenceSeparate.taxableDividends
                        }
                      />
                    </Box>
                  )}
                  <ReferenceTable
                    headers={['Component', 'Rate (separate)']}
                    rows={
                      residenceSeparate
                        ? [
                            ['Municipal Tax (市町村民税)', '6% (3%)'],
                            ['Prefectural Tax (都道府県民税)', '4% (2%)'],
                            [<strong>Total</strong>, <strong>10% (5%)</strong>],
                          ]
                        : [
                            ['Municipal Tax (市町村民税)', '6%'],
                            ['Prefectural Tax (都道府県民税)', '4%'],
                            [<strong>Total</strong>, <strong>10%</strong>],
                          ]
                    }
                  />
                  <Typography variant="body2" sx={{ mt: 1.5, fontSize: '0.85rem' }}>
                    <strong>Rounding:</strong> The municipal and prefectural portions are each
                    rounded down to the nearest 100 yen after applying any tax credits.
                  </Typography>
                  <SourceLinks
                    sources={[
                      {
                        href: 'https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju',
                        label: '個人住民税 (Tokyo Bureau of Taxation)',
                      },
                    ]}
                  />
                </Box>
              </DetailedTooltip>
            }
            value={formatJPY(residenceIncomeBasedAfterTaxCredit)}
            type="detail"
          />

          {/* Municipal/Prefectural breakdown for income-based portion */}
          <Collapse in={showIncomeBasedSplit} id={INCOME_BASED_SPLIT_ID}>
            <Box sx={{ ml: 2, mb: 1 }}>
              <ResultRow
                label={
                  <span>
                    Municipal portion
                    <IncomeBasedPortionTooltip
                      level="municipal"
                      aggregateRatePercent={6}
                      aggregateAmount={municipalPortionAggregate}
                      separateRatePercent={3}
                      separateAmount={municipalPortionSeparate}
                    />
                  </span>
                }
                value={formatJPY(municipalPortionGross)}
                type="detail"
              />
              {(results.residenceTax.city.cityAdjustmentCredit > 0 ||
                (residenceForeignTaxCredit?.city ?? 0) > 0) && (
                <ResultRow
                  label={
                    <span>
                      Tax credit (municipal)
                      <ResidenceTaxCreditTooltip
                        level="municipal"
                        adjustmentCredit={results.residenceTax.city.cityAdjustmentCredit}
                        personalDeductionDifference={
                          results.residenceTax.personalDeductionDifference
                        }
                        foreignTaxCredit={
                          foreignTaxCreditDetails && (residenceForeignTaxCredit?.city ?? 0) > 0
                            ? {
                                credit: foreignTaxCreditDetails,
                                applied: residenceForeignTaxCredit?.city ?? 0,
                              }
                            : undefined
                        }
                      />
                    </span>
                  }
                  value={formatJPY(
                    -(
                      results.residenceTax.city.cityAdjustmentCredit +
                      (residenceForeignTaxCredit?.city ?? 0)
                    ),
                  )}
                  type="detail"
                />
              )}

              <ResultRow
                label={
                  <span>
                    Prefectural portion
                    <IncomeBasedPortionTooltip
                      level="prefectural"
                      aggregateRatePercent={4}
                      aggregateAmount={prefecturalPortionAggregate}
                      separateRatePercent={2}
                      separateAmount={prefecturalPortionSeparate}
                    />
                  </span>
                }
                value={formatJPY(prefecturalPortionGross)}
                type="detail"
              />
              {(results.residenceTax.prefecture.prefecturalAdjustmentCredit > 0 ||
                (residenceForeignTaxCredit?.prefecture ?? 0) > 0) && (
                <ResultRow
                  label={
                    <span>
                      Tax credit (prefectural)
                      <ResidenceTaxCreditTooltip
                        level="prefectural"
                        adjustmentCredit={
                          results.residenceTax.prefecture.prefecturalAdjustmentCredit
                        }
                        personalDeductionDifference={
                          results.residenceTax.personalDeductionDifference
                        }
                        foreignTaxCredit={
                          foreignTaxCreditDetails &&
                          (residenceForeignTaxCredit?.prefecture ?? 0) > 0
                            ? {
                                credit: foreignTaxCreditDetails,
                                applied: residenceForeignTaxCredit?.prefecture ?? 0,
                              }
                            : undefined
                        }
                      />
                    </span>
                  }
                  value={formatJPY(
                    -(
                      results.residenceTax.prefecture.prefecturalAdjustmentCredit +
                      (residenceForeignTaxCredit?.prefecture ?? 0)
                    ),
                  )}
                  type="detail"
                />
              )}
            </Box>
          </Collapse>

          {/* Home loan tax credit spillover (reduces the income-based portion above) */}
          {results.homeLoanTaxCredit && results.homeLoanTaxCredit.appliedToResidenceTax > 0 && (
            <ResultRow
              label={
                <span>
                  Home Loan Tax Credit
                  <DetailedTooltip
                    title="Home Loan Tax Credit — Residence Tax Spillover"
                    icon={
                      results.homeLoanTaxCredit.unusedCredit > 0 ? (
                        <WarningIcon fontSize="small" color="warning" />
                      ) : (
                        SIMPLE_TOOLTIP_ICON
                      )
                    }
                    {...(results.homeLoanTaxCredit.unusedCredit > 0
                      ? {
                          iconAriaLabel: `Home loan tax credit warning: ${formatJPY(results.homeLoanTaxCredit.unusedCredit)} could not be applied`,
                        }
                      : {
                          iconAriaLabel: 'Home loan tax credit spillover details',
                        })}
                  >
                    <Box>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        When the available credit amount exceeds the income tax, the remainder
                        spills over to reduce residence tax. The cap is the lower of ¥97,500
                        (¥136,500 for 2014–2021 move-ins) and 5% (7% for 2014–2021 move-ins) of the{' '}
                        <strong>income tax</strong> taxable total income (所得税の課税総所得金額等).
                      </Typography>
                      {results.homeLoanTaxCredit.residenceTaxSpilloverCap && (
                        <Typography variant="body2" sx={{ mb: 1 }}>
                          <strong>Spillover cap:</strong>{' '}
                          {formatJPY(results.homeLoanTaxCredit.residenceTaxSpilloverCap.applied)}{' '}
                          (the lower of{' '}
                          {formatJPY(results.homeLoanTaxCredit.residenceTaxSpilloverCap.flatCap)}{' '}
                          and{' '}
                          {formatJPY(
                            results.homeLoanTaxCredit.residenceTaxSpilloverCap.incomeRateCap,
                          )}
                          {results.homeLoanTaxCredit.residenceTaxSpilloverCap
                            .residenceIncomeBasedCap <
                          Math.min(
                            results.homeLoanTaxCredit.residenceTaxSpilloverCap.flatCap,
                            results.homeLoanTaxCredit.residenceTaxSpilloverCap.incomeRateCap,
                          )
                            ? `, then limited to the ${formatJPY(
                                results.homeLoanTaxCredit.residenceTaxSpilloverCap
                                  .residenceIncomeBasedCap,
                              )} income-based portion levied`
                            : ''}
                          ).
                        </Typography>
                      )}
                      {results.homeLoanTaxCredit.unusedCredit > 0 && (
                        <Typography variant="body2" sx={{ mb: 1, color: 'warning.main' }}>
                          The available credit amount (
                          {formatJPY(results.homeLoanTaxCredit.availableCredit)}) is more than the
                          income tax ({formatJPY(results.homeLoanTaxCredit.appliedToIncomeTax)})
                          plus this cap (
                          {formatJPY(results.homeLoanTaxCredit.appliedToResidenceTax)}) combined, so{' '}
                          {formatJPY(results.homeLoanTaxCredit.unusedCredit)} cannot be applied and
                          is lost.
                        </Typography>
                      )}
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        The home loan tax credit spillover is subtracted from the income-based
                        portion (所得割) of residence tax, so it is limited by the 所得割 levied as
                        well as by the cap above. It never reduces the per-capita portion (均等割),
                        and a remainder that no 所得割 can absorb is not refunded.
                      </Typography>
                    </Box>
                  </DetailedTooltip>
                </span>
              }
              value={formatJPY(-homeLoanResidenceReduction)}
              type="detail"
            />
          )}

          {/* Per capita portion */}
          <ResultRow
            label={
              <span>
                Per Capita Portion
                <DetailedTooltip title="Per Capita Residence Tax">
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      Per Capita Portion (均等割): Fixed Amount
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      A fixed amount paid by all non-exempt residents, split among the following.
                    </Typography>
                    <ReferenceTable
                      headers={['Component', 'Amount']}
                      rows={[
                        ['Municipal Tax (市町村民税)', '¥3,000'],
                        ['Prefectural Tax (都道府県民税)', '¥1,000'],
                        ['Forest Environment Tax (森林環境税)', '¥1,000'],
                        [<strong>Total</strong>, <strong>¥5,000</strong>],
                      ]}
                    />
                    <Typography variant="body2" sx={{ mb: 1, mt: 1 }}>
                      <strong>Purpose:</strong> Covers basic administrative costs and local services
                      that benefit all residents equally.
                    </Typography>
                    <SourceLinks
                      sources={[
                        {
                          href: 'https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju',
                          label: '個人住民税 (Tokyo Bureau of Taxation)',
                        },
                      ]}
                    />
                  </Box>
                </DetailedTooltip>
              </span>
            }
            value={formatJPY(results.residenceTax.perCapitaTax)}
            type="detail"
          />
        </>
      )}

      {withheldInvestment && (
        <ResultRow
          label={
            <span>
              Withheld on Investment Income
              <WithheldInvestmentTaxTooltip withheld={withheldInvestment} />
            </span>
          }
          value={formatJPY(withheldResidence)}
          type="detail"
        />
      )}

      <ResultRow
        label="Total Residence Tax"
        labelSuffix={
          results.residenceTax.nonTaxableStatus === 'incomeThreshold' ? (
            <MunicipalNonTaxableTooltip
              limit={
                results.residenceTax.nonTaxableLimit ??
                getResidenceTaxExemptionLimits(results.dependentDeductions.qualifiedDependentsCount)
                  .perCapitaLimit
              }
              qualifiedDependentsCount={results.dependentDeductions.qualifiedDependentsCount}
            />
          ) : results.residenceTax.nonTaxableStatus ? (
            <SimpleTooltip>
              {`No residence tax is levied on ${NON_TAXABLE_STATUS_LABELS[results.residenceTax.nonTaxableStatus]} with total net income of ${formatJPY(results.residenceTax.nonTaxableLimit ?? NON_TAXABLE_STATUS_INCOME_LIMIT)} or less.`}
            </SimpleTooltip>
          ) : undefined
        }
        value={formatJPY(totalResidenceTax)}
        type="subtotal"
      />
    </Box>
  );
};
