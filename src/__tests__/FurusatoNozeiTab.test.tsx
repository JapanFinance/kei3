// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createTheme } from '@mui/material/styles';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import FurusatoNozeiTab from '../components/TakeHomeCalculator/tabs/FurusatoNozei/FurusatoNozeiTab';
import { DECLARATION_SPECIAL_CREDIT_RATIOS } from '../data/furusatoNozei';
import { percentTo, Rate } from '../data/rate';
import type {
  ForeignTaxCreditResult,
  HighIncomeMinimumTaxResult,
  HomeLoanTaxCreditResult,
} from '../types/deductionsAndCredits';
import type { TakeHomeResultsWithFurusato } from '../types/tax';
import {
  makeFurusatoNozeiDetails,
  makeResidenceTaxDetails,
  makeTakeHomeResults,
} from './fixtures/takeHomeResults';

const mockMinimumTax: HighIncomeMinimumTaxResult = {
  baselineIncome: 353_560_000,
  threshold: 165_000_000,
  taxableExcess: 188_560_000,
  rate: percentTo(1)(30),
  taxOnExcess: 56_568_000,
  baselineIncomeTax: 53_788_526,
  additionalIncomeTax: 2_779_474,
  additionalReconstructionSurtax: 58_368,
  totalAdditionalTax: 2_837_842,
};

vi.mock('@mui/material/useMediaQuery', () => ({
  default: vi.fn(() => false),
}));

vi.mock('../components/ui/Tooltips', () => ({
  SimpleTooltip: () => <div data-testid="info-tooltip" />,
  DetailedTooltip: ({
    title,
    children,
    icon,
    iconAriaLabel,
  }: {
    title: string;
    children: React.ReactNode;
    icon?: React.ReactNode;
    iconAriaLabel?: string;
  }) => (
    <span data-testid="detail-info-tooltip" title={title} aria-label={iconAriaLabel}>
      {icon && <span data-testid="detail-info-tooltip-icon">{icon}</span>}
      {title && <span data-testid="detail-info-tooltip-title">{title}</span>}
      {children}
    </span>
  ),
}));

const mockForeignTaxCredit: ForeignTaxCreditResult = {
  foreignTax: 50_000,
  foreignSourceIncome: 500_000,
  adjustedForeignSourceIncome: 500_000,
  totalIncome: 5_000_000,
  incomeTax: 100_000,
  limit: { incomeTax: 40_000, reconstructionSurtax: 840, prefecture: 3_000, city: 6_000 },
  credit: { incomeTax: 40_000, reconstructionSurtax: 840, prefecture: 3_000, city: 6_000 },
  statutoryExcess: 160,
  unabsorbedResidenceCredit: 0,
  uncreditedTax: 160,
};

const mockHomeLoanCredit: HomeLoanTaxCreditResult = {
  availableCredit: 100_000,
  appliedToIncomeTax: 100_000,
  appliedToResidenceTax: 0,
  unusedCredit: 0,
  warnings: [],
};

describe('FurusatoNozeiTab Cost Breakdown Layout', () => {
  it('renders signed reductions and keeps Residence Tax Reduction sub-rows collapsed by default', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      residenceTax: makeResidenceTaxDetails({
        cityProportion: percentTo(1)(60),
        prefecturalProportion: percentTo(1)(40),
      }),
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 77_000,
        incomeTaxReduction: 7_600,
        residenceTaxDonationBasicDeduction: 7_500,
        residenceTaxSpecialDeduction: 59_800,
        residenceTaxReduction: 67_300,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('Cost Breakdown')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Donation Amount' })).toBeInTheDocument();
    expect(screen.queryByText('Total Tax Reduction')).not.toBeInTheDocument();
    expect(screen.getByText('-¥7,600')).toBeInTheDocument();
    expect(screen.getByText('-¥67,300')).toBeInTheDocument();
    expect(screen.getByText('¥2,100')).toBeInTheDocument();

    const residenceToggle = screen.getByRole('button', { name: /Residence Tax Reduction/ });

    expect(residenceToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Municipal tax credit')).not.toBeInTheDocument();
    expect(screen.queryByText('Prefectural tax credit')).not.toBeInTheDocument();

    fireEvent.click(residenceToggle);

    expect(residenceToggle).toHaveAttribute('aria-expanded', 'true');

    const details = document.getElementById(residenceToggle.getAttribute('aria-controls')!)!;

    expect(within(details).getByText('Municipal tax credit')).toBeInTheDocument();
    expect(within(details).getByText('-¥40,380')).toBeInTheDocument();
    expect(within(details).getByText('Prefectural tax credit')).toBeInTheDocument();
    expect(within(details).getByText('-¥26,920')).toBeInTheDocument();
  });
});

