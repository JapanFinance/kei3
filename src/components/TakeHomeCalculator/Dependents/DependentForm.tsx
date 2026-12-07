// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import React, { useState } from 'react';

import type {
  OtherDependent,
  DependentRelationship,
  DependentAgeRange,
  DisabilityLevel,
  DependentIncome,
  HouseholdMemberHealthInsurance,
} from '../../../types/dependents';
import {
  RELATIONSHIPS,
  DEPENDENT_AGE_RANGES,
  isDependentSubjectToNationalPension,
} from '../../../types/dependents';
import type { HealthInsuranceProviderId } from '../../../types/healthInsurance';
import { getEffectiveFamilyNationalPensionAmount } from '../../../utils/pensionCalculator';
import { SimpleTooltip } from '../../ui/Tooltips';
import { DependentEligibleDeductionsTable } from './DependentEligibleDeductionsTable';
import { MemberIncomeAndHouseholdFields } from './MemberIncomeAndHouseholdFields';
import { MemberNoImpactNotice, SameRegisteredAddressSwitch } from './MemberStatusControls';
import { NationalPensionPaymentCard } from './NationalPensionPaymentCard';

interface DependentFormProps {
  dependent: OtherDependent | null;
  onSave: (dependent: OtherDependent) => void;
  onCancel: () => void;
  /** Income year for the net-income and deduction preview calculations. */
  incomeYear: number;
  /** Whether the taxpayer is enrolled in National Health Insurance */
  isTaxpayerNHI: boolean;
  /** Taxpayer's current health insurance provider */
  taxpayerHealthInsuranceProvider?: HealthInsuranceProviderId | undefined;
  /** Whether manual social insurance entry overrides automatic household social insurance. */
  manualSocialInsuranceEntry?: boolean | undefined;
}

/**
 * Form for adding or editing a dependent
 */
