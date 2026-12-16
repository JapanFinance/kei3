// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useReducer } from 'react';

import { TakeHomeInputForm } from '../components/TakeHomeCalculator/InputForm/InputForm';
import { PROVIDER_DEFINITIONS } from '../data/employeesHealthInsurance/providerRateData';
import { calculateNetEmploymentIncome } from '../data/netEmploymentIncome';
import { takeHomeFormReducer } from '../state/takeHomeFormReducer';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import {
  getProviderDisplayName,
  NATIONAL_HEALTH_INSURANCE_ID,
  CUSTOM_PROVIDER_ID,
  DEFAULT_PROVIDER_REGION,
  DEFAULT_PROVIDER,
} from '../types/healthInsurance';
import type { TakeHomeFormState } from '../types/tax';
import { calculateTaxes } from '../utils/taxCalculations';

const mockDependentsModal = vi.hoisted(() => vi.fn());

vi.mock('../components/TakeHomeCalculator/Dependents/DependentsModal', () => ({
  DependentsModal: (props: { taxpayerNetIncome: number; manualSocialInsuranceEntry?: boolean }) => {
    mockDependentsModal(props);
    return (
      <div data-testid="dependents-modal" data-net-income={props.taxpayerNetIncome}>
        Mocked Modal
      </div>
    );
  },
}));

/**
 * A salary-mode form state at `annualIncome`, carrying the single stream the reducer keeps in
 * sync with it. Overriding `annualIncome` alone would leave the two disagreeing, which no
 * reducer path produces and which the provider selector — now stream-derived — would not see.
 */
const atSalaryIncome = (base: TakeHomeFormState, annualIncome: number): TakeHomeFormState => ({
  ...base,
  incomeMode: 'salary',
  annualIncome,
  incomeStreams: [
    { id: 'simple-salary', type: 'salary', amount: annualIncome, frequency: 'annual' },
  ],
});

/** An advanced-mode form state whose only stream is miscellaneous income of `annualIncome`. */
const atMiscellaneousIncome = (
  base: TakeHomeFormState,
  annualIncome: number,
): TakeHomeFormState => ({
  ...base,
  incomeMode: 'advanced',
  annualIncome,
  incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: annualIncome }],
});

