// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import PeopleIcon from '@mui/icons-material/People';
import TuneIcon from '@mui/icons-material/Tune';
import WarningIcon from '@mui/icons-material/Warning';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React, { useState, type Dispatch } from 'react';

import type { FormAction } from '../../../state/takeHomeFormReducer';
import type {
  AdditionalDeductionsResult,
  EarthquakeInsuranceInput,
  ForeignTaxCreditInput,
  ForeignTaxCreditResult,
  HomeLoanTaxCreditInput,
  HomeLoanTaxCreditResult,
  LifeInsuranceInput,
  MedicalExpensesInput,
  PersonalCircumstancesInput,
  PersonalDeductionsResult,
} from '../../../types/deductionsAndCredits';
import type { LongTermCareCategory1Estimate } from '../../../types/healthInsurance';
import type { IncomeStream, ReportedDividendsTaxation } from '../../../types/incomeStreams';
import type {
  IncomeYearAdjustmentField,
  TakeHomeFormState,
  TakeHomeResults,
} from '../../../types/tax';
import { TAXPAYER_AGE_RANGES, TAXPAYER_AGE_RANGE_LABELS } from '../../../types/taxpayerAge';
import { requestInputModals } from '../../../utils/deferredModules';
import { formatJPY } from '../../../utils/formatters';
import { calculateNetIncomeComponents } from '../../../utils/incomeBreakdown';
import {
  AdditionalDeductionsModal,
  DependentsModal,
  IncomeDetailsModal,
} from '../../deferredModals';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks, { type Source } from '../../ui/SourceLinks';
import { DetailedTooltip, SimpleTooltip } from '../../ui/Tooltips';
import {
  ADDITIONAL_DEDUCTION_INFO,
  getPersonalDeductionInfo,
} from '../AdditionalDeductions/additionalDeductionInfo';
import { IncomeInputCard } from './IncomeInputCard';
import { IncomeYearAdjustmentNotice } from './IncomeYearAdjustmentNotice';
import { IncomeYearSelector } from './IncomeYearSelector';
import { fieldLabelSx, sharedInputSx } from './inputFormStyles';
import { SocialInsuranceConfigSection } from './SocialInsuranceConfigSection';

// Ordered to match the tooltip's bullets (youngest rule first).
const AGE_RANGE_SOURCES: Source[] = [
  {
    label: '個人住民税の非課税 (residence-tax exemption for minors)',
    href: 'https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju#gaiyo_06',
  },
  {
    label: '国民年金の「第1号被保険者」とは (National Pension enrollment, ages 20-59)',
    href: 'https://www.nenkin.go.jp/section/faq/kokunen/seido/kanyu/seidosetsumei/20140602-01.html',
  },
  {
    label: "適用事業所と被保険者 (Employees' Pension enrollment under age 70)",
    href: 'https://www.nenkin.go.jp/service/kounen/tekiyo/jigyosho/20150518.html',
  },
  {
    label: '介護保険制度について (long-term care insurance, ages 40-64)',
    href: 'https://www.mhlw.go.jp/stf/newpage_10548.html',
  },
  {
    label: '後期高齢者医療制度 (medical system for the elderly (75+))',
    href: 'https://www.gov-online.go.jp/article/202209/entry-10482.html',
  },
];

interface TaxInputFormProps {
  inputs: TakeHomeFormState;
  dispatch: Dispatch<FormAction>;
  /** Computed home loan tax credit result, used to flag when the credit was zeroed (income over the limit). */
  homeLoanTaxCreditResult?: HomeLoanTaxCreditResult | undefined;
  /** Computed foreign tax credit, passed through to the modal for its summary. */
  foreignTaxCreditResult?: ForeignTaxCreditResult | undefined;
  /** Computed additional deductions, passed through to the modal for live readouts and the summary. */
  additionalDeductions?: AdditionalDeductionsResult | undefined;
  /** Computed 障害者・寡婦・ひとり親控除, passed through the same way; absent when none applies. */
  personalDeductions?: PersonalDeductionsResult | undefined;
  /** Computed 介護保険料第1号 estimate, shown next to the estimate switch; absent below 65. */
  longTermCareCategory1Estimate?: LongTermCareCategory1Estimate | undefined;
  /** Computed investment income (gross amounts and tax withheld at source), passed through to
   *  the income modal for its group footer; absent when every amount is 0. */
  investmentIncome?: TakeHomeResults['investmentIncome'];
}