export const DependentForm: React.FC<DependentFormProps> = ({
  dependent,
  onSave,
  onCancel,
  incomeYear,
  isTaxpayerNHI,
  taxpayerHealthInsuranceProvider,
  manualSocialInsuranceEntry = false,
}) => {
  const isEditing = dependent !== null;

  // Form state
  const [relationship, setRelationship] = useState<Exclude<DependentRelationship, 'spouse'>>(
    dependent?.relationship ?? 'child',
  );
  const [ageRange, setAgeRange] = useState<DependentAgeRange>(dependent?.ageRange ?? '16to18');
  const [income, setIncome] = useState<DependentIncome>(
    dependent?.income ?? {
      grossEmploymentIncome: 0,
      grossPublicPensionIncome: 0,
      otherNetIncome: 0,
    },
  );
  const [disability, setDisability] = useState<DisabilityLevel>(dependent?.disability ?? 'none');
  const [isSameHousehold, setIsSameHousehold] = useState(dependent?.isSameHousehold ?? true);
  const [isClaimedAsDependent, setIsClaimedAsDependent] = useState<boolean>(
    dependent?.isClaimedAsDependent ?? true,
  );
  const [healthInsurance, setHealthInsurance] = useState<HouseholdMemberHealthInsurance>(
    dependent?.healthInsurance ?? 'auto',
  );
  const [isHouseholdHead, setIsHouseholdHead] = useState<boolean>(
    dependent?.isHouseholdHead ?? false,
  );
  const [taxpayerPaysNationalPension, setTaxpayerPaysNationalPension] = useState<boolean>(
    dependent?.taxpayerPaysNationalPension ?? false,
  );
  const [nationalPensionCustomAmount, setNationalPensionCustomAmount] = useState<
    number | undefined
  >(dependent?.nationalPensionCustomAmount);

  const handleSubmit = () => {
    const newDependent: OtherDependent = {
      id: dependent?.id ?? `dep-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      relationship,
      ageRange,
      income,
      disability,
      isSameHousehold,
      isClaimedAsDependent,
      healthInsurance,
      isHouseholdHead,
      taxpayerPaysNationalPension,
      ...(nationalPensionCustomAmount !== undefined && { nationalPensionCustomAmount }),
    };

    onSave(newDependent);
  };

  const hasIncomeOrHouseholdImpact = isClaimedAsDependent || isSameHousehold;
  const isEligibleForNP = isDependentSubjectToNationalPension(ageRange);
  const effectiveNationalPension = getEffectiveFamilyNationalPensionAmount(
    { ageRange, taxpayerPaysNationalPension, nationalPensionCustomAmount },
    incomeYear,
  );
  const hasAnyImpact =
    hasIncomeOrHouseholdImpact || (!manualSocialInsuranceEntry && effectiveNationalPension > 0);

  const nationalPensionCard = isEligibleForNP ? (
    <NationalPensionPaymentCard
      isSpouse={false}
      taxpayerPaysNationalPension={taxpayerPaysNationalPension}
      customAmount={nationalPensionCustomAmount}
      incomeYear={incomeYear}
      disabled={manualSocialInsuranceEntry}
      onChange={updates => {
        setTaxpayerPaysNationalPension(updates.taxpayerPaysNationalPension);
        setNationalPensionCustomAmount(updates.nationalPensionCustomAmount);
      }}
    />
  ) : null;

  const canSubmit = true; // All fields have defaults, always submittable

  const previewDependent: OtherDependent = {
    id: 'temp',
    relationship,
    ageRange,
    income,
    disability,
    isSameHousehold,
    isClaimedAsDependent,
    healthInsurance,
    isHouseholdHead,
    taxpayerPaysNationalPension,
  };

  return (
    <Box
      component="form"
      onSubmit={e => {
        e.preventDefault();
        handleSubmit();
      }}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: { xs: 2, sm: 2.5 },
        width: '100%',
      }}
    >
      <Typography variant="h6">{isEditing ? 'Edit Dependent' : 'Add New Dependent'}</Typography>

      {/* Relationship and Age on the same row */}
      <Box
        sx={{
          display: 'flex',
          gap: { xs: 1.5, sm: 2 },
          width: '100%',
        }}
      >
        <FormControl
          fullWidth
          size="small"
          sx={{
            flex: { xs: '1.45 1 0', sm: 1 },
            '& .MuiSelect-select': {
              pr: { xs: '28px !important', sm: undefined },
              pl: { xs: 1.25, sm: 1.75 },
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
            },
          }}
        >
          <InputLabel id="relationship-label">Relationship</InputLabel>
          <Select
            labelId="relationship-label"
            label="Relationship"
            value={relationship}
            onChange={e => setRelationship(e.target.value)}
          >
            {RELATIONSHIPS.filter(rel => rel.value !== 'spouse').map(rel => (
              <MenuItem key={rel.value} value={rel.value}>
                {rel.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl
          fullWidth
          size="small"
          sx={{
            flex: { xs: '0.95 1 0', sm: 1 },
            '& .MuiSelect-select': {
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
            },
          }}
        >
          <InputLabel id="age-label">Age on Dec 31</InputLabel>
          <Select
            labelId="age-label"
            label="Age on Dec 31"
            value={ageRange}
            onChange={e => setAgeRange(e.target.value)}
          >
            {DEPENDENT_AGE_RANGES.map(cat => (
              <MenuItem key={cat.value} value={cat.value}>
                {cat.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      {/* Status Switches on same line on desktop, clean column on mobile */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          flexWrap: 'wrap',
          alignItems: { xs: 'flex-start', sm: 'center' },
          gap: { xs: 0.5, sm: 2.5 },
          my: { xs: -0.75, sm: 0 },
        }}
      >
        <FormControlLabel
          control={
            <Switch
              checked={isClaimedAsDependent}
              onChange={e => setIsClaimedAsDependent(e.target.checked)}
            />
          }
          label={
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              Claim as tax dependent
              <SimpleTooltip>
                Leave checked to claim tax deductions for this dependent. Uncheck if this person is
                not claimed on the tax return or year-end adjustment (e.g. child claimed by the
                other parent).
              </SimpleTooltip>
            </Box>
          }
          sx={{ m: 0 }}
        />

        <SameRegisteredAddressSwitch
          checked={isSameHousehold}
          isSpouse={false}
          onChange={setIsSameHousehold}
        />
      </Box>

      {!hasIncomeOrHouseholdImpact ? (
        <>
          {nationalPensionCard}
          {!hasAnyImpact && (
            <MemberNoImpactNotice
              isSpouse={false}
              manualSocialInsuranceEntry={manualSocialInsuranceEntry}
              isEligibleForNP={isEligibleForNP}
            />
          )}
        </>
      ) : (
        <>
          <MemberIncomeAndHouseholdFields
            idPrefix="dep"
            isSpouse={false}
            incomeYear={incomeYear}
            ageRange={ageRange}
            income={income}
            disability={disability}
            isSameHousehold={isSameHousehold}
            isClaimedAsDependent={isClaimedAsDependent}
            healthInsurance={healthInsurance}
            isHouseholdHead={isHouseholdHead}
            isTaxpayerNHI={isTaxpayerNHI}
            taxpayerHealthInsuranceProvider={taxpayerHealthInsuranceProvider}
            manualSocialInsuranceEntry={manualSocialInsuranceEntry}
            onIncomeChange={setIncome}
            onHealthInsuranceChange={setHealthInsurance}
            onHouseholdHeadChange={setIsHouseholdHead}
            onDisabilityChange={setDisability}
          />

          {nationalPensionCard}

          {isClaimedAsDependent && (
            <DependentEligibleDeductionsTable
              dependent={previewDependent}
              incomeYear={incomeYear}
            />
          )}
        </>
      )}

      {/* Action Buttons */}
      <Box
        sx={{
          display: 'flex',
          gap: 1.5,
          justifyContent: 'flex-end',
          mt: 2,
        }}
      >
        <Button onClick={onCancel} variant="outlined" sx={{ flex: { xs: 1, sm: '0 0 auto' } }}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={!canSubmit}
          sx={{ flex: { xs: 1, sm: '0 0 auto' } }}
        >
          {isEditing ? 'Update' : 'Add'} Dependent
        </Button>
      </Box>
    </Box>
  );
};
