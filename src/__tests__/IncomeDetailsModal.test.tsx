// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';

import { IncomeDetailsModal } from '../components/TakeHomeCalculator/Income/IncomeDetailsModal';
import { MINIMUM_TAX_REPORTING_NOTE } from '../components/TakeHomeCalculator/Income/IncomeStreamForm';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import type { IncomeStream } from '../types/incomeStreams';
import type { TakeHomeInputs } from '../types/tax';

describe('IncomeDetailsModal - Business & Real Estate Income', () => {
  it('allows adding business income', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();
    const streams: IncomeStream[] = [];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={handleStreamsChange}
      />,
    );

    // 1. Add from the Business & Real Estate Income section
    await user.click(screen.getByRole('button', { name: /add business \/ real estate income/i }));

    // 2. Select Business from the dropdown menu
    const menu = screen.getByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: /business/i }));

    // 3. Enter Amount
    const amountInput = screen.getByRole('textbox', { name: /annual income after expenses/i });
    await user.clear(amountInput);
    await user.type(amountInput, '6000000');

    // 4. Save
    await user.click(screen.getByRole('button', { name: /add/i }));

    // 5. Verify callback
    expect(handleStreamsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        type: 'business',
        amount: 6000000,
      }),
    ]);
  });

  it('allows adding real estate income (domestic property)', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();
    const streams: IncomeStream[] = [];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={handleStreamsChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /add business \/ real estate income/i }));
    const menu = screen.getByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: /real estate/i }));

    const amountInput = screen.getByRole('textbox', { name: /annual income after expenses/i });
    await user.clear(amountInput);
    await user.type(amountInput, '2400000');

    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(handleStreamsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        type: 'realEstate',
        amount: 2400000,
        location: 'domestic',
        foreignTax: 0,
      }),
    ]);
  });

  it('allows selecting blue-filer deduction at category level', async () => {
    const user = userEvent.setup();
    const handleBlueFilerChange = vi.fn();
    const streams: IncomeStream[] = [
      {
        id: '1',
        type: 'business',
        amount: 5000000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={0}
        onBlueFilerDeductionChange={handleBlueFilerChange}
      />,
    );

    // Verify Blue-Filer Deduction control appears at category level
    expect(screen.getByLabelText('blue-filer deduction info')).toBeInTheDocument();

    const btn650k = screen.getByRole('button', { name: '¥650k' });

    expect(btn650k).toBeInTheDocument();

    await user.click(btn650k);

    expect(handleBlueFilerChange).toHaveBeenCalledWith(650000);
  });

  it('disables Business option if a business stream already exists, but allows Real Estate', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();
    const streams: IncomeStream[] = [
      {
        id: '1',
        type: 'business',
        amount: 3000000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={handleStreamsChange}
      />,
    );

    // The add button should still be present because Real Estate has not been added
    await user.click(screen.getByRole('button', { name: /add business \/ real estate income/i }));
    const menu = screen.getByRole('menu');

    expect(within(menu).getByRole('menuitem', { name: /business/i })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: /real estate/i })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('keeps the Add button available to add further Real Estate streams when both Business and Real Estate streams exist', async () => {
    const user = userEvent.setup();
    const streams: IncomeStream[] = [
      { id: '1', type: 'business', amount: 3000000 },
      { id: '2', type: 'realEstate', amount: 1500000, location: 'domestic', foreignTax: 0 },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    const addButton = screen.getByRole('button', { name: /add business \/ real estate income/i });

    expect(addButton).toBeInTheDocument();

    await user.click(addButton);
    const menu = screen.getByRole('menu');

    expect(within(menu).getByRole('menuitem', { name: /business/i })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: /real estate/i })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('allocates blue-filer deduction pro-rata across multiple positive real estate streams', () => {
    const streams: IncomeStream[] = [
      { id: '1', type: 'realEstate', amount: 1000000, location: 'domestic', foreignTax: 0 },
      { id: '2', type: 'realEstate', amount: 3000000, location: 'foreign', foreignTax: 50000 },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650000}
      />,
    );

    // 1M / 4M * 650k = 162.5k -> 162,500
    expect(screen.getByText(/Blue-filer Deduction: -¥162,500/i)).toBeInTheDocument();
    // 3M / 4M * 650k = 487.5k -> 487,500
    expect(screen.getByText(/Blue-filer Deduction: -¥487,500/i)).toBeInTheDocument();
    // Category footer shows total
    expect(
      screen.getByText(/Blue-Filer Deduction \(青色申告特別控除\): -¥650,000/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥3,350,000/i)).toBeInTheDocument();
  });

  it('displays land debt interest and shortened building depreciation on loss-making real estate stream cards', () => {
    const streams: IncomeStream[] = [
      {
        id: 're-loss',
        type: 'realEstate',
        amount: -800000,
        location: 'foreign',
        foreignTax: 0,
        landDebtInterest: 200000,
        foreignUsedBuildingDepreciation: 300000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText(/Land debt interest: ¥200,000/i)).toBeInTheDocument();
    expect(screen.getByText(/Shortened building depreciation: ¥300,000/i)).toBeInTheDocument();
  });

  it('displays Blue-filer Deduction in the list and subtotal footer', () => {
    const streams: IncomeStream[] = [
      {
        id: '1',
        type: 'business',
        amount: 5000000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650000}
      />,
    );

    expect(screen.getByText(/Blue-filer Deduction: -¥650,000/i)).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥4,350,000/i)).toBeInTheDocument();
  });

  it('allocates blue-filer deduction to real estate first, then business per statutory priority', () => {
    const streams: IncomeStream[] = [
      {
        id: 're-1',
        type: 'realEstate',
        amount: 200000,
        location: 'domestic',
        foreignTax: 0,
      },
      {
        id: 'b-1',
        type: 'business',
        amount: 1000000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650000}
      />,
    );

    // Real estate gets 200k (capped at amount)
    expect(screen.getByText(/Blue-filer Deduction: -¥200,000/i)).toBeInTheDocument();
    // Business gets remaining 450k
    expect(screen.getByText(/Blue-filer Deduction: -¥450,000/i)).toBeInTheDocument();
    // Combined subtotal footer shows total 650k deduction and net 550k
    expect(
      screen.getByText(/Blue-Filer Deduction \(青色申告特別控除\): -¥650,000/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥550,000/i)).toBeInTheDocument();
  });

  it('displays capped Blue-filer Deduction when income is less than deduction', () => {
    const streams: IncomeStream[] = [
      {
        id: '1',
        type: 'business',
        amount: 300000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650000}
      />,
    );

    // Should display capped amount (-300,000)
    expect(screen.getByText(/Blue-filer Deduction: -¥300,000/i)).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥0/i)).toBeInTheDocument();
  });

  it('does not display Blue-filer Deduction or stray 0 when it is 0/None', () => {
    const streams: IncomeStream[] = [
      {
        id: '1',
        type: 'business',
        amount: 1111111,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={0}
      />,
    );

    // Should NOT display "Blue-filer Deduction"
    expect(screen.queryByText(/Blue-filer Deduction/i)).not.toBeInTheDocument();

    // Should NOT display a stray "0"
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('T12: displays blue-filer deduction on domestic card when foreign loss is disallowed under 措法41条の4の3', () => {
    // Foreign property: -1,000,000 with 1,000,000 disallowed depreciation -> effective 0
    // Domestic property: +800,000
    // Combined before blue-filer: +800,000
    // blueFilerDeduction: 650,000
    // Domestic property should show Blue-filer Deduction: -¥650,000
    const streams: IncomeStream[] = [
      {
        id: 're-dom',
        type: 'realEstate',
        amount: 800_000,
        location: 'domestic',
        foreignTax: 0,
      },
      {
        id: 're-for',
        type: 'realEstate',
        amount: -1_000_000,
        location: 'foreign',
        foreignTax: 0,
        foreignUsedBuildingDepreciation: 1_000_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650_000}
      />,
    );

    expect(screen.getByText(/Blue-filer Deduction: -¥650,000/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Disallowed Foreign Building Depreciation: \+¥1,000,000/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Blue-Filer Deduction \(青色申告特別控除\): -¥650,000/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥150,000/i)).toBeInTheDocument();
  });

  it('T13: displays pro-rata blue-filer deduction across multiple positive real estate streams', () => {
    // Property 1: +600,000
    // Property 2: +400,000
    // Total positive = 1,000,000
    // blueFilerDeduction: 650,000
    // Property 1: round(650k * 600k / 1M) = 390,000
    // Property 2: 650k - 390k = 260,000
    const streams: IncomeStream[] = [
      {
        id: 're-1',
        type: 'realEstate',
        amount: 600_000,
        location: 'domestic',
        foreignTax: 0,
      },
      {
        id: 're-2',
        type: 'realEstate',
        amount: 400_000,
        location: 'domestic',
        foreignTax: 0,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        blueFilerDeduction={650_000}
      />,
    );

    expect(screen.getByText(/Blue-filer Deduction: -¥390,000/i)).toBeInTheDocument();
    expect(screen.getByText(/Blue-filer Deduction: -¥260,000/i)).toBeInTheDocument();
  });
});

describe('IncomeDetailsModal - Commuting Allowance', () => {
  it('displays Commuting Allowance in the Employment Income section', () => {
    const streams: IncomeStream[] = [
      {
        id: 'commute-1',
        type: 'commutingAllowance',
        amount: 20000,
        frequency: 'monthly',
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    // Section title "Employment Income (給与所得)" should be present
    expect(screen.getByText('Employment Income (給与所得)')).toBeInTheDocument();

    // Separate "Commuting Allowance" section title should NOT be present
    expect(screen.queryByText('Commuting Allowance (通勤手当)')).not.toBeInTheDocument();

    // Should check for the amount
    expect(screen.getByText('¥20,000')).toBeInTheDocument();

    // Should check for the description "Monthly"
    expect(screen.getByText('Monthly')).toBeInTheDocument();

    // Should check for the annual calculation hint
    expect(screen.getByText(/\(Annual: ¥240,000\)/i)).toBeInTheDocument();
  });

  it('validates commuting allowance limit', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[]}
        onStreamsChange={handleStreamsChange}
      />,
    );

    // Choose Commuting Allowance from the employment-income type menu
    await user.click(screen.getByRole('button', { name: /add employment income/i }));
    await user.click(screen.getByRole('menuitem', { name: /commuting allowance/i }));

    // Select Frequency: Monthly
    const frequencySelect = screen.getByLabelText(/Frequency/i);
    await user.click(frequencySelect);
    await user.click(screen.getByRole('option', { name: /1 Month/i }));

    // Enter amount > 150,000
    const amountInput = screen.getByLabelText('Allowance Amount');

    // Verify initial helper text is present
    expect(screen.getByText(/Commuting allowance up to ¥150,000 per month/i)).toBeInTheDocument();

    await user.clear(amountInput);
    await user.type(amountInput, '200000');

    // Click Add
    await user.click(screen.getByRole('button', { name: 'Add' }));

    // Check for error message
    await waitFor(() => {
      expect(screen.getByText(/exceed ¥150,000\/month/i)).toBeInTheDocument();
    });

    expect(handleStreamsChange).not.toHaveBeenCalled();
  });

  it('disables Commuting Allowance option if one already exists', async () => {
    const user = userEvent.setup();
    const streams: IncomeStream[] = [
      {
        id: 'commute-1',
        type: 'commutingAllowance',
        amount: 20000,
        frequency: 'monthly',
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    // The Commuting Allowance entry of the employment-income type menu is disabled
    await user.click(screen.getByRole('button', { name: /add employment income/i }));
    const option = screen.getByRole('menuitem', { name: /commuting allowance/i });

    expect(option).toHaveAttribute('aria-disabled', 'true');
    expect(option).toHaveTextContent(/Already added/);
  });
});

describe('IncomeDetailsModal - Stock Compensation', () => {
  it('keeps Stock-Based Compensation option enabled and allows adding multiple streams', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();
    const streams: IncomeStream[] = [
      {
        id: 'stock-1',
        type: 'stockCompensation',
        amount: 1_000_000,
        issuerDomicile: 'foreign',
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={handleStreamsChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /add employment income/i }));
    const stockOption = screen.getByRole('menuitem', { name: /stock-based compensation/i });

    expect(stockOption).not.toHaveAttribute('aria-disabled', 'true');

    await user.click(stockOption);

    const amountInput = screen.getByRole('textbox', { name: /gross income/i });
    await user.clear(amountInput);
    await user.type(amountInput, '500000');

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(handleStreamsChange).toHaveBeenCalledWith([
      streams[0],
      expect.objectContaining({
        type: 'stockCompensation',
        amount: 500000,
        issuerDomicile: 'foreign',
      }),
    ]);
  });
});

describe('IncomeDetailsModal - Public Pension', () => {
  it('allows adding public pension income', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[]}
        onStreamsChange={handleStreamsChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /add public pension/i }));

    // The gross-amount guidance and non-taxable pension warning are shown
    expect(screen.getByText(/What Counts as Public Pension/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /公的年金等の課税関係/ })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1600.htm',
    );

    const amountInput = screen.getByRole('textbox', { name: /annual gross pension income/i });
    await user.clear(amountInput);
    await user.type(amountInput, '2400000');

    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(handleStreamsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        type: 'publicPension',
        amount: 2400000,
      }),
    ]);
  });

  it('displays public pension streams in their own section with a PENSION chip and subtotal', () => {
    const streams: IncomeStream[] = [
      {
        id: 'p1',
        type: 'publicPension',
        payerDomicile: 'domestic',
        foreignTax: 0,
        amount: 1_800_000,
      },
      {
        id: 'p2',
        type: 'publicPension',
        payerDomicile: 'domestic',
        foreignTax: 0,
        amount: 600_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Public Pension Income (公的年金等)')).toBeInTheDocument();
    expect(screen.getAllByText('PENSION')).toHaveLength(2);
    expect(screen.getByText('Subtotal: ¥2,400,000')).toBeInTheDocument();
    // The header total counts pension income at face value.
    expect(screen.getByText('Total: ¥2,400,000')).toBeInTheDocument();
  });

  it('keeps the Public Pension option enabled when a pension stream already exists', async () => {
    const streams: IncomeStream[] = [
      {
        id: 'p1',
        type: 'publicPension',
        payerDomicile: 'domestic',
        foreignTax: 0,
        amount: 1_800_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: /add public pension/i })).toBeEnabled();
  });

  it('shows the deduction and net alongside the group subtotal, over the combined gross', () => {
    const streams: IncomeStream[] = [
      {
        id: 'p1',
        type: 'publicPension',
        payerDomicile: 'domestic',
        foreignTax: 0,
        amount: 1_800_000,
      },
      {
        id: 'p2',
        type: 'publicPension',
        payerDomicile: 'domestic',
        foreignTax: 0,
        amount: 600_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        netPublicPensionIncome={1_300_000}
      />,
    );

    // ¥2,400,000 combined gross − the ¥1,100,000 deduction the caller's net implies.
    expect(screen.getByText('Subtotal: ¥2,400,000')).toBeInTheDocument();
    expect(
      screen.getByText(/Public Pension Deduction \(公的年金等控除\): -¥1,100,000/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Public Pension Income: ¥1,300,000/)).toBeInTheDocument();
  });

  it('still shows the breakdown when the deduction covers the whole pension', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'p1',
            type: 'publicPension',
            payerDomicile: 'domestic',
            foreignTax: 0,
            amount: 1_100_000,
          },
        ]}
        onStreamsChange={() => {}}
        netPublicPensionIncome={0}
      />,
    );

    expect(
      screen.getByText(/Public Pension Deduction \(公的年金等控除\): -¥1,100,000/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Public Pension Income: ¥0/)).toBeInTheDocument();
  });

  it('shows only the gross subtotal when no net pension income is supplied', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'p1',
            type: 'publicPension',
            payerDomicile: 'domestic',
            foreignTax: 0,
            amount: 2_400_000,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Subtotal: ¥2,400,000')).toBeInTheDocument();
    expect(screen.queryByText(/公的年金等控除/)).not.toBeInTheDocument();
  });
});

