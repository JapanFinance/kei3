// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DependentForm } from '../components/TakeHomeCalculator/Dependents/DependentForm';
import { DependentsModal } from '../components/TakeHomeCalculator/Dependents/DependentsModal';
import SpouseSection from '../components/TakeHomeCalculator/Dependents/SpouseSection';
import type { OtherDependent } from '../types/dependents';
import { DEFAULT_PROVIDER } from '../types/healthInsurance';
import { makeDependent, makeSpouse } from './fixtures/dependents';

const INCOME_YEAR = 2026;

describe('DependentForm public pension income', () => {
  const pensionerParent: OtherDependent = makeDependent({
    id: 'dep-1',
    relationship: 'parent',
    ageRange: '70to74',
    income: { grossEmploymentIncome: 0, grossPublicPensionIncome: 1_580_000, otherNetIncome: 0 },
    disability: 'none',
    isSameHousehold: true,
  });

  it('shows the pension row and applies the 公的年金等控除 in the previews', () => {
    render(
      <DependentForm
        dependent={pensionerParent}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    // Income table, Public Pension row: the gross input and the derived net in the Net column.
    // 1,580,000 − 1,100,000 (65+ minimum deduction) = 480,000
    const pensionRow = screen.getByRole('row', { name: /Public Pension/ });

    expect(within(pensionRow).getByRole('textbox')).toHaveValue('¥1,580,000');

    const pensionCells = within(pensionRow).getAllByRole('cell');

    expect(pensionCells[2]!).toHaveTextContent(/^¥480,000$/);

    // The pension net flows through to the Total (合計所得金額) row's Net column (label spans 2 columns)
    const totalRow = screen.getByRole('row', { name: /Total \(合計所得金額\)/ });
    const totalCells = within(totalRow).getAllByRole('cell');

    expect(totalCells[1]!).toHaveTextContent(/^¥480,000$/);

    // Eligible-deductions preview: the 同居老親等 amounts in the income-tax and
    // residence-tax columns of the 扶養控除 row
    const deductionRow = screen.getByRole('row', { name: /Dependent Deduction \(扶養控除\)/ });
    const deductionCells = within(deductionRow).getAllByRole('cell');

    expect(deductionCells[1]!).toHaveTextContent(/^¥580,000$/);
    expect(deductionCells[2]!).toHaveTextContent(/^¥450,000$/);
  });

  it('offers the age categories split at 20, 60, and 65', async () => {
    const user = userEvent.setup();
    render(
      <DependentForm
        dependent={null}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: /Age/ }));
    const listbox = screen.getByRole('listbox');

    expect(within(listbox).getByRole('option', { name: '19' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '20 - 22' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '23 - 39' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '40 - 59' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '60 - 64' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '65 - 69' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '70 - 74' })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: '75 or Older' })).toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: '19 - 22' })).not.toBeInTheDocument();
    expect(within(listbox).queryByRole('option', { name: '40 - 64' })).not.toBeInTheDocument();
  });
});

