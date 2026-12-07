// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ThemeProvider, createTheme } from '@mui/material/styles';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useReducer } from 'react';
import { vi } from 'vitest';

import { TakeHomeInputForm } from '../components/TakeHomeCalculator/InputForm/InputForm';
import { takeHomeFormReducer } from '../state/takeHomeFormReducer';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import { DEFAULT_PROVIDER, DEFAULT_PROVIDER_REGION } from '../types/healthInsurance';
import type { IncomeStream } from '../types/incomeStreams';
import type { TakeHomeFormState } from '../types/tax';

// Mock child components to keep the test focused on InputForm logic
vi.mock('../components/TakeHomeCalculator/Dependents/DependentsModal', () => ({
  DependentsModal: () => <div data-testid="dependents-modal" />,
}));
// We don't even need IncomeDetailsModal logic because we assert on state directly
vi.mock('../components/TakeHomeCalculator/Income/IncomeDetailsModal', () => ({
  IncomeDetailsModal: () => <div data-testid="income-details-modal" />,
}));

// Test wrapper that mimics App.tsx state management
const TestWrapper = ({ initialState }: { initialState?: Partial<TakeHomeFormState> }) => {
  const [inputs, dispatch] = useReducer(takeHomeFormReducer, {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    annualIncome: 5000000,
    incomeYear: 2026,
    incomeMode: 'salary',
    incomeStreams: [{ id: '1', type: 'salary', amount: 5000000, frequency: 'annual' }],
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
    ...initialState,
  });

  return (
    <ThemeProvider theme={createTheme()}>
      <TakeHomeInputForm inputs={inputs} dispatch={dispatch} />
      <div data-testid="debug-state">{JSON.stringify(inputs)}</div>
    </ThemeProvider>
  );
};

describe('Income Mode Transitions (State Assertion)', () => {
  beforeEach(() => {
    render(<TestWrapper />);
  });

  // Helper to get current state from the DOM
  const getState = (): TakeHomeFormState => {
    const el = screen.getByTestId('debug-state');
    return JSON.parse(el.textContent || '{}');
  };

  // Every stream these tests create is a salary or bonus, which always has `amount`; a
  // WithholdingAccountIncomeStream does not, which is why IncomeStream needs this narrowing.
  const amountOf = (stream: IncomeStream | undefined): number | undefined =>
    stream && 'amount' in stream ? stream.amount : undefined;

  test('1. Salary -> Advanced (Clean): Should have single stream', () => {
    // Switch to Advanced
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));

    expect(getState().incomeMode).toBe('advanced');
    expect(getState().incomeStreams).toHaveLength(1);
    expect(amountOf(getState().incomeStreams[0])).toBe(5000000);
    expect(getState().incomeStreams[0]?.type).toBe('salary');
  });

  test('2. Advanced -> Salary: Should preserve annual income', () => {
    // To Advanced
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));

    // To Salary
    fireEvent.click(screen.getByRole('button', { name: /salary/i }));

    expect(getState().incomeMode).toBe('salary');
    expect(getState().annualIncome).toBe(5000000);
    expect(getState().incomeStreams).toHaveLength(1);
    expect(amountOf(getState().incomeStreams[0])).toBe(5000000);
    expect(getState().incomeStreams[0]?.type).toBe('salary');
  });

  test('3. Advanced -> Salary -> Modify -> Advanced: Should RESET streams to match new total', async () => {
    // 1. To Advanced (Total 5M)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));

    expect(amountOf(getState().incomeStreams[0])).toBe(5000000);

    // 2. To Salary
    fireEvent.click(screen.getByRole('button', { name: /salary/i }));

    // 3. Modify Amount to 6M
    const input = await screen.findByLabelText('Gross Annual Salary');
    fireEvent.change(input, { target: { value: '6000000' } });

    expect(getState().annualIncome).toBe(6000000);

    // 4. Switch back to Advanced
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));

    // CRITICAL CHECK: Streams should be reset to single stream of 6M
    const state = getState();

    expect(state.incomeStreams).toHaveLength(1);
    expect(amountOf(state.incomeStreams[0])).toBe(6000000);
  });

  test('4. Advanced -> Salary -> No Change -> Advanced: Should PRESERVE existing streams', () => {
    // Cleanup the default wrapper rendered by beforeEach
    cleanup();

    // Initial state: Advanced mode with complex streams (5M salary + 1M bonus)
    const initialStreams: IncomeStream[] = [
      { id: '1', type: 'salary', amount: 5000000, frequency: 'annual' },
      { id: '2', type: 'bonus', amount: 1000000, month: 1 },
    ];

    render(
      <TestWrapper
        initialState={{
          incomeMode: 'advanced',
          annualIncome: 6000000,
          incomeStreams: initialStreams,
        }}
      />,
    );

    expect(getState().incomeStreams).toHaveLength(2);

    // 1. Switch to Salary
    fireEvent.click(screen.getByRole('button', { name: /salary/i }));

    expect(getState().incomeMode).toBe('salary');
    expect(getState().annualIncome).toBe(6000000);
    expect(getState().incomeStreams).toHaveLength(1);
    expect(amountOf(getState().incomeStreams[0])).toBe(6000000);
    expect(getState().incomeStreams[0]?.type).toBe('salary');

    // 2. Switch back to Advanced (No modification to amount)
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));

    // 3. Verify streams are preserved
    const state = getState();

    expect(state.incomeStreams).toHaveLength(2);
    expect(state.incomeStreams).toEqual(initialStreams);
  });
});
