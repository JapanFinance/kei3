// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import WarningIcon from '@mui/icons-material/Warning';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import React from 'react';

import type {
  ForeignTaxCreditInput,
  ForeignTaxCreditResult,
  HomeLoanTaxCreditInput,
  HomeLoanTaxCreditResult,
} from '../../../types/deductionsAndCredits';
import { formatJPY } from '../../../utils/formatters';
import {
  earliestEligibleMoveInYear,
  homeLoanCreditDistinguishesTokuteiShutoku,
} from '../../../utils/homeLoanTaxCredit';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks from '../../ui/SourceLinks';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { DetailedTooltip, SimpleTooltip } from '../../ui/Tooltips';
import { cardTitleSx, readoutSx, SectionHeader } from './shared';

interface TaxCreditsSectionProps {
  homeLoanTaxCredit?: HomeLoanTaxCreditInput | undefined;
  onHomeLoanTaxCreditChange: (input: HomeLoanTaxCreditInput | undefined) => void;
  homeLoanTaxCreditResult?: HomeLoanTaxCreditResult | undefined;
  foreignTaxCredit?: ForeignTaxCreditInput | undefined;
  onForeignTaxCreditChange: (input: ForeignTaxCreditInput | undefined) => void;
  foreignTaxCreditResult?: ForeignTaxCreditResult | undefined;
  withheldForeignTax: number;
  incomeYear: number;
}

