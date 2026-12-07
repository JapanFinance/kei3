// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';

import SummaryTab from '../components/TakeHomeCalculator/tabs/Summary/SummaryTab';
import type { TakeHomeResults } from '../types/tax';
import {
  makeLatterStageBreakdown,
  makeResidenceTaxDetails,
  makeTakeHomeResults,
} from './fixtures/takeHomeResults';

const baseResults: TakeHomeResults = makeTakeHomeResults({
  annualIncome: 4_000_000,
  healthInsurance: 408_500,
  nationalIncomeTax: 100_000,
  residenceTax: makeResidenceTaxDetails({ totalResidenceTax: 200_000 }),
  takeHomeIncome: 3_000_000,
  healthInsuranceProvider: 'LatterStageElderly',
  region: 'Tokyo',
  ageRange: 'age75plus',
  totalNetIncome: 4_000_000,
  residenceTaxBasicDeduction: 430_000,
  latterStageBreakdown: makeLatterStageBreakdown({
    medicalPortion: 401_500,
    childSupportPortion: 7_000,
  }),
});

describe('SummaryTab annual income header', () => {
  it('explains what annual income counts', () => {
    render(<SummaryTab results={baseResults} />);

    expect(screen.getByText('Annual Income')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'About annual income' })).toBeInTheDocument();
  });

  it('describes temporary income and its statutory exclusions in the Annual Income tooltip', async () => {
    const user = userEvent.setup();
    render(<SummaryTab results={baseResults} />);

    await user.hover(screen.getByRole('button', { name: 'About annual income' }));

    expect(
      await screen.findByText(/temporary income \(receipts less direct expenses\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/temporary income special deduction and ½ inclusion/i),
    ).toBeInTheDocument();
  });
});

describe('SummaryTab with investment income', () => {
  // Investment income left to withholding is money received, so it is inside annual income and
  // take-home, and the tax withheld on it counts with the assessed tax of the same kind; the
  // Taxes tab shows the two apart. No row of its own.
  it('counts the tax withheld on 申告不要 income with the income tax and residence tax', () => {
    render(
      <SummaryTab
        results={{
          ...baseResults,
          annualIncome: 5_200_000,
          takeHomeIncome: 3_956_220,
          investmentIncome: {
            withheld: {
              accounts: [
                { position: 1, capitalGains: 1_000_000, dividends: 200_000, base: 1_200_000 },
              ],
              dividends: 0,
              interest: 0,
              received: 1_200_000,
              taxedAmount: 1_200_000,
              tax: { national: 183_780, residence: 60_000, total: 243_780 },
            },
          },
        }}
      />,
    );

    // 100,000 assessed + 183,780 withheld; 200,000 assessed + 60,000 withheld; their sum.
    expect(screen.getByText(/^¥283,780/)).toBeInTheDocument();
    expect(screen.getByText(/^¥260,000/)).toBeInTheDocument();
    expect(screen.getByText(/^¥543,780/)).toBeInTheDocument();
    expect(screen.queryByText(/Investment Income/)).not.toBeInTheDocument();
  });

  // Reported investment income is already inside annual income, the taxes, and take-home, so it
  // needs no row of its own either.
  it('adds no row for investment income reported under 申告分離課税', () => {
    const { asFragment } = render(<SummaryTab results={baseResults} />);
    const withoutInvestmentIncome = asFragment();

    cleanup();
    const { asFragment: withReportedIncome } = render(
      <SummaryTab
        results={{
          ...baseResults,
          investmentIncome: {
            reported: {
              separate: {
                gross: { capitalGains: 0, dividends: 1_000_000 },
                lossOffsetAgainstDividends: 0,
                unabsorbedQualifyingLoss: 0,
                nonQualifyingLoss: 0,
                netIncome: { capitalGains: 0, dividends: 1_000_000 },
                taxable: { capitalGains: 0, dividends: 1_000_000 },
                nationalIncomeTaxBase: 150_000,
              },
            },
          },
        }}
      />,
    );

    expect(withReportedIncome()).toEqual(withoutInvestmentIncome);
  });
});

describe('SummaryTab with foreign tax', () => {
  // Foreign tax paid is a tax on the income like any other: it counts with the income tax, which
  // the foreign tax credit has already reduced, and needs no row of its own.
  it('folds the foreign tax paid into the income tax', () => {
    render(<SummaryTab results={{ ...baseResults, foreignTaxPaid: 20_000 }} />);

    // 100,000 assessed + 20,000 foreign tax; 200,000 residence tax; their sum.
    expect(screen.getByText(/^¥120,000/)).toBeInTheDocument();
    expect(screen.getByText(/^¥200,000/)).toBeInTheDocument();
    expect(screen.getByText(/^¥320,000/)).toBeInTheDocument();
    expect(screen.queryByText(/Foreign/)).not.toBeInTheDocument();
  });
});

