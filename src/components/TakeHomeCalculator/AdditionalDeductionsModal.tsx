// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import TuneIcon from '@mui/icons-material/Tune';
import WarningIcon from '@mui/icons-material/Warning';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { useTheme, type SxProps, type Theme } from '@mui/material/styles';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React from 'react';

import {
  getSingleParentChildIncomeLimit,
  WIDOW_SINGLE_PARENT_INCOME_LIMIT,
} from '../../data/personalDeductions';
import type {
  ForeignTaxCreditInput,
  ForeignTaxCreditResult,
  HomeLoanTaxCreditInput,
  HomeLoanTaxCreditResult,
  LifeInsuranceInput,
  EarthquakeInsuranceInput,
  MedicalExpensesInput,
  AdditionalDeductionsResult,
  PersonalCircumstancesInput,
  PersonalDeductionsResult,
  WidowOrSingleParentStatus,
} from '../../types/deductionsAndCredits';
import type { Dependent } from '../../types/dependents';
import { DISABILITY_LEVELS } from '../../types/dependents';
import { getDependentEligibilityMax } from '../../utils/dependentDeductions';
import { formatJPY } from '../../utils/formatters';
import {
  earliestEligibleMoveInYear,
  homeLoanCreditDistinguishesTokuteiShutoku,
} from '../../utils/homeLoanTaxCredit';
import { getPersonalCircumstanceWarnings } from '../../utils/personalDeductions';
import { SIMPLE_TOOLTIP_ICON } from '../ui/constants';
import type { DialogTransitionSlotProps } from '../ui/ModalLoadingDialog';
import SourceLinks from '../ui/SourceLinks';
import { SpinnerNumberField } from '../ui/SpinnerNumberField';
import { SimpleTooltip, DetailedTooltip } from '../ui/Tooltips';
import {
  ADDITIONAL_DEDUCTION_INFO,
  getPersonalDeductionInfo,
  type AdditionalDeductionInfo,
} from './additionalDeductionInfo';

/**
 * Dropdown options for {@link WidowOrSingleParentStatus}. The two ひとり親 entries carry the same
 * deduction; they are separate options because the 人的控除額の差 behind the residence-tax
 * 調整控除 differs between a mother and a father.
 */
const WIDOW_OR_SINGLE_PARENT_OPTIONS: { value: WidowOrSingleParentStatus; label: string }[] = [
  { value: 'none', label: 'Not applicable' },
  { value: 'singleParentMother', label: 'Single mother (ひとり親)' },
  { value: 'singleParentFather', label: 'Single father (ひとり親)' },
  { value: 'widowDivorced', label: 'Divorced woman (寡婦)' },
  { value: 'widowBereaved', label: 'Widowed woman (寡婦)' },
];

interface AdditionalDeductionsModalProps {
  open: boolean;
  onClose: () => void;
  dcPlanContributions: number;
  onDcPlanContributionsChange: (value: number) => void;
  homeLoanTaxCredit?: HomeLoanTaxCreditInput | undefined;
  onHomeLoanTaxCreditChange: (input: HomeLoanTaxCreditInput | undefined) => void;
  homeLoanTaxCreditResult?: HomeLoanTaxCreditResult | undefined;
  /** Foreign tax paid with a foreign tax return; absent when none is. */
  foreignTaxCredit?: ForeignTaxCreditInput | undefined;
  /** Called with undefined once the amount is cleared. */
  onForeignTaxCreditChange: (input: ForeignTaxCreditInput | undefined) => void;
  /** Computed foreign tax credit, for the card's summary; absent with no foreign tax or income. */
  foreignTaxCreditResult?: ForeignTaxCreditResult | undefined;
  /** Foreign tax on dividends left to withholding, which the credit cannot use. */
  withheldForeignTax?: number | undefined;
  lifeInsurance: LifeInsuranceInput;
  onLifeInsuranceChange: (input: LifeInsuranceInput) => void;
  earthquakeInsurance: EarthquakeInsuranceInput;
  onEarthquakeInsuranceChange: (input: EarthquakeInsuranceInput) => void;
  medicalExpenses: MedicalExpensesInput;
  onMedicalExpensesChange: (input: MedicalExpensesInput) => void;
  personalCircumstances: PersonalCircumstancesInput;
  onPersonalCircumstancesChange: (input: PersonalCircumstancesInput) => void;
  /** The Dependents-modal entries, cross-checked against the 寡婦/ひとり親 selection. */
  dependents: Dependent[];
  /** Computed additional deductions, used for the live per-card readouts. */
  additionalDeductions?: AdditionalDeductionsResult | undefined;
  /** Computed 障害者・寡婦・ひとり親控除; absent when none applies. */
  personalDeductions?: PersonalDeductionsResult | undefined;
  /** Income year being modeled; upper bound for the home-loan move-in-year dropdown. */
  incomeYear: number;
  /** Disables the initial appear fade when replacing a visible loading dialog. */
  transitionSlotProps?: DialogTransitionSlotProps | undefined;
}

