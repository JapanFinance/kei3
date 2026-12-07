// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';

import type { Spouse } from '../../../types/dependents';
import { isDependentSubjectToNationalPension, SPOUSE_AGE_RANGES } from '../../../types/dependents';
import type { HealthInsuranceProviderId } from '../../../types/healthInsurance';
import { getEffectiveFamilyNationalPensionAmount } from '../../../utils/pensionCalculator';
import { SIMPLE_TOOLTIP_ICON } from '../../ui/constants';
import SourceLinks from '../../ui/SourceLinks';
import { DetailedTooltip } from '../../ui/Tooltips';
import { MemberIncomeAndHouseholdFields } from './MemberIncomeAndHouseholdFields';
import { MemberNoImpactNotice, SameRegisteredAddressSwitch } from './MemberStatusControls';
import { NationalPensionPaymentCard } from './NationalPensionPaymentCard';

interface SpouseSectionProps {
  spouse: Spouse | null;
  onChange: (spouse: Spouse | null) => void;
  /** Income year for the net-income preview calculations. */
  incomeYear: number;
  /** Whether the taxpayer is enrolled in National Health Insurance */
  isTaxpayerNHI: boolean;
  /** Taxpayer's current health insurance provider */
  taxpayerHealthInsuranceProvider?: HealthInsuranceProviderId | undefined;
  /** Whether manual social insurance entry overrides automatic household social insurance. */
  manualSocialInsuranceEntry?: boolean | undefined;
}

export default function SpouseSection({
  spouse,
  onChange,
  incomeYear,
  isTaxpayerNHI,
  taxpayerHealthInsuranceProvider,
  manualSocialInsuranceEntry = false,
}: SpouseSectionProps) {
  const hasSpouse = spouse !== null;

  const handleToggleSpouse = (checked: boolean) => {
    if (checked) {
      // Create new spouse with default values
      const newSpouse: Spouse = {
        id: crypto.randomUUID(),
        relationship: 'spouse',
        ageRange: '20to39',
        income: {
          grossEmploymentIncome: 0,
          grossPublicPensionIncome: 0,
          otherNetIncome: 0,
        },
        disability: 'none',
        isSameHousehold: true,
        isClaimedAsDependent: true,
        healthInsurance: 'auto',
        isHouseholdHead: false,
        taxpayerPaysNationalPension: false,
      };
      onChange(newSpouse);
    } else {
      // Remove spouse
      onChange(null);
    }
  };

  const handleSpouseChange = (updates: Partial<Spouse>) => {
    if (!spouse) return;
    onChange({ ...spouse, ...updates });
  };

  const hasIncomeOrHouseholdImpact = spouse
    ? spouse.isClaimedAsDependent || spouse.isSameHousehold
    : false;
  const isEligibleForNP = spouse ? isDependentSubjectToNationalPension(spouse.ageRange) : false;
  const hasAnyImpact =
    hasIncomeOrHouseholdImpact ||
    (!manualSocialInsuranceEntry &&
      spouse !== null &&
      getEffectiveFamilyNationalPensionAmount(spouse, incomeYear) > 0);

  const nationalPensionCard =
    spouse && isEligibleForNP ? (
      <NationalPensionPaymentCard
        isSpouse
        taxpayerPaysNationalPension={spouse.taxpayerPaysNationalPension}
        customAmount={spouse.nationalPensionCustomAmount}
        incomeYear={incomeYear}
        disabled={manualSocialInsuranceEntry}
        onChange={updates => handleSpouseChange(updates)}
      />
    ) : null;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h6">Spouse</Typography>
        <FormControlLabel
          control={
            <Switch checked={hasSpouse} onChange={e => handleToggleSpouse(e.target.checked)} />
          }
          label="Include spouse?"
        />
      </Box>

      {spouse && (
        <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Age & Status Switches on one row on desktop */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              flexWrap: 'wrap',
              alignItems: { xs: 'flex-start', sm: 'center' },
              gap: { xs: 1, sm: 2.5 },
            }}
          >
            <FormControl
              size="small"
              sx={{ minWidth: { xs: '100%', sm: 190 }, flex: { sm: '0 0 auto' } }}
            >
              <InputLabel id="spouse-age-label">Age on December 31</InputLabel>
              <Select
                labelId="spouse-age-label"
                value={spouse.ageRange}
                label="Age on December 31"
                onChange={e =>
                  handleSpouseChange({
                    ageRange: e.target.value,
                  })
                }
              >
                {SPOUSE_AGE_RANGES.map(cat => (
                  <MenuItem key={cat.value} value={cat.value}>
                    {cat.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControlLabel
              control={
                <Switch
                  checked={spouse.isClaimedAsDependent}
                  onChange={e => handleSpouseChange({ isClaimedAsDependent: e.target.checked })}
                />
              }
              label={
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  Claim tax deduction
                  <DetailedTooltip
                    title="Spousal Tax Deductions (配偶者控除・配偶者特別控除)"
                    icon={SIMPLE_TOOLTIP_ICON}
                  >
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Leave checked to claim eligible spousal tax deductions. Uncheck if the spouse
                      is claiming the deductions instead (spouses cannot both claim each other) or
                      does not meet the legal marriage requirement.
                    </Typography>
                    <Typography variant="body2" sx={{ mb: 1 }}>
                      Spousal deductions require a legally recognized marriage under the Civil Code
                      of Japan. De facto or common-law marriages (事実婚・内縁関係), municipal
                      partnerships, and same-sex marriages are not eligible.
                    </Typography>
                    <SourceLinks
                      sources={[
                        {
                          href: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm',
                          label:
                            'NTA: Spousal Deduction Requirements (国税庁: 配偶者控除の要件 No.1191)',
                        },
                      ]}
                    />
                  </DetailedTooltip>
                </Box>
              }
              sx={{ m: 0 }}
            />

            <SameRegisteredAddressSwitch
              checked={spouse.isSameHousehold}
              isSpouse
              onChange={checked => handleSpouseChange({ isSameHousehold: checked })}
            />
          </Box>

          {!hasIncomeOrHouseholdImpact ? (
            <>
              {nationalPensionCard}
              {!hasAnyImpact && (
                <MemberNoImpactNotice
                  isSpouse
                  manualSocialInsuranceEntry={manualSocialInsuranceEntry}
                  isEligibleForNP={isEligibleForNP}
                />
              )}
            </>
          ) : (
            <>
              <MemberIncomeAndHouseholdFields
                idPrefix="spouse"
                isSpouse
                incomeYear={incomeYear}
                ageRange={spouse.ageRange}
                income={spouse.income}
                disability={spouse.disability}
                isSameHousehold={spouse.isSameHousehold}
                isClaimedAsDependent={spouse.isClaimedAsDependent}
                healthInsurance={spouse.healthInsurance}
                isHouseholdHead={spouse.isHouseholdHead}
                isTaxpayerNHI={isTaxpayerNHI}
                taxpayerHealthInsuranceProvider={taxpayerHealthInsuranceProvider}
                manualSocialInsuranceEntry={manualSocialInsuranceEntry}
                onIncomeChange={income => handleSpouseChange({ income })}
                onHealthInsuranceChange={healthInsurance => handleSpouseChange({ healthInsurance })}
                onHouseholdHeadChange={isHouseholdHead => handleSpouseChange({ isHouseholdHead })}
                onDisabilityChange={disability => handleSpouseChange({ disability })}
              />

              {nationalPensionCard}
            </>
          )}
        </Box>
      )}
    </Box>
  );
}