describe('TakeHomeInputForm Tests', () => {
  const mockDispatch = vi.fn();

  const baseInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5000000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [{ id: 'simple-salary', type: 'salary', amount: 5000000, frequency: 'annual' }],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: 'KyokaiKenpo',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  beforeEach(() => {
    mockDispatch.mockClear();
  });

  describe('when salary mode income input is used', () => {
    it('should include National Health Insurance as an option alongside employee providers for employment income', async () => {
      const user = userEvent.setup();
      const employmentInputs = { ...baseInputs };

      render(<TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />);

      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
      await user.click(providerSelect);

      // After clicking, there's exactly one listbox - the one for our select
      const listbox = screen.getByRole('listbox');

      // Now scope our option searches to this listbox (which we know is ours)
      expect(
        within(listbox).getByRole('option', { name: 'National Health Insurance' }),
      ).toBeInTheDocument();
      expect(within(listbox).getByRole('option', { name: 'Kyokai Kenpo' })).toBeInTheDocument();
      expect(within(listbox).getByRole('option', { name: 'Kanto ITS Kenpo' })).toBeInTheDocument();

      // Should have employee providers + NHI + Custom
      const optionsInSelect = within(listbox).getAllByRole('option');

      expect(optionsInSelect).toHaveLength(Object.keys(PROVIDER_DEFINITIONS).length + 2);
    });

    it('should allow selecting different employee health insurance providers', async () => {
      const user = userEvent.setup();
      const employmentInputs = { ...baseInputs };

      render(<TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />);

      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
      await user.click(providerSelect);

      // After clicking, there's exactly one listbox - the one for our select
      const listbox = screen.getByRole('listbox');
      const kantoOption = within(listbox).getByRole('option', { name: 'Kanto ITS Kenpo' });
      await user.click(kantoOption);

      // Verify the reducer action was dispatched with the correct value
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'providerChanged',
        provider: 'KantoItsKenpo',
      });
    });
  });

  describe('when in advanced mode with only non-employment income', () => {
    it('should show dependent coverage and NHI when income is below threshold', async () => {
      const user = userEvent.setup();
      const nonEmploymentInputs = {
        ...atMiscellaneousIncome(baseInputs, 1_000_000),
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      };

      render(<TakeHomeInputForm inputs={nonEmploymentInputs} dispatch={mockDispatch} />);

      // Dropdown should NOT be disabled since there are multiple options
      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

      expect(providerSelect).not.toHaveAttribute('aria-disabled', 'true');

      // Click to open dropdown
      await user.click(providerSelect);
      const listbox = screen.getByRole('listbox');

      // Should have both dependent coverage and NHI
      expect(
        within(listbox).getByRole('option', { name: 'None (dependent of insured employee)' }),
      ).toBeInTheDocument();
      expect(
        within(listbox).getByRole('option', { name: 'National Health Insurance' }),
      ).toBeInTheDocument();
    });

    it('should only show NHI when non-employment income is above threshold', () => {
      const nonEmploymentInputs = {
        ...atMiscellaneousIncome(baseInputs, 1_500_000),
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      };

      render(<TakeHomeInputForm inputs={nonEmploymentInputs} dispatch={mockDispatch} />);

      // Dropdown should be disabled since there's only one option
      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

      expect(providerSelect).toHaveAttribute('aria-disabled', 'true');

      // Should show helper text about only option available
      expect(
        screen.getByText(/Only National Health Insurance available for this configuration/i),
      ).toBeInTheDocument();
    });

    it('should not show employee health insurance providers for non-employment income', async () => {
      const user = userEvent.setup();
      const nonEmploymentInputs = {
        ...atMiscellaneousIncome(baseInputs, 1_000_000),
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      };

      render(<TakeHomeInputForm inputs={nonEmploymentInputs} dispatch={mockDispatch} />);

      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
      await user.click(providerSelect);

      const listbox = screen.getByRole('listbox');
      const options = within(listbox).getAllByRole('option');

      // Should only have dependent coverage and NHI, no employee providers
      expect(options).toHaveLength(2);
      expect(
        within(listbox).getByRole('option', { name: 'None (dependent of insured employee)' }),
      ).toBeInTheDocument();
      expect(
        within(listbox).getByRole('option', { name: 'National Health Insurance' }),
      ).toBeInTheDocument();
      expect(
        within(listbox).queryByRole('option', { name: 'Kyokai Kenpo' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('when switching between employment and non-employment income', () => {
    it('should change available providers when toggling income mode', async () => {
      const user = userEvent.setup();
      const employmentInputs = { ...baseInputs, incomeMode: 'salary' as const };

      const { rerender } = render(
        <TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />,
      );

      // Initially should have multiple providers (enabled dropdown)
      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

      expect(providerSelect).not.toBeDisabled();

      // Find and click the Advanced toggle
      const advancedToggle = screen.getByRole('button', { name: /advanced/i });
      await user.click(advancedToggle);

      // Verify that the mode change was dispatched
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'incomeModeChanged',
        mode: 'advanced',
      });

      // Update props to simulate the mode change and a switch to miscellaneous income
      rerender(
        <TakeHomeInputForm
          inputs={atMiscellaneousIncome(baseInputs, 5000000)}
          dispatch={mockDispatch}
        />,
      );

      // For miscellaneous income at 5M (baseInputs), only NHI is available
      const updatedSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

      // Verify it's now disabled (single option)
      expect(updatedSelect).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByText(/Only National Health Insurance available/i)).toBeInTheDocument();
    });
  });

  describe('integration with real provider data', () => {
    it('should dynamically include all providers from PROVIDER_DEFINITIONS', async () => {
      const user = userEvent.setup();
      const employmentInputs = { ...baseInputs };

      render(<TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />);

      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
      await user.click(providerSelect);

      // After clicking, there's exactly one listbox - the one for our select
      const listbox = screen.getByRole('listbox');
      const optionsInSelect = within(listbox).getAllByRole('option');

      expect(optionsInSelect).toHaveLength(Object.keys(PROVIDER_DEFINITIONS).length + 2);

      // Each provider from PROVIDER_DEFINITIONS should be present within the listbox
      Object.entries(PROVIDER_DEFINITIONS).forEach(([, { providerName }]) => {
        expect(within(listbox).getByRole('option', { name: providerName })).toBeInTheDocument();
      });
    });

    it('should maintain consistency with provider display names', () => {
      const nonEmploymentInputs = {
        ...atMiscellaneousIncome(baseInputs, 5000000),
        healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      };

      render(<TakeHomeInputForm inputs={nonEmploymentInputs} dispatch={mockDispatch} />);

      const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

      expect(providerSelect).toHaveTextContent(
        getProviderDisplayName(NATIONAL_HEALTH_INSURANCE_ID),
      );
    });
  });

  describe('accessibility and user experience', () => {
    it('should have proper ARIA labels and roles', () => {
      const employmentInputs = { ...baseInputs, isEmploymentIncome: true };

      render(<TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />);

      // Health insurance provider field should be properly labeled
      expect(
        screen.getByRole('combobox', { name: /health insurance provider/i }),
      ).toBeInTheDocument();

      // Income mode selection should be present
      expect(screen.getByRole('group', { name: /income mode/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Salary only' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Advanced' })).toBeInTheDocument();
    });

    it('should show helpful tooltips and explanatory text', () => {
      const employmentInputs = { ...baseInputs, isEmploymentIncome: true };

      render(<TakeHomeInputForm inputs={employmentInputs} dispatch={mockDispatch} />);

      // Should have health insurance provider section (test accessibility)
      expect(
        screen.getByRole('combobox', { name: /health insurance provider/i }),
      ).toBeInTheDocument();

      // Should have tooltip for the Age input
      const ageRangeLabel = screen.getByText('Age');

      expect(ageRangeLabel).toBeInTheDocument();
    });
  });
});

describe('Dependent Coverage UI Behavior', () => {
  const mockDispatch = vi.fn();
  const baseInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5000000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [{ id: 'simple-salary', type: 'salary', amount: 5000000, frequency: 'annual' }],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: 'KyokaiKenpo',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  beforeEach(() => {
    mockDispatch.mockClear();
  });

  it('should include dependent coverage option when income is below threshold for employment income', async () => {
    const user = userEvent.setup();
    const inputs = atSalaryIncome(baseInputs, 1_200_000);

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
    await user.click(providerSelect);

    const listbox = screen.getByRole('listbox');

    // Should include dependent coverage option
    expect(
      within(listbox).getByRole('option', { name: 'None (dependent of insured employee)' }),
    ).toBeInTheDocument();
  });

  it('should NOT include dependent coverage option when income is at or above threshold', async () => {
    const user = userEvent.setup();
    const inputs = atSalaryIncome(baseInputs, 1_300_000);

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
    await user.click(providerSelect);

    const listbox = screen.getByRole('listbox');
    const options = within(listbox).getAllByRole('option');
    const optionTexts = options.map(opt => opt.textContent);

    expect(optionTexts).not.toContain('None (dependent of insured employee)');
  });

  it('should include dependent coverage option for non-employment income when below threshold', async () => {
    const user = userEvent.setup();
    const inputs = atMiscellaneousIncome(baseInputs, 1_000_000);

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
    await user.click(providerSelect);

    const listbox = screen.getByRole('listbox');

    // Should include both dependent coverage and NHI for non-employment income below threshold
    expect(
      within(listbox).getByRole('option', { name: 'None (dependent of insured employee)' }),
    ).toBeInTheDocument();
    expect(
      within(listbox).getByRole('option', { name: 'National Health Insurance' }),
    ).toBeInTheDocument();
  });

  it('should NOT include dependent coverage option for non-employment income above threshold', () => {
    const inputs = atMiscellaneousIncome(baseInputs, 1_500_000);

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

    // Should be disabled since only one option (NHI)
    expect(providerSelect).toHaveAttribute('aria-disabled', 'true');

    // Should show helper text explaining only NHI is available for this configuration
    expect(
      screen.getByText(/Only National Health Insurance available for this configuration/i),
    ).toBeInTheDocument();
  });

  it('should NOT include dependent coverage when a commuting allowance carries the 年間収入 over', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...baseInputs,
      incomeMode: 'advanced',
      annualIncome: 1_200_000,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' },
        { id: 'c1', type: 'commutingAllowance', amount: 10_000, frequency: 'monthly' },
      ],
    };

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
    await user.click(providerSelect);

    const listbox = screen.getByRole('listbox');
    const optionTexts = within(listbox)
      .getAllByRole('option')
      .map(option => option.textContent);

    expect(optionTexts).not.toContain('None (dependent of insured employee)');
  });

  it('should NOT include dependent coverage when dividends left off the return carry the 年間収入 over', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...baseInputs,
      incomeMode: 'advanced',
      annualIncome: 1_200_000,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' },
        // 100,000 short of the threshold; the dividends are 収入 whether or not they are reported.
        {
          id: 'd1',
          type: 'dividends',
          shareType: 'listed',
          paymentChannel: 'domestic',
          isReported: false,
          issuerDomicile: 'domestic',
          foreignTax: 0,
          amount: 100_000,
        },
      ],
    };

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('combobox', { name: /health insurance provider/i }));
    const optionTexts = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map(option => option.textContent);

    expect(optionTexts).not.toContain('None (dependent of insured employee)');
  });

  it('should still include dependent coverage when temporary income pushes total annual income over the threshold', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...baseInputs,
      incomeMode: 'advanced',
      annualIncome: 4_000_000,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 1_000_000, frequency: 'annual' },
        { id: 't1', type: 'temporary', grossReceipts: 3_000_000, directExpenses: 0 },
      ],
    };

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('combobox', { name: /health insurance provider/i }));

    expect(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'None (dependent of insured employee)',
      }),
    ).toBeInTheDocument();
  });

  it("should NOT include dependent coverage when a year's capital gains carry the 年間収入 over, but should for a losing year", async () => {
    const user = userEvent.setup();
    const withGains = (amount: number): TakeHomeFormState => ({
      ...baseInputs,
      incomeMode: 'advanced',
      annualIncome: 1_200_000,
      incomeStreams: [
        { id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' },
        {
          id: 'g1',
          type: 'withholdingAccount',
          capitalGains: amount,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
      ],
    });

    const { unmount } = render(
      <TakeHomeInputForm inputs={withGains(100_000)} dispatch={mockDispatch} />,
    );
    await user.click(screen.getByRole('combobox', { name: /health insurance provider/i }));

    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map(option => option.textContent),
    ).not.toContain('None (dependent of insured employee)');

    await user.keyboard('{Escape}');
    unmount();

    render(<TakeHomeInputForm inputs={withGains(-500_000)} dispatch={mockDispatch} />);
    await user.click(screen.getByRole('combobox', { name: /health insurance provider/i }));

    expect(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'None (dependent of insured employee)',
      }),
    ).toBeInTheDocument();
  });

  it('should include dependent coverage for the same salary without a commuting allowance', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...baseInputs,
      incomeMode: 'advanced',
      annualIncome: 1_200_000,
      incomeStreams: [{ id: 's1', type: 'salary', amount: 1_200_000, frequency: 'annual' }],
    };

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });
    await user.click(providerSelect);

    expect(
      within(screen.getByRole('listbox')).getByRole('option', {
        name: 'None (dependent of insured employee)',
      }),
    ).toBeInTheDocument();
  });

  it('should show helper text about dependent coverage when income is below threshold', () => {
    const inputs = atSalaryIncome(baseInputs, 1_200_000);

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    // Should show helper text mentioning the threshold
    expect(
      screen.getByText(
        /If covered as a dependent under employee health insurance, select "None"./i,
      ),
    ).toBeInTheDocument();
  });

  describe('Custom Provider UI', () => {
    it('should show custom rate fields when Custom Provider is selected', () => {
      const customInputs = { ...baseInputs, healthInsuranceProvider: CUSTOM_PROVIDER_ID };

      render(<TakeHomeInputForm inputs={customInputs} dispatch={mockDispatch} />);

      // Check if custom rate fields are visible
      // There are two "Rate (%)" fields
      const rateInputs = screen.getAllByLabelText('Rate (%)');

      expect(rateInputs).toHaveLength(2);

      // Verify context labels exist
      expect(screen.getByText('Health Insurance', { selector: 'p' })).toBeInTheDocument(); // Typography renders as p by default or I can check text content
      expect(screen.getByText('Long-term Care', { selector: 'p' })).toBeInTheDocument();
    });

    it('should dispatch setField when custom rates are updated', async () => {
      const user = userEvent.setup();
      const customInputs = { ...baseInputs, healthInsuranceProvider: CUSTOM_PROVIDER_ID };

      render(<TakeHomeInputForm inputs={customInputs} dispatch={mockDispatch} />);

      const rateInputs = screen.getAllByLabelText('Rate (%)');
      const healthRateInput = rateInputs[0]; // First one is Health Insurance

      if (!healthRateInput) {
        throw new Error('Health rate input not found');
      }

      await user.clear(healthRateInput);
      await user.type(healthRateInput, '5');

      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'setField',
          field: 'customEHIRates',
          value: expect.objectContaining({
            healthInsuranceRate: 5,
          }),
        }),
      );
    });

    it('should hide custom rate fields when another provider is selected', () => {
      const standardInputs = { ...baseInputs, healthInsuranceProvider: DEFAULT_PROVIDER };

      render(<TakeHomeInputForm inputs={standardInputs} dispatch={mockDispatch} />);

      expect(screen.queryByLabelText('Rate (%)')).not.toBeInTheDocument();
    });
  });

  describe('Manual Social Insurance Entry', () => {
    it('should show manual entry input when toggle is on', () => {
      const manualInputs = { ...baseInputs, manualSocialInsuranceEntry: true };

      render(<TakeHomeInputForm inputs={manualInputs} dispatch={mockDispatch} />);

      // Check if the input field is visible
      expect(screen.getByLabelText('Total Social Insurance Amount')).toBeInTheDocument();

      // Check if the provider dropdown is NOT visible
      expect(
        screen.queryByRole('combobox', { name: /health insurance provider/i }),
      ).not.toBeInTheDocument();
    });

    it('should hide manual entry input when toggle is off', () => {
      const manualInputs = { ...baseInputs, manualSocialInsuranceEntry: false };

      render(<TakeHomeInputForm inputs={manualInputs} dispatch={mockDispatch} />);

      expect(screen.queryByLabelText('Total Social Insurance Amount')).not.toBeInTheDocument();
      expect(
        screen.getByRole('combobox', { name: /health insurance provider/i }),
      ).toBeInTheDocument();
    });

    it('should dispatch setField when manual amount changes', async () => {
      const user = userEvent.setup();
      const manualInputs = {
        ...baseInputs,
        manualSocialInsuranceEntry: true,
        manualSocialInsuranceAmount: 0,
      };

      render(<TakeHomeInputForm inputs={manualInputs} dispatch={mockDispatch} />);

      const amountInput = screen.getByLabelText('Total Social Insurance Amount');
      await user.type(amountInput, '5');

      expect(mockDispatch).toHaveBeenCalled();
    });
  });
});