export const TakeHomeInputForm: React.FC<TaxInputFormProps> = ({
  inputs,
  dispatch,
  homeLoanTaxCreditResult,
  foreignTaxCreditResult,
  additionalDeductions,
  personalDeductions,
  longTermCareCategory1Estimate,
  investmentIncome,
}) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  // Modal state
  const [dependentsModalOpen, setDependentsModalOpen] = useState(false);
  const [dependentsModalMounted, setDependentsModalMounted] = useState(false);
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [incomeModalMounted, setIncomeModalMounted] = useState(false);
  const [additionalModalOpen, setAdditionalModalOpen] = useState(false);
  const [additionalModalMounted, setAdditionalModalMounted] = useState(false);

  const handleOpenDependentsModal = () => {
    requestInputModals();
    setDependentsModalMounted(true);
    setDependentsModalOpen(true);
  };

  const handleCloseDependentsModal = () => {
    setDependentsModalOpen(false);
  };

  const handleOpenIncomeModal = () => {
    requestInputModals();
    setIncomeModalMounted(true);
    setIncomeModalOpen(true);
  };

  const handleOpenAdditionalModal = () => {
    requestInputModals();
    setAdditionalModalMounted(true);
    setAdditionalModalOpen(true);
  };

  const handleDependentsChange = (newDependents: typeof inputs.dependents) => {
    dispatch({ type: 'setField', field: 'dependents', value: newDependents });
  };

  const handleHomeLoanTaxCreditChange = (newInput: HomeLoanTaxCreditInput | undefined) => {
    dispatch({ type: 'setField', field: 'homeLoanTaxCredit', value: newInput });
  };

  const handleForeignTaxCreditChange = (newInput: ForeignTaxCreditInput | undefined) => {
    dispatch({ type: 'setField', field: 'foreignTaxCredit', value: newInput });
  };

  const handleDcPlanContributionsChange = (value: number) => {
    dispatch({ type: 'setField', field: 'dcPlanContributions', value });
  };

  const handleLifeInsuranceChange = (newInput: LifeInsuranceInput) => {
    dispatch({ type: 'setField', field: 'lifeInsurance', value: newInput });
  };

  const handleEarthquakeInsuranceChange = (newInput: EarthquakeInsuranceInput) => {
    dispatch({ type: 'setField', field: 'earthquakeInsurance', value: newInput });
  };

  const handleMedicalExpensesChange = (newInput: MedicalExpensesInput) => {
    dispatch({ type: 'setField', field: 'medicalExpenses', value: newInput });
  };

  const handlePersonalCircumstancesChange = (newInput: PersonalCircumstancesInput) => {
    dispatch({ type: 'setField', field: 'personalCircumstances', value: newInput });
  };

  const handleReportedDividendsTaxationChange = (value: ReportedDividendsTaxation) => {
    dispatch({ type: 'setField', field: 'reportedDividendsTaxation', value });
  };

  const handleBlueFilerDeductionChange = (value: number) => {
    dispatch({ type: 'setField', field: 'blueFilerDeduction', value });
  };

  const handleIncomeStreamsChange = (newStreams: IncomeStream[]) => {
    dispatch({ type: 'incomeStreamsChanged', streams: newStreams });
  };

  // 合計所得金額 for the dependents modal's eligibility hints, and 公的年金等に係る雑所得 for the
  // income modal's pension group. Pass dependents and the taxpayer's disability status so the
  // 所得金額調整控除 is reflected, keeping both consistent with the results.
  const netIncomeComponents = React.useMemo(
    () =>
      calculateNetIncomeComponents(
        inputs.incomeStreams,
        inputs.incomeYear,
        inputs.ageRange,
        inputs.dependents,
        inputs.personalCircumstances,
        inputs.reportedDividendsTaxation,
        inputs.blueFilerDeduction,
      ),
    [
      inputs.incomeStreams,
      inputs.incomeYear,
      inputs.dependents,
      inputs.ageRange,
      inputs.personalCircumstances,
      inputs.reportedDividendsTaxation,
      inputs.blueFilerDeduction,
    ],
  );

  const adjustmentEditors: Record<IncomeYearAdjustmentField, () => void> = {
    homeLoanTaxCredit: handleOpenAdditionalModal,
    blueFilerDeduction: handleOpenIncomeModal,
  };

  const handleEditAdjustedField = (field: IncomeYearAdjustmentField) => {
    adjustmentEditors[field]();
  };

  return (
    <Box
      sx={{
        p: { xs: 1.2, sm: 2 },
        bgcolor: 'background.paper',
        borderRadius: 3,
        boxShadow: 2,
        border: '1px solid',
        borderColor: 'divider',
        width: '100%',
        maxWidth: '100%',
        mx: 'auto',
        position: 'relative',
        zIndex: 1,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          mb: { xs: 0.7, sm: 1.2 },
        }}
      >
        <Typography
          variant="h5"
          component="h2"
          sx={{
            fontSize: { xs: '1.08rem', sm: '1.3rem' },
            fontWeight: 700,
          }}
        >
          Taxpayer Information
        </Typography>
        <IncomeYearSelector incomeYear={inputs.incomeYear} dispatch={dispatch} />
      </Box>
      {inputs.incomeYearAdjustments && inputs.incomeYearAdjustments.length > 0 && (
        <IncomeYearAdjustmentNotice
          incomeYear={inputs.incomeYear}
          adjustments={inputs.incomeYearAdjustments}
          onDismiss={() => dispatch({ type: 'dismissIncomeYearAdjustments' })}
          onEditField={handleEditAdjustedField}
        />
      )}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 3 }}>
        <IncomeInputCard
          inputs={inputs}
          dispatch={dispatch}
          isMobile={isMobile}
          onOpenIncomeModal={handleOpenIncomeModal}
        />

        {/* Age + Dependents Row */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: { xs: 2, sm: 3 },
            mb: { xs: 0.2, sm: 0.5 },
            width: '100%',
            flexWrap: 'wrap',
          }}
        >
          {/* Age */}
          <Box
            sx={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 0,
              pr: { sm: 2 },
              mb: { xs: 1, sm: 0 },
            }}
          >
            <Typography sx={{ ...fieldLabelSx, mb: 0.2 }}>
              <span id="ageRange-label">Age</span>
              <DetailedTooltip title="Age" icon={SIMPLE_TOOLTIP_ICON}>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Age determines which social insurance and tax rules apply. Select the range for
                  the age reached by the end of the income year.
                </Typography>
                <Box component="ul" sx={{ m: 0, pl: 2.5, '& li': { mb: 0.5 } }}>
                  <li>
                    <Typography variant="body2">
                      Minors (under 18) with total net income of ¥1,350,000 or less are exempt from
                      residence tax (minor status is judged as of January 1 following the income
                      year).
                    </Typography>
                  </li>
                  <li>
                    <Typography variant="body2">
                      National Pension (国民年金) contributions apply to ages 20-59; Employees'
                      Pension (厚生年金保険) enrollment ends at age 70.
                    </Typography>
                  </li>
                  <li>
                    <Typography variant="body2">
                      Ages 40-64 pay long-term care insurance premiums (介護保険料) as part of
                      health insurance.
                    </Typography>
                  </li>
                  <li>
                    <Typography variant="body2">
                      From age 65, long-term care premiums are billed directly by the municipality
                      and are deducted from public pension payments when the annual pension is
                      ¥180,000 or more.
                    </Typography>
                  </li>
                  <li>
                    <Typography variant="body2">
                      From age 75, health coverage moves to the Medical System for the Elderly
                      (後期高齢者医療制度).
                    </Typography>
                  </li>
                </Box>
                <SourceLinks sources={AGE_RANGE_SOURCES} />
              </DetailedTooltip>
            </Typography>
            <Select
              id="ageRange"
              name="ageRange"
              labelId="ageRange-label"
              value={inputs.ageRange}
              onChange={e => dispatch({ type: 'ageRangeChanged', ageRange: e.target.value })}
              size="small"
              sx={{ ...sharedInputSx, minWidth: 120 }}
            >
              {TAXPAYER_AGE_RANGES.map(range => (
                <MenuItem key={range} value={range}>
                  {TAXPAYER_AGE_RANGE_LABELS[range]}
                </MenuItem>
              ))}
            </Select>
          </Box>
          {/* Dependents Button */}
          <Box
            sx={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: 0,
              maxWidth: 200,
            }}
          >
            <Typography sx={{ ...fieldLabelSx, mb: 0.5, gap: 0.5 }}>
              Household
              <SimpleTooltip>
                Add spouse and dependents to calculate applicable tax deductions, household National
                Health Insurance, family National Pension contributions, and household income
                comparisons.
              </SimpleTooltip>
            </Typography>
            <Badge
              badgeContent={inputs.dependents.length}
              color="primary"
              sx={{
                '& .MuiBadge-badge': {
                  right: -3,
                  top: 3,
                },
              }}
            >
              <Button
                variant="outlined"
                startIcon={<PeopleIcon />}
                onClick={handleOpenDependentsModal}
                size="medium"
                sx={{
                  minWidth: 140,
                }}
              >
                Manage
              </Button>
            </Badge>
          </Box>
        </Box>

        <SocialInsuranceConfigSection
          inputs={inputs}
          dispatch={dispatch}
          taxpayerNetIncome={netIncomeComponents.totalNetIncome}
          longTermCareCategory1Estimate={longTermCareCategory1Estimate}
        />

        {/* Additional Deductions & Credits */}
        <Box
          sx={{
            mt: { xs: 1, sm: 1.5 },
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
          }}
        >
          <Typography sx={{ ...fieldLabelSx, mb: 0.5, gap: 0.5 }}>
            Additional Deductions &amp; Credits
            <SimpleTooltip>
              Income deductions (所得控除, e.g. iDeCo or 小規模企業共済) and tax credits (税額控除,
              e.g. the home loan tax credit or the foreign tax credit). These affect income tax,
              residence tax, and the furusato nozei limit.
            </SimpleTooltip>
          </Typography>
          <Button
            variant="outlined"
            startIcon={<TuneIcon />}
            onClick={handleOpenAdditionalModal}
            size="medium"
            fullWidth
            sx={{ justifyContent: 'flex-start' }}
          >
            {(() => {
              const parts: string[] = [];
              if (inputs.dcPlanContributions > 0)
                parts.push(`iDeCo/DC/Mutual Aid ${formatJPY(inputs.dcPlanContributions)}`);
              if (inputs.homeLoanTaxCredit && inputs.homeLoanTaxCredit.creditAmount > 0)
                parts.push(
                  `Home loan tax credit ${formatJPY(inputs.homeLoanTaxCredit.creditAmount)}`,
                );
              if (inputs.foreignTaxCredit && inputs.foreignTaxCredit.foreignTaxOnTaxReturn > 0)
                parts.push(
                  `Foreign tax paid with a return ${formatJPY(inputs.foreignTaxCredit.foreignTaxOnTaxReturn)}`,
                );
              personalDeductions?.items.forEach(item => {
                parts.push(
                  `${getPersonalDeductionInfo(inputs.incomeYear)[item.key].name} ${formatJPY(item.national)}`,
                );
              });
              additionalDeductions?.items.forEach(item => {
                const name = ADDITIONAL_DEDUCTION_INFO[item.key].name;
                parts.push(`${name} ${formatJPY(item.national)}`);
              });
              // Via the UI the move-in dropdown only offers eligible years, so a credit entered
              // but zeroed (availableCredit 0) means income exceeded the cohort's eligibility limit.
              const homeLoanNotApplied = !!(
                inputs.homeLoanTaxCredit &&
                inputs.homeLoanTaxCredit.creditAmount > 0 &&
                homeLoanTaxCreditResult &&
                homeLoanTaxCreditResult.availableCredit === 0
              );
              return parts.length > 0 ? (
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <Typography component="span" sx={{ fontSize: '0.95rem', fontWeight: 500 }}>
                    Configured
                  </Typography>
                  <Typography component="span" sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>
                    {parts.join(' · ')}
                  </Typography>
                  {homeLoanNotApplied && (
                    <Typography
                      component="span"
                      sx={{
                        fontSize: '0.8rem',
                        color: 'warning.main',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.25,
                        mt: 0.25,
                      }}
                    >
                      <WarningIcon sx={{ fontSize: '0.95rem' }} />
                      Home loan tax credit not applied (income above the eligibility limit)
                    </Typography>
                  )}
                </Box>
              ) : (
                'Add iDeCo / 小規模企業共済, home loan tax credit, etc.'
              );
            })()}
          </Button>
        </Box>
      </Box>

      {(dependentsModalMounted || dependentsModalOpen) && (
        <DependentsModal
          open={dependentsModalOpen}
          onClose={handleCloseDependentsModal}
          dependents={inputs.dependents}
          onDependentsChange={handleDependentsChange}
          taxpayerNetIncome={netIncomeComponents.totalNetIncome}
          incomeYear={inputs.incomeYear}
          healthInsuranceProvider={inputs.healthInsuranceProvider}
          taxpayerAgeRange={inputs.ageRange}
          nhiPaymentAttribution={inputs.nhiPaymentAttribution}
          onNHIPaymentAttributionChange={attribution =>
            dispatch({ type: 'setField', field: 'nhiPaymentAttribution', value: attribution })
          }
          region={inputs.region}
          nhiHouseholdRegion={inputs.nhiHouseholdRegion}
          onNHIHouseholdRegionChange={region =>
            dispatch({ type: 'setField', field: 'nhiHouseholdRegion', value: region })
          }
          manualSocialInsuranceEntry={inputs.manualSocialInsuranceEntry}
        />
      )}

      {(incomeModalMounted || incomeModalOpen) && (
        <IncomeDetailsModal
          open={incomeModalOpen}
          onClose={() => setIncomeModalOpen(false)}
          streams={inputs.incomeStreams}
          onStreamsChange={handleIncomeStreamsChange}
          blueFilerDeduction={inputs.blueFilerDeduction}
          onBlueFilerDeductionChange={handleBlueFilerDeductionChange}
          reportedDividendsTaxation={inputs.reportedDividendsTaxation}
          onReportedDividendsTaxationChange={handleReportedDividendsTaxationChange}
          calculationInputs={inputs}
          netPublicPensionIncome={netIncomeComponents.netPublicPensionIncome}
          investmentIncome={investmentIncome}
          temporaryIncomeLossOffset={netIncomeComponents.temporaryIncomeLossOffsetBeforeHalving}
        />
      )}

      {(additionalModalMounted || additionalModalOpen) && (
        <AdditionalDeductionsModal
          open={additionalModalOpen}
          onClose={() => setAdditionalModalOpen(false)}
          dcPlanContributions={inputs.dcPlanContributions}
          onDcPlanContributionsChange={handleDcPlanContributionsChange}
          homeLoanTaxCredit={inputs.homeLoanTaxCredit}
          onHomeLoanTaxCreditChange={handleHomeLoanTaxCreditChange}
          homeLoanTaxCreditResult={homeLoanTaxCreditResult}
          foreignTaxCredit={inputs.foreignTaxCredit}
          onForeignTaxCreditChange={handleForeignTaxCreditChange}
          foreignTaxCreditResult={foreignTaxCreditResult}
          withheldForeignTax={investmentIncome?.withheld?.foreignTax}
          lifeInsurance={inputs.lifeInsurance}
          onLifeInsuranceChange={handleLifeInsuranceChange}
          earthquakeInsurance={inputs.earthquakeInsurance}
          onEarthquakeInsuranceChange={handleEarthquakeInsuranceChange}
          medicalExpenses={inputs.medicalExpenses}
          onMedicalExpensesChange={handleMedicalExpensesChange}
          personalCircumstances={inputs.personalCircumstances}
          onPersonalCircumstancesChange={handlePersonalCircumstancesChange}
          dependents={inputs.dependents}
          additionalDeductions={additionalDeductions}
          personalDeductions={personalDeductions}
          incomeYear={inputs.incomeYear}
        />
      )}
    </Box>
  );
};