describe('IncomeDetailsModal - Investment Income', () => {
  it('lists all four investment types in the category menu and opens the form for the chosen one', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[]}
        onStreamsChange={handleStreamsChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /add investment income/i }));
    const menu = screen.getByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent),
    ).toEqual([
      'Withholding Designated Account特定口座（源泉徴収あり）',
      'Capital GainsOther accounts',
      'DividendsOther accounts or direct payout',
      'InterestOutside a designated withholding account',
    ]);

    await user.click(within(menu).getByRole('menuitem', { name: /^dividends/i }));

    expect(screen.getByRole('heading', { name: 'Add Dividends' })).toBeInTheDocument();

    const amountInput = screen.getByRole('textbox', { name: /gross dividends/i });
    await user.clear(amountInput);
    await user.type(amountInput, '300000');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(handleStreamsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: false,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300000,
      }),
    ]);
  });

  it('displays the withheld-tax footer and net investment income alongside the subtotal', () => {
    const streams: IncomeStream[] = [
      {
        id: 'a1',
        type: 'withholdingAccount',
        capitalGains: 1_000_000,
        dividends: 200_000,
        foreignDividends: 0,
        foreignTax: 0,
        reportsCapitalGains: false,
        reportsDividends: false,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        investmentIncome={{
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
        }}
      />,
    );

    expect(screen.getByText('Subtotal: ¥1,200,000')).toBeInTheDocument();
    expect(
      screen.getByText(/Withheld only: ¥1,200,000 − ¥243,780 tax = ¥956,220/),
    ).toBeInTheDocument();
    // The title bar carries the total alone; the investment figure lives on its group.
    expect(screen.queryByText(/^Investment: /)).not.toBeInTheDocument();
  });

  it('names the taxed amount in the footer when a loss in one account leaves it above the net received', () => {
    // Received net: −18,000 + 8,000 + 10,000 = 0. Taxed: account 2's 10,000 only, since the loss in
    // account 1 cannot reach it. Tax 1,531 + 500 = 2,031, so 0 − 2,031 = −2,031.
    const streams: IncomeStream[] = [
      {
        id: 'a1',
        type: 'withholdingAccount',
        capitalGains: -18_000,
        dividends: 8_000,
        foreignDividends: 0,
        foreignTax: 0,
        reportsCapitalGains: false,
        reportsDividends: false,
      },
      {
        id: 'a2',
        type: 'withholdingAccount',
        capitalGains: 0,
        dividends: 10_000,
        foreignDividends: 0,
        foreignTax: 0,
        reportsCapitalGains: false,
        reportsDividends: false,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        investmentIncome={{
          withheld: {
            accounts: [
              { position: 1, capitalGains: -18_000, dividends: 8_000, base: 0 },
              { position: 2, capitalGains: 0, dividends: 10_000, base: 10_000 },
            ],
            dividends: 0,
            interest: 0,
            received: 0,
            taxedAmount: 10_000,
            tax: { national: 1_531, residence: 500, total: 2_031 },
          },
        }}
      />,
    );

    expect(
      screen.getByText('Withheld only: ¥0 − ¥2,031 tax on ¥10,000 = -¥2,031'),
    ).toBeInTheDocument();
  });

  it("shows an account's card total, its sales/dividends caption, and its per-flag description", () => {
    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: -500_000,
            dividends: 800_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: false,
            reportsDividends: false,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('¥300,000')).toBeInTheDocument();
    // Each figure is its own unbreakable span, so a narrow card breaks at the separator.
    expect(screen.getByText('Sales -¥500,000')).toBeInTheDocument();
    expect(screen.getByText('Dividends ¥800,000')).toBeInTheDocument();
    expect(screen.getByText('Withheld only')).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: -500_000,
            dividends: 800_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: true,
            reportsDividends: true,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Reported')).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: 500_000,
            dividends: 0,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: true,
            reportsDividends: false,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Sales reported')).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: 0,
            dividends: 300_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: false,
            reportsDividends: true,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Dividends reported')).toBeInTheDocument();
  });

  it('displays Reported for withholding accounts and dividends when minimum tax applies to the calculation inputs', async () => {
    const user = userEvent.setup();
    const handleStreamsChange = vi.fn();
    const streams: IncomeStream[] = [
      {
        id: 'cg1',
        type: 'capitalGains',
        amount: 2_000_000_000,
        shareType: 'listed',
        account: 'domesticNoWithholding',
      },
      {
        id: 'a1',
        type: 'withholdingAccount',
        capitalGains: 1_000_000,
        dividends: 500_000,
        foreignDividends: 0,
        foreignTax: 0,
        reportsCapitalGains: false,
        reportsDividends: false,
      },
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: false,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300_000,
      },
    ];

    const calculationInputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: streams,
      ageRange: 'age20to39',
      healthInsuranceProvider: 'KyokaiKenpo',
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2025,
    };

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={handleStreamsChange}
        calculationInputs={calculationInputs}
      />,
    );

    // Because calculationInputs triggers the minimum tax, the stream cards reflect 'Reported'
    expect(screen.queryByText('Withheld only')).not.toBeInTheDocument();
    expect(screen.getByText('Reported, no withholding')).toBeInTheDocument();
    expect(screen.getAllByText('Reported')).toHaveLength(2);

    // Clicking edit on the withholding account opens the form with forced reporting under minimum tax
    const editButtons = screen.getAllByRole('button', { name: /edit income/i });

    // Edit button for withholding account (second stream)
    expect(editButtons[1]).toBeDefined();

    await user.click(editButtons[1]!);

    expect(
      screen.getByRole('heading', { name: 'Edit Withholding Designated Account' }),
    ).toBeInTheDocument();

    const salesGroup = within(screen.getByRole('group', { name: 'Sales' }));

    expect(salesGroup.getByRole('button', { name: 'Withheld only' })).toBeDisabled();
    expect(salesGroup.getByRole('button', { name: 'Reported' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getAllByText(MINIMUM_TAX_REPORTING_NOTE)).toHaveLength(2);
  });

  it('offers the reported-dividends election for an account whose dividends are reported', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: 0,
            dividends: 300_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: false,
            reportsDividends: true,
          },
        ]}
        onStreamsChange={() => {}}
        onReportedDividendsTaxationChange={() => {}}
      />,
    );

    expect(screen.getByRole('group', { name: 'Reported dividends taxation' })).toBeInTheDocument();
  });

  it('describes each entry by its election and account, and footers the reported total without a withheld line', () => {
    const streams: IncomeStream[] = [
      {
        id: 'g1',
        type: 'capitalGains',
        shareType: 'listed',
        account: 'foreign',
        amount: -100_000,
      },
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: true,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        investmentIncome={{
          reported: {
            separate: {
              gross: { capitalGains: -100_000, dividends: 300_000 },
              lossOffsetAgainstDividends: 0,
              unabsorbedQualifyingLoss: 0,
              nonQualifyingLoss: 100_000,
              netIncome: { capitalGains: 0, dividends: 300_000 },
              taxable: { capitalGains: 0, dividends: 300_000 },
              nationalIncomeTaxBase: 45_000,
            },
          },
        }}
      />,
    );

    expect(screen.getByText('Reported, foreign account')).toBeInTheDocument();
    expect(screen.getByText('Reported')).toBeInTheDocument();
    expect(screen.getByText('Subtotal: ¥200,000')).toBeInTheDocument();
    expect(screen.getByText(/Reported on the return: ¥200,000/)).toBeInTheDocument();
    expect(screen.queryByText(/Withheld only:/)).not.toBeInTheDocument();
  });

  it('describes each dividend by whether it is reported, without the election, and footers the reported total', () => {
    // The election is one for every reported dividend (措法8条の4②), shown once on the group,
    // so an entry says only whether it is on the return.
    const streams: IncomeStream[] = [
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: true,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 400_000,
      },
      {
        id: 'd2',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: false,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300_000,
      },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        reportedDividendsTaxation="aggregate"
        investmentIncome={{
          withheld: {
            accounts: [],
            dividends: 300_000,
            interest: 0,
            received: 300_000,
            taxedAmount: 300_000,
            tax: { national: 45_945, residence: 15_000, total: 60_945 },
          },
          reported: { aggregate: { dividends: 400_000, interest: 0 } },
        }}
      />,
    );

    expect(screen.getByText('Reported')).toBeInTheDocument();
    expect(screen.getByText('Withheld only')).toBeInTheDocument();
    expect(screen.queryByText(/aggregate|separate/i)).not.toBeInTheDocument();
    expect(screen.getByText('Subtotal: ¥700,000')).toBeInTheDocument();
    expect(
      screen.getByText(/Withheld only: ¥300,000 − ¥60,945 tax = ¥239,055/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Reported on the return: ¥400,000/)).toBeInTheDocument();
    expect(screen.queryByText(/Reported on the return: ¥300,000/)).not.toBeInTheDocument();
  });

  it('marks interest paid outside Japan and footers it as reported on the return', () => {
    // Interest paid in Japan is settled by withholding and carries no description; interest paid
    // outside Japan goes on the return, so it joins the reported total.
    const streams: IncomeStream[] = [
      { id: 'i1', type: 'interest', payerDomicile: 'domestic', amount: 50_000, foreignTax: 0 },
      { id: 'i2', type: 'interest', payerDomicile: 'foreign', amount: 100_000, foreignTax: 0 },
    ];

    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        investmentIncome={{
          withheld: {
            accounts: [],
            dividends: 0,
            interest: 50_000,
            received: 50_000,
            taxedAmount: 50_000,
            tax: { national: 7_657, residence: 2_500, total: 10_157 },
          },
          reported: { aggregate: { dividends: 0, interest: 100_000 } },
        }}
      />,
    );

    expect(screen.getAllByText('Paid outside Japan')).toHaveLength(1);
    expect(screen.getByText('Subtotal: ¥150,000')).toBeInTheDocument();
    expect(screen.getByText(/Withheld only: ¥50,000 − ¥10,157 tax = ¥39,843/)).toBeInTheDocument();
    expect(screen.getByText(/Reported on the return: ¥100,000/)).toBeInTheDocument();
  });

  it('offers the election for the reported dividends as one control for the group', async () => {
    const user = userEvent.setup();
    const onReportedDividendsTaxationChange = vi.fn();
    const withheldOnly: IncomeStream[] = [
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: false,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300_000,
      },
    ];
    const reported: IncomeStream[] = [
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: true,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 300_000,
      },
      {
        id: 'd2',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: false,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 200_000,
      },
    ];

    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={withheldOnly}
        onStreamsChange={() => {}}
        onReportedDividendsTaxationChange={onReportedDividendsTaxationChange}
      />,
    );

    // With no reported dividend there is nothing the election applies to.
    expect(screen.queryByRole('group', { name: 'Reported dividends taxation' })).toBeNull();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={reported}
        onStreamsChange={() => {}}
        onReportedDividendsTaxationChange={onReportedDividendsTaxationChange}
      />,
    );
    const group = screen.getByRole('group', { name: 'Reported dividends taxation' });

    expect(within(group).getByRole('button', { name: 'Separate' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The statutory notes sit behind the label's tooltip rather than under the control.
    expect(
      screen.getByRole('button', { name: 'reported dividends taxation info' }),
    ).toBeInTheDocument();

    await user.click(within(group).getByRole('button', { name: 'Aggregate' }));

    expect(onReportedDividendsTaxationChange).toHaveBeenCalledWith('aggregate');

    // Without a way to change it the election is not offered, and the entries still say which
    // election they follow.
    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={reported}
        onStreamsChange={() => {}}
        reportedDividendsTaxation="aggregate"
      />,
    );

    expect(screen.queryByRole('group', { name: 'Reported dividends taxation' })).toBeNull();
    expect(screen.getByText('Reported')).toBeInTheDocument();
    expect(screen.getByText('Withheld only')).toBeInTheDocument();
  });

  it('offers the reporting planner with calculation inputs and a listed-share entry, computing it on expand', async () => {
    const user = userEvent.setup();
    const streams: IncomeStream[] = [
      { id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' },
      {
        id: 'd1',
        type: 'dividends',
        shareType: 'listed',
        paymentChannel: 'domestic',
        isReported: true,
        issuerDomicile: 'domestic',
        foreignTax: 0,
        amount: 1_000_000,
      },
    ];
    const calculationInputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: streams,
      ageRange: 'age20to39',
      healthInsuranceProvider: 'KyokaiKenpo',
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
        calculationInputs={calculationInputs}
      />,
    );

    const toggle = screen.getByRole('button', { name: /optimize reporting options/i });

    expect(screen.queryByText('Current')).not.toBeInTheDocument();

    await user.click(toggle);

    // The engine tests' three elections, now rows instead of columns: 申告不要 (withheld only)
    // kept 4,739,798, 申告分離課税 (Current, the election in force, and the "all reported"
    // row) kept 4,739,848, 総合課税 kept 4,748,648 — the best of the four, so it is also Best.
    expect(await screen.findByText('Current')).toBeInTheDocument();
    expect(screen.getAllByText('Best').length).toBeGreaterThan(0);
    expect(screen.getByText('¥4,739,798')).toBeInTheDocument();
    expect(screen.getAllByText('¥4,739,848')).not.toHaveLength(0);
    expect(screen.getAllByText('¥4,748,648')).not.toHaveLength(0);
    expect(screen.getByText(/配当控除, not supported yet/)).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={() => {}}
      />,
    );

    expect(
      screen.queryByRole('button', { name: /optimize reporting options/i }),
    ).not.toBeInTheDocument();
  });

  it('shows only the gross subtotal when no investmentIncome prop is supplied', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'd1',
            type: 'dividends',
            shareType: 'listed',
            paymentChannel: 'domestic',
            isReported: false,
            issuerDomicile: 'domestic',
            foreignTax: 0,
            amount: 200_000,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Subtotal: ¥200,000')).toBeInTheDocument();
    expect(screen.queryByText(/Withheld only:/)).not.toBeInTheDocument();
  });

  it('omits the header Investment caption when there is no investment income', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[{ id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' }]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.queryByText(/Investment:/)).not.toBeInTheDocument();
  });
});