describe('Age Selection', () => {
  const mockDispatch = vi.fn();
  const baseInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5000000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [{ id: 'simple-salary', type: 'salary', amount: 5000000, frequency: 'annual' }],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: 'KyokaiKenpo',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  beforeEach(() => {
    mockDispatch.mockClear();
  });

  it('offers every age range and shows the current selection', async () => {
    const user = userEvent.setup();
    render(<TakeHomeInputForm inputs={baseInputs} dispatch={mockDispatch} />);

    const ageSelect = screen.getByRole('combobox', { name: 'Age' });

    expect(ageSelect).toHaveTextContent('20-39');

    await user.click(ageSelect);
    const listbox = screen.getByRole('listbox');
    for (const label of ['Under 18', '18-19', '20-39', '40-59', '60-64', '65-69', '70-74', '75+']) {
      expect(within(listbox).getByRole('option', { name: label })).toBeInTheDocument();
    }
  });

  it('dispatches ageRangeChanged when a range is selected', async () => {
    const user = userEvent.setup();
    render(<TakeHomeInputForm inputs={baseInputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('combobox', { name: 'Age' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '40-59' }));

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'ageRangeChanged',
      ageRange: 'age40to59' as const,
    });
  });

  it('shows the 第1号 premium field only from age 65', () => {
    const { rerender } = render(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age60to64' }}
        dispatch={mockDispatch}
      />,
    );

    expect(screen.queryByRole('switch', { name: 'Estimate' })).not.toBeInTheDocument();

    rerender(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age65to69' }}
        dispatch={mockDispatch}
      />,
    );

    expect(screen.getByText('Age 65+ Long-term Care Insurance')).toBeInTheDocument();
    // The estimate switch defaults on, so the amount field stays in place but read-only.
    expect(screen.getByRole('switch', { name: 'Estimate' })).toBeChecked();
    expect(screen.getByLabelText('Annual Premium (estimate)')).toBeDisabled();

    rerender(
      <TakeHomeInputForm
        inputs={{
          ...baseInputs,
          ageRange: 'age75plus',
          healthInsuranceProvider: 'LatterStageElderly',
        }}
        dispatch={mockDispatch}
      />,
    );

    expect(screen.getByRole('switch', { name: 'Estimate' })).toBeInTheDocument();
  });

  it('shows the estimated amount in the disabled field', () => {
    render(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age65to69', longTermCareCategory1Premium: 5_000 }}
        dispatch={mockDispatch}
        longTermCareCategory1Estimate={{
          currentFiscalYear: { tier: 7, multiplier: 1.3, annualBase: 75_840, premium: 98_500 },
          baseScope: 'Tokyo',
          total: 98_500,
        }}
      />,
    );

    // The estimate displaces the stored manual amount while the switch is on, rather than the
    // two fighting over one field.
    const field = screen.getByLabelText('Annual Premium (estimate)');

    expect(field).toHaveValue('¥98,500');
    expect(field).toBeDisabled();
  });

  it('keeps the entered amount across a round trip through the estimate', async () => {
    // Runs on the real reducer so the field's two sources are exercised through actual state.
    // Note this does not reproduce the number formatter writing the estimate back over the
    // entered amount, which only happens in a browser; it pins the surrounding behaviour.
    const RoundTrip = () => {
      const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
        ...baseInputs,
        ageRange: 'age65to69' as const,
        longTermCareCategory1ManualEntry: true,
        longTermCareCategory1Premium: 200_000,
      });
      return (
        <TakeHomeInputForm
          inputs={inputs}
          dispatch={dispatch}
          longTermCareCategory1Estimate={{
            currentFiscalYear: { tier: 7, multiplier: 1.3, annualBase: 75_840, premium: 98_500 },
            baseScope: 'Tokyo',
            total: 98_500,
          }}
        />
      );
    };
    const user = userEvent.setup();
    render(<RoundTrip />);

    expect(screen.getByLabelText('Annual Premium')).toHaveValue('¥200,000');

    await user.click(screen.getByRole('switch', { name: 'Estimate' }));

    expect(screen.getByLabelText('Annual Premium (estimate)')).toHaveValue('¥98,500');

    await user.click(screen.getByRole('switch', { name: 'Estimate' }));

    expect(screen.getByLabelText('Annual Premium')).toHaveValue('¥200,000');
  });

  it('shows the entered amount once the estimate is switched off', () => {
    render(
      <TakeHomeInputForm
        inputs={{
          ...baseInputs,
          ageRange: 'age65to69',
          longTermCareCategory1ManualEntry: true,
          longTermCareCategory1Premium: 5_000,
        }}
        dispatch={mockDispatch}
        longTermCareCategory1Estimate={undefined}
      />,
    );

    const field = screen.getByLabelText('Annual Premium');

    expect(field).toHaveValue('¥5,000');
    expect(field).not.toBeDisabled();
  });

  it('dispatches the manual-entry flag when the estimate switch is turned off', async () => {
    const user = userEvent.setup();
    render(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age65to69' }}
        dispatch={mockDispatch}
      />,
    );

    await user.click(screen.getByRole('switch', { name: 'Estimate' }));

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setField',
      field: 'longTermCareCategory1ManualEntry',
      value: true,
    });
  });

  it('turns the estimate back on from manual entry', async () => {
    // The switch is driven by the negation of the stored field on both the checked prop and the
    // dispatched value, so the off-to-on direction fails independently of the on-to-off one.
    const user = userEvent.setup();
    render(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age65to69', longTermCareCategory1ManualEntry: true }}
        dispatch={mockDispatch}
      />,
    );

    const estimateSwitch = screen.getByRole('switch', { name: 'Estimate' });

    expect(estimateSwitch).not.toBeChecked();

    await user.click(estimateSwitch);

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setField',
      field: 'longTermCareCategory1ManualEntry',
      value: false,
    });
  });

  it('dispatches setField for the 第1号 premium under manual entry', async () => {
    const user = userEvent.setup();
    render(
      <TakeHomeInputForm
        inputs={{ ...baseInputs, ageRange: 'age65to69', longTermCareCategory1ManualEntry: true }}
        dispatch={mockDispatch}
      />,
    );

    await user.type(screen.getByLabelText('Annual Premium'), '5');

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setField',
      field: 'longTermCareCategory1Premium',
      value: 5,
    });
  });
});

