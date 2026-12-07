// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import React from 'react';

import type { RealEstateIncomeStream } from '../../../../../types/incomeStreams';
import type { TakeHomeInputs, TakeHomeResults } from '../../../../../types/tax';
import { formatJPY } from '../../../../../utils/formatters';
import { ResultRow } from '../../../ResultRow';
import NetAggregateInvestmentIncomeTooltip from './NetAggregateInvestmentIncomeTooltip';
import NetBusinessAndMiscIncomeTooltip from './NetBusinessAndMiscIncomeTooltip';
import NetEmploymentIncomeTooltip from './NetEmploymentIncomeTooltip';
import NetPublicPensionIncomeTooltip from './NetPublicPensionIncomeTooltip';
import NetRealEstateIncomeTooltip from './NetRealEstateIncomeTooltip';
import NetSeparateInvestmentIncomeTooltip from './NetSeparateInvestmentIncomeTooltip';
import NetTemporaryIncomeTooltip from './NetTemporaryIncomeTooltip';

interface IncomeOverviewRowsProps {
  results: TakeHomeResults;
  inputs: TakeHomeInputs;
}

/**
 * The per-category net income rows (給与所得, 事業所得・雑所得, 公的年金等に係る雑所得, the
 * 総合課税 investment income, and the 申告分離課税 investment income) that open the Taxes and Social
 * Insurance tabs, each with its calculation tooltip, followed by the 合計所得金額 subtotal when
 * more than one category is present.
 */