describe('FurusatoNozeiTab High Out-of-Pocket Cost Warnings', () => {
  it('does not display warning when out-of-pocket cost is nominal (<= 2,200 yen)', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 60_000,
        incomeTaxReduction: 5_800,
        residenceTaxReduction: 52_200,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.queryByText('High Out-of-Pocket Cost')).not.toBeInTheDocument();
  });

  it('displays Branch 1 warning when FTC wipes out Japanese national income tax to 0', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      nationalIncomeTax: 0,
      foreignTaxCredit: mockForeignTaxCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 60_000,
        incomeTaxReduction: 0,
        residenceTaxReduction: 50_000,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('High Out-of-Pocket Cost')).toBeInTheDocument();

    const warningTooltip = screen.getByLabelText('High out-of-pocket cost warning');

    expect(warningTooltip).toBeInTheDocument();
    expect(within(warningTooltip).getByTestId('WarningIcon')).toHaveClass(
      'MuiSvgIcon-colorWarning',
    );
    expect(
      screen.getByText(
        /because the Foreign Tax Credit already reduces Japanese national income tax to ¥0/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/One-Stop system.*cannot be used/s)).toBeInTheDocument();
    expect(
      screen.queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('displays Branch 2 warning when FTC is partial but donation lowers the FTC limit', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      nationalIncomeTax: 50_000,
      foreignTaxCredit: mockForeignTaxCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 74_000,
        incomeTaxReduction: 2_800,
        residenceTaxReduction: 64_300,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('High Out-of-Pocket Cost')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Applying the donation deduction lowers the Japanese income tax base, which reduces the allowable Foreign Tax Credit limit/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/One-Stop system.*cannot be used/s)).toBeInTheDocument();
    expect(
      screen.queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('displays Branch 3 warning when Home Loan Tax Credit wipes out national income tax to 0', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      nationalIncomeTax: 0,
      homeLoanTaxCredit: mockHomeLoanCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 50_000,
        incomeTaxReduction: 0,
        residenceTaxReduction: 45_000,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('High Out-of-Pocket Cost')).toBeInTheDocument();
    expect(
      screen.getByText(
        /because the Home Loan Tax Credit already reduces Japanese national income tax to ¥0, and any spillover into residence tax has reached its statutory cap/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This issue is avoided by using the One-Stop system/),
    ).toBeInTheDocument();
  });

  it('displays Minimum Tax warning when minimum tax sets floor and incomeTaxReduction is 0', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      nationalIncomeTax: 56_626_300,
      highIncomeMinimumTax: mockMinimumTax,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 4_458_000,
        incomeTaxReduction: 0,
        residenceTaxReduction: 4_001_100,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('High Out-of-Pocket Cost')).toBeInTheDocument();
    expect(
      screen.getByText(
        /because the Minimum Tax on High Income Taxpayers \(特定の基準所得金額の課税の特例\) sets a statutory tax floor on baseline income/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /any reduction in baseline income tax is offset yen-for-yen by an increase in the minimum tax addition/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/One-Stop system.*cannot be used/s)).toBeInTheDocument();
    expect(
      screen.queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('displays Branch 4 fallback warning when standard bracket shift causes high out-of-pocket cost', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      nationalIncomeTax: 100_000,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 98_000,
        incomeTaxReduction: 9_800,
        residenceTaxReduction: 76_400,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('High Out-of-Pocket Cost')).toBeInTheDocument();
    expect(
      screen.getByText(
        /This happens when filing a tax return if taxable income changes income tax brackets after applying the Furusato Nozei donation deduction/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This issue is avoided by using the One-Stop system/),
    ).toBeInTheDocument();
  });

  it('displays temporary-income cause when temporary income effect alone raises out-of-pocket cost', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      grossEmploymentIncome: 50_000_000,
      nationalIncomeTax: 15_000_000,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 2_101_000,
        incomeTaxReduction: 964_300,
        residenceTaxReduction: 1_134_600,
        temporaryIncomeEffect: {
          nationalIncomeTax: 40_400,
          residenceTax: 8_800,
          total: 49_200,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('≈ ¥51,300')).toBeInTheDocument();
    expect(screen.getByText('≈ -¥51,300')).toBeInTheDocument();
    // ¥556,765 goods - ¥51,300 out-of-pocket = ¥505,465
    expect(screen.getByText('≈ ¥505,465')).toBeInTheDocument();

    expect(screen.getByLabelText('High out-of-pocket cost warning')).toBeInTheDocument();
    expect(screen.getByText(/taxable temporary income \(一時所得\)/)).toBeInTheDocument();
    expect(screen.getByText(/adding ≈ ¥49,200 in income and residence tax/)).toBeInTheDocument();
    expect(screen.getByText(/¥2,100 base donation cost/)).toBeInTheDocument();
    expect(screen.getByText(/One-Stop system.*cannot be used/s)).toBeInTheDocument();
    expect(screen.queryByText(/income tax brackets/)).not.toBeInTheDocument();
  });

  it('explains both bracket shift and temporary income effect and suppresses One-Stop advice when both apply', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      grossEmploymentIncome: 44_000_000,
      nationalIncomeTax: 12_000_000,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 1_830_000,
        incomeTaxReduction: 760_600,
        residenceTaxReduction: 988_200,
        temporaryIncomeEffect: {
          nationalIncomeTax: 18_400,
          residenceTax: 4_000,
          total: 22_400,
        },
        oneStop: {
          eligible: false,
          ineligibleReasons: ['furusatoGiftTemporaryIncome', 'employmentIncomeOverThreshold'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    // ¥81,200 donation cost + ¥22,400 temporary income effect = ¥103,600
    expect(screen.getByText('≈ ¥103,600')).toBeInTheDocument();
    expect(screen.getByText('≈ -¥103,600')).toBeInTheDocument();

    const warningTooltip = screen.getByLabelText('High out-of-pocket cost warning');

    expect(within(warningTooltip).getByText(/changes income tax brackets/)).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/One-Stop system.*cannot be used/s),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/taxable temporary income from Furusato Nozei return gifts/),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/gross employment income exceeding ¥20,000,000/),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(
        /¥81,200 base donation cost \+ ≈ ¥22,400 gift temporary income effect/,
      ),
    ).toBeInTheDocument();
    expect(within(warningTooltip).getByText(/= ≈ ¥103,600 total/)).toBeInTheDocument();
    expect(
      within(warningTooltip).queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('suppresses One-Stop advice in Branch 4 when salary exceeds ¥20,000,000 without taxable temporary income', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      grossEmploymentIncome: 23_000_000,
      nationalIncomeTax: 4_500_000,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 771_000,
        incomeTaxReduction: 310_000,
        residenceTaxReduction: 458_400,
        oneStop: {
          eligible: false,
          ineligibleReasons: ['employmentIncomeOverThreshold'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const warningTooltip = screen.getByLabelText('High out-of-pocket cost warning');

    expect(
      within(warningTooltip).getByText(/One-Stop system.*cannot be used/s),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/gross employment income exceeding ¥20,000,000/),
    ).toBeInTheDocument();
    expect(within(warningTooltip).queryByText(/adds ≈/)).not.toBeInTheDocument();
    expect(
      within(warningTooltip).queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('suppresses One-Stop advice in Branch 3 when Home Loan Tax Credit applies alongside a return-filing trigger', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      grossEmploymentIncome: 25_000_000,
      nationalIncomeTax: 0,
      homeLoanTaxCredit: mockHomeLoanCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 852_000,
        incomeTaxReduction: 0,
        residenceTaxReduction: 750_000,
        oneStop: {
          eligible: false,
          ineligibleReasons: ['employmentIncomeOverThreshold'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const warningTooltip = screen.getByLabelText('High out-of-pocket cost warning');

    expect(
      within(warningTooltip).getByText(/Home Loan Tax Credit already reduces/),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/One-Stop system.*cannot be used/s),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).getByText(/gross employment income exceeding ¥20,000,000/),
    ).toBeInTheDocument();
    expect(
      within(warningTooltip).queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('renders fallback placeholder when limit is 0', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({ limit: 0 }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('No Furusato Nozei Data Available')).toBeInTheDocument();
  });
});

describe('FurusatoNozeiTab Effective Return Analysis', () => {
  it('explains Value of Gifts Received in a tooltip without asterisks or bottom footnote', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 60_000,
        incomeTaxReduction: 5_800,
        residenceTaxReduction: 52_200,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('Value of Gifts Received')).toBeInTheDocument();
    expect(screen.getAllByText('≈ ¥15,900')).toHaveLength(2);
    // ¥15,900 - ¥2,000 = ¥13,900
    expect(screen.getByText('≈ ¥13,900')).toBeInTheDocument();
    expect(screen.getByText(/26\.5% of the donation amount/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'MIC Furusato Nozei status survey' })).toHaveAttribute(
      'href',
      'https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/archive/#ac03',
    );
    expect(screen.queryByText(/^\* Estimated/)).not.toBeInTheDocument();
  });
});