describe('TakeHomeInputForm Dependents Modal', () => {
  const defaultInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 0,
    incomeYear: 2026,
    incomeMode: 'advanced',
    incomeStreams: [],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39' as const,
    region: DEFAULT_PROVIDER_REGION,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    nationalPensionExemption: false,
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  test('correctly calculates net income passed to dependents modal for mixed income streams', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...defaultInputs,
      incomeMode: 'advanced',
      incomeStreams: [
        { id: '1', type: 'salary', amount: 5_000_000, frequency: 'annual' },
        { id: '2', type: 'business', amount: 5_000_000 },
      ],
    };

    const mockDispatch = vi.fn();

    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('button', { name: 'Manage' }));

    const modal = await screen.findByTestId('dependents-modal');
    const netIncomePassed = Number(modal.getAttribute('data-net-income'));

    const expectedNetSalary = calculateNetEmploymentIncome(5_000_000, 2026);
    const expectedTotalNet = expectedNetSalary + 5_000_000;

    expect(netIncomePassed).toBe(expectedTotalNet);
  });

  test('T11: correctly calculates net income passed to dependents modal with real estate and blueFilerDeduction', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...defaultInputs,
      incomeMode: 'advanced',
      blueFilerDeduction: 650_000,
      incomeStreams: [
        {
          id: '1',
          type: 'realEstate',
          amount: 5_000_000,
          location: 'domestic',
          foreignTax: 0,
        },
      ],
    };

    const mockDispatch = vi.fn();
    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('button', { name: 'Manage' }));

    const modal = await screen.findByTestId('dependents-modal');
    const netIncomePassed = Number(modal.getAttribute('data-net-income'));

    // 5,000,000 real estate - 650,000 blue-filer deduction = 4,350,000
    expect(netIncomePassed).toBe(4_350_000);
  });
});

