// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TemporaryIncomeStreamForm } from '../components/TakeHomeCalculator/Income/forms/TemporaryIncomeStreamForm';

describe('TemporaryIncomeStreamForm', () => {
  const mockOnSave = vi.fn();
  const mockOnCancel = vi.fn();

  beforeEach(() => {
    mockOnSave.mockClear();
    mockOnCancel.mockClear();
  });

  it('renders gross receipts and direct expenses fields, guidance box, and official links', () => {
    render(<TemporaryIncomeStreamForm onSave={mockOnSave} onCancel={mockOnCancel} />);

    expect(screen.getByRole('heading', { name: 'Add Temporary' })).toBeInTheDocument();
    expect(screen.getByText(/Non-recurring income/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /gross receipts/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /direct expenses/i })).toBeInTheDocument();
    expect(screen.getByText(/¥500,000 annual special deduction/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Temporary income \(一時所得\)/i })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm',
    );
    expect(
      screen.getByRole('link', { name: /Internal offsetting within temporary income/i }),
    ).toHaveAttribute('href', 'https://www.nta.go.jp/law/shitsugi/shotoku/02/04.htm');
    expect(screen.getByRole('link', { name: /Life insurance maturity proceeds/i })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1755.htm',
    );
    expect(screen.getByRole('link', { name: /Quasi-financial products/i })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1520.htm',
    );
  });

  it('saves gross receipts and direct expenses and shows live net gain/loss preview', async () => {
    const user = userEvent.setup();
    render(<TemporaryIncomeStreamForm onSave={mockOnSave} onCancel={mockOnCancel} />);

    const receiptsInput = screen.getByRole('textbox', { name: /gross receipts/i });
    const expensesInput = screen.getByRole('textbox', { name: /direct expenses/i });

    await user.clear(receiptsInput);
    await user.type(receiptsInput, '5000000');
    await user.clear(expensesInput);
    await user.type(expensesInput, '3500000');

    expect(screen.getByText(/Net gain before special deduction:/)).toBeInTheDocument();
    expect(screen.getByText('¥1,500,000')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(mockOnSave).toHaveBeenCalledTimes(1);
    expect(mockOnSave).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'temporary',
        grossReceipts: 5_000_000,
        directExpenses: 3_500_000,
      }),
    );
  });

  it('blocks saving and shows validation error when direct expenses are entered with ¥0 receipts', async () => {
    const user = userEvent.setup();
    render(<TemporaryIncomeStreamForm onSave={mockOnSave} onCancel={mockOnCancel} />);

    const expensesInput = screen.getByRole('textbox', { name: /direct expenses/i });
    await user.clear(expensesInput);
    await user.type(expensesInput, '100000');

    expect(screen.getByText(/Net loss before special deduction:/)).toBeInTheDocument();
    expect(
      screen.getByText(/Direct expenses cannot be deducted when gross receipts are ¥0/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(mockOnSave).not.toHaveBeenCalled();
  });

  it('loads initial data for editing and preserves id on update', async () => {
    const user = userEvent.setup();
    render(
      <TemporaryIncomeStreamForm
        initialData={{
          id: 'temp-1',
          type: 'temporary',
          grossReceipts: 2_000_000,
          directExpenses: 800_000,
        }}
        onSave={mockOnSave}
        onCancel={mockOnCancel}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Edit Temporary' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /gross receipts/i })).toHaveValue('¥2,000,000');
    expect(screen.getByRole('textbox', { name: /direct expenses/i })).toHaveValue('¥800,000');

    await user.click(screen.getByRole('button', { name: /update/i }));

    expect(mockOnSave).toHaveBeenCalledWith({
      id: 'temp-1',
      type: 'temporary',
      grossReceipts: 2_000_000,
      directExpenses: 800_000,
    });
  });

  it('cancels without saving when Cancel is clicked', async () => {
    const user = userEvent.setup();
    render(<TemporaryIncomeStreamForm onSave={mockOnSave} onCancel={mockOnCancel} />);

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(mockOnCancel).toHaveBeenCalledTimes(1);
    expect(mockOnSave).not.toHaveBeenCalled();
  });
});