describe('SummaryTab with the 介護保険第1号 premium', () => {
  it('shows the premium as its own row and includes it in the social insurance total', () => {
    render(<SummaryTab results={{ ...baseResults, longTermCareCategory1Premium: 150_000 }} />);

    expect(screen.getByText('Age 65+ Long-term Care Insurance')).toBeInTheDocument();
    expect(screen.getByText(/^¥150,000/)).toBeInTheDocument();
    // 408,500 health insurance + 0 pension + 150,000 第1号.
    expect(screen.getByText('Total Social Insurance')).toBeInTheDocument();
    expect(screen.getByText(/^¥558,500/)).toBeInTheDocument();
  });

  it('marks the premium with ≈ when it is the calculator estimate', () => {
    render(
      <SummaryTab
        results={{
          ...baseResults,
          longTermCareCategory1Premium: 128_900,
          longTermCareCategory1Estimate: {
            currentFiscalYear: { tier: 9, multiplier: 1.7, annualBase: 75_840, premium: 128_900 },
            baseScope: 'Tokyo',
            total: 128_900,
          },
        }}
      />,
    );

    expect(screen.getByText(/^≈ ¥128,900/)).toBeInTheDocument();
    // 408,500 health insurance + 0 pension + the 128,900 estimate.
    expect(screen.getByText(/^¥537,400/)).toBeInTheDocument();
  });

  it('omits the row when no premium applies', () => {
    render(<SummaryTab results={baseResults} />);

    expect(screen.queryByText('Age 65+ Long-term Care Insurance')).not.toBeInTheDocument();
    // Health insurance and the total are both 408,500 with nothing else due.
    expect(screen.getAllByText(/^¥408,500/)).toHaveLength(2);
  });
});

describe('SummaryTab with zero or negative annual income from capital losses', () => {
  it('omits percentage shares when annual income is zero instead of dividing by zero', () => {
    const { container } = render(
      <SummaryTab
        results={{
          ...baseResults,
          annualIncome: 0,
          takeHomeIncome: -708_500,
        }}
      />,
    );

    expect(container.textContent).not.toMatch(/Infinity|NaN|%/);
    expect(screen.getAllByText('-¥708,500')).toHaveLength(2);
  });

  it('omits percentage shares when annual income is negative', () => {
    const { container } = render(
      <SummaryTab
        results={{
          ...baseResults,
          annualIncome: -500_000,
          takeHomeIncome: -1_208_500,
        }}
      />,
    );

    expect(container.textContent).not.toMatch(/%/);
    expect(screen.getByText('-¥1,208,500')).toBeInTheDocument();
  });

  it('renders the negative take-home explanation tooltip only when take-home is negative', () => {
    const { rerender } = render(<SummaryTab results={baseResults} />);

    expect(
      screen.queryByRole('button', { name: 'Negative take-home pay explanation' }),
    ).not.toBeInTheDocument();

    rerender(
      <SummaryTab
        results={{
          ...baseResults,
          annualIncome: 0,
          takeHomeIncome: -131_486,
        }}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Negative take-home pay explanation' }),
    ).toBeInTheDocument();
  });
});

describe('SummaryTab with household NHI premium', () => {
  it('folds household NHI premium into the single Health Insurance row', () => {
    render(
      <SummaryTab
        results={{
          ...baseResults,
          healthInsurance: 200_000,
          pensionPayments: 100_000,
          householdNHIPremiumPaidByTaxpayer: 70_000,
        }}
      />,
    );

    // 200,000 personal health insurance + 70,000 household NHI = 270,000
    expect(screen.getByText(/^¥270,000/)).toBeInTheDocument();
    // 270,000 health insurance + 100,000 pension = 370,000 total social insurance
    expect(screen.getByText(/^¥370,000/)).toBeInTheDocument();
    expect(screen.queryByText(/National Health Insurance/i)).not.toBeInTheDocument();
  });

  it('folds family National Pension into the single Pension Payments row', () => {
    render(
      <SummaryTab
        results={{
          ...baseResults,
          healthInsurance: 200_000,
          pensionPayments: 100_000,
          familyNationalPension: 213_810,
        }}
      />,
    );

    // 100,000 personal pension + 213,810 family National Pension = 313,810
    expect(screen.getByText(/^¥313,810/)).toBeInTheDocument();
    // 200,000 health insurance + 313,810 pension = 513,810 total social insurance
    expect(screen.getByText(/^¥513,810/)).toBeInTheDocument();
    expect(screen.queryByText(/Family National Pension/i)).not.toBeInTheDocument();
  });
});