describe('TakeHomeInputForm Income Details Modal', () => {
  // Real reducer so switching the age range flows through the app's own state update.
  const TestWrapper = ({ ageRange }: { ageRange: 'age60to64' | 'age65to69' }) => {
    const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      annualIncome: 2_400_000,
      incomeYear: 2026,
      incomeMode: 'advanced' as const,
      incomeStreams: [
        {
          id: 'p1',
          type: 'publicPension' as const,
          payerDomicile: 'domestic' as const,
          foreignTax: 0,
          amount: 2_400_000,
        },
      ],
      savedIncomeStreams: [],
      blueFilerDeduction: 0,
      reportedDividendsTaxation: 'separate',
      longTermCareCategory1ManualEntry: false,
      longTermCareCategory1Premium: 0,
      ageRange,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      nationalPensionExemption: false,
      region: 'Tokyo',
      dcPlanContributions: 0,
      dependents: [],
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
    });

    return <TakeHomeInputForm inputs={inputs} dispatch={dispatch} />;
  };

  it('shows the age-appropriate 公的年金等控除 on the pension group', async () => {
    const user = userEvent.setup();
    render(<TestWrapper ageRange="age65to69" />);

    await user.click(screen.getByRole('button', { name: /edit income/i }));

    // 措法41の15の3: at 65 or older the band-1 minimum deduction is 1,100,000, above the
    // 400,000 + 25% × (2,400,000 − 500,000) = 875,000 the 所法35④一 formula gives.
    expect(
      await screen.findByText(/Public Pension Deduction.*-¥1,100,000/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Net Public Pension Income: ¥1,300,000')).toBeInTheDocument();

    // Under 65 the formula governs instead, so the same gross nets a smaller deduction.
    await user.click(screen.getByRole('button', { name: /close/i }));
    await waitForElementToBeRemoved(() => screen.queryByRole('dialog'));
    await user.click(screen.getByRole('combobox', { name: 'Age' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: '60-64' }));
    await user.click(screen.getByRole('button', { name: /edit income/i }));

    expect(screen.getByText(/Public Pension Deduction.*-¥875,000/)).toBeInTheDocument();
    expect(screen.getByText('Net Public Pension Income: ¥1,525,000')).toBeInTheDocument();
  }, 10_000);
});