/** The recurring look of a deduction-card title: name plus its info tooltip on one line. */
const cardTitleSx = {
  fontSize: '0.95rem',
  fontWeight: 600,
  mb: 1,
  display: 'flex',
  alignItems: 'center',
} as const;

/**
 * Shared style for the live "Deduction: …" readouts under each card: a muted line whose bold
 * figures are lifted to the primary colour so they stand out. Keeping the emphasis on the line
 * (via `& strong`) lets the content stay plain `<strong>` markup, and scopes the recolour here rather than
 * globally — where it would clobber intentionally-coloured text elsewhere.
 */
const readoutSx: SxProps<Theme> = {
  mt: 1.5,
  fontSize: '0.85rem',
  color: 'text.secondary',
  '& strong': { color: 'text.primary', fontWeight: 600 },
};

const SectionHeader: React.FC<{ children: React.ReactNode; tooltip?: string }> = ({
  children,
  tooltip,
}) => (
  <Typography
    sx={{
      fontSize: '0.95rem',
      fontWeight: 700,
      display: 'flex',
      alignItems: 'center',
      mb: 1,
    }}
  >
    {children}
    {tooltip && <SimpleTooltip>{tooltip}</SimpleTooltip>}
  </Typography>
);

/**
 * Info icon + popover shown next to a computed deduction readout, explaining how the amount was
 * derived and linking the official source. These deductions are computed for the user, so the
 * explanation lives next to the result (not in a "how to calculate" accordion like the home loan
 * credit, whose accordion explains how to derive the figure the user must enter).
 */
const DeductionCalcTooltip: React.FC<{ info: AdditionalDeductionInfo }> = ({ info }) => {
  return (
    <DetailedTooltip title={info.name} icon={SIMPLE_TOOLTIP_ICON}>
      <Box>
        <Typography variant="body2">{info.explanation}</Typography>
        <Box sx={{ mt: 1 }}>
          <a
            href={info.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--mui-palette-primary-main)', textDecoration: 'underline' }}
          >
            {info.sourceLabel}
          </a>
        </Box>
      </Box>
    </DetailedTooltip>
  );
};