describe('DependentForm National Pension payment controls', () => {
  it('shows National Pension controls only for ages 20–59', async () => {
    const user = userEvent.setup();
    render(
      <DependentForm
        dependent={null}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    // Default age is 16 - 18 -> National Pension hidden
    expect(screen.queryByText(/Paid by taxpayer/)).not.toBeInTheDocument();

    // Select age 19 -> still hidden
    await user.click(screen.getByRole('combobox', { name: /Age/ }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '19' }));

    expect(screen.queryByText(/Paid by taxpayer/)).not.toBeInTheDocument();

    // Select age 20 - 22 -> shown
    await user.click(screen.getByRole('combobox', { name: /Age/ }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '20 - 22' }));

    expect(screen.getByText(/Paid by taxpayer/)).toBeInTheDocument();

    // Select age 60 - 64 -> hidden again
    await user.click(screen.getByRole('combobox', { name: /Age/ }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '60 - 64' }));

    expect(screen.queryByText(/Paid by taxpayer/)).not.toBeInTheDocument();
  });

  it('remains accessible and saves full-year or custom National Pension even when not tax-claimed or cohabiting', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    render(
      <DependentForm
        dependent={makeDependent({
          id: 'student-1',
          relationship: 'child',
          ageRange: '20to22',
          isClaimedAsDependent: false,
          isSameHousehold: false,
        })}
        onSave={onSave}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    // Even with both Claim as tax dependent and Same registered address unchecked,
    // the National Pension toggle is visible and interactive
    const paidSwitch = screen.getByRole('switch', { name: /Paid by taxpayer/ });

    expect(paidSwitch).not.toBeChecked();
    expect(screen.getByText(/no effect on taxes or social insurance/)).toBeInTheDocument();

    await user.click(paidSwitch);

    expect(paidSwitch).toBeChecked();
    expect(screen.queryByText(/no effect on taxes or social insurance/)).not.toBeInTheDocument();

    // Full-year 2026 statutory amount (3 * 17,510 + 9 * 17,920 = 213,810) is displayed disabled
    const amountField = screen.getByLabelText(/Annual Contribution/);

    expect(amountField).toBeDisabled();
    expect(amountField).toHaveValue('¥213,810');

    // Submit in full-year mode -> nationalPensionCustomAmount is undefined
    await user.click(screen.getByRole('button', { name: /Update Dependent/ }));

    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'student-1',
        ageRange: '20to22',
        isClaimedAsDependent: false,
        isSameHousehold: false,
        taxpayerPaysNationalPension: true,
      }),
    );
    expect(onSave.mock.lastCall?.[0]).not.toHaveProperty('nationalPensionCustomAmount');

    // Toggle Custom mode on and enter partial-year amount (6 months * 17,920 = 107,520)
    await user.click(screen.getByRole('switch', { name: 'Custom' }));
    const customInput = screen.getByLabelText('Annual Contribution');

    expect(customInput).not.toBeDisabled();

    await user.clear(customInput);
    await user.type(customInput, '107520');

    await user.click(screen.getByRole('button', { name: /Update Dependent/ }));

    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'student-1',
        taxpayerPaysNationalPension: true,
        nationalPensionCustomAmount: 107520,
      }),
    );
  });
});