describe('Commuting Allowance Integration', () => {
  // Real reducer so the displayed total income is derived exactly as it is in the app;
  // the point of this test is that the commuting allowance is excluded from that total.
  const TestWrapper = () => {
    const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      annualIncome: 5000000,
      incomeYear: 2026,
      incomeMode: 'advanced',
      incomeStreams: [{ id: '1', type: 'salary', amount: 5000000, frequency: 'annual' }],
      savedIncomeStreams: [],
      blueFilerDeduction: 0,
      reportedDividendsTaxation: 'separate',
      longTermCareCategory1ManualEntry: false,
      longTermCareCategory1Premium: 0,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: 'KyokaiKenpo',
      nationalPensionExemption: false,
      region: 'Tokyo',
      dcPlanContributions: 0,
      dependents: [],
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
    });

    return <TakeHomeInputForm inputs={inputs} dispatch={dispatch} />;
  };

  it('should exclude commuting allowance from total annual income when added via UI', async () => {
    const user = userEvent.setup();
    render(<TestWrapper />);

    // The lone salary stream totals ¥5,000,000. Re-queried after each render since the
    // row is rebuilt when the streams change.
    const totalIncomeRow = () => screen.getByText('Total Annual Income').parentElement!;

    expect(within(totalIncomeRow()).getByText('¥5,000,000')).toBeInTheDocument();

    // 1. Open Income Details Modal
    await user.click(screen.getByRole('button', { name: /edit income/i }));

    // 2. Open the employment-income type menu and choose Commuting Allowance
    await user.click(await screen.findByRole('button', { name: /add employment income/i }));
    await user.click(screen.getByRole('menuitem', { name: /commuting allowance/i }));

    // 4. Enter Amount
    const amountInput = screen.getByRole('textbox', { name: /allowance amount/i });
    await user.type(amountInput, '20000');

    // 5. Save the stream and close the modal
    await user.click(screen.getByRole('button', { name: /add/i }));
    await user.click(screen.getByRole('button', { name: /close/i }));

    // The allowance was added — a nontaxable-benefits row now appears ...
    expect(screen.getByText('Total Nontaxable Benefits')).toBeInTheDocument();
    // ... but it is excluded from the total annual income, which stays ¥5,000,000.
    expect(within(totalIncomeRow()).getByText('¥5,000,000')).toBeInTheDocument();
  }, 10_000);
});

describe('Investment Income Integration', () => {
  // Real reducer and calculateTaxes, mirroring how App.tsx derives investmentIncome from the
  // streams, so the header row's presence and value depend on the actual engine output.
  const TestWrapper = () => {
    const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      annualIncome: 5000000,
      incomeYear: 2026,
      incomeMode: 'advanced',
      incomeStreams: [{ id: '1', type: 'salary', amount: 5000000, frequency: 'annual' }],
      savedIncomeStreams: [],
      blueFilerDeduction: 0,
      reportedDividendsTaxation: 'separate',
      longTermCareCategory1ManualEntry: false,
      longTermCareCategory1Premium: 0,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: 'KyokaiKenpo',
      nationalPensionExemption: false,
      region: 'Tokyo',
      dcPlanContributions: 0,
      dependents: [],
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
    });
    const results = calculateTaxes(inputs);

    return (
      <TakeHomeInputForm
        inputs={inputs}
        dispatch={dispatch}
        investmentIncome={results.investmentIncome}
      />
    );
  };

  it('counts a withheld-only dividend in the income total, with no row of its own', async () => {
    const user = userEvent.setup();
    render(<TestWrapper />);

    await user.click(screen.getByRole('button', { name: /edit income/i }));
    await user.click(await screen.findByRole('button', { name: /add investment income/i }));
    await user.click(screen.getByRole('menuitem', { name: /^dividends/i }));

    const amountInput = screen.getByRole('textbox', { name: /gross dividends/i });
    await user.type(amountInput, '300000');
    await user.click(screen.getByRole('button', { name: /add/i }));
    await user.click(screen.getByRole('button', { name: /close/i }));

    // Gross, before the 20.315% withheld at source: 5,000,000 + 300,000.
    expect(screen.queryByText('Investment Income (withheld only)')).not.toBeInTheDocument();
    expect(screen.getByText('¥5,300,000')).toBeInTheDocument();
  }, 10_000);

  it('counts a dividend reported under 申告分離課税 in the income total the same way', async () => {
    const user = userEvent.setup();
    render(<TestWrapper />);

    await user.click(screen.getByRole('button', { name: /edit income/i }));
    await user.click(await screen.findByRole('button', { name: /add investment income/i }));
    await user.click(screen.getByRole('menuitem', { name: /^dividends/i }));

    await user.type(screen.getByRole('textbox', { name: /gross dividends/i }), '300000');
    await user.click(screen.getByRole('button', { name: 'Reported' }));
    await user.click(screen.getByRole('button', { name: /add/i }));
    await user.click(screen.getByRole('button', { name: /close/i }));

    expect(screen.getByText('¥5,300,000')).toBeInTheDocument();
  }, 10_000);
});