export const AdditionalDeductionsModal: React.FC<AdditionalDeductionsModalProps> = ({
  open,
  onClose,
  dcPlanContributions,
  onDcPlanContributionsChange,
  homeLoanTaxCredit,
  onHomeLoanTaxCreditChange,
  homeLoanTaxCreditResult,
  foreignTaxCredit,
  onForeignTaxCreditChange,
  foreignTaxCreditResult,
  withheldForeignTax = 0,
  lifeInsurance,
  onLifeInsuranceChange,
  earthquakeInsurance,
  onEarthquakeInsuranceChange,
  medicalExpenses,
  onMedicalExpensesChange,
  personalCircumstances,
  onPersonalCircumstancesChange,
  dependents,
  additionalDeductions,
  personalDeductions,
  incomeYear,
  transitionSlotProps,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // Insurance category fields: on mobile, shorten the label to English (using `shortEn` when the
  // full English is too wide) and move the Japanese term to helper text so the inputs fit on one
  // row; on desktop (already one row, with room) keep the full inline "English (日本語)".
  const catField = (
    en: string,
    jp: string,
    shortEn: string = en,
  ): { label: string; helperText?: string } =>
    isMobile ? { label: shortEn, helperText: jp } : { label: `${en} (${jp})` };

  // The three-up life fields are narrow on mobile; trim the input's side padding so a 6-digit ¥
  // value fits without clipping. (No-op on desktop, where the fields are wide.)
  const denseValueSx = isMobile ? { '& .MuiInputBase-input': { px: 1 } } : undefined;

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

  const lifeInput = lifeInsurance;
  const updateLife = (patch: Partial<LifeInsuranceInput>) => {
    onLifeInsuranceChange({ ...lifeInput, ...patch });
  };
  const [showOldLife, setShowOldLife] = React.useState(
    !!(lifeInsurance.generalOld || lifeInsurance.pensionOld),
  );
  const toggleOldLife = (checked: boolean) => {
    setShowOldLife(checked);
    if (!checked) updateLife({ generalOld: 0, pensionOld: 0 });
  };

  const earthquakeInput = earthquakeInsurance;
  const updateEarthquake = (patch: Partial<EarthquakeInsuranceInput>) => {
    onEarthquakeInsuranceChange({ ...earthquakeInput, ...patch });
  };

  const medicalInput = medicalExpenses;
  const updateMedical = (patch: Partial<MedicalExpensesInput>) => {
    onMedicalExpensesChange({ ...medicalInput, ...patch });
  };

  const updatePersonal = (patch: Partial<PersonalCircumstancesInput>) => {
    onPersonalCircumstancesChange({ ...personalCircumstances, ...patch });
  };

  const lifeItem = additionalDeductions?.items.find(i => i.key === 'lifeInsurance');
  const earthquakeItem = additionalDeductions?.items.find(i => i.key === 'earthquakeInsurance');
  const medicalItem = additionalDeductions?.items.find(i => i.key === 'medical');
  const personalItems = personalDeductions?.items ?? [];
  // The 寡婦/ひとり親 selection produces no item when 合計所得金額 is over the statutory ceiling;
  // say so rather than leaving the selection looking as if it had been applied.
  const widowOrSingleParentOverIncomeLimit =
    personalCircumstances.widowOrSingleParent !== 'none' &&
    !personalItems.some(item => item.key === 'widow' || item.key === 'singleParent');
  // Suppressed while the ceiling note shows: a dependents mismatch is moot for a deduction that
  // is not applied anyway.
  const circumstanceWarnings = widowOrSingleParentOverIncomeLimit
    ? []
    : getPersonalCircumstanceWarnings(personalCircumstances, dependents, incomeYear);
  const personalDeductionInfo = getPersonalDeductionInfo(incomeYear);
  const CIRCUMSTANCE_WARNING_TEXT: Record<(typeof circumstanceWarnings)[number], string> = {
    spouseEntered:
      'A spouse is entered under Dependents, but this deduction requires not being married at ' +
      'the end of the year. The combination is valid only for a year in which the spouse died because ' +
      'the spouse deduction is then judged at the time of death and this deduction at December 31.',
    singleParentNoQualifyingChild:
      'No qualifying child is entered under Dependents: the single parent deduction requires a ' +
      `child supported on the same household budget with net income of ${formatJPY(
        getSingleParentChildIncomeLimit(incomeYear),
      )} or less. If such a child exists, add them under Dependents.`,
    widowDivorcedNoDependentRelative:
      'No dependent relative (扶養親族) is entered under Dependents: for a divorced woman, the ' +
      `widow deduction requires one with net income of ${formatJPY(
        getDependentEligibilityMax(incomeYear),
      )} or less. If such a relative exists, add them under Dependents.`,
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={isMobile}
      slotProps={{
        ...transitionSlotProps,
        paper: {
          sx: {
            minHeight: isMobile ? '100dvh' : '480px',
            maxHeight: isMobile ? '100dvh' : '90vh',
            '@supports not (height: 100dvh)': {
              minHeight: isMobile ? '100vh' : '480px',
              maxHeight: isMobile ? '100vh' : '90vh',
            },
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1,
          pt: isMobile ? 'max(16px, env(safe-area-inset-top))' : 2,
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <TuneIcon />
          <Typography variant="h6" component="span">
            Additional Deductions &amp; Credits
          </Typography>
        </Box>
        <IconButton edge="end" onClick={onClose} aria-label="close" size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <Divider />

      <DialogContent
        sx={{
          p: { xs: 2, sm: 3 },
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
        }}
      >
        {/* Income Deductions (所得控除) */}
        <Box>
          <SectionHeader tooltip="Deductions (所得控除) reduce taxable income before tax is calculated.">
            Income Deductions (所得控除)
          </SectionHeader>
          <Card variant="outlined">
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <FormControl fullWidth>
                <Typography
                  gutterBottom
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: '0.95rem',
                    fontWeight: 500,
                    mb: 0.5,
                  }}
                >
                  iDeCo / Corporate DC / Small Enterprise Mutual Aid Contributions
                  <SimpleTooltip>
                    Contributions to iDeCo, employee contributions to a corporate DC plan
                    (企業型DC), and Small Enterprise Mutual Aid (小規模企業共済) are all deducted in
                    full as the Small Enterprise Mutual Aid Contribution Deduction
                    (小規模企業共済等掛金控除). Enter the combined annual total.
                  </SimpleTooltip>
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 1.5 }}
                >
                  <a
                    href="https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1135.htm"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'inherit' }}
                  >
                    小規模企業共済等掛金控除 (NTA)
                  </a>
                </Typography>
                <SpinnerNumberField
                  id="dcPlanContributions"
                  name="dcPlanContributions"
                  value={dcPlanContributions}
                  onChange={onDcPlanContributionsChange}
                  label="Annual Contributions"
                  step={1_000}
                  shiftStep={10_000}
                  helperText="Not including employer contributions, for corporate DC plans."
                />
              </FormControl>
            </CardContent>
          </Card>

          {/* Life Insurance (生命保険料控除) */}
          <Card variant="outlined" sx={{ mt: 2 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography sx={cardTitleSx}>
                Life Insurance (生命保険料控除)
                <SimpleTooltip>
                  A deduction for life, medical-care, and pension insurance premiums. Enter the
                  annual premiums; the calculator works out the deductions for income tax and
                  residence tax, which may differ.
                </SimpleTooltip>
              </Typography>
              <Typography
                variant="body2"
                sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 1.5 }}
              >
                New contracts (新契約) — policies from 2012.
              </Typography>
              <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <FormControl sx={{ flex: '1 1 86px', minWidth: 86 }}>
                  <SpinnerNumberField
                    id="lifeGeneralNew"
                    name="lifeGeneralNew"
                    value={lifeInput.generalNew}
                    onChange={value => updateLife({ generalNew: value })}
                    {...catField('General', '一般')}
                    {...(denseValueSx && { sx: denseValueSx })}
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
                <FormControl sx={{ flex: '1 1 86px', minWidth: 86 }}>
                  <SpinnerNumberField
                    id="lifeMedicalCareNew"
                    name="lifeMedicalCareNew"
                    value={lifeInput.medicalCareNew}
                    onChange={value => updateLife({ medicalCareNew: value })}
                    {...catField('Medical care', '介護医療', 'Medical')}
                    {...(denseValueSx && { sx: denseValueSx })}
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
                <FormControl sx={{ flex: '1 1 86px', minWidth: 86 }}>
                  <SpinnerNumberField
                    id="lifePensionNew"
                    name="lifePensionNew"
                    value={lifeInput.pensionNew}
                    onChange={value => updateLife({ pensionNew: value })}
                    {...catField('Pension', '個人年金')}
                    {...(denseValueSx && { sx: denseValueSx })}
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
              </Box>

              <FormControlLabel
                sx={{ mt: 1, ml: 0 }}
                control={
                  <Checkbox
                    size="small"
                    checked={showOldLife}
                    onChange={e => toggleOldLife(e.target.checked)}
                    sx={{ py: 0, mr: 0.5 }}
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontSize: '0.85rem' }}>
                    Input pre-2012 policies (旧契約)
                  </Typography>
                }
              />
              {showOldLife && (
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 1 }}>
                  <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                    <SpinnerNumberField
                      id="lifeGeneralOld"
                      name="lifeGeneralOld"
                      value={lifeInput.generalOld ?? 0}
                      onChange={value => updateLife({ generalOld: value })}
                      {...catField('General, old', '旧一般')}
                      step={1_000}
                      shiftStep={10_000}
                      min={0}
                    />
                  </FormControl>
                  <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                    <SpinnerNumberField
                      id="lifePensionOld"
                      name="lifePensionOld"
                      value={lifeInput.pensionOld ?? 0}
                      onChange={value => updateLife({ pensionOld: value })}
                      {...catField('Pension, old', '旧個人年金')}
                      step={1_000}
                      shiftStep={10_000}
                      min={0}
                    />
                  </FormControl>
                </Box>
              )}

              {lifeItem && (
                <Typography variant="body2" sx={readoutSx}>
                  Deduction: <strong>{formatJPY(lifeItem.national)}</strong> income tax,{' '}
                  <strong>{formatJPY(lifeItem.residence)}</strong> residence tax
                  <DeductionCalcTooltip info={ADDITIONAL_DEDUCTION_INFO.lifeInsurance} />
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Earthquake Insurance (地震保険料控除) */}
          <Card variant="outlined" sx={{ mt: 2 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography sx={cardTitleSx}>
                Earthquake Insurance (地震保険料控除)
                <SimpleTooltip>
                  A deduction for earthquake insurance premiums (and qualifying pre-2007 long-term
                  casualty premiums). The deduction differs for income tax and residence tax.
                </SimpleTooltip>
              </Typography>
              <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                  <SpinnerNumberField
                    id="earthquakePremium"
                    name="earthquakePremium"
                    value={earthquakeInput.earthquake}
                    onChange={value => updateEarthquake({ earthquake: value })}
                    {...catField('Earthquake premium', '地震保険料', 'Earthquake')}
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
                <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                  <SpinnerNumberField
                    id="earthquakeLongTermOld"
                    name="earthquakeLongTermOld"
                    value={earthquakeInput.longTermOld}
                    onChange={value => updateEarthquake({ longTermOld: value })}
                    {...catField('Long-term, old', '旧長期損害保険料', 'Long-term')}
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
              </Box>

              {earthquakeItem && (
                <Typography variant="body2" sx={readoutSx}>
                  Deduction: <strong>{formatJPY(earthquakeItem.national)}</strong> income tax,{' '}
                  <strong>{formatJPY(earthquakeItem.residence)}</strong> residence tax
                  <DeductionCalcTooltip info={ADDITIONAL_DEDUCTION_INFO.earthquakeInsurance} />
                </Typography>
              )}
            </CardContent>
          </Card>

          {/* Medical Expenses (医療費控除) */}
          <Card variant="outlined" sx={{ mt: 2 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography sx={cardTitleSx}>
                Medical Expenses (医療費控除)
                <SimpleTooltip>
                  Enter medical expenses paid and any reimbursements (insurance payouts, high-cost
                  medical expense benefits [高額療養費], government subsidies, etc.). The calculator
                  subtracts the income-based floor automatically, so enter raw amounts. This is the
                  standard medical expense deduction (医療費控除) only; the self-medication tax
                  scheme (セルフメディケーション税制, 医療費控除の特例) alternative is not supported
                  yet.
                </SimpleTooltip>
              </Typography>
              <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                  <SpinnerNumberField
                    id="medicalPaid"
                    name="medicalPaid"
                    value={medicalInput.paid}
                    onChange={value => updateMedical({ paid: value })}
                    label="Total paid"
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
                <FormControl sx={{ flex: '1 1 130px', minWidth: 120 }}>
                  <SpinnerNumberField
                    id="medicalReimbursed"
                    name="medicalReimbursed"
                    value={medicalInput.reimbursed}
                    onChange={value => updateMedical({ reimbursed: value })}
                    label="Reimbursements"
                    step={1_000}
                    shiftStep={10_000}
                    min={0}
                  />
                </FormControl>
              </Box>

              {medicalItem ? (
                <Typography variant="body2" sx={readoutSx}>
                  Deduction: <strong>{formatJPY(medicalItem.national)}</strong>
                  <DeductionCalcTooltip info={ADDITIONAL_DEDUCTION_INFO.medical} />
                </Typography>
              ) : (
                medicalInput.paid > 0 && (
                  <Typography variant="body2" sx={readoutSx}>
                    The calculated amount is less than the deduction floor (the lower of ¥100,000
                    and 5% of income).
                  </Typography>
                )
              )}
            </CardContent>
          </Card>

          {/* Personal Circumstances (障害者控除・寡婦控除・ひとり親控除) */}
          <Card variant="outlined" sx={{ mt: 2 }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography
                sx={{
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  mb: 1,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                Personal Circumstances (人的控除)
                <SimpleTooltip>
                  Deductions for the taxpayer's own status: disability (障害者控除), widowhood
                  (寡婦控除), and single parenthood (ひとり親控除). A spouse's or dependent
                  relative's disability is entered under Dependents instead.
                </SimpleTooltip>
              </Typography>
              {/* Stacked rather than side by side: the longest option labels are wider than half
                  the dialog, so a two-up row would ellipsize the selected value. */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <FormControl fullWidth>
                  <InputLabel id="taxpayerDisabilityLabel">Disability (障害者控除)</InputLabel>
                  <Select
                    labelId="taxpayerDisabilityLabel"
                    id="taxpayerDisability"
                    label="Disability (障害者控除)"
                    value={personalCircumstances.disability}
                    onChange={e => updatePersonal({ disability: e.target.value })}
                  >
                    {DISABILITY_LEVELS.map(level => (
                      <MenuItem key={level.value} value={level.value}>
                        {level.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl fullWidth>
                  <InputLabel id="widowOrSingleParentLabel">
                    Widow / single parent (寡婦控除 / ひとり親控除)
                  </InputLabel>
                  <Select
                    labelId="widowOrSingleParentLabel"
                    id="widowOrSingleParent"
                    label="Widow / single parent (寡婦控除 / ひとり親控除)"
                    value={personalCircumstances.widowOrSingleParent}
                    onChange={e => updatePersonal({ widowOrSingleParent: e.target.value })}
                    // FormControl wires helper text to a TextField automatically but not to a bare
                    // Select, so the description is attached by hand.
                    SelectDisplayProps={{ 'aria-describedby': 'widowOrSingleParentHelper' }}
                  >
                    {WIDOW_OR_SINGLE_PARENT_OPTIONS.map(option => (
                      <MenuItem key={option.value} value={option.value}>
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                  <FormHelperText id="widowOrSingleParentHelper">
                    These deductions require not being married (including a common-law marriage).
                  </FormHelperText>
                </FormControl>
              </Box>

              {personalItems.map(item => {
                const info = personalDeductionInfo[item.key];
                return (
                  <Typography key={item.key} variant="body2" sx={readoutSx}>
                    {info.name} deduction: <strong>{formatJPY(item.national)}</strong> income tax,{' '}
                    <strong>{formatJPY(item.residence)}</strong> residence tax
                    <DeductionCalcTooltip info={info} />
                  </Typography>
                );
              })}
              {(widowOrSingleParentOverIncomeLimit
                ? [
                    `The widow / single parent deductions require a total net income of ${formatJPY(WIDOW_SINGLE_PARENT_INCOME_LIMIT)} or less.`,
                  ]
                : circumstanceWarnings.map(warning => CIRCUMSTANCE_WARNING_TEXT[warning])
              ).map(warning => (
                <Box
                  key={warning}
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
                    {warning}
                  </Typography>
                </Box>
              ))}
            </CardContent>
          </Card>
        </Box>

        {/* Tax Credits (税額控除) */}
        <Box>
          <SectionHeader tooltip="Tax credits (税額控除) reduce the tax owed directly, after it has been calculated.">
            Tax Credits (税額控除)
          </SectionHeader>
          <Card variant="outlined">
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography sx={cardTitleSx}>
                Home Loan Tax Credit (住宅ローン控除)
                <SimpleTooltip>
                  A tax credit for homeowners with a home loan, applied for 10-13 years from
                  move-in. Reduces income tax first, with any remainder spilling over to residence
                  tax up to a cap.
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
                            business. Uncheck it if no consumption tax was charged, such as a
                            pre-owned home bought from a private individual. For 2014–2021 move-ins
                            this changes the residence tax spillover cap (from 5% / ¥97,500 to 7% /
                            ¥136,500).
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
                    The year-end balance is capped by a{' '}
                    <strong>borrowing limit (借入限度額)</strong>. That limit depends on the home's
                    energy-efficiency standard (認定長期優良住宅, ZEH水準, 省エネ基準, or 一般住宅),
                    family composition, and the move-in year. The credit runs for{' '}
                    <strong>10 or 13 years</strong>.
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
                      Foreign tax on foreign-source income is credited against Japanese income tax
                      and residence tax, up to limits set by the share of foreign-source income in
                      total net income.
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Foreign tax withheld at source is entered with the income from which it was
                      withheld: a dividend from a foreign company or fund, interest paid outside
                      Japan, etc.
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Foreign tax paid with a tax return must be claimed in the year the return is
                      filed, not in the year of the income on which it was charged. Tax treaty
                      limits apply: tax exceeding a treaty's maximum rate on a given type of income,
                      or tax paid voluntarily (such as when available treaty relief, exemptions, or
                      refunds were not claimed), cannot be credited. For example, US tax paid by a
                      US taxpayer in excess of treaty rates due to citizenship-based taxation cannot
                      be credited.
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      With no foreign-source income or no income tax the limit is zero, and nothing
                      is credited. Foreign tax above the limits can be carried forward for up to
                      three years by attaching the foreign tax credit statement
                      (外国税額控除に関する明細書) to the tax return each year.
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
                  onForeignTaxCreditChange(
                    value === 0 ? undefined : { foreignTaxOnTaxReturn: value },
                  )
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
      </DialogContent>

      <Divider />

      <DialogActions
        sx={{
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
          py: 2,
          pb: isMobile ? 'max(16px, env(safe-area-inset-bottom))' : 2,
        }}
      >
        <Button onClick={onClose} variant="contained">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
};