describe('SpouseSection & DependentsModal National Pension integration', () => {
  it('shows National Pension controls on SpouseSection for ages 20–59 and hides outside', () => {
    const { rerender } = render(
      <SpouseSection
        spouse={makeSpouse({
          ageRange: '20to39',
          isClaimedAsDependent: false,
          isSameHousehold: false,
        })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeInTheDocument();

    rerender(
      <SpouseSection
        spouse={makeSpouse({
          ageRange: 'under20',
          isClaimedAsDependent: false,
          isSameHousehold: false,
        })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.queryByRole('switch', { name: /Paid by taxpayer/ })).not.toBeInTheDocument();

    rerender(
      <SpouseSection
        spouse={makeSpouse({
          ageRange: '60to64',
          isClaimedAsDependent: false,
          isSameHousehold: false,
        })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.queryByRole('switch', { name: /Paid by taxpayer/ })).not.toBeInTheDocument();
  });

  it('displays National Pension chip and suppresses No tax/NHI impact chip in DependentsModal', () => {
    render(
      <DependentsModal
        open
        onClose={vi.fn()}
        dependents={[
          makeDependent({
            id: 'student-np',
            relationship: 'child',
            ageRange: '20to22',
            isClaimedAsDependent: false,
            isSameHousehold: false,
            taxpayerPaysNationalPension: true,
          }),
        ]}
        onDependentsChange={vi.fn()}
        taxpayerNetIncome={5_000_000}
        incomeYear={INCOME_YEAR}
        healthInsuranceProvider={DEFAULT_PROVIDER}
        taxpayerAgeRange="age20to39"
        onNHIPaymentAttributionChange={vi.fn()}
        region="Tokyo"
        onNHIHouseholdRegionChange={vi.fn()}
      />,
    );

    expect(screen.getByText('National Pension')).toBeInTheDocument();
    expect(screen.queryByText('No tax/NHI impact')).not.toBeInTheDocument();
  });

  it('treats a ¥0 custom National Pension entry as no tax/NHI impact in forms and chips', () => {
    const zeroPensionChild = makeDependent({
      id: 'student-zero',
      relationship: 'child',
      ageRange: '20to22',
      isClaimedAsDependent: false,
      isSameHousehold: false,
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 0,
    });

    render(
      <>
        <DependentForm
          dependent={zeroPensionChild}
          onSave={vi.fn()}
          onCancel={vi.fn()}
          incomeYear={INCOME_YEAR}
          isTaxpayerNHI={false}
        />
        <DependentsModal
          open
          onClose={vi.fn()}
          dependents={[zeroPensionChild]}
          onDependentsChange={vi.fn()}
          taxpayerNetIncome={5_000_000}
          incomeYear={INCOME_YEAR}
          healthInsuranceProvider={DEFAULT_PROVIDER}
          taxpayerAgeRange="age20to39"
          onNHIPaymentAttributionChange={vi.fn()}
          region="Tokyo"
          onNHIHouseholdRegionChange={vi.fn()}
        />
      </>,
    );

    expect(screen.getByText(/no effect on taxes or social insurance/)).toBeInTheDocument();
    expect(screen.queryByText('National Pension')).not.toBeInTheDocument();
    expect(screen.getByText('No tax/NHI impact')).toBeInTheDocument();
  });

  it('seeds Custom mode with the current income year statutory amount after incomeYear changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const spouse = makeSpouse({
      ageRange: '20to39',
      isClaimedAsDependent: true,
      taxpayerPaysNationalPension: true,
    });

    const { rerender } = render(
      <SpouseSection spouse={spouse} onChange={onChange} incomeYear={2025} isTaxpayerNHI={false} />,
    );

    rerender(
      <SpouseSection spouse={spouse} onChange={onChange} incomeYear={2026} isTaxpayerNHI={false} />,
    );

    await user.click(screen.getByRole('switch', { name: 'Custom' }));

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        taxpayerPaysNationalPension: true,
        nationalPensionCustomAmount: 213_810,
      }),
    );
  });

  it('omits National Pension wording from the no-impact notice outside ages 20–59', () => {
    const minorChild = makeDependent({
      id: 'minor-child',
      relationship: 'child',
      ageRange: '16to18',
      isClaimedAsDependent: false,
      isSameHousehold: false,
    });
    const seniorSpouse = makeSpouse({
      ageRange: '60to64',
      isClaimedAsDependent: false,
      isSameHousehold: false,
    });

    render(
      <>
        <DependentForm
          dependent={minorChild}
          onSave={vi.fn()}
          onCancel={vi.fn()}
          incomeYear={INCOME_YEAR}
          isTaxpayerNHI={false}
        />
        <SpouseSection
          spouse={seniorSpouse}
          onChange={vi.fn()}
          incomeYear={INCOME_YEAR}
          isTaxpayerNHI={false}
        />
      </>,
    );

    expect(
      screen.queryByText(/unless the taxpayer pays their National Pension/),
    ).not.toBeInTheDocument();
  });

  it('preserves typed custom amount across Custom and Paid by taxpayer toggles', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();

    render(
      <DependentForm
        dependent={makeDependent({
          id: 'student-preserve',
          relationship: 'child',
          ageRange: '20to22',
          taxpayerPaysNationalPension: true,
        })}
        onSave={onSave}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    const customSwitch = screen.getByRole('switch', { name: 'Custom' });
    await user.click(customSwitch);
    const input = screen.getByLabelText('Annual Contribution');
    await user.clear(input);
    await user.type(input, '120000');

    // Toggle Custom off -> displays statutory full-year amount disabled
    await user.click(customSwitch);

    expect(screen.getByLabelText(/Annual Contribution/)).toBeDisabled();
    expect(screen.getByLabelText(/Annual Contribution/)).toHaveValue('¥213,810');

    // Toggle Custom back on -> restores ¥120,000
    await user.click(customSwitch);

    expect(screen.getByLabelText('Annual Contribution')).toHaveValue('¥120,000');

    // Toggle Paid by taxpayer off and back on -> retains ¥120,000 custom mode
    const paidSwitch = screen.getByRole('switch', { name: /Paid by taxpayer/ });
    await user.click(paidSwitch);

    expect(screen.queryByLabelText(/Annual Contribution/)).not.toBeInTheDocument();

    await user.click(paidSwitch);

    expect(screen.getByRole('switch', { name: 'Custom' })).toBeChecked();
    expect(screen.getByLabelText('Annual Contribution')).toHaveValue('¥120,000');

    await user.click(screen.getByRole('button', { name: /Update Dependent/ }));

    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        taxpayerPaysNationalPension: true,
        nationalPensionCustomAmount: 120_000,
      }),
    );
  });

  it('keeps DependentForm Eligible Deductions focused on personal tax deductions', () => {
    const unclaimedStudent = makeDependent({
      id: 'student-deduction',
      relationship: 'child',
      ageRange: '20to22',
      isClaimedAsDependent: false,
      isSameHousehold: false,
      taxpayerPaysNationalPension: true,
    });

    render(
      <DependentForm
        dependent={unclaimedStudent}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
      />,
    );

    expect(screen.queryByText('Eligible Deductions:')).not.toBeInTheDocument();
  });

  it('shows only personal tax deductions in Dependent Deductions Summary and omits it when none apply', () => {
    const unclaimedStudent = makeDependent({
      id: 'student-deduction',
      relationship: 'child',
      ageRange: '20to22',
      isClaimedAsDependent: false,
      isSameHousehold: false,
      taxpayerPaysNationalPension: true,
    });
    const claimedSpouse = makeSpouse({
      id: 'spouse-deduction',
      ageRange: '20to39',
      isClaimedAsDependent: true,
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 100_000,
    });

    const { rerender } = render(
      <DependentsModal
        open
        onClose={vi.fn()}
        dependents={[claimedSpouse, unclaimedStudent]}
        onDependentsChange={vi.fn()}
        taxpayerNetIncome={5_000_000}
        incomeYear={INCOME_YEAR}
        healthInsuranceProvider={DEFAULT_PROVIDER}
        taxpayerAgeRange="age40to59"
        onNHIPaymentAttributionChange={vi.fn()}
        region="Tokyo"
        onNHIHouseholdRegionChange={vi.fn()}
      />,
    );

    const summarySection = screen.getByRole('heading', {
      name: 'Dependent Deductions Summary',
    }).parentElement!;

    expect(within(summarySection).queryByText(/National Pension/)).not.toBeInTheDocument();

    // Summary reflects only Spouse personal deductions (380,000 / 330,000)
    const totalRow = within(summarySection).getByRole('row', { name: /^Total/ });
    const totalCells = within(totalRow).getAllByRole('cell');

    expect(totalCells[1]!).toHaveTextContent('¥380,000');
    expect(totalCells[2]!).toHaveTextContent('¥330,000');

    // When household members only have paid National Pension and no personal tax deductions,
    // Dependent Deductions Summary is omitted instead of showing an empty ¥0 total row.
    rerender(
      <DependentsModal
        open
        onClose={vi.fn()}
        dependents={[unclaimedStudent]}
        onDependentsChange={vi.fn()}
        taxpayerNetIncome={5_000_000}
        incomeYear={INCOME_YEAR}
        healthInsuranceProvider={DEFAULT_PROVIDER}
        taxpayerAgeRange="age40to59"
        onNHIPaymentAttributionChange={vi.fn()}
        region="Tokyo"
        onNHIHouseholdRegionChange={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole('heading', { name: 'Dependent Deductions Summary' }),
    ).not.toBeInTheDocument();
  });
});