describe('Regression: Health Insurance Provider Auto-Correction', () => {
  // Wrapper component to manage state like the real application
  const TestWrapper = () => {
    const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      annualIncome: 10000000,
      incomeYear: 2026,
      incomeMode: 'advanced',
      incomeStreams: [
        { id: '1', type: 'salary', amount: 6000000, frequency: 'annual' },
        { id: '2', type: 'business', amount: 4000000 },
      ],
      savedIncomeStreams: [],
      blueFilerDeduction: 0,
      reportedDividendsTaxation: 'separate',
      longTermCareCategory1ManualEntry: false,
      longTermCareCategory1Premium: 0,
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: 'KyokaiKenpo', // An employee provider
      nationalPensionExemption: false,
      region: 'Tokyo',
      dcPlanContributions: 0,
      dependents: [],
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
    });

    return <TakeHomeInputForm inputs={inputs} dispatch={dispatch} />;
  };

  it('should auto-switch to National Health Insurance when last employment income is removed via UI', async () => {
    const user = userEvent.setup();
    render(<TestWrapper />);

    // 1. Verify initial state (Kyokai Kenpo selected)
    const providerSelect = screen.getByRole('combobox', { name: /health insurance provider/i });

    expect(providerSelect).toHaveTextContent('Kyokai Kenpo');

    // 2. Open Income Details Modal
    await user.click(screen.getByRole('button', { name: /edit income/i }));

    // 3. Find and Delete the Salary stream
    // Look for the "SALARY" chip/text to find the right card
    const salaryChip = await screen.findByText('SALARY');
    const salaryCard = salaryChip.closest('.MuiCard-root');

    expect(salaryCard).toBeInTheDocument();

    if (!salaryCard) throw new Error('Salary card not found');

    // Find the delete button within this card using the accessible name
    const deleteButton = within(salaryCard as HTMLElement).getByRole('button', {
      name: /delete income/i,
    });

    expect(deleteButton).toBeInTheDocument();

    await user.click(deleteButton);

    // 4. Close the Modal
    const closeButton = screen.getByRole('button', { name: /close/i });
    await user.click(closeButton);

    // 5. Assert UI Outcome
    // The provider should now be "National Health Insurance"
    expect(providerSelect).toHaveTextContent('National Health Insurance');
  });
});

describe('Additional Deductions & Credits: foreign tax credit', () => {
  const salaryInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5_000_000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [
      { id: 'simple-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' },
    ],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39',
    healthInsuranceProvider: 'KyokaiKenpo',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  it('names the foreign tax paid with a return in the button summary', () => {
    render(
      <TakeHomeInputForm
        inputs={{
          ...salaryInputs,
          foreignTaxCredit: { foreignTaxOnTaxReturn: 20_000 },
        }}
        dispatch={vi.fn()}
      />,
    );

    expect(screen.getByText('Foreign tax paid with a return ¥20,000')).toBeInTheDocument();
  });

  it('dispatches the foreign tax entered in the dialog, in any income mode', async () => {
    const user = userEvent.setup();
    const dispatch = vi.fn();
    render(<TakeHomeInputForm inputs={salaryInputs} dispatch={dispatch} />);

    await user.click(screen.getByRole('button', { name: /Add iDeCo/ }));
    const foreignTax = await screen.findByLabelText(
      'Foreign Tax Paid with a Tax Return (外国所得税)',
    );
    await user.clear(foreignTax);
    await user.type(foreignTax, '20000');

    expect(dispatch).toHaveBeenLastCalledWith({
      type: 'setField',
      field: 'foreignTaxCredit',
      value: { foreignTaxOnTaxReturn: 20_000 },
    });
  });
});

describe('National Pension Exemption Toggle', () => {
  const mockDispatch = vi.fn();

  const nhiInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 600_000,
    incomeYear: 2026,
    incomeMode: 'advanced',
    incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 600_000 }],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39',
    healthInsuranceProvider: 'NationalHealthInsurance',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  beforeEach(() => {
    mockDispatch.mockClear();
  });

  it('renders the toggle when NHI is selected and income is within the threshold', async () => {
    const user = userEvent.setup();
    render(<TakeHomeInputForm inputs={nhiInputs} dispatch={mockDispatch} />);

    // Net income 600,000 ≤ 670,000 single-person threshold → the toggle is offered
    const toggle = screen.getByRole('switch', { name: /national pension full exemption/i });
    await user.click(toggle);

    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'setField',
      field: 'nationalPensionExemption',
      value: true,
    });
  });

  it('does not render the toggle when income exceeds the threshold', () => {
    const inputs: TakeHomeFormState = {
      ...nhiInputs,
      annualIncome: 700_000,
      incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 700_000 }],
    };
    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    // Net income 700,000 > 670,000 → the toggle is hidden (a stale `true` is a no-op)
    expect(screen.queryByRole('switch', { name: /national pension full exemption/i })).toBeNull();
  });

  it('does not render the toggle for employee providers', () => {
    const inputs: TakeHomeFormState = {
      ...nhiInputs,
      incomeMode: 'salary',
      incomeStreams: [{ id: 's1', type: 'salary', amount: 600_000, frequency: 'annual' }],
      healthInsuranceProvider: 'KyokaiKenpo',
    };
    render(<TakeHomeInputForm inputs={inputs} dispatch={mockDispatch} />);

    expect(screen.queryByRole('switch', { name: /national pension full exemption/i })).toBeNull();
  });
});

