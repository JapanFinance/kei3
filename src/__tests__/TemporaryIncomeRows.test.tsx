// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import SocialInsuranceTab from '../components/TakeHomeCalculator/tabs/SocialInsurance/SocialInsuranceTab';
import TaxesTab from '../components/TakeHomeCalculator/tabs/Taxes/TaxesTab';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import { NATIONAL_HEALTH_INSURANCE_ID } from '../types/healthInsurance';
import type { IncomeStream } from '../types/incomeStreams';
import type { TakeHomeInputs, TakeHomeResults } from '../types/tax';
import { makeTakeHomeResults } from './fixtures/takeHomeResults';

vi.mock('../components/ui/Tooltips', async () => {
  const { createPortal } = await import('react-dom');
  return {
    DetailedTooltip: ({ title, children }: { title: string; children?: React.ReactNode }) => (
      <>
        <span data-testid="detail-info-tooltip-trigger" title={title}>
          ℹ️
        </span>
        {createPortal(
          <div data-testid="detail-info-tooltip-content" data-title={title}>
            {children}
          </div>,
          document.body,
        )}
      </>
    ),
    SimpleTooltip: ({ children }: { children?: React.ReactNode }) => (
      <div data-testid="info-tooltip">{children}</div>
    ),
  };
});

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
});

const makeInputs = (incomeStreams: IncomeStream[]): TakeHomeInputs => ({
  ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  incomeStreams,
  ageRange: 'age20to39',
  region: 'Tokyo',
  healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
  dependents: [],
  dcPlanContributions: 0,
  manualSocialInsuranceEntry: false,
  manualSocialInsuranceAmount: 0,
  incomeYear: 2026,
});

const tabs = [
  ['TaxesTab', TaxesTab],
  ['SocialInsuranceTab', SocialInsuranceTab],
] as const;

describe.each(tabs)('%s temporary income rows', (_name, Tab) => {
  it('shows Taxable Temporary Income row and calculation breakdown tooltip', () => {
    const inputs = makeInputs([
      { id: 'b1', type: 'business', amount: 4_000_000 },
      { id: 't1', type: 'temporary', grossReceipts: 5_000_000, directExpenses: 3_500_000 },
    ]);
    const results: TakeHomeResults = makeTakeHomeResults({
      annualIncome: 5_500_000,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      netBusinessAndMiscIncome: 4_000_000,
      totalNetIncome: 4_500_000,
      temporaryIncome: {
        grossReceipts: 5_000_000,
        directExpenses: 3_500_000,
        netBeforeDeduction: 1_500_000,
        specialDeduction: 500_000,
        netIncome: 1_000_000,
        taxableAmount: 500_000,
      },
    });

    render(<Tab results={results} inputs={inputs} />);

    const rowLabel = screen.getByText('Taxable Temporary Income');

    expect(rowLabel).toBeInTheDocument();

    const row = rowLabel.closest('div')!.parentElement!;

    expect(within(row).getByText('¥500,000')).toBeInTheDocument();

    const tooltip = screen
      .getAllByTestId('detail-info-tooltip-content')
      .find(el => el.dataset.title === 'Temporary Income');

    expect(tooltip).toBeDefined();
    expect(within(tooltip!).getByText('¥5,000,000')).toBeInTheDocument();
    expect(within(tooltip!).getByText('-¥3,500,000')).toBeInTheDocument();
    expect(within(tooltip!).getByText('-¥500,000')).toBeInTheDocument();
    expect(within(tooltip!).getByText('¥1,000,000')).toBeInTheDocument();
    expect(within(tooltip!).getByText('¥500,000')).toBeInTheDocument();
  });

  it('shows pre-halving ordinary operating loss offset in the Temporary Income tooltip', () => {
    const inputs = makeInputs([
      { id: 'b1', type: 'business', amount: -400_000 },
      { id: 't1', type: 'temporary', grossReceipts: 1_200_000, directExpenses: 0 },
    ]);
    const results: TakeHomeResults = makeTakeHomeResults({
      annualIncome: 800_000,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      netBusinessAndMiscIncome: -400_000,
      totalNetIncome: 150_000,
      temporaryIncome: {
        grossReceipts: 1_200_000,
        directExpenses: 0,
        netBeforeDeduction: 1_200_000,
        specialDeduction: 500_000,
        netIncome: 700_000,
        lossOffsetBeforeHalving: 400_000,
        taxableAmount: 150_000,
      },
    });

    render(<Tab results={results} inputs={inputs} />);

    expect(screen.getByText('Taxable Temporary Income')).toBeInTheDocument();

    const tooltip = screen
      .getAllByTestId('detail-info-tooltip-content')
      .find(el => el.dataset.title === 'Temporary Income');

    expect(tooltip).toBeDefined();
    expect(within(tooltip!).getByText('Ordinary Loss Offset (損益通算):')).toBeInTheDocument();
    expect(within(tooltip!).getByText('-¥400,000')).toBeInTheDocument();
    expect(within(tooltip!).getByText('¥150,000')).toBeInTheDocument();
  });

  it('omits Taxable Temporary Income row when temporaryIncome is undefined', () => {
    const inputs = makeInputs([{ id: 'b1', type: 'business', amount: 4_000_000 }]);
    const results: TakeHomeResults = makeTakeHomeResults({
      annualIncome: 4_000_000,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      netBusinessAndMiscIncome: 4_000_000,
      totalNetIncome: 4_000_000,
    });

    render(<Tab results={results} inputs={inputs} />);

    expect(screen.queryByText('Taxable Temporary Income')).not.toBeInTheDocument();
  });
});