describe('Manual social insurance entry disablement', () => {
  it('disables National Pension and household NHI controls on DependentForm while keeping tax inputs enabled', () => {
    const dependent = makeDependent({
      id: 'dep-manual',
      relationship: 'child',
      ageRange: '20to22',
      isClaimedAsDependent: true,
      isSameHousehold: true,
      healthInsurance: 'nhi',
      isHouseholdHead: false,
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 100_000,
    });

    render(
      <DependentForm
        dependent={dependent}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Custom' })).toBeDisabled();
    expect(screen.getByLabelText('Annual Contribution')).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Health Insurance' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('switch', { name: /Household head/ })).toBeDisabled();

    expect(
      screen.getAllByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).toHaveLength(2);

    // Tax-relevant inputs remain enabled
    expect(screen.getByRole('switch', { name: /Claim as tax dependent/ })).not.toBeDisabled();
    expect(screen.getByRole('switch', { name: /Same registered address/ })).not.toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Disability Status' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('disables National Pension controls on SpouseSection even when Paid by taxpayer is off, and updates zero-impact notice', () => {
    const spouseWithStaleNP = makeSpouse({
      ageRange: '20to39',
      isClaimedAsDependent: false,
      isSameHousehold: false,
      taxpayerPaysNationalPension: true,
    });

    const { rerender } = render(
      <SpouseSection
        spouse={spouseWithStaleNP}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeDisabled();
    expect(
      screen.getByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The spouse is neither claimed for tax deductions nor registered at the same address. As a result, they will have no effect on taxes or social insurance.',
      ),
    ).toBeInTheDocument();

    // Also verify when Paid by taxpayer is false and isSameHousehold is true
    rerender(
      <SpouseSection
        spouse={makeSpouse({
          ageRange: '20to39',
          isClaimedAsDependent: true,
          isSameHousehold: true,
          taxpayerPaysNationalPension: false,
        })}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeDisabled();
    expect(
      screen.getAllByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).toHaveLength(2);
    expect(screen.getByRole('combobox', { name: 'Health Insurance' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('switch', { name: /Household head/ })).toBeDisabled();
    expect(screen.getByRole('switch', { name: /Claim tax deduction/ })).not.toBeDisabled();
    expect(screen.getByRole('switch', { name: /Same registered address/ })).not.toBeDisabled();
  });

  it('shows zero-impact notice without National Pension wording on DependentForm when manual entry is enabled', () => {
    render(
      <DependentForm
        dependent={makeDependent({
          id: 'dep-zero-manual',
          relationship: 'child',
          ageRange: '20to22',
          isClaimedAsDependent: false,
          isSameHousehold: false,
          taxpayerPaysNationalPension: true,
        })}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(
      screen.getByText(
        'This person is neither claimed as a dependent nor registered at the same address. As a result, they will have no effect on taxes or social insurance.',
      ),
    ).toBeInTheDocument();
  });

  it('re-enables controls with preserved values when manualSocialInsuranceEntry toggles back to false', () => {
    const spouse = makeSpouse({
      ageRange: '20to39',
      isClaimedAsDependent: true,
      isSameHousehold: true,
      healthInsurance: 'nhi',
      isHouseholdHead: true,
      taxpayerPaysNationalPension: true,
      nationalPensionCustomAmount: 150_000,
    });

    const { rerender } = render(
      <SpouseSection
        spouse={spouse}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Custom' })).toBeDisabled();
    expect(screen.getByLabelText('Annual Contribution')).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Health Insurance' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('switch', { name: /Household head/ })).toBeDisabled();

    rerender(
      <SpouseSection
        spouse={spouse}
        onChange={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry={false}
      />,
    );

    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: /Paid by taxpayer/ })).not.toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Custom' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Custom' })).not.toBeDisabled();
    expect(screen.getByLabelText('Annual Contribution')).not.toBeDisabled();
    expect(screen.getByLabelText('Annual Contribution')).toHaveValue('¥150,000');
    expect(screen.getByRole('combobox', { name: 'Health Insurance' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('switch', { name: /Household head/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: /Household head/ })).not.toBeDisabled();
    expect(
      screen.queryByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).not.toBeInTheDocument();
  });

  it('renders 75+ Latter-Stage Elderly notice alongside disabled Household head switch when manual entry is enabled', () => {
    render(
      <DependentForm
        dependent={makeDependent({
          id: 'dep-75plus-manual',
          relationship: 'parent',
          ageRange: '75plus',
          isSameHousehold: true,
          isHouseholdHead: true,
        })}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        incomeYear={INCOME_YEAR}
        isTaxpayerNHI={false}
        manualSocialInsuranceEntry
      />,
    );

    expect(
      screen.getByText(/Aged 75\+: Enrolled in Medical System for the Elderly/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Health Insurance' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Household head/ })).toBeDisabled();
    expect(
      screen.getByText('Disabled while Enter Social Insurance Manually is enabled.'),
    ).toBeInTheDocument();
  });
});