describe('IncomeDetailsModal - Foreign tax', () => {
  const foreignDividend: IncomeStream = {
    id: 'd1',
    type: 'dividends',
    shareType: 'listed',
    paymentChannel: 'domestic',
    isReported: false,
    issuerDomicile: 'foreign',
    foreignTax: 100_000,
    amount: 1_000_000,
  };

  it('takes the foreign tax off in the withheld-only footer before the Japanese tax', () => {
    // Case B of the engine tests: 1,000,000 − 100,000 = 900,000 taxed at 20.315%, 137,835 +
    // 45,000 = 182,835; 1,000,000 − 100,000 − 182,835 = 717,165.
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[foreignDividend]}
        onStreamsChange={() => {}}
        investmentIncome={{
          withheld: {
            accounts: [],
            dividends: 1_000_000,
            dividendsForeignTax: 100_000,
            interest: 0,
            received: 1_000_000,
            foreignTax: 100_000,
            taxedAmount: 900_000,
            tax: { national: 137_835, residence: 45_000, total: 182_835 },
          },
        }}
      />,
    );

    expect(
      screen.getByText(
        'Withheld only: ¥1,000,000 − ¥100,000 foreign tax − ¥182,835 tax = ¥717,165',
      ),
    ).toBeInTheDocument();
  });

  it('names the taxed amount when it differs from the amount after the foreign tax', () => {
    // Account 1: −500,000 + 800,000 − 50,000 foreign tax = 250,000 taxed, ⌊38,287.5⌋ + 12,500 =
    // 50,787. Account 2's lone −100,000 loss has nothing to net against, so the 200,000 received
    // less the 50,000 foreign tax, 150,000, is not the 250,000 taxed.
    const account = (
      id: string,
      capitalGains: number,
      dividends: number,
      foreignDividends: number,
      foreignTax: number,
    ): IncomeStream => ({
      id,
      type: 'withholdingAccount',
      capitalGains,
      dividends,
      foreignDividends,
      foreignTax,
      reportsCapitalGains: false,
      reportsDividends: false,
    });
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          account('a1', -500_000, 800_000, 500_000, 50_000),
          account('a2', -100_000, 0, 0, 0),
        ]}
        onStreamsChange={() => {}}
        investmentIncome={{
          withheld: {
            accounts: [
              {
                position: 1,
                capitalGains: -500_000,
                dividends: 800_000,
                foreignTax: 50_000,
                base: 250_000,
              },
              { position: 2, capitalGains: -100_000, dividends: 0, base: 0 },
            ],
            dividends: 0,
            interest: 0,
            received: 200_000,
            foreignTax: 50_000,
            taxedAmount: 250_000,
            tax: { national: 38_287, residence: 12_500, total: 50_787 },
          },
        }}
      />,
    );

    // 200,000 − 50,000 = 150,000 ≠ 250,000 taxed; 150,000 − 50,787 = 99,213.
    expect(
      screen.getByText(
        'Withheld only: ¥200,000 − ¥50,000 foreign tax − ¥50,787 tax on ¥250,000 = ¥99,213',
      ),
    ).toBeInTheDocument();
  });

  it('describes a dividend from a foreign company and shows its foreign tax', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          foreignDividend,
          {
            id: 'i1',
            type: 'interest',
            payerDomicile: 'foreign',
            foreignTax: 10_000,
            amount: 100_000,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Withheld only, foreign company or fund')).toBeInTheDocument();
    expect(screen.getByText('Foreign tax ¥100,000')).toBeInTheDocument();
    expect(screen.getByText('Foreign tax ¥10,000')).toBeInTheDocument();
  });

  it("adds an account's foreign dividends and foreign tax to its caption", () => {
    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: 0,
            dividends: 800_000,
            foreignDividends: 500_000,
            foreignTax: 50_000,
            reportsCapitalGains: false,
            reportsDividends: false,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Foreign dividends ¥500,000')).toBeInTheDocument();
    expect(screen.getByText('Foreign tax ¥50,000')).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'a1',
            type: 'withholdingAccount',
            capitalGains: 0,
            dividends: 800_000,
            foreignDividends: 0,
            foreignTax: 0,
            reportsCapitalGains: false,
            reportsDividends: false,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.queryByText(/Foreign dividends/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Foreign tax/)).not.toBeInTheDocument();
  });

  it('describes a pension from a foreign system and shows its foreign tax', () => {
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          {
            id: 'p1',
            type: 'publicPension',
            payerDomicile: 'foreign',
            foreignTax: 100_000,
            amount: 2_000_000,
          },
          {
            id: 'p2',
            type: 'publicPension',
            payerDomicile: 'domestic',
            foreignTax: 0,
            amount: 1_500_000,
          },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getAllByText('Foreign system')).toHaveLength(1);
    expect(screen.getAllByText(/^Foreign tax/)).toHaveLength(1);
    expect(screen.getByText('Foreign tax ¥100,000')).toBeInTheDocument();
  });
});

