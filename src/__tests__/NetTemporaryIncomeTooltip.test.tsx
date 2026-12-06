// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import NetTemporaryIncomeTooltip from '../components/TakeHomeCalculator/tabs/NetTemporaryIncomeTooltip';

// Render the DetailedTooltip body inline so the breakdown is queryable directly.
vi.mock('../components/ui/Tooltips', () => ({
  DetailedTooltip: ({ children }: { title?: string; children?: ReactNode }) => (
    <div>{children}</div>
  ),
  SimpleTooltip: () => <div data-testid="info-tooltip" />,
}));

describe('NetTemporaryIncomeTooltip', () => {
  it('renders breakdown table with direct expenses and ¥500,000 special deduction for taxable income', () => {
    render(
      <NetTemporaryIncomeTooltip
        temporaryIncome={{
          grossReceipts: 5_000_000,
          directExpenses: 3_500_000,
          gainBeforeDeduction: 1_500_000,
          specialDeduction: 500_000,
          netIncome: 1_000_000,
          halfNetIncome: 500_000,
          taxableAmount: 500_000,
        }}
      />,
    );

    expect(screen.getByText('Calculation Breakdown')).toBeInTheDocument();
    expect(screen.getByText('¥5,000,000')).toBeInTheDocument();
    expect(screen.getByText('-¥3,500,000')).toBeInTheDocument();
    expect(screen.getByText('¥1,500,000')).toBeInTheDocument();
    expect(screen.getByText('-¥500,000')).toBeInTheDocument();
    expect(screen.getByText('¥1,000,000')).toBeInTheDocument();
    expect(screen.getByText('¥500,000')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /一時所得 - NTA/i })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm',
    );
    expect(screen.queryByText(/Loss Netting Order/)).not.toBeInTheDocument();
  });

  it('renders temporary loss isolation note and NTA No. 2250 link when gainBeforeDeduction is negative', () => {
    render(
      <NetTemporaryIncomeTooltip
        temporaryIncome={{
          grossReceipts: 1_000_000,
          directExpenses: 2_000_000,
          gainBeforeDeduction: -1_000_000,
          specialDeduction: 0,
          netIncome: 0,
          halfNetIncome: 0,
          taxableAmount: 0,
        }}
      />,
    );

    expect(screen.getByText('-¥1,000,000')).toBeInTheDocument();
    expect(screen.getByText('Temporary Income Losses')).toBeInTheDocument();
    expect(
      screen.getByText(/an overall temporary income loss cannot offset other income categories/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /損益通算 - NTA/i })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2250.htm',
    );
  });

  it('renders pre-halving ordinary loss offset row and explanation when lossOffsetBeforeHalving is positive', () => {
    render(
      <NetTemporaryIncomeTooltip
        temporaryIncome={{
          grossReceipts: 1_200_000,
          directExpenses: 0,
          gainBeforeDeduction: 1_200_000,
          specialDeduction: 500_000,
          netIncome: 700_000,
          halfNetIncome: 350_000,
          lossOffsetBeforeHalving: 400_000,
          taxableAmount: 150_000,
        }}
      />,
    );

    expect(screen.getByText('Ordinary Loss Offset (損益通算):')).toBeInTheDocument();
    expect(screen.getByText('-¥400,000')).toBeInTheDocument();
    expect(screen.getByText('¥150,000')).toBeInTheDocument();
    expect(screen.getByText(/Loss Netting Order \(所令198条\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /損益通算 - NTA/i })).toBeInTheDocument();
  });
});
