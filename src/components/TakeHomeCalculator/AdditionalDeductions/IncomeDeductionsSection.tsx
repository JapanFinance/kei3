// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import WarningIcon from '@mui/icons-material/Warning';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Typography from '@mui/material/Typography';
import React from 'react';

import {
  getSingleParentChildIncomeLimit,
  WIDOW_SINGLE_PARENT_INCOME_LIMIT,
} from '../../../data/personalDeductions';
import type {
  AdditionalDeductionsResult,
  EarthquakeInsuranceInput,
  LifeInsuranceInput,
  MedicalExpensesInput,
  PersonalCircumstancesInput,
  PersonalDeductionsResult,
  WidowOrSingleParentStatus,
} from '../../../types/deductionsAndCredits';
import { DISABILITY_LEVELS, type Dependent } from '../../../types/dependents';
import { getDependentEligibilityMax } from '../../../utils/dependentDeductions';
import { formatJPY } from '../../../utils/formatters';
import { getPersonalCircumstanceWarnings } from '../../../utils/personalDeductions';
import { SpinnerNumberField } from '../../ui/SpinnerNumberField';
import { SimpleTooltip } from '../../ui/Tooltips';
import { ADDITIONAL_DEDUCTION_INFO, getPersonalDeductionInfo } from '../additionalDeductionInfo';
import { cardTitleSx, DeductionCalcTooltip, readoutSx, SectionHeader } from './shared';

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

interface IncomeDeductionsSectionProps {
  isMobile: boolean;
  dcPlanContributions: number;
  onDcPlanContributionsChange: (value: number) => void;
  lifeInsurance: LifeInsuranceInput;
  onLifeInsuranceChange: (input: LifeInsuranceInput) => void;
  earthquakeInsurance: EarthquakeInsuranceInput;
  onEarthquakeInsuranceChange: (input: EarthquakeInsuranceInput) => void;
  medicalExpenses: MedicalExpensesInput;
  onMedicalExpensesChange: (input: MedicalExpensesInput) => void;
  personalCircumstances: PersonalCircumstancesInput;
  onPersonalCircumstancesChange: (input: PersonalCircumstancesInput) => void;
  dependents: Dependent[];
  additionalDeductions?: AdditionalDeductionsResult | undefined;
  personalDeductions?: PersonalDeductionsResult | undefined;
  incomeYear: number;
}

export const IncomeDeductionsSection: React.FC<IncomeDeductionsSectionProps> = ({
  isMobile,
  dcPlanContributions,
  onDcPlanContributionsChange,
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
}) => {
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
                Contributions to iDeCo, employee contributions to a corporate DC plan (企業型DC),
                and Small Enterprise Mutual Aid (小規模企業共済) are all deducted in full as the
                Small Enterprise Mutual Aid Contribution Deduction (小規模企業共済等掛金控除). Enter
                the combined annual total.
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
              A deduction for life, medical-care, and pension insurance premiums. Enter the annual
              premiums; the calculator works out the deductions for income tax and residence tax,
              which may differ.
            </SimpleTooltip>
          </Typography>
          <Typography variant="body2" sx={{ fontSize: '0.8rem', color: 'text.secondary', mb: 1.5 }}>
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
              standard medical expense deduction (医療費控除) only; the self-medication tax scheme
              (セルフメディケーション税制, 医療費控除の特例) alternative is not supported yet.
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
                The calculated amount is less than the deduction floor (the lower of ¥100,000 and 5%
                of income).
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
              (寡婦控除), and single parenthood (ひとり親控除). A spouse's or dependent relative's
              disability is entered under Dependents instead.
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
  );
};