describe('FurusatoNozeiTab Gift Temporary Income Effect Disclosure', () => {
  it('renders non-collapsible ¥0 row below ¥500,000 and shows gift derivation inside tooltip', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 60_000,
        incomeTaxReduction: 5_800,
        residenceTaxReduction: 52_200,
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('Gift Temporary Income Effect')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Gift Temporary Income Effect/ }),
    ).not.toBeInTheDocument();

    const giftRow = screen.getByText('Gift Temporary Income Effect').closest('tr')!;

    expect(within(giftRow).getAllByText('¥0')).toHaveLength(2);
    expect(screen.queryByLabelText('Taxable temporary income warning')).not.toBeInTheDocument();
    expect(screen.queryByText('Income tax & surtax')).not.toBeInTheDocument();

    const tooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tooltip).getByText('Estimated Temporary Income')).toBeInTheDocument();
    expect(within(tooltip).getByText('Value of gifts received (26.5%):')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥15,900')).toBeInTheDocument();
    expect(within(tooltip).getByText('Estimated shipping (5.7%):')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥3,420')).toBeInTheDocument();
    expect(within(tooltip).getByText('Estimated economic benefit:')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥19,320')).toBeInTheDocument();
    expect(within(tooltip).getByText('Annual special deduction (特別控除):')).toBeInTheDocument();
    expect(within(tooltip).getByText('-¥500,000')).toBeInTheDocument();
    expect(within(tooltip).getByText('Net temporary income:')).toBeInTheDocument();
    expect(within(tooltip).getByText('¥0')).toBeInTheDocument();
    expect(within(tooltip).queryByText('Taxable temporary income (½):')).not.toBeInTheDocument();
  });

  it('renders plain non-collapsible ¥0 row when taxable temporary income produces zero cost', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 1_553_000,
        incomeTaxReduction: 633_000,
        residenceTaxReduction: 918_000,
        temporaryIncomeEffect: { nationalIncomeTax: 0, residenceTax: 0, total: 0 },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByText('Gift Temporary Income Effect')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Gift Temporary Income Effect/ }),
    ).not.toBeInTheDocument();

    const giftRow = screen.getByText('Gift Temporary Income Effect').closest('tr')!;

    expect(within(giftRow).getByText('¥0')).toBeInTheDocument();
    expect(screen.queryByText('≈ ¥0')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Taxable temporary income warning')).not.toBeInTheDocument();
  });

  it('starts collapsed above ¥500,000, expands only to tax breakdown, and keeps gift derivation in tooltip', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 2_200_000,
        incomeTaxReduction: 1_009_900,
        residenceTaxReduction: 1_188_100,
        temporaryIncomeEffect: {
          nationalIncomeTax: 47_800,
          residenceTax: 10_400,
          total: 58_200,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const toggleButton = screen.getByRole('button', {
      name: /Gift Temporary Income Effect/,
    });

    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Income tax & surtax')).not.toBeInTheDocument();
    expect(screen.queryByText('Social insurance')).not.toBeInTheDocument();

    // Tooltip trigger uses the amber warning icon directly (no separate info icon beside it)
    expect(screen.getByLabelText('Taxable temporary income warning')).toBeInTheDocument();
    expect(
      within(toggleButton.parentElement!).queryByTestId('HelpOutlineIcon'),
    ).not.toBeInTheDocument();

    // Cost Breakdown includes ¥58,200 temp effect -> ¥60,200 Out-of-Pocket Cost; Net = ¥583,000 - ¥60,200 = ¥522,800
    expect(screen.getByText('≈ ¥58,200')).toBeInTheDocument();
    expect(screen.getByText('≈ ¥60,200')).toBeInTheDocument();
    expect(screen.getByText('≈ -¥60,200')).toBeInTheDocument();
    expect(screen.getByText('≈ ¥522,800')).toBeInTheDocument();

    // Clicking expands strictly to additive components
    fireEvent.click(toggleButton);

    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    const details = document.getElementById(toggleButton.getAttribute('aria-controls')!)!;

    expect(within(details).getByText('Income tax & surtax')).toBeInTheDocument();
    expect(within(details).getByText('¥47,800')).toBeInTheDocument();
    expect(within(details).getByText('Residence tax')).toBeInTheDocument();
    expect(within(details).getByText('¥10,400')).toBeInTheDocument();
    expect(within(details).queryByText('Social insurance')).not.toBeInTheDocument();
    expect(within(details).queryByText(/Estimated economic benefit/)).not.toBeInTheDocument();
    expect(within(details).queryByText(/Taxable temporary income/)).not.toBeInTheDocument();

    // Tooltip shows gift derivation table without a duplicate tax breakdown table
    const tooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tooltip).getByText('Estimated Temporary Income')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥583,000')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥125,400')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥708,400')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥208,400')).toBeInTheDocument();
    expect(within(tooltip).getByText('≈ ¥104,200')).toBeInTheDocument();
    expect(within(tooltip).queryByText('Additional Tax Breakdown')).not.toBeInTheDocument();

    // Official legal and statistical source links are present in the tooltip
    expect(screen.getByRole('link', { name: /令和4年2月7日裁決/ })).toHaveAttribute(
      'href',
      'https://www.kfs.go.jp/service/JP/126/02/index.html',
    );
    expect(screen.getByRole('link', { name: /横浜地裁 令和6年2月14日判決/ })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/about/organization/ntc/soshoshiryo/kazei/2024/pdf/13940.pdf',
    );
    expect(screen.getByRole('link', { name: /東京高裁 令和6年12月11日判決/ })).toHaveAttribute(
      'href',
      'https://www.nta.go.jp/about/organization/ntc/soshoshiryo/kazei/2024/pdf/14061.pdf',
    );
    expect(
      screen.getAllByRole('link', { name: /令和8年度調査結果/ }).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('shows Social insurance row and mentions social insurance in warning when socialInsurance is non-zero', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 150_000,
        incomeTaxReduction: 20_000,
        residenceTaxReduction: 128_000,
        temporaryIncomeEffect: {
          nationalIncomeTax: -2_800,
          residenceTax: -1_300,
          socialInsurance: 17_900,
          total: 13_800,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const toggleButton = screen.getByRole('button', {
      name: /Gift Temporary Income Effect/,
    });
    fireEvent.click(toggleButton);

    const details = document.getElementById(toggleButton.getAttribute('aria-controls')!)!;

    expect(within(details).getByText('Income tax & surtax')).toBeInTheDocument();
    expect(within(details).getByText('-¥2,800')).toBeInTheDocument();
    expect(within(details).getByText('Residence tax')).toBeInTheDocument();
    expect(within(details).getByText('-¥1,300')).toBeInTheDocument();
    expect(within(details).getByText('Social insurance')).toBeInTheDocument();
    expect(within(details).getByText('¥17,900')).toBeInTheDocument();
    expect(
      screen.getByText(/adding ≈ ¥13,800 in additional tax and social insurance/),
    ).toBeInTheDocument();
  });

  it('shows prior temporary income reconciliation and social insurance fiscal-year lag note in tooltip', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 150_000,
        incomeTaxReduction: 20_000,
        residenceTaxReduction: 128_000,
        giftTemporaryIncome: {
          isEstimated: true,
          priorTemporaryIncome: 490_000,
          giftsValue: 39_750,
          shippingCost: 8_550,
          economicBenefit: 48_300,
          specialDeduction: 500_000,
          remainingDeductionAllowance: 0,
          netTemporaryIncome: 38_300,
          taxableTemporaryIncome: 19_150,
        },
        temporaryIncomeEffect: {
          nationalIncomeTax: 1_900,
          residenceTax: 1_900,
          socialInsurance: 3_000,
          total: 6_800,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(
      screen.getByText(/total temporary income \(一時所得, including the return gifts\)/),
    ).toBeInTheDocument();

    const tooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tooltip).getByText('Other temporary income:')).toBeInTheDocument();
    expect(within(tooltip).getByText('¥490,000')).toBeInTheDocument();
    expect(
      within(tooltip).getByText(
        /Shares the ¥500,000 special deduction with entered temporary income/,
      ),
    ).toBeInTheDocument();
    expect(within(tooltip).getByText(/assessed in the following year/)).toBeInTheDocument();
  });

  it('shows exhausted special deduction concisely when prior temporary income is at least ¥500,000', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 74_000,
        incomeTaxReduction: 7_000,
        residenceTaxReduction: 65_000,
        giftTemporaryIncome: {
          isEstimated: true,
          priorTemporaryIncome: 500_000,
          giftsValue: 19_610,
          shippingCost: 4_218,
          economicBenefit: 23_828,
          specialDeduction: 500_000,
          remainingDeductionAllowance: 0,
          netTemporaryIncome: 23_828,
          taxableTemporaryIncome: 11_914,
        },
        temporaryIncomeEffect: {
          nationalIncomeTax: 1_200,
          residenceTax: 1_200,
          total: 2_400,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const tooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tooltip).getByText('Remaining special deduction:')).toBeInTheDocument();
    expect(within(tooltip).getByText('¥0')).toBeInTheDocument();
    expect(
      within(tooltip).getByText(
        /Entered temporary income \(¥500,000\) already uses the ¥500,000 special deduction/,
      ),
    ).toBeInTheDocument();
  });

  it('shows negative prior temporary income internally offsetting high return gifts with no warning', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 2_200_000,
        incomeTaxReduction: 1_009_900,
        residenceTaxReduction: 1_188_100,
        giftTemporaryIncome: {
          isEstimated: true,
          priorTemporaryIncome: -300_000,
          giftsValue: 583_000,
          shippingCost: 125_400,
          economicBenefit: 708_400,
          specialDeduction: 500_000,
          remainingDeductionAllowance: 91_600,
          netTemporaryIncome: 0,
          taxableTemporaryIncome: 0,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.queryByLabelText('Taxable temporary income warning')).not.toBeInTheDocument();

    const tooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tooltip).getByText('Other temporary income:')).toBeInTheDocument();
    expect(within(tooltip).getByText('-¥300,000')).toBeInTheDocument();
    expect(within(tooltip).getByText('Net temporary income:')).toBeInTheDocument();
    expect(within(tooltip).getByText('¥0')).toBeInTheDocument();
    expect(within(tooltip).queryByText('Taxable temporary income (½):')).not.toBeInTheDocument();
  });
});