export const TaxCreditsSection: React.FC<TaxCreditsSectionProps> = ({
  homeLoanTaxCredit,
  onHomeLoanTaxCreditChange,
  homeLoanTaxCreditResult,
  foreignTaxCredit,
  onForeignTaxCreditChange,
  foreignTaxCreditResult,
  withheldForeignTax,
  incomeYear,
}) => {
  const effectiveHomeLoan: HomeLoanTaxCreditInput = homeLoanTaxCredit ?? {
    moveInYear: incomeYear,
    creditAmount: 0,
  };

  const moveInYearOptions = React.useMemo(() => {
    const floor = earliestEligibleMoveInYear(incomeYear);
    const years: number[] = [];
    for (let y = incomeYear; y >= floor; y--) years.push(y);
    return years;
  }, [incomeYear]);

  const updateHomeLoan = (patch: Partial<HomeLoanTaxCreditInput>) => {
    onHomeLoanTaxCreditChange({ ...effectiveHomeLoan, ...patch });
  };

  const foreignTaxEnteredWithIncome = foreignTaxCreditResult
    ? foreignTaxCreditResult.foreignTax - (foreignTaxCreditResult.manualForeignTax ?? 0)
    : 0;
  const foreignTaxSummaryRows: { label: string; amount: number; isTotal?: boolean }[] = [
    ...(foreignTaxEnteredWithIncome > 0
      ? [{ label: 'Foreign tax entered with income', amount: foreignTaxEnteredWithIncome }]
      : []),
    ...(withheldForeignTax > 0
      ? [{ label: 'On dividends left to withholding, not eligible', amount: withheldForeignTax }]
      : []),
    ...(foreignTaxCreditResult?.manualForeignTax
      ? [{ label: 'Paid with a tax return', amount: foreignTaxCreditResult.manualForeignTax }]
      : []),
    ...(foreignTaxCreditResult
      ? [
          {
            label: 'Total eligible foreign tax',
            amount: foreignTaxCreditResult.foreignTax,
            isTotal: true,
          },
          {
            label: 'Adjusted Foreign-Source Income',
            amount: foreignTaxCreditResult.adjustedForeignSourceIncome,
          },
          {
            label: 'Credit limit',
            amount:
              foreignTaxCreditResult.limit.incomeTax +
              foreignTaxCreditResult.limit.reconstructionSurtax +
              foreignTaxCreditResult.limit.prefecture +
              foreignTaxCreditResult.limit.city,
          },
        ]
      : []),
  ];
  const uncreditedTax = foreignTaxCreditResult?.uncreditedTax ?? 0;
  const foreignTaxExcessWarning =
    foreignTaxCreditResult && uncreditedTax > 0
      ? foreignTaxCreditResult.adjustedForeignSourceIncome === 0
        ? `There is no Adjusted Foreign-Source Income (調整国外所得金額) to credit the foreign tax against, so ${formatJPY(uncreditedTax)} cannot be credited this year. It can be carried forward for up to three years by attaching the foreign tax credit statement (外国税額控除に関する明細書) to the tax return each year.`
        : foreignTaxCreditResult.statutoryExcess === 0
          ? `${formatJPY(uncreditedTax)} of the foreign tax could not be credited because the residence-tax income-based portion (所得割) is less than the credit. It can be carried forward for up to three years by attaching the foreign tax credit statement (外国税額控除に関する明細書) to the tax return each year.`
          : `${formatJPY(uncreditedTax)} of the foreign tax is above the limit and cannot be credited this year. It can be carried forward for up to three years by attaching the foreign tax credit statement (外国税額控除に関する明細書) to the tax return each year.`
      : undefined;

  return (
    <Box>
      <SectionHeader tooltip="Tax credits (税額控除) reduce the tax owed directly, after it has been calculated.">
        Tax Credits (税額控除)
      </SectionHeader>
      <Card variant="outlined">
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography sx={cardTitleSx}>
            Home Loan Tax Credit (住宅ローン控除)
            <SimpleTooltip>
              A tax credit for homeowners with a home loan, applied for 10-13 years from move-in.
              Reduces income tax first, with any remainder spilling over to residence tax up to a
              cap.
            </SimpleTooltip>
          </Typography>

          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <FormControl sx={{ flex: '1 1 160px', minWidth: 140 }}>
              <SpinnerNumberField
                id="homeLoanCreditAmount"
                name="creditAmount"
                value={effectiveHomeLoan.creditAmount}
                onChange={value => updateHomeLoan({ creditAmount: value })}
                label="Available credit amount (控除可能額)"
                step={1_000}
                shiftStep={10_000}
                min={0}
                helperText={
                  'From the withholding statement, use 住宅借入金等特別控除可能額 (not 住宅借入金等特別控除の額).'
                }
              />
            </FormControl>

            <TextField
              select
              id="homeLoanMoveInYear"
              label="Move-in Year"
              value={effectiveHomeLoan.moveInYear}
              onChange={e => updateHomeLoan({ moveInYear: Number(e.target.value) })}
              sx={{ flex: '0 1 100px', minWidth: 100 }}
            >
              {moveInYearOptions.map(y => (
                <MenuItem key={y} value={y}>
                  {y}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {/* 特定取得 toggle, shown only for move-in years where it changes the residence-tax
              spillover cap (the 2014–2021 cohort). Defaults to checked = 特定取得. */}
          {homeLoanCreditDistinguishesTokuteiShutoku(effectiveHomeLoan.moveInYear) && (
            <FormControlLabel
              sx={{ mt: 1.5, ml: 0, alignItems: 'flex-start' }}
              control={
                <Checkbox
                  size="small"
                  checked={effectiveHomeLoan.isTokuteiShutoku ?? true}
                  onChange={e => updateHomeLoan({ isTokuteiShutoku: e.target.checked })}
                  sx={{ py: 0, mr: 0.5 }}
                />
              }
              label={
                <Typography variant="body2" component="span" sx={{ fontSize: '0.85rem' }}>
                  Purchase subject to consumption tax? (特定取得)
                  <DetailedTooltip
                    title="Specified Acquisition (特定取得)"
                    icon={SIMPLE_TOOLTIP_ICON}
                  >
                    <Box>
                      <Typography variant="body2">
                        Check this if consumption tax was charged on the purchase — i.e. a new
                        build, or a pre-owned home bought from a consumption tax-collecting
                        business. Uncheck it if no consumption tax was charged, such as a pre-owned
                        home bought from a private individual. For 2014–2021 move-ins this changes
                        the residence tax spillover cap (from 5% / ¥97,500 to 7% / ¥136,500).
                      </Typography>
                      <Box sx={{ mt: 1 }}>
                        <a
                          href="https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/090929.html"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            color: 'var(--mui-palette-primary-main)',
                            textDecoration: 'underline',
                          }}
                        >
                          総務省: 個人住民税の住宅ローン控除
                        </a>
                      </Box>
                    </Box>
                  </DetailedTooltip>
                </Typography>
              }
            />
          )}

          {/* Surface any warning the credit calculation produced: income over the limit
              (credit zeroed) OR part of the credit unusable this year (availableCredit > 0 but
              capped). Gated only on a positive entered amount so we don't warn before the
              user has entered a credit (the income-limit warning fires even at amount 0). */}
          {homeLoanTaxCreditResult &&
            homeLoanTaxCreditResult.warnings.length > 0 &&
            effectiveHomeLoan.creditAmount > 0 && (
              <Box
                sx={{
                  p: 1.5,
                  bgcolor: 'warning.light',
                  color: 'warning.contrastText',
                  borderRadius: 1,
                  mt: 2,
                  display: 'flex',
                  gap: 1,
                  alignItems: 'flex-start',
                }}
              >
                <WarningIcon sx={{ fontSize: '1.1rem', mt: '1px' }} />
                <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
                  {homeLoanTaxCreditResult.warnings.join(' ')}
                </Typography>
              </Box>
            )}

          <Accordion sx={{ mt: 2 }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                How is the available credit amount calculated?
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography
                variant="body2"
                sx={{ fontSize: '0.85rem', color: 'text.secondary', mb: 1 }}
              >
                The available credit amount is the{' '}
                <strong>year-end mortgage balance &times; the credit rate</strong> (
                <strong>0.7%</strong> for homes moved into from 2022, or <strong>1%</strong> for
                move-ins before 2022).
              </Typography>
              <Typography
                variant="body2"
                sx={{ fontSize: '0.85rem', color: 'text.secondary', mb: 1 }}
              >
                The year-end balance is capped by a <strong>borrowing limit (借入限度額)</strong>.
                That limit depends on the home's energy-efficiency standard (認定長期優良住宅,
                ZEH水準, 省エネ基準, or 一般住宅), family composition, and the move-in year. The
                credit runs for <strong>10 or 13 years</strong>.
              </Typography>
              <Typography variant="body2" sx={{ fontSize: '0.85rem', color: 'text.secondary' }}>
                After the first year, this figure appears as{' '}
                <strong>住宅借入金等特別控除可能額</strong> on the annual withholding summary
                (源泉徴収票). To work it out for the first year, or to check the limits, see the{' '}
                <a
                  href="https://www.mlit.go.jp/jutakukentiku/house/jutakukentiku_house_tk2_000017.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'inherit', textDecoration: 'underline' }}
                >
                  MLIT overview
                </a>{' '}
                (which has the full limit table) and the{' '}
                <a
                  href="https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/keisubetsu/juutaku.htm"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'inherit', textDecoration: 'underline' }}
                >
                  NTA guide
                </a>
                .
              </Typography>
            </AccordionDetails>
          </Accordion>
        </CardContent>
      </Card>

      {/* Foreign Tax Credit (外国税額控除) */}
      <Card variant="outlined" sx={{ mt: 2 }}>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography sx={cardTitleSx}>
            Foreign Tax Credit (外国税額控除)
            <DetailedTooltip
              title="Foreign Tax Credit"
              icon={SIMPLE_TOOLTIP_ICON}
              iconAriaLabel="foreign tax credit info"
            >
              <Box>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Foreign tax on foreign-source income is credited against Japanese income tax and
                  residence tax, up to limits set by the share of foreign-source income in total net
                  income.
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Foreign tax withheld at source is entered with the income from which it was
                  withheld: a dividend from a foreign company or fund, interest paid outside Japan,
                  etc.
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Foreign tax paid with a tax return must be claimed in the year the return is
                  filed, not in the year of the income on which it was charged. Tax treaty limits
                  apply: tax exceeding a treaty's maximum rate on a given type of income, or tax
                  paid voluntarily (such as when available treaty relief, exemptions, or refunds
                  were not claimed), cannot be credited. For example, US tax paid by a US taxpayer
                  in excess of treaty rates due to citizenship-based taxation cannot be credited.
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  With no foreign-source income or no income tax the limit is zero, and nothing is
                  credited. Foreign tax above the limits can be carried forward for up to three
                  years by attaching the foreign tax credit statement (外国税額控除に関する明細書)
                  to the tax return each year.
                </Typography>
                <SourceLinks
                  sources={[
                    {
                      href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1240.htm',
                      label: 'Foreign tax credit (外国税額控除) - NTA',
                    },
                  ]}
                />
              </Box>
            </DetailedTooltip>
          </Typography>
          <SpinnerNumberField
            id="foreignTaxPaid"
            name="foreignTaxPaid"
            value={foreignTaxCredit?.foreignTaxOnTaxReturn ?? 0}
            onChange={value =>
              onForeignTaxCreditChange(value === 0 ? undefined : { foreignTaxOnTaxReturn: value })
            }
            label="Foreign Tax Paid with a Tax Return (外国所得税)"
            step={1_000}
            shiftStep={10_000}
            min={0}
            helperText="Only tax paid with a foreign tax return filed this year. Withheld foreign tax is entered with the income from which it was withheld."
          />
          {foreignTaxSummaryRows.length > 0 && (
            <Box
              component="dl"
              sx={{
                ...readoutSx,
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                columnGap: 2,
                rowGap: 0.25,
                mb: 0,
                '& dd': { m: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
              }}
            >
              {foreignTaxSummaryRows.map(row => (
                <React.Fragment key={row.label}>
                  <dt>{row.isTotal ? <strong>{row.label}</strong> : row.label}</dt>
                  <dd>
                    <strong>{formatJPY(row.amount)}</strong>
                  </dd>
                </React.Fragment>
              ))}
            </Box>
          )}
          {foreignTaxExcessWarning && (
            <Box
              role="alert"
              sx={{
                p: 1.5,
                bgcolor: 'warning.light',
                color: 'warning.contrastText',
                borderRadius: 1,
                mt: 2,
                display: 'flex',
                gap: 1,
                alignItems: 'flex-start',
              }}
            >
              <WarningIcon sx={{ fontSize: '1.1rem', mt: '1px' }} />
              <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
                {foreignTaxExcessWarning}
              </Typography>
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
