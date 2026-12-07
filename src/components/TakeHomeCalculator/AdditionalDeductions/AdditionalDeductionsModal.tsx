// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import CloseIcon from '@mui/icons-material/Close';
import TuneIcon from '@mui/icons-material/Tune';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import React from 'react';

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
import type { Dependent } from '../../../types/dependents';
import type { DialogTransitionSlotProps } from '../../ui/ModalLoadingDialog';
import { IncomeDeductionsSection } from './IncomeDeductionsSection';
import { TaxCreditsSection } from './TaxCreditsSection';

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

  const [showOldLife, setShowOldLife] = React.useState(
    !!(lifeInsurance.generalOld || lifeInsurance.pensionOld),
  );
  const handleToggleOldLife = (checked: boolean) => {
    setShowOldLife(checked);
    if (!checked) onLifeInsuranceChange({ ...lifeInsurance, generalOld: 0, pensionOld: 0 });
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
        <IncomeDeductionsSection
          isMobile={isMobile}
          dcPlanContributions={dcPlanContributions}
          onDcPlanContributionsChange={onDcPlanContributionsChange}
          lifeInsurance={lifeInsurance}
          onLifeInsuranceChange={onLifeInsuranceChange}
          showOldLife={showOldLife}
          onToggleOldLife={handleToggleOldLife}
          earthquakeInsurance={earthquakeInsurance}
          onEarthquakeInsuranceChange={onEarthquakeInsuranceChange}
          medicalExpenses={medicalExpenses}
          onMedicalExpensesChange={onMedicalExpensesChange}
          personalCircumstances={personalCircumstances}
          onPersonalCircumstancesChange={onPersonalCircumstancesChange}
          dependents={dependents}
          additionalDeductions={additionalDeductions}
          personalDeductions={personalDeductions}
          incomeYear={incomeYear}
        />

        <TaxCreditsSection
          homeLoanTaxCredit={homeLoanTaxCredit}
          onHomeLoanTaxCreditChange={onHomeLoanTaxCreditChange}
          homeLoanTaxCreditResult={homeLoanTaxCreditResult}
          foreignTaxCredit={foreignTaxCredit}
          onForeignTaxCreditChange={onForeignTaxCreditChange}
          foreignTaxCreditResult={foreignTaxCreditResult}
          withheldForeignTax={withheldForeignTax}
          incomeYear={incomeYear}
        />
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