describe('FurusatoNozeiTab One-Stop vs Tax Return Comparison', () => {
  const makeEligibleBracketShiftResults = (): TakeHomeResultsWithFurusato =>
    makeTakeHomeResults({
      residenceTax: makeResidenceTaxDetails({
        cityProportion: percentTo(1)(60),
        prefecturalProportion: percentTo(1)(40),
      }),
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 98_000,
        incomeTaxReduction: 9_800,
        residenceTaxDonationBasicDeduction: 9_600,
        residenceTaxSpecialDeduction: 66_800,
        residenceTaxReduction: 76_400,
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[2]!.ratio,
          residenceTaxDeclarationSpecialCredit: 19_605,
          municipalTaxCredit: 57_602,
          prefecturalTaxCredit: 38_401,
          residenceTaxReduction: 96_000,
        },
      }),
    });

  it('renders aligned desktop two-column table with One-Stop and Tax Return breakdowns and collapsible details', () => {
    render(<FurusatoNozeiTab results={makeEligibleBracketShiftResults()} />);

    expect(screen.getByRole('columnheader', { name: /^One-Stop(?! Ratio)/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Tax Return/ })).toBeInTheDocument();

    const outOfPocketRows = screen.getAllByRole('rowheader', { name: 'Out-of-Pocket Cost' });

    expect(outOfPocketRows).toHaveLength(2);

    const costBreakdownOutOfPocketRow = outOfPocketRows[0]!.closest('tr')!;

    expect(within(costBreakdownOutOfPocketRow).getByText('¥2,000')).toBeInTheDocument();
    expect(within(costBreakdownOutOfPocketRow).getByText('¥11,800')).toBeInTheDocument();

    const effectiveReturnOutOfPocketRow = outOfPocketRows[1]!.closest('tr')!;

    expect(within(effectiveReturnOutOfPocketRow).getByText('-¥2,000')).toBeInTheDocument();
    expect(within(effectiveReturnOutOfPocketRow).getByText('-¥11,800')).toBeInTheDocument();

    const netBenefitRow = screen
      .getByRole('rowheader', { name: 'Net Estimated Benefit' })
      .closest('tr')!;

    // Gifts = round(98,000 * 0.265) = 25,970 -> One-Stop net = 23,970; Tax Return net = 14,170
    expect(within(netBenefitRow).getByText('≈ ¥23,970')).toBeInTheDocument();
    expect(within(netBenefitRow).getByText('≈ ¥14,170')).toBeInTheDocument();

    const residenceOverviewTooltip = screen.getByTitle('Residence Tax Reduction');

    expect(
      within(residenceOverviewTooltip).getByText(/Declaration Special Credit \(申告特例控除\)/),
    ).toBeInTheDocument();
    expect(within(residenceOverviewTooltip).getByText('(One-Stop only)')).toBeInTheDocument();

    const residenceToggle = screen.getByRole('button', { name: /Residence Tax Reduction/ });

    expect(residenceToggle).not.toHaveAttribute('aria-controls');

    fireEvent.click(residenceToggle);

    expect(residenceToggle).toHaveAttribute('aria-controls');

    const details = document.getElementById(residenceToggle.getAttribute('aria-controls')!)!;

    expect(within(details).getByText('-¥57,602')).toBeInTheDocument();
    expect(within(details).getByText('-¥45,840')).toBeInTheDocument();
  });

  it('switches active column via compact Filing Method toggle with out-of-pocket previews', () => {
    render(<FurusatoNozeiTab results={makeEligibleBracketShiftResults()} />);

    const oneStopBtn = screen.getByRole('button', {
      name: /One-Stop.*Cost: ¥2,000/,
      hidden: true,
    });
    const taxReturnBtn = screen.getByRole('button', {
      name: /Tax Return.*Cost: ¥11,800/,
      hidden: true,
    });
    const table = screen
      .getByRole('columnheader', { name: /^One-Stop(?! Ratio)/ })
      .closest('table')!;

    expect(oneStopBtn).toHaveAttribute('aria-pressed', 'true');
    expect(taxReturnBtn).toHaveAttribute('aria-pressed', 'false');
    expect(table).toHaveAttribute('data-mobile-method', 'oneStop');

    fireEvent.click(taxReturnBtn);

    expect(taxReturnBtn).toHaveAttribute('aria-pressed', 'true');
    expect(oneStopBtn).toHaveAttribute('aria-pressed', 'false');
    expect(table).toHaveAttribute('data-mobile-method', 'taxReturn');
  });

  it('defaults the compact Filing Method toggle to Tax Return when One-Stop is more expensive', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 50_000,
        incomeTaxReduction: 8_000,
        residenceTaxReduction: 40_000,
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[1]!.ratio,
          residenceTaxDeclarationSpecialCredit: 5_000,
          municipalTaxCredit: 27_000,
          prefecturalTaxCredit: 18_000,
          residenceTaxReduction: 40_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const oneStopBtn = screen.getByRole('button', {
      name: /One-Stop.*Cost: ¥10,000/,
      hidden: true,
    });
    const taxReturnBtn = screen.getByRole('button', {
      name: /Tax Return.*Cost: ¥2,000/,
      hidden: true,
    });

    expect(taxReturnBtn).toHaveAttribute('aria-pressed', 'true');
    expect(oneStopBtn).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('columnheader', { name: /^One-Stop(?! Ratio)/ }).closest('table'),
    ).toHaveAttribute('data-mobile-method', 'taxReturn');
  });

  it('disables the One-Stop column and toggle option with tooltip triggers when One-Stop is unavailable', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 98_000,
        incomeTaxReduction: 9_800,
        residenceTaxDonationBasicDeduction: 9_600,
        residenceTaxSpecialDeduction: 66_800,
        residenceTaxReduction: 76_400,
        oneStop: {
          eligible: false,
          ineligibleReasons: ['medicalExpensesDeduction'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const oneStopHeader = screen.getByRole('columnheader', { name: /^One-Stop(?! Ratio)/ });

    expect(oneStopHeader).toBeInTheDocument();
    expect(within(oneStopHeader).getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Tax Return/ })).toBeInTheDocument();
    expect(screen.queryByText(/Tax Return required/)).not.toBeInTheDocument();
    expect(screen.getAllByLabelText('Unavailable').length).toBeGreaterThan(0);

    const oneStopBtn = screen.getByRole('button', {
      name: /One-Stop.*Unavailable/,
      hidden: true,
    });
    const taxReturnBtn = screen.getByRole('button', {
      name: /Tax Return.*Cost: ¥11,800/,
      hidden: true,
    });

    expect(oneStopBtn).toBeDisabled();
    expect(taxReturnBtn).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('columnheader', { name: /^One-Stop(?! Ratio)/ }).closest('table'),
    ).toHaveAttribute('data-mobile-method', 'taxReturn');

    const oneStopTooltip = screen.getAllByLabelText('One-Stop Exception system info')[0]!;

    expect(within(oneStopTooltip).getByText(/Detected filing triggers:/)).toBeInTheDocument();
    expect(within(oneStopTooltip).getByText(/medical expenses deduction/)).toBeInTheDocument();
  });

  it('lists taxable temporary income in the One-Stop tooltip when ineligible due to user-entered temporary income', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 98_000,
        incomeTaxReduction: 9_800,
        residenceTaxDonationBasicDeduction: 9_600,
        residenceTaxSpecialDeduction: 66_800,
        residenceTaxReduction: 76_400,
        oneStop: {
          eligible: false,
          ineligibleReasons: ['temporaryIncome'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const oneStopTooltip = screen.getAllByLabelText('One-Stop Exception system info')[0]!;

    expect(within(oneStopTooltip).getByText(/Detected filing triggers:/)).toBeInTheDocument();
    expect(within(oneStopTooltip).getByText(/taxable temporary income\./)).toBeInTheDocument();
    expect(
      within(oneStopTooltip).queryByText(/from Furusato Nozei return gifts/),
    ).not.toBeInTheDocument();
  });

  it('shows One-Stop exhaustion warning when Home Loan spillover also limits One-Stop credit', () => {
    const results = makeTakeHomeResults({
      nationalIncomeTax: 0,
      homeLoanTaxCredit: mockHomeLoanCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 50_000,
        incomeTaxReduction: 0,
        residenceTaxReduction: 40_000,
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[1]!.ratio,
          residenceTaxDeclarationSpecialCredit: 5_000,
          municipalTaxCredit: 27_000,
          prefecturalTaxCredit: 18_000,
          residenceTaxReduction: 40_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    expect(screen.getByLabelText('High One-Stop out-of-pocket cost warning')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Even under the One-Stop system.*leaves insufficient remaining residence tax/s,
      ),
    ).toBeInTheDocument();
  });

  it('does not claim One-Stop avoids high cost in fallback tooltip branch when One-Stop also has high cost', () => {
    const results = makeTakeHomeResults({
      homeLoanTaxCredit: mockHomeLoanCredit,
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 50_000,
        incomeTaxReduction: 2_500,
        residenceTaxReduction: 40_000,
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[1]!.ratio,
          residenceTaxDeclarationSpecialCredit: 5_000,
          municipalTaxCredit: 27_000,
          prefecturalTaxCredit: 18_000,
          residenceTaxReduction: 40_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const taxReturnTooltip = screen.getByLabelText('High out-of-pocket cost warning');

    expect(within(taxReturnTooltip).getByText(/changes income tax brackets/)).toBeInTheDocument();
    expect(
      within(taxReturnTooltip).getByText(
        /Even under the One-Stop system.*leaves insufficient remaining residence tax/s,
      ),
    ).toBeInTheDocument();
    expect(
      within(taxReturnTooltip).queryByText(/This issue is avoided by using the One-Stop system/),
    ).not.toBeInTheDocument();
  });

  it('renders expanded detail row labels with text.secondary contrast instead of text.disabled', () => {
    render(<FurusatoNozeiTab results={makeEligibleBracketShiftResults()} />);

    const residenceToggle = screen.getByRole('button', { name: /Residence Tax Reduction/ });
    fireEvent.click(residenceToggle);

    const details = document.getElementById(residenceToggle.getAttribute('aria-controls')!)!;
    const municipalLabel = within(details).getByRole('rowheader', { name: 'Municipal tax credit' });
    const prefecturalLabel = within(details).getByRole('rowheader', {
      name: 'Prefectural tax credit',
    });
    const defaultTheme = createTheme();

    expect(getComputedStyle(municipalLabel).color).toBe(defaultTheme.palette.text.secondary);
    expect(getComputedStyle(prefecturalLabel).color).toBe(defaultTheme.palette.text.secondary);
  });
});

describe('FurusatoResidenceTaxCalculationTooltip', () => {
  it('renders adjusted taxable income, highlighted rate table, 20% cap, One-Stop ratio, and Chiyoda link', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 77_000,
        incomeTaxReduction: 7_600,
        residenceTaxDonationBasicDeduction: 7_500,
        residenceTaxSpecialDeduction: 59_800,
        residenceTaxReduction: 67_300,
        calculationBreakdown: {
          residenceTaxableIncome: 3_150_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 190_000,
          adjustedTaxableIncome: 2_910_000,
          specialDeductionRate: percentTo(3)(79.79),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 310_000,
          maxSpecialDeduction: 62_000,
          donationIncomeCeiling: 945_000,
        },
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[1]!.ratio,
          residenceTaxDeclarationSpecialCredit: 7_652,
          municipalTaxCredit: 44_972,
          prefecturalTaxCredit: 29_980,
          residenceTaxReduction: 74_900,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(within(calcTooltip).getByText('¥3,150,000')).toBeInTheDocument();
    expect(within(calcTooltip).getByText('-¥50,000')).toBeInTheDocument();
    expect(within(calcTooltip).getByText('Basic deduction adjustment')).toBeInTheDocument();
    expect(within(calcTooltip).getByText('基礎控除 − ¥480,000')).toBeInTheDocument();
    expect(within(calcTooltip).getByText('-¥190,000')).toBeInTheDocument();
    expect(within(calcTooltip).getByText('¥2,910,000')).toBeInTheDocument();

    expect(within(calcTooltip).getByText('(申告特例控除割合)')).toBeInTheDocument();

    const highlightedRow = within(calcTooltip).getByText('1.95M–3.3M').closest('tr')!;

    expect(highlightedRow).toHaveAttribute('aria-current', 'true');

    expect(
      within(calcTooltip).getByText(/20% cap \(20% × ¥310,000 所得割\): ¥62,000/),
    ).toBeInTheDocument();
    expect(
      within(calcTooltip).getByText(
        /Donation ceiling \(30% × total net income, 総所得金額等\): ¥945,000/,
      ),
    ).toBeInTheDocument();
    expect(within(calcTooltip).getAllByText(/10\.21\/79\.79/)).toHaveLength(2);
    expect(within(calcTooltip).queryByText(/≈/)).not.toBeInTheDocument();
    expect(
      within(calcTooltip).getByRole('link', {
        name: /ふるさと納税の制度と申告手続き \(Chiyoda Ward\)/,
      }),
    ).toHaveAttribute(
      'href',
      'https://www.city.chiyoda.lg.jp/koho/kurashi/zekin/juminze/furusatonozei-seido-shinkoku.html',
    );
  });

  it('omits One-Stop column and basic deduction adjustment when ineligible and adjustment is 0', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 200_000,
        incomeTaxReduction: 40_000,
        residenceTaxDonationBasicDeduction: 19_800,
        residenceTaxSpecialDeduction: 137_800,
        residenceTaxReduction: 157_600,
        calculationBreakdown: {
          residenceTaxableIncome: 5_000_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 0,
          adjustedTaxableIncome: 4_950_000,
          specialDeductionRate: percentTo(3)(69.58),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 700_000,
          maxSpecialDeduction: 140_000,
          donationIncomeCeiling: 1_500_000,
        },
        oneStop: {
          eligible: false,
          ineligibleReasons: ['businessOrMiscIncome'],
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(within(calcTooltip).queryByText(/Basic deduction adjustment/)).not.toBeInTheDocument();
    expect(within(calcTooltip).queryByText('(申告特例控除割合)')).not.toBeInTheDocument();
    expect(
      within(calcTooltip).queryByText(/Declaration Special Credit \(申告特例控除\)/),
    ).not.toBeInTheDocument();

    const highlightedRow = within(calcTooltip).getByText('3.3M–6.95M').closest('tr')!;

    expect(highlightedRow).toHaveAttribute('aria-current', 'true');
  });

  it('shows separate-taxation 74.685% note and suppresses aggregate row highlighting when applicable', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 50_000,
        incomeTaxReduction: 7_300,
        residenceTaxDonationBasicDeduction: 4_800,
        residenceTaxSpecialDeduction: 35_850,
        residenceTaxReduction: 40_650,
        calculationBreakdown: {
          residenceTaxableIncome: 0,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 0,
          adjustedTaxableIncome: -50_000,
          specialDeductionRate: percentTo(3)(74.685),
          isSeparateTaxationRate: true,
          residenceTaxIncomeBasedForCap: 200_000,
          maxSpecialDeduction: 40_000,
          donationIncomeCeiling: 1_200_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(within(calcTooltip).getByText(/statutory separate-taxation rate/i)).toBeInTheDocument();
    expect(within(calcTooltip).getAllByText(/74\.685%/).length).toBeGreaterThanOrEqual(1);

    const rows = within(calcTooltip).getAllByRole('row');
    for (const row of rows) {
      expect(row).not.toHaveAttribute('aria-current', 'true');
    }
  });

  it('handles limits below ¥2,000 without negative steps or 0.000% One-Stop ratio fallback', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 1_000,
        incomeTaxReduction: 0,
        residenceTaxDonationBasicDeduction: 0,
        residenceTaxSpecialDeduction: 0,
        residenceTaxReduction: 0,
        calculationBreakdown: {
          residenceTaxableIncome: 5_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 0,
          adjustedTaxableIncome: -45_000,
          specialDeductionRate: percentTo(3)(84.895),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 500,
          maxSpecialDeduction: 100,
          donationIncomeCeiling: 1_500,
        },
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: Rate.ZERO,
          residenceTaxDeclarationSpecialCredit: 0,
          municipalTaxCredit: 0,
          prefecturalTaxCredit: 0,
          residenceTaxReduction: 0,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(within(calcTooltip).getByText('Deductible Donation')).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/max\(¥1,000 − ¥2,000, ¥0\)/)).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/10% × ¥0/)).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/min\(¥0, ¥100\)/)).toBeInTheDocument();
    expect(
      within(calcTooltip).getByText(/\(no deductible donation above ¥2,000\)/),
    ).toBeInTheDocument();
    expect(within(calcTooltip).queryByText(/0\.000%/)).not.toBeInTheDocument();
  });

  it('uses Rate.ceilOn for uncapped special deduction so fractional yen round up without spurious split note', () => {
    // ¥56,000 × 84.895% = 47,541.2 -> ceilOn gives ¥47,542 (Math.round would give ¥47,541).
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 58_000,
        incomeTaxReduction: 2_900,
        residenceTaxDonationBasicDeduction: 5_600,
        residenceTaxSpecialDeduction: 47_542,
        residenceTaxReduction: 53_100,
        calculationBreakdown: {
          residenceTaxableIncome: 2_407_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 560_000,
          adjustedTaxableIncome: 1_797_000,
          specialDeductionRate: percentTo(3)(84.895),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 238_100,
          maxSpecialDeduction: 47_620,
          donationIncomeCeiling: 1_068_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(within(calcTooltip).getByText(/¥56,000 × 84\.895% = ¥47,542/)).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/min\(¥47,542, ¥47,620\)/)).toBeInTheDocument();
    expect(
      within(calcTooltip).queryByText(/rounded up for municipal\/prefectural split/),
    ).not.toBeInTheDocument();
  });

  it('uses custom donationAmount and shows 30% ceiling clamping when donation exceeds ceiling', () => {
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 58_000,
        donationAmount: 2_000_000,
        nationalDonationIncomeCeiling: 1_424_000,
        nationalDonationDeduction: 1_422_000,
        incomeTaxReduction: 80_000,
        residenceTaxDonationBasicDeduction: 106_600,
        residenceTaxSpecialDeduction: 47_620,
        residenceTaxReduction: 154_200,
        calculationBreakdown: {
          residenceTaxableIncome: 2_407_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 560_000,
          adjustedTaxableIncome: 1_797_000,
          specialDeductionRate: percentTo(3)(84.895),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 238_100,
          maxSpecialDeduction: 47_620,
          donationIncomeCeiling: 1_068_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} furusatoPlan={{ donationAmount: 2_000_000 }} />);

    const calcTooltip = screen.getByLabelText('Residence tax credit calculation breakdown');

    expect(
      within(calcTooltip).getByText(
        /Eligible donation: min\(¥2,000,000, ¥1,068,000\) = ¥1,068,000/,
      ),
    ).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/¥1,068,000 − ¥2,000 =/)).toBeInTheDocument();
    expect(within(calcTooltip).getByText(/10% × ¥1,066,000 =/)).toBeInTheDocument();
  });
});