describe('IncomeDetailsModal - Adding from each section', () => {
  const salary: IncomeStream = { id: 's1', type: 'salary', amount: 5000000, frequency: 'annual' };

  const renderModal = (streams: IncomeStream[] = [salary]) =>
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={streams}
        onStreamsChange={vi.fn()}
      />,
    );

  it('shows every income classification with its own add button, even when empty', () => {
    renderModal([]);

    for (const heading of [
      'Employment Income (給与所得)',
      'Business & Real Estate Income (事業・不動産所得)',
      'Miscellaneous & Temporary Income (雑所得・一時所得)',
      'Public Pension Income (公的年金等)',
    ]) {
      expect(screen.getByText(heading)).toBeInTheDocument();
    }
    for (const label of [
      /add employment income/i,
      /add business \/ real estate income/i,
      /add miscellaneous \/ temporary income/i,
      /add public pension/i,
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    expect(screen.queryByText(/Subtotal:/)).not.toBeInTheDocument();
  });

  it('lists the types of a multi-type section in a menu and opens the form for the chosen one', async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole('button', { name: /add employment income/i }));

    const menu = screen.getByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent),
    ).toEqual(['Salary', 'Bonus', 'Commuting Allowance', 'Stock-Based Compensation']);

    await user.click(within(menu).getByRole('menuitem', { name: /bonus/i }));

    expect(screen.getByRole('heading', { name: 'Add Bonus' })).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens the form directly for a single-type section', async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole('button', { name: /add public pension/i }));

    expect(screen.getByRole('heading', { name: 'Add Public Pension' })).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: /annual gross pension income/i }),
    ).toBeInTheDocument();
  });

  it('lists Miscellaneous and Temporary in the Miscellaneous & Temporary Income menu and renders temporary cards and subtotal footer', async () => {
    const user = userEvent.setup();
    const onStreamsChange = vi.fn();
    render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          salary,
          { id: 't1', type: 'temporary', grossReceipts: 5_000_000, directExpenses: 3_500_000 },
          { id: 't2', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 1_500_000 },
        ]}
        onStreamsChange={onStreamsChange}
      />,
    );

    expect(
      screen.getByText('Receipts ¥5,000,000 · Direct expenses ¥3,500,000'),
    ).toBeInTheDocument();
    expect(screen.getByText('Subtotal: ¥1,000,000')).toBeInTheDocument();
    expect(
      screen.getByText('Temporary Income Special Deduction (特別控除): -¥500,000'),
    ).toBeInTheDocument();
    expect(screen.getByText('Taxable Temporary Income (½): ¥250,000')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: /add miscellaneous \/ temporary income/i }),
    );
    const menu = screen.getByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map(item => item.textContent),
    ).toEqual(['Miscellaneous雑所得', 'Temporary一時所得']);

    await user.click(within(menu).getByRole('menuitem', { name: /temporary/i }));

    expect(screen.getByRole('heading', { name: 'Add Temporary' })).toBeInTheDocument();
  });

  it('omits expenses subtitle when direct expenses are ¥0 and shows loss isolation footer for net temporary losses', () => {
    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          salary,
          { id: 't1', type: 'temporary', grossReceipts: 300_000, directExpenses: 0 },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.queryByText(/Direct expenses/)).not.toBeInTheDocument();
    expect(screen.getByText('Taxable Temporary Income (½): ¥0')).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          salary,
          { id: 't2', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 1_500_000 },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Subtotal: -¥500,000')).toBeInTheDocument();
    expect(screen.getByText('Taxable Temporary Income (½): ¥0')).toBeInTheDocument();
    expect(
      screen.getByText('Temporary income losses cannot offset other income'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Temporary Income Special Deduction/)).not.toBeInTheDocument();
  });

  it('separates Miscellaneous Subtotal from Temporary Income when both are present and shows ordinary loss offset', () => {
    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          salary,
          { id: 'm1', type: 'miscellaneous', amount: 800_000 },
          { id: 't1', type: 'temporary', grossReceipts: 1_000_000, directExpenses: 1_500_000 },
        ]}
        onStreamsChange={() => {}}
      />,
    );

    expect(screen.getByText('Miscellaneous Subtotal: ¥800,000')).toBeInTheDocument();
    expect(screen.queryByText('Subtotal: ¥300,000')).not.toBeInTheDocument();
    expect(screen.getByText('Temporary Income (before deduction): -¥500,000')).toBeInTheDocument();
    expect(screen.getByText('Taxable Temporary Income (½): ¥0')).toBeInTheDocument();
    expect(
      screen.getByText('Temporary income losses cannot offset other income'),
    ).toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[
          { id: 'b1', type: 'business', amount: -400_000 },
          { id: 't2', type: 'temporary', grossReceipts: 1_500_000, directExpenses: 0 },
        ]}
        onStreamsChange={() => {}}
        temporaryIncomeLossOffset={400_000}
      />,
    );

    expect(screen.getByText('Subtotal: ¥1,500,000')).toBeInTheDocument();
    expect(
      screen.getByText('Temporary Income Special Deduction (特別控除): -¥500,000'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ordinary Loss Offset (損益通算): -¥400,000')).toBeInTheDocument();
    expect(screen.getByText('Taxable Temporary Income (½): ¥300,000')).toBeInTheDocument();
  });

  it('keeps the type fixed while editing', async () => {
    const user = userEvent.setup();
    renderModal();
    await user.click(screen.getByRole('button', { name: /edit income/i }));

    expect(screen.getByRole('heading', { name: 'Edit Salary' })).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /income\/benefit type/i }),
    ).not.toBeInTheDocument();
  });

  it('reopens on the list after closing part-way through an add', async () => {
    const user = userEvent.setup();
    const { rerender } = renderModal();
    await user.click(screen.getByRole('button', { name: /add public pension/i }));
    await user.click(screen.getByRole('textbox', { name: /annual gross pension income/i }));
    await user.keyboard('{Escape}');

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[salary]}
        onStreamsChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /add public pension/i })).toBeInTheDocument();
  });

  it('shows year-aware blue-filer deduction tiers (¥550k in 2026, ¥750k in 2027)', async () => {
    const user = userEvent.setup();
    const onBlueFilerChange = vi.fn();
    const businessStream: IncomeStream = { id: 'b1', type: 'business', amount: 3_000_000 };
    const baseCalcInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [businessStream],
      ageRange: 'age20to39' as const,
      region: 'Tokyo',
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    };

    const { rerender } = render(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[businessStream]}
        onStreamsChange={() => {}}
        blueFilerDeduction={550_000}
        onBlueFilerDeductionChange={onBlueFilerChange}
        calculationInputs={baseCalcInputs}
      />,
    );

    expect(screen.getByRole('button', { name: '¥550k' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '¥650k' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '¥750k' })).not.toBeInTheDocument();

    rerender(
      <IncomeDetailsModal
        open={true}
        onClose={() => {}}
        streams={[businessStream]}
        onStreamsChange={() => {}}
        blueFilerDeduction={750_000}
        onBlueFilerDeductionChange={onBlueFilerChange}
        calculationInputs={{ ...baseCalcInputs, incomeYear: 2027 }}
      />,
    );

    expect(screen.queryByRole('button', { name: '¥550k' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '¥650k' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '¥750k' })).toBeInTheDocument();
    expect(
      screen.getByText(/Blue-Filer Deduction \(青色申告特別控除\): -¥750,000/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Net Business & Real Estate Income: ¥2,250,000/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '¥650k' }));

    expect(onBlueFilerChange).toHaveBeenCalledWith(650_000);
  });
});