describe('Manual Social Insurance Entry', () => {
  afterEach(() => {
    mockDependentsModal.mockClear();
  });

  it('shows helper text on Total Social Insurance Amount and forwards manualSocialInsuranceEntry to DependentsModal', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeFormState = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      annualIncome: 5_000_000,
      incomeYear: 2026,
      incomeMode: 'salary',
      incomeStreams: [
        { id: 'simple-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' },
      ],
      savedIncomeStreams: [],
      blueFilerDeduction: 0,
      reportedDividendsTaxation: 'separate',
      longTermCareCategory1ManualEntry: false,
      longTermCareCategory1Premium: 0,
      ageRange: 'age20to39',
      healthInsuranceProvider: 'KyokaiKenpo',
      nationalPensionExemption: false,
      region: 'Tokyo',
      dcPlanContributions: 0,
      dependents: [],
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 750_000,
    };

    render(<TakeHomeInputForm inputs={inputs} dispatch={vi.fn()} />);

    expect(
      screen.getByText(
        'Include household National Health Insurance or family National Pension paid by the taxpayer.',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /manage/i }));
    await screen.findByTestId('dependents-modal');

    expect(mockDependentsModal).toHaveBeenLastCalledWith(
      expect.objectContaining({ manualSocialInsuranceEntry: true }),
    );
  });
});

describe('Income Year Selector', () => {
  const baseInputs: TakeHomeFormState = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5_000_000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [
      { id: 'simple-salary', type: 'salary', amount: 5_000_000, frequency: 'annual' },
    ],
    savedIncomeStreams: [],
    blueFilerDeduction: 0,
    reportedDividendsTaxation: 'separate',
    longTermCareCategory1ManualEntry: false,
    longTermCareCategory1Premium: 0,
    ageRange: 'age20to39',
    healthInsuranceProvider: 'KyokaiKenpo',
    nationalPensionExemption: false,
    region: 'Tokyo',
    dcPlanContributions: 0,
    dependents: [],
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
  };

  it('defaults to 2026 without a β badge and offers 2027 (β) and 2026', async () => {
    const user = userEvent.setup();

    render(<TakeHomeInputForm inputs={baseInputs} dispatch={vi.fn()} />);

    const yearSelect = screen.getByRole('combobox', { name: /^year$/i });

    expect(yearSelect).toHaveTextContent('2026');
    expect(screen.queryByText('β')).toBeNull();

    await user.click(yearSelect);

    const listbox = screen.getByRole('listbox');
    const options = within(listbox).getAllByRole('option');

    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('2027');
    expect(options[0]).toHaveTextContent('β');
    expect(options[1]).toHaveTextContent('2026');
    expect(options[1]).not.toHaveTextContent('β');
  });

  it('dispatches incomeYearChanged when selecting 2027', async () => {
    const user = userEvent.setup();
    const mockDispatch = vi.fn();

    render(<TakeHomeInputForm inputs={baseInputs} dispatch={mockDispatch} />);

    await user.click(screen.getByRole('combobox', { name: /^year$/i }));
    const listbox = screen.getByRole('listbox');
    await user.click(within(listbox).getByRole('option', { name: /2027/i }));

    expect(mockDispatch).toHaveBeenCalledWith({ type: 'incomeYearChanged', incomeYear: 2027 });
  });

  it('displays the β badge when 2027 is selected', () => {
    render(<TakeHomeInputForm inputs={{ ...baseInputs, incomeYear: 2027 }} dispatch={vi.fn()} />);

    const yearSelect = screen.getByRole('combobox', { name: /^year$/i });

    expect(yearSelect).toHaveTextContent('2027');
    expect(yearSelect).toHaveTextContent('β');
  });

  it('renders an explanatory tooltip describing calendar year and preliminary β status', async () => {
    const user = userEvent.setup();

    render(<TakeHomeInputForm inputs={baseInputs} dispatch={vi.fn()} />);

    await user.hover(screen.getByRole('button', { name: /about income year/i }));

    expect(await screen.findByText(/calendar year/i)).toBeInTheDocument();
    expect(screen.getByText(/is preliminary because some rates/i)).toBeInTheDocument();
  });

  it('does not render an income-year adjustment notice when incomeYearAdjustments is absent', () => {
    render(<TakeHomeInputForm inputs={baseInputs} dispatch={vi.fn()} />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders the income-year adjustment notice, supports dismiss, and opens the modal on Edit', async () => {
    const user = userEvent.setup();
    const dispatch = vi.fn();
    const adjustedInputs: TakeHomeFormState = {
      ...baseInputs,
      incomeYear: 2027,
      incomeYearAdjustments: [
        {
          field: 'homeLoanTaxCredit',
          label: 'Home loan tax credit',
          to: 'Disabled',
          reason: 'credit period for a 2017 move-in ended before 2027',
        },
      ],
    };

    render(<TakeHomeInputForm inputs={adjustedInputs} dispatch={dispatch} />);

    const notice = screen.getByRole('status');

    expect(within(notice).getByText('Input adjusted for 2027')).toBeInTheDocument();
    expect(notice).toHaveTextContent(
      'Home loan tax credit: Disabled (credit period for a 2017 move-in ended before 2027)',
    );

    await user.click(within(notice).getByRole('button', { name: 'Dismiss adjustment notice' }));

    expect(dispatch).toHaveBeenCalledWith({ type: 'dismissIncomeYearAdjustments' });

    await user.click(
      within(notice).getByRole('button', {
        name: 'Edit Home loan tax credit',
      }),
    );

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('renders from → to formatting and opens the Income modal for blueFilerDeduction', async () => {
    const user = userEvent.setup();
    const adjustedInputs: TakeHomeFormState = {
      ...baseInputs,
      incomeYear: 2027,
      incomeYearAdjustments: [
        {
          field: 'blueFilerDeduction',
          label: 'Blue Return special deduction',
          from: '¥550,000',
          to: '¥650,000',
          reason: '¥550,000 tier replaced by ¥650,000 in 2027; requires e-Tax',
        },
      ],
    };

    render(<TakeHomeInputForm inputs={adjustedInputs} dispatch={vi.fn()} />);

    const notice = screen.getByRole('status');

    expect(notice).toHaveTextContent(
      'Blue Return special deduction: ¥550,000 → ¥650,000 (¥550,000 tier replaced by ¥650,000 in 2027; requires e-Tax)',
    );

    await user.click(
      within(notice).getByRole('button', {
        name: 'Edit Blue Return special deduction',
      }),
    );

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