describe('FurusatoNozeiTab Custom Donation and Gift Benefit Controls', () => {
  it('emits custom donation changes, displays below/over limit status, and resets to limit', () => {
    const onPlanChange = vi.fn();
    const results = makeTakeHomeResults({
      residenceTax: makeResidenceTaxDetails({
        city: {
          cityTaxableIncome: 1_444_200,
          cityAdjustmentCredit: 1_500,
          cityIncomeTax: 142_900,
          cityPerCapitaTax: 3_000,
        },
        prefecture: {
          prefecturalTaxableIncome: 962_800,
          prefecturalAdjustmentCredit: 1_000,
          prefecturalIncomeTax: 95_200,
          prefecturalPerCapitaTax: 1_000,
        },
      }),
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 58_000,
        incomeTaxReduction: 2_900,
        residenceTaxDonationBasicDeduction: 5_600,
        residenceTaxSpecialDeduction: 47_542,
        municipalTaxCredit: 31_886,
        prefecturalTaxCredit: 21_256,
        residenceTaxReduction: 53_100,
      }),
    });

    const { rerender } = render(
      <FurusatoNozeiTab results={results} furusatoPlan={{}} onFurusatoPlanChange={onPlanChange} />,
    );

    const donationInput = screen.getByLabelText('Annual Donation Total');

    expect(donationInput).toHaveValue('¥58,000');
    expect(screen.getByRole('button', { name: 'Reset to limit' })).toBeDisabled();

    fireEvent.change(donationInput, { target: { value: '¥30,000' } });

    expect(onPlanChange).toHaveBeenCalledWith({ donationAmount: 30_000 });

    const underLimitFurusato = makeFurusatoNozeiDetails({
      limit: 58_000,
      donationAmount: 30_000,
      incomeTaxReduction: 1_500,
      residenceTaxDonationBasicDeduction: 2_800,
      residenceTaxSpecialDeduction: 23_772,
      municipalTaxCredit: 15_943,
      prefecturalTaxCredit: 10_629,
      residenceTaxReduction: 26_500,
    });
    rerender(
      <FurusatoNozeiTab
        results={results}
        furusatoNozei={underLimitFurusato}
        furusatoPlan={{ donationAmount: 30_000 }}
        onFurusatoPlanChange={onPlanChange}
      />,
    );

    expect(screen.getByText('Cost Breakdown')).toBeInTheDocument();
    expect(screen.getByText('¥28,000 below limit')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset to limit' })).toBeEnabled();

    const residenceOverviewTooltip = screen.getByTitle('Residence Tax Reduction');

    expect(
      within(residenceOverviewTooltip).getByText(/調整控除: ¥1,500 municipal, ¥1,000 prefectural/),
    ).toBeInTheDocument();

    fireEvent.change(donationInput, { target: { value: '¥58,000' } });

    expect(onPlanChange).toHaveBeenLastCalledWith({});

    fireEvent.click(screen.getByRole('button', { name: 'Reset to limit' }));

    expect(onPlanChange).toHaveBeenLastCalledWith({});
  });

  it('shows over-limit warning tooltips explaining 20% cap and Tax Return advantage over One-Stop', () => {
    const overLimitFurusato = makeFurusatoNozeiDetails({
      limit: 58_000,
      donationAmount: 100_000,
      nationalDonationIncomeCeiling: 1_424_000,
      nationalDonationDeduction: 98_000,
      incomeTaxReduction: 4_900,
      residenceTaxDonationBasicDeduction: 9_800,
      residenceTaxSpecialDeduction: 47_620,
      municipalTaxCredit: 34_452,
      prefecturalTaxCredit: 22_968,
      residenceTaxReduction: 57_400,
      calculationBreakdown: {
        residenceTaxableIncome: 2_407_000,
        personalDeductionDifference: 50_000,
        basicDeductionAdjustment: 560_000,
        adjustedTaxableIncome: 1_797_000,
        specialDeductionRate: percentTo(3)(84.895),
        isSeparateTaxationRate: false,
        residenceTaxIncomeBasedForCap: 238_100,
        maxSpecialDeduction: 47_620,
        donationIncomeCeiling: 1_068_000,
      },
      oneStop: {
        eligible: true,
        declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[0]!.ratio,
        residenceTaxDeclarationSpecialCredit: 2_864,
        municipalTaxCredit: 36_171,
        prefecturalTaxCredit: 24_114,
        residenceTaxReduction: 60_200,
      },
    });
    const results = makeTakeHomeResults({ furusatoNozei: overLimitFurusato });

    render(
      <FurusatoNozeiTab
        results={results}
        furusatoNozei={overLimitFurusato}
        furusatoPlan={{ donationAmount: 100_000 }}
      />,
    );

    expect(screen.getByText('¥42,000 over limit')).toBeInTheDocument();

    const taxReturnWarning = screen.getByLabelText('High out-of-pocket cost warning');

    expect(
      within(taxReturnWarning).getByText(/exceeds the calculated limit \(¥58,000\) by ¥42,000/),
    ).toBeInTheDocument();
    expect(
      within(taxReturnWarning).getByText(/statutory 20% income-based cap \(¥47,620\)/),
    ).toBeInTheDocument();

    const oneStopWarning = screen.getByLabelText('High One-Stop out-of-pocket cost warning');

    expect(
      within(oneStopWarning).getByText(
        /Under One-Stop, both the Special Deduction \(特例控除\) and the Declaration Special Credit \(申告特例控除\) are capped/,
      ),
    ).toBeInTheDocument();
    expect(
      within(oneStopWarning).getByText(/reducing out-of-pocket cost by ¥2,100/),
    ).toBeInTheDocument();
  });

  it('expands custom return-gift economic benefit control, drops ≈ prefixes, and resets to estimate', () => {
    const onPlanChange = vi.fn();
    const results = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 2_101_000,
        incomeTaxReduction: 964_300,
        residenceTaxReduction: 1_134_600,
        temporaryIncomeEffect: { nationalIncomeTax: 40_400, residenceTax: 8_800, total: 49_200 },
      }),
    });

    const { rerender } = render(
      <FurusatoNozeiTab results={results} furusatoPlan={{}} onFurusatoPlanChange={onPlanChange} />,
    );

    expect(screen.getByText(/Return gifts: Estimated/)).toBeInTheDocument();
    expect(screen.getByTitle('Return Gift Valuation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));

    const giftInput = screen.getByRole('textbox', { name: 'Value of Gifts Received This Year' });
    fireEvent.change(giftInput, { target: { value: '¥450,000' } });

    expect(onPlanChange).toHaveBeenCalledWith({ giftEconomicBenefit: 450_000 });

    const customGiftFurusato = makeFurusatoNozeiDetails({
      limit: 2_101_000,
      incomeTaxReduction: 964_300,
      residenceTaxReduction: 1_134_600,
      giftTemporaryIncome: {
        isEstimated: false,
        giftsValue: 450_000,
        shippingCost: 0,
        economicBenefit: 450_000,
        specialDeduction: 500_000,
        remainingDeductionAllowance: 50_000,
        netTemporaryIncome: 0,
        taxableTemporaryIncome: 0,
      },
    });
    rerender(
      <FurusatoNozeiTab
        results={results}
        furusatoNozei={customGiftFurusato}
        furusatoPlan={{ giftEconomicBenefit: 450_000 }}
        onFurusatoPlanChange={onPlanChange}
      />,
    );

    expect(screen.getByRole('rowheader', { name: 'Net Benefit' })).toBeInTheDocument();
    expect(
      screen.queryByRole('rowheader', { name: 'Net Estimated Benefit' }),
    ).not.toBeInTheDocument();

    const netBenefitRow = screen.getByRole('rowheader', { name: 'Net Benefit' }).closest('tr')!;

    expect(within(netBenefitRow).getByText('¥447,900')).toBeInTheDocument();
    expect(within(netBenefitRow).queryByText(/≈/)).not.toBeInTheDocument();

    const tempTooltip = screen.getByTitle('Temporary Income from Furusato Nozei');

    expect(within(tempTooltip).getByText('Temporary Income Calculation')).toBeInTheDocument();
    expect(within(tempTooltip).getByText('Entered economic benefit:')).toBeInTheDocument();
    expect(within(tempTooltip).queryByText(/Estimated shipping/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Use estimate \(≈ ¥676,522\)/ }));

    expect(onPlanChange).toHaveBeenLastCalledWith({});
  });
});

