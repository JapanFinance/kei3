// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, fireEvent } from '@testing-library/react';

import { SpinnerNumberField } from '../components/ui/SpinnerNumberField';

describe('SpinnerNumberField', () => {
  it('renders with initial value and formats numbers with commas and yen symbol', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={123456} onChange={mockOnChange} label="Test Amount" />);

    const input = screen.getByLabelText('Test Amount');

    expect(input).toBeInTheDocument();

    // The input should display the formatted value with commas and yen symbol
    expect(input.getAttribute('value')).toBe('¥123,456');
  });

  it('calls onChange with numeric value when user types', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={0} onChange={mockOnChange} label="Test Amount" />);

    const input = screen.getByLabelText('Test Amount');

    // Simulate user typing
    fireEvent.change(input, { target: { value: '¥789,000' } });

    // onChange should be called with the numeric value
    expect(mockOnChange).toHaveBeenCalledWith(789000);
  });

  it('does not report a change of the value prop back through onChange', () => {
    const mockOnChange = vi.fn();

    const { rerender } = render(
      <SpinnerNumberField value={100000} onChange={mockOnChange} label="Test Amount" />,
    );
    rerender(<SpinnerNumberField value={250000} onChange={mockOnChange} label="Test Amount" />);

    expect(screen.getByLabelText('Test Amount').getAttribute('value')).toBe('¥250,000');
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  it('still reports a value prop below min as the clamped value', () => {
    const mockOnChange = vi.fn();

    const { rerender } = render(
      <SpinnerNumberField value={1000} onChange={mockOnChange} label="Test Amount" min={500} />,
    );
    rerender(
      <SpinnerNumberField value={100} onChange={mockOnChange} label="Test Amount" min={500} />,
    );

    expect(mockOnChange).toHaveBeenCalledExactlyOnceWith(500);
  });

  it('handles up and down arrow keys for increment/decrement', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField
        value={100000}
        onChange={mockOnChange}
        label="Test Amount"
        step={10000}
      />,
    );

    const input = screen.getByLabelText('Test Amount');

    // Test arrow up - should increment by step
    fireEvent.keyDown(input, { key: 'ArrowUp' });

    expect(mockOnChange).toHaveBeenCalledWith(110000);

    // Test arrow down - should decrement by step
    fireEvent.keyDown(input, { key: 'ArrowDown' });

    expect(mockOnChange).toHaveBeenCalledWith(90000);
  });

  it('handles shift+arrow keys for larger increments', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField
        value={100000}
        onChange={mockOnChange}
        label="Test Amount"
        step={10000}
        shiftStep={100000}
      />,
    );

    const input = screen.getByLabelText('Test Amount');

    // Test shift+arrow up - should increment by shiftStep
    fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });

    expect(mockOnChange).toHaveBeenCalledWith(200000);
  });

  it('prevents negative values when using arrow keys', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField
        value={5000}
        onChange={mockOnChange}
        label="Test Amount Near Min"
        step={10000}
      />,
    );

    const input = screen.getByLabelText('Test Amount Near Min');

    // Test arrow down near min - should cap at 0 (not go negative)
    fireEvent.keyDown(input, { key: 'ArrowDown' });

    expect(mockOnChange).toHaveBeenCalledWith(0);
  });

  it('handles spinner button clicks for increment/decrement', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField value={100000} onChange={mockOnChange} label="Test Amount" step={5000} />,
    );

    const upButton = screen.getByRole('button', { name: 'Increase Test Amount' });
    const downButton = screen.getByRole('button', { name: 'Decrease Test Amount' });

    // Test up button click
    fireEvent.click(upButton);

    expect(mockOnChange).toHaveBeenCalledWith(105000);

    // Test down button click
    fireEvent.click(downButton);

    expect(mockOnChange).toHaveBeenCalledWith(95000);
  });

  it('hides spinner buttons when hideSpinner is true', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField value={100000} onChange={mockOnChange} label="Test Amount" hideSpinner />,
    );

    expect(screen.queryByRole('button', { name: 'Increase Test Amount' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Decrease Test Amount' })).not.toBeInTheDocument();
  });

  it('displays yen symbol prefix in formatted input', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={1500000} onChange={mockOnChange} label="Test Amount" />);

    const input = screen.getByLabelText('Test Amount');

    // Should show formatted value with yen prefix
    expect(input.getAttribute('value')).toBe('¥1,500,000');
  });

  it('has inputMode="numeric" for mobile keyboard support', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={100000} onChange={mockOnChange} label="Test Amount" />);

    const input = screen.getByLabelText('Test Amount');

    // Should have inputMode="numeric" attribute for mobile keyboards
    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('uses inputMode="decimal" when decimalScale allows decimals', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={0} onChange={mockOnChange} label="Rate" decimalScale={3} />);

    const input = screen.getByLabelText('Rate');

    expect(input).toHaveAttribute('inputmode', 'decimal');
  });

  it('lets inputProps override the default inputMode', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField
        value={0}
        onChange={mockOnChange}
        label="Rate"
        decimalScale={3}
        inputProps={{ inputMode: 'numeric' }}
      />,
    );

    const input = screen.getByLabelText('Rate');

    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('drops the decimal places of an amount', () => {
    const mockOnChange = vi.fn();

    render(<SpinnerNumberField value={0} onChange={mockOnChange} label="Test Amount" />);

    fireEvent.change(screen.getByLabelText('Test Amount'), { target: { value: '¥300,000.5' } });

    expect(mockOnChange).toHaveBeenLastCalledWith(300000);
  });

  it('drops decimal places beyond decimalScale', () => {
    const mockOnChange = vi.fn();

    render(
      <SpinnerNumberField
        value={0}
        onChange={mockOnChange}
        label="Rate"
        prefix=""
        suffix="%"
        decimalScale={3}
      />,
    );

    fireEvent.change(screen.getByLabelText('Rate'), { target: { value: '5.0755%' } });

    expect(mockOnChange).toHaveBeenLastCalledWith(5.075);
  });
});
