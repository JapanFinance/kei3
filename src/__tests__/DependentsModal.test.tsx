// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DependentsModal } from '../components/TakeHomeCalculator/Dependents/DependentsModal';
import SpouseSection from '../components/TakeHomeCalculator/Dependents/SpouseSection';
import type { Dependent } from '../types/dependents';
import {
  DEFAULT_PROVIDER,
  LATTER_STAGE_ELDERLY_ID,
  NATIONAL_HEALTH_INSURANCE_ID,
} from '../types/healthInsurance';
import { makeDependent, makeSpouse } from './fixtures/dependents';

const INCOME_YEAR = 2026;

const baseModalProps = {
  open: true,
  onClose: vi.fn(),
  dependents: [] as Dependent[],
  onDependentsChange: vi.fn(),
  taxpayerNetIncome: 4_000_000,
  incomeYear: INCOME_YEAR,
  healthInsuranceProvider: DEFAULT_PROVIDER,
  taxpayerAgeRange: 'age20to39' as const,
  nhiPaymentAttribution: 'fullHousehold' as const,
  onNHIPaymentAttributionChange: vi.fn(),
  region: 'Tokyo',
  onNHIHouseholdRegionChange: vi.fn(),
};

describe('SpouseSection', () => {
  it('toggles spouse creation and removal and stays synchronized with controlled spouse prop updates', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <SpouseSection
        spouse={null}
        onChange={onChange}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    const includeSwitch = screen.getByRole('switch', { name: 'Include spouse?' });

    expect(includeSwitch).not.toBeChecked();

    await user.click(includeSwitch);

    expect(onChange).toHaveBeenCalledTimes(1);

    const createdSpouse = onChange.mock.calls[0]![0];

    expect(createdSpouse).toMatchObject({
      relationship: 'spouse',
      ageRange: '20to39',
      isSameHousehold: true,
      isClaimedAsDependent: true,
      healthInsurance: 'auto',
      isHouseholdHead: false,
      taxpayerPaysNationalPension: false,
    });

    // External prop update from null -> spouse -> null reflects directly without stale local state
    rerender(
      <SpouseSection
        spouse={makeSpouse({ id: 'ext-spouse' })}
        onChange={onChange}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.getByRole('switch', { name: 'Include spouse?' })).toBeChecked();
    expect(screen.getByText('Income Information')).toBeInTheDocument();

    rerender(
      <SpouseSection
        spouse={null}
        onChange={onChange}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.getByRole('switch', { name: 'Include spouse?' })).not.toBeChecked();
    expect(screen.queryByText('Income Information')).not.toBeInTheDocument();
  });

  it('shows the zero-impact notice when neither claimed for tax nor at the same address', () => {
    render(
      <SpouseSection
        spouse={makeSpouse({ isClaimedAsDependent: false, isSameHousehold: false })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(
      screen.getByText(/neither claimed for tax deductions nor registered at the same address/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Household & Health Insurance')).not.toBeInTheDocument();
  });

  it('shows the 75+ Latter-Stage Elderly notice instead of the insurance selector at 75plus', () => {
    render(
      <SpouseSection
        spouse={makeSpouse({ ageRange: '75plus', isSameHousehold: true })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(
      screen.getByText(/Aged 75\+: Enrolled in Medical System for the Elderly/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Health Insurance' })).not.toBeInTheDocument();
  });
});

describe('DependentsModal', () => {
  it('enforces at most one household head across spouse, added dependents, and edited dependents', async () => {
    const user = userEvent.setup();
    const onDependentsChange = vi.fn();

    const initialChild = makeDependent({
      id: 'child-1',
      relationship: 'child',
      ageRange: '23to39',
      isHouseholdHead: true,
    });
    const initialSpouse = makeSpouse({
      id: 'spouse-1',
      isHouseholdHead: false,
    });

    const { rerender } = render(
      <DependentsModal
        {...baseModalProps}
        dependents={[initialSpouse, initialChild]}
        onDependentsChange={onDependentsChange}
      />,
    );

    // 1. Designating the spouse as household head clears isHouseholdHead on child-1
    await user.click(screen.getByRole('switch', { name: /Household head/ }));

    expect(onDependentsChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'spouse-1', isHouseholdHead: true }),
      expect.objectContaining({ id: 'child-1', isHouseholdHead: false }),
    ]);

    const afterSpouseHead: Dependent[] = onDependentsChange.mock.lastCall![0];
    rerender(
      <DependentsModal
        {...baseModalProps}
        dependents={afterSpouseHead}
        onDependentsChange={onDependentsChange}
      />,
    );

    // 2. Adding a new dependent designated as household head clears isHouseholdHead on spouse-1
    await user.click(screen.getByRole('button', { name: 'Add Dependent' }));
    await user.click(screen.getByRole('switch', { name: /Household head/ }));
    await user.click(screen.getByRole('button', { name: 'Add Dependent' }));

    const afterAddHead: Dependent[] = onDependentsChange.mock.lastCall![0];

    expect(afterAddHead).toHaveLength(3);
    expect(afterAddHead.filter(d => d.isHouseholdHead)).toHaveLength(1);
    expect(afterAddHead.find(d => d.id === 'spouse-1')?.isHouseholdHead).toBe(false);

    const addedId = afterAddHead[2]!.id;

    expect(afterAddHead[2]!.isHouseholdHead).toBe(true);

    rerender(
      <DependentsModal
        {...baseModalProps}
        dependents={afterAddHead}
        onDependentsChange={onDependentsChange}
      />,
    );

    // 3. Editing child-1 to become household head clears isHouseholdHead on the added dependent
    const editButtons = screen.getAllByRole('button', { name: 'edit' });
    await user.click(editButtons[0]!);
    await user.click(screen.getByRole('switch', { name: /Household head/ }));
    await user.click(screen.getByRole('button', { name: 'Update Dependent' }));

    const afterEditHead: Dependent[] = onDependentsChange.mock.lastCall![0];

    expect(afterEditHead.find(d => d.id === 'child-1')?.isHouseholdHead).toBe(true);
    expect(afterEditHead.find(d => d.id === addedId)?.isHouseholdHead).toBe(false);
    expect(afterEditHead.find(d => d.id === 'spouse-1')?.isHouseholdHead).toBe(false);
  });

  it('shows Household NHI settings only when a member is on NHI, defaults region from main form region, and wires callbacks', async () => {
    const user = userEvent.setup();
    const onAttributionChange = vi.fn();
    const onRegionChange = vi.fn();

    // EHI taxpayer in Osaka with auto spouse -> spouse resolves to EHI, so no Household NHI card
    const { rerender } = render(
      <DependentsModal
        {...baseModalProps}
        dependents={[makeSpouse({ healthInsurance: 'auto' })]}
        region="Osaka"
        onNHIPaymentAttributionChange={onAttributionChange}
        onNHIHouseholdRegionChange={onRegionChange}
      />,
    );

    expect(screen.queryByText('Household National Health Insurance')).not.toBeInTheDocument();

    // Spouse explicitly enrolled in NHI -> card renders, region defaults to Osaka (not Tokyo!)
    rerender(
      <DependentsModal
        {...baseModalProps}
        dependents={[makeSpouse({ healthInsurance: 'nhi' })]}
        region="Osaka"
        onNHIPaymentAttributionChange={onAttributionChange}
        onNHIHouseholdRegionChange={onRegionChange}
      />,
    );

    expect(screen.getByText('Household National Health Insurance')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Member(s) under 75 not covered by Employees' Health Insurance are enrolled in NHI.",
      ),
    ).toBeInTheDocument();

    const regionSelect = screen.getByRole('combobox', {
      name: 'Household NHI Municipality / Region',
    });

    expect(regionSelect).toHaveTextContent(/Osaka/);

    await user.click(regionSelect);
    await user.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: /Nara Prefecture/ }),
    );

    expect(onRegionChange).toHaveBeenCalledWith('Nara');

    const attributionSelect = screen.getByRole('combobox', {
      name: 'Payment Attribution & Deduction',
    });
    await user.click(attributionSelect);
    await user.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'Not paid by taxpayer' }),
    );

    expect(onAttributionChange).toHaveBeenCalledWith('none');

    // When taxpayer themselves is on NHI, the secondary region dropdown is hidden and household text reflects full assessment
    rerender(
      <DependentsModal
        {...baseModalProps}
        dependents={[makeSpouse({ healthInsurance: 'auto' })]}
        healthInsuranceProvider={NATIONAL_HEALTH_INSURANCE_ID}
        region="Osaka"
      />,
    );

    expect(screen.getByText('Household National Health Insurance')).toBeInTheDocument();
    expect(
      screen.getByText(
        'NHI is assessed at the household level on the combined income of all enrolled members.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: 'Household NHI Municipality / Region' }),
    ).not.toBeInTheDocument();
  });

  it('renders status chips accurately for household and non-household dependents', () => {
    render(
      <DependentsModal
        {...baseModalProps}
        dependents={[
          makeDependent({
            id: 'd1',
            isClaimedAsDependent: false,
            isSameHousehold: false,
          }),
          makeDependent({
            id: 'd2',
            ageRange: '75plus',
            isSameHousehold: true,
            isHouseholdHead: true,
          }),
          makeDependent({
            id: 'd3',
            ageRange: '23to39',
            isSameHousehold: true,
            healthInsurance: 'nhi',
          }),
          makeDependent({
            id: 'd4',
            ageRange: '23to39',
            isSameHousehold: true,
            healthInsurance: 'non_nhi',
          }),
          makeDependent({
            id: 'd5',
            ageRange: '6to15',
            isSameHousehold: true,
            healthInsurance: 'auto',
          }),
        ]}
      />,
    );

    expect(screen.getByText('Not tax dependent')).toBeInTheDocument();
    expect(screen.getByText('No tax/NHI impact')).toBeInTheDocument();
    expect(screen.getByText('75+ Elderly Medical')).toBeInTheDocument();
    expect(screen.getByText('Household Head')).toBeInTheDocument();
    expect(screen.getByText('NHI')).toBeInTheDocument();

    // d4 (non_nhi) and d5 (auto with EHI taxpayer) both render "Not NHI"
    const notNHIChips = screen.getAllByText('Not NHI');

    expect(notNHIChips).toHaveLength(2);
    expect(screen.queryByText('Other Insurance')).not.toBeInTheDocument();
  });

  it('supports household NHI settings when taxpayer is 75+ (Latter-Stage Elderly) and dependent is on NHI', () => {
    render(
      <DependentsModal
        {...baseModalProps}
        taxpayerAgeRange="age75plus"
        healthInsuranceProvider={LATTER_STAGE_ELDERLY_ID}
        dependents={[
          makeDependent({
            id: 'd-young',
            ageRange: '23to39',
            isSameHousehold: true,
            healthInsurance: 'nhi',
          }),
        ]}
      />,
    );

    expect(screen.getByText('Household National Health Insurance')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Member(s) under 75 not covered by Employees' Health Insurance are enrolled in NHI.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Household NHI Municipality / Region' }),
    ).toBeInTheDocument();
  });

  it('disables Household NHI controls, suppresses social-insurance chips, and shows notice when manualSocialInsuranceEntry is enabled', () => {
    render(
      <DependentsModal
        {...baseModalProps}
        manualSocialInsuranceEntry
        dependents={[
          makeDependent({
            id: 'd-unclaimed',
            ageRange: '20to22',
            isClaimedAsDependent: false,
            isSameHousehold: false,
            taxpayerPaysNationalPension: true,
          }),
          makeDependent({
            id: 'd-elderly',
            ageRange: '75plus',
            isSameHousehold: true,
            isHouseholdHead: true,
          }),
          makeDependent({
            id: 'd-nhi',
            ageRange: '23to39',
            isSameHousehold: true,
            healthInsurance: 'nhi',
            taxpayerPaysNationalPension: true,
          }),
        ]}
      />,
    );

    expect(
      screen.getByText(/Household National Health Insurance and family National Pension settings/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('combobox', { name: 'Payment Attribution & Deduction' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('combobox', { name: 'Household NHI Municipality / Region' }),
    ).toHaveAttribute('aria-disabled', 'true');

    // Social-insurance-only chips are hidden while manual entry is enabled
    expect(screen.queryByText('National Pension')).not.toBeInTheDocument();
    expect(screen.queryByText('NHI')).not.toBeInTheDocument();
    expect(screen.queryByText('Not NHI')).not.toBeInTheDocument();
    expect(screen.queryByText('75+ Elderly Medical')).not.toBeInTheDocument();
    expect(screen.queryByText('Household Head')).not.toBeInTheDocument();

    // Unclaimed non-cohabiting dependent falls back to "No tax impact"
    expect(screen.getByText('No tax impact')).toBeInTheDocument();
    expect(screen.queryByText('No tax/NHI impact')).not.toBeInTheDocument();
  });

  it('disables Payment Attribution while keeping Household NHI Municipality hidden when taxpayer is on NHI and manual entry is enabled', () => {
    render(
      <DependentsModal
        {...baseModalProps}
        healthInsuranceProvider={NATIONAL_HEALTH_INSURANCE_ID}
        manualSocialInsuranceEntry
        dependents={[makeSpouse({ healthInsurance: 'auto' })]}
      />,
    );

    expect(
      screen.getByRole('combobox', { name: 'Payment Attribution & Deduction' }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.queryByRole('combobox', { name: 'Household NHI Municipality / Region' }),
    ).not.toBeInTheDocument();
  });
});