describe('FurusatoNozeiTab 2027 Fixed Special Deduction Cap', () => {
  it('shows both 20% cap and binding ¥1,930,000 fixed cap in tooltips when fixed cap binds', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 4_382_000,
        donationAmount: 5_000_000,
        nationalDonationDeduction: 4_998_000,
        nationalDonationIncomeCeiling: 59_220_000,
        incomeTaxReduction: 2_296_300,
        residenceTaxDonationBasicDeduction: 499_800,
        residenceTaxSpecialDeduction: 1_930_000,
        residenceTaxReduction: 2_429_800,
        calculationBreakdown: {
          residenceTaxableIncome: 148_050_000,
          personalDeductionDifference: 0,
          basicDeductionAdjustment: 0,
          adjustedTaxableIncome: 148_050_000,
          specialDeductionRate: percentTo(3)(44.055),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 14_805_000,
          specialDeductionFixedCap: 1_930_000,
          maxSpecialDeduction: 1_930_000,
          donationIncomeCeiling: 44_415_000,
        },
        oneStop: {
          eligible: true,
          declarationSpecialCreditRatio: DECLARATION_SPECIAL_CREDIT_RATIOS[4]!.ratio,
          residenceTaxDeclarationSpecialCredit: 1_154_870,
          municipalTaxCredit: 2_150_802,
          prefecturalTaxCredit: 1_433_868,
          residenceTaxReduction: 3_584_600,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} furusatoPlan={{ donationAmount: 5_000_000 }} />);

    const limitTooltip = screen.getByTitle('Donation Limit Explanation');

    expect(
      within(limitTooltip).getByText(
        /For donations from 2027 onward.*statutory fixed cap of ¥1,930,000/,
      ),
    ).toBeInTheDocument();

    const capTooltip = screen.getByTitle('Furusato Nozei Cap Applied');

    expect(within(capTooltip).getByText('Capped')).toBeInTheDocument();
    expect(
      within(capTooltip).getByText(
        /Special Deduction \(特例控除\) has reached its statutory fixed cap \(¥1,930,000\)/,
      ),
    ).toBeInTheDocument();

    const calcTooltip = screen.getByTitle('Residence Tax Credit Calculation');

    expect(
      within(calcTooltip).getByText(/20% cap \(20% × ¥14,805,000 所得割\): ¥2,961,000/),
    ).toBeInTheDocument();
    expect(
      within(calcTooltip).getByText(/Statutory fixed cap \(定額上限\): ¥1,930,000 \(binding\)/),
    ).toBeInTheDocument();

    const taxReturnWarning = screen.getByTitle('High Out-of-Pocket Cost');

    expect(
      within(taxReturnWarning).getByText(/has reached its statutory fixed cap \(¥1,930,000\)/),
    ).toBeInTheDocument();

    const oneStopWarning = screen.getByTitle('High One-Stop Out-of-Pocket Cost');

    expect(
      within(oneStopWarning).getByText(/hits the ¥1,930,000 statutory fixed cap/),
    ).toBeInTheDocument();
  });

  it('shows non-binding fixed cap line in 2027 without altering limit explanation or over-limit copy', () => {
    const results: TakeHomeResultsWithFurusato = makeTakeHomeResults({
      furusatoNozei: makeFurusatoNozeiDetails({
        limit: 77_000,
        donationAmount: 100_000,
        incomeTaxReduction: 9_900,
        residenceTaxDonationBasicDeduction: 9_800,
        residenceTaxSpecialDeduction: 62_000,
        residenceTaxReduction: 71_800,
        calculationBreakdown: {
          residenceTaxableIncome: 3_100_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 0,
          adjustedTaxableIncome: 3_050_000,
          specialDeductionRate: percentTo(3)(79.79),
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 310_000,
          specialDeductionFixedCap: 1_930_000,
          maxSpecialDeduction: 62_000,
          donationIncomeCeiling: 1_300_000,
        },
      }),
    });

    render(<FurusatoNozeiTab results={results} furusatoPlan={{ donationAmount: 100_000 }} />);

    const limitTooltip = screen.getByTitle('Donation Limit Explanation');

    expect(within(limitTooltip).queryByText(/2027 onward/)).not.toBeInTheDocument();
    expect(screen.queryByTitle('Furusato Nozei Cap Applied')).not.toBeInTheDocument();

    const calcTooltip = screen.getByTitle('Residence Tax Credit Calculation');

    expect(
      within(calcTooltip).getByText(/20% cap \(20% × ¥310,000 所得割\): ¥62,000/),
    ).toBeInTheDocument();
    expect(
      within(calcTooltip).getByText(/Statutory fixed cap \(定額上限\): ¥1,930,000$/),
    ).toBeInTheDocument();

    const taxReturnWarning = screen.getByTitle('High Out-of-Pocket Cost');

    expect(
      within(taxReturnWarning).getByText(/statutory 20% income-based cap \(¥62,000\)/),
    ).toBeInTheDocument();
  });
});