const IncomeOverviewRows: React.FC<IncomeOverviewRowsProps> = ({ results, inputs }) => {
  const businessStreams = inputs.incomeStreams.filter(s => s.type === 'business');
  const miscStreams = inputs.incomeStreams.filter(s => s.type === 'miscellaneous');
  const hasBusinessStream = businessStreams.length > 0;
  const hasMiscStream = miscStreams.length > 0;
  const businessIncome = hasBusinessStream
    ? businessStreams.reduce((sum, s) => sum + s.amount, 0)
    : undefined;
  const miscIncome = hasMiscStream ? miscStreams.reduce((sum, s) => sum + s.amount, 0) : undefined;

  const hasEmploymentIncome = results.grossEmploymentIncome > 0;
  const hasBusinessOrMiscIncome = hasBusinessStream || hasMiscStream;
  const realEstateStreams = inputs.incomeStreams.filter(
    (s): s is RealEstateIncomeStream => s.type === 'realEstate',
  );
  const hasRealEstateIncome = results.realEstate !== undefined;
  const grossRealEstateIncome = realEstateStreams.reduce((sum, s) => sum + s.amount, 0);

  const businessBlueFilerDeduction = results.businessBlueFilerDeduction ?? 0;

  const showBusinessMiscTooltip =
    businessBlueFilerDeduction > 0 ||
    results.netBusinessAndMiscIncome < 0 ||
    (businessIncome !== undefined && businessIncome < 0) ||
    (hasBusinessStream && hasMiscStream);
  const hasPublicPensionIncome = (results.grossPublicPensionIncome ?? 0) > 0;
  const hasTemporaryIncome = results.temporaryIncome !== undefined;
  const aggregate = results.investmentIncome?.reported?.aggregate;
  // 配当所得 and the 利子所得 paid outside Japan are both inside 総所得金額 and taxed in the
  // brackets, so they share one row rather than adding a second one.
  const separate = results.investmentIncome?.reported?.separate;
  const presentIncomeComponents = [
    hasEmploymentIncome,
    hasBusinessOrMiscIncome,
    hasRealEstateIncome,
    hasTemporaryIncome,
    hasPublicPensionIncome,
    aggregate !== undefined,
    separate !== undefined,
  ].filter(Boolean).length;

  return (
    <>
      {hasEmploymentIncome && results.netEmploymentIncome !== undefined && (
        <ResultRow
          label={
            <span>
              Net Employment Income
              <NetEmploymentIncomeTooltip
                grossEmploymentIncome={results.grossEmploymentIncome}
                netEmploymentIncome={results.netEmploymentIncome}
                incomeAdjustmentDeduction={results.incomeAdjustmentDeduction ?? 0}
                pensionIncomeAdjustmentDeduction={results.pensionIncomeAdjustmentDeduction ?? 0}
                year={inputs.incomeYear}
              />
            </span>
          }
          value={formatJPY(results.netEmploymentIncome)}
          type="default"
        />
      )}

      {hasBusinessOrMiscIncome && (
        <ResultRow
          label={
            <span>
              Net Business / Misc Income
              {showBusinessMiscTooltip && (
                <NetBusinessAndMiscIncomeTooltip
                  businessIncome={businessIncome}
                  miscIncome={miscIncome}
                  blueFilerDeduction={businessBlueFilerDeduction}
                  netBusinessAndMiscIncome={results.netBusinessAndMiscIncome}
                />
              )}
            </span>
          }
          value={formatJPY(results.netBusinessAndMiscIncome)}
          type="default"
        />
      )}

      {results.realEstate && (
        <ResultRow
          label={
            <span>
              Net Real Estate Income
              {(results.realEstate.blueFilerDeduction > 0 ||
                results.realEstate.netIncome < 0 ||
                grossRealEstateIncome < 0 ||
                (results.realEstate.disallowedForeignDepreciationLoss !== undefined &&
                  results.realEstate.disallowedForeignDepreciationLoss > 0) ||
                (results.realEstate.disallowedLandDebtInterest !== undefined &&
                  results.realEstate.disallowedLandDebtInterest > 0)) && (
                <NetRealEstateIncomeTooltip
                  grossRealEstateIncome={grossRealEstateIncome}
                  blueFilerDeduction={results.realEstate.blueFilerDeduction}
                  netRealEstateIncome={results.realEstate.netIncome}
                  disallowedLandDebtInterest={results.realEstate.disallowedLandDebtInterest}
                  disallowedForeignDepreciationLoss={
                    results.realEstate.disallowedForeignDepreciationLoss
                  }
                />
              )}
            </span>
          }
          value={formatJPY(results.realEstate.netIncome)}
          type="default"
        />
      )}

      {results.temporaryIncome && (
        <ResultRow
          label={
            <span>
              Taxable Temporary Income
              <NetTemporaryIncomeTooltip temporaryIncome={results.temporaryIncome} />
            </span>
          }
          value={formatJPY(results.temporaryIncome.taxableAmount)}
          type="default"
        />
      )}

      {hasPublicPensionIncome && (
        <ResultRow
          label={
            <span>
              Net Public Pension Income
              <NetPublicPensionIncomeTooltip
                grossPublicPensionIncome={results.grossPublicPensionIncome ?? 0}
                netPublicPensionIncome={results.netPublicPensionIncome ?? 0}
              />
            </span>
          }
          value={formatJPY(results.netPublicPensionIncome ?? 0)}
          type="default"
        />
      )}

      {aggregate && (
        <ResultRow
          label={
            <span>
              Net Investment Income (aggregate)
              <NetAggregateInvestmentIncomeTooltip aggregate={aggregate} />
            </span>
          }
          value={formatJPY(aggregate.dividends + aggregate.interest)}
          type="default"
        />
      )}

      {separate && (
        <ResultRow
          label={
            <span>
              Net Investment Income (separate)
              <NetSeparateInvestmentIncomeTooltip separate={separate} />
            </span>
          }
          value={formatJPY(separate.netIncome.capitalGains + separate.netIncome.dividends)}
          type="default"
        />
      )}

      {presentIncomeComponents >= 2 && (
        <ResultRow
          label="Total Net Income"
          value={formatJPY(results.totalNetIncome)}
          type="subtotal"
        />
      )}
    </>
  );
};

export default IncomeOverviewRows;
