// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeAll } from 'vitest';

import SocialInsuranceTab from '../components/TakeHomeCalculator/tabs/SocialInsurance/SocialInsuranceTab';
import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import type { CommutingAllowanceIncomeStream } from '../types/incomeStreams';
import type { TakeHomeResults, TakeHomeInputs } from '../types/tax';
import { calculateTaxes } from '../utils/taxCalculations';
import { makeDependent, makeSpouse } from './fixtures/dependents';
import {
  makeLatterStageBreakdown,
  makeNHIBreakdown,
  makeResidenceTaxDetails,
  makeTakeHomeResults,
} from './fixtures/takeHomeResults';

// Mock DetailedTooltip to render children directly for easier testing
vi.mock('../components/ui/Tooltips', async () => {
  const { createPortal } = await import('react-dom');
  return {
    DetailedTooltip: ({ title, children }: { title: string; children?: React.ReactNode }) => (
      <>
        <span data-testid="detail-info-tooltip-trigger" title={title}>
          ℹ️
        </span>
        {createPortal(
          <div data-testid="detail-info-tooltip-content">{children}</div>,
          document.body,
        )}
      </>
    ),
    SimpleTooltip: ({ children }: { children?: React.ReactNode }) => (
      <div data-testid="info-tooltip">{children}</div>
    ),
  };
});

// Mock scrollTo for JSDOM
beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
});

/** The text of the whole result row whose label is `label`: the label and its value. */
const resultRowText = (label: string) =>
  screen.getByText(label).closest('div')!.parentElement!.textContent;

describe('SocialInsuranceTab', () => {
  const mockInputs: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { id: '1', type: 'salary', amount: 500000, frequency: 'monthly' }, // 6M annual
      { id: '2', type: 'commutingAllowance', amount: 20000, frequency: 'monthly' }, // 240k annual
    ],
    ageRange: 'age40to59' as const,
    region: 'Tokyo',
    healthInsuranceProvider: 'KyokaiKenpo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2025, // this fixture models income year 2025 (FY2025 rates); drives all tooltips via inputs
  };

  const mockResults: TakeHomeResults = makeTakeHomeResults({
    annualIncome: 6000000,
    healthInsurance: 300000,
    pensionPayments: 500000,
    employmentInsurance: 30000,
    nationalIncomeTax: 100000,
    residenceTax: makeResidenceTaxDetails({ totalResidenceTax: 200000 }),
    takeHomeIncome: 4870000,
    healthInsuranceProvider: 'KyokaiKenpo',
    region: 'Tokyo',
    ageRange: 'age40to59',
    hasEmploymentIncome: true,
    totalNetIncome: 4200000,
    residenceTaxBasicDeduction: 430000,
    salaryIncome: 6000000,
    commutingAllowance: 240000,
    grossEmploymentIncome: 6000000,
  });

  it('displays Monthly Remuneration label', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    expect(screen.getAllByText('Monthly Remuneration').length).toBeGreaterThan(0);
  });

  it('shows Monthly Remuneration breakdown in tooltip', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    // Detailed Breakdown is rendered directly by mock
    expect(screen.getByText('Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Base Monthly Salary:')).toBeInTheDocument();
    expect(screen.getAllByText('¥500,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Monthly Commuting Allowance:')).toBeInTheDocument();
    expect(screen.getAllByText('¥20,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Total:')).toBeInTheDocument();
    expect(screen.getAllByText('¥520,000').length).toBeGreaterThan(0);
  });

  it('shows calculation and SMR table in Health Insurance tooltip', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    // With mock, content is rendered directly
    expect(screen.getAllByText(/Standard Monthly Remuneration/i).length).toBeGreaterThan(0);
    // SMR for 520,000 monthly remuneration is 530,000
    expect(screen.getAllByText('¥530,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Monthly Insurance Premium')).toBeInTheDocument();
    // Health insurance premium for 530,000 SMR is 30,475
    expect(screen.getAllByText('¥30,475').length).toBeGreaterThan(0);
  });

  it('shows calculation and SMR table in Pension tooltip', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    // With mock, content is rendered directly
    // "Employees' Pension" is the section header in main tab
    expect(screen.getByText("Employees' Pension")).toBeInTheDocument();

    // Tooltip content:
    expect(screen.getByText('Employees Pension Insurance Calculation')).toBeInTheDocument();

    // Verify Pension SMR is used (Table Column Header)
    expect(screen.getAllByText('Pension SMR').length).toBeGreaterThan(0);

    // Verify Standard Monthly Remuneration is present in calculation box
    expect(screen.getAllByText(/Standard Monthly Remuneration/).length).toBeGreaterThan(0);

    // Verify Monthly Pension Contribution header
    expect(screen.getByText('Monthly Pension Contribution')).toBeInTheDocument();

    // Pension SMR for 520k is also 530k (in the table row)
    expect(screen.getAllByText('¥530,000').length).toBeGreaterThan(0);

    // Verify Table is present title
    expect(screen.getByText('Employees Pension (厚生年金) SMR Table')).toBeInTheDocument();
  });

  it('grades the remuneration on the yearly total, not the sum of its twelfths', () => {
    // 560,000 + 194,000 + 2,000 is 756,000 a year, which is 63,000 a month: the first month of
    // grade 68,000. Dividing each stream first gives 62,999.99999999999, one grade lower.
    const severalStreamsInputs = {
      ...mockInputs,
      incomeStreams: [
        { id: '1', type: 'salary', amount: 560000, frequency: 'annual' },
        { id: '2', type: 'salary', amount: 194000, frequency: 'annual' },
        { id: '3', type: 'commutingAllowance', amount: 2000, frequency: 'annual' },
      ],
    } as TakeHomeInputs;

    render(
      <SocialInsuranceTab
        inputs={severalStreamsInputs}
        results={calculateTaxes(severalStreamsInputs)}
      />,
    );

    const smrRow = screen.getAllByText('Standard Monthly Remuneration')[0]!.parentElement!;

    expect(within(smrRow).getByText('¥68,000')).toBeInTheDocument();
  });

  it('shows the salary and commuting allowance the calculation charged, not the entered streams', () => {
    // The entered streams say 520,000 a month; the results say 63,000. The tab and the tooltips it
    // opens show the results, so nothing on the tab can disagree with the premiums beside it.
    const results = { ...mockResults, salaryIncome: 754_000, commutingAllowance: 2_000 };

    render(<SocialInsuranceTab inputs={mockInputs} results={results} />);

    expect(resultRowText('Annual Salary Income')).toContain('¥754,000');
    expect(screen.getByText('Total:').nextElementSibling).toHaveTextContent('¥63,000');
    expect(screen.queryByText('¥520,000')).not.toBeInTheDocument();

    const smrRow = screen.getAllByText('Standard Monthly Remuneration')[0]!.parentElement!;

    expect(within(smrRow).getByText('¥68,000')).toBeInTheDocument();
  });

  it('shows the bonus total the calculation summed', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    expect(screen.queryByText('Annual Bonus Income')).not.toBeInTheDocument();

    render(
      <SocialInsuranceTab inputs={mockInputs} results={{ ...mockResults, bonusIncome: 900_000 }} />,
    );

    expect(resultRowText('Annual Bonus Income')).toContain('¥900,000');
  });

  it('handles high income caps correctly (Health vs Pension SMR)', () => {
    const highIncomeInputs = {
      ...mockInputs,
      incomeStreams: [
        { id: '1', type: 'salary', amount: 800000, frequency: 'monthly' }, // 800k/month
      ],
    } as TakeHomeInputs;

    // 800k falls into Grade 39 (770k-810k) -> SMR 790k
    // Pension Caps at Grade 32 (635k+) -> SMR 650k
    render(
      <SocialInsuranceTab inputs={highIncomeInputs} results={calculateTaxes(highIncomeInputs)} />,
    );

    // 1. Check Health Insurance Tooltip -> Should show SMR 790,000
    expect(screen.getAllByText(/Grade:/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/¥790,000/).length).toBeGreaterThan(0);

    // 2. Check Pension Tooltip -> Should show Pension SMR 650,000
    expect(screen.getByText('Employees Pension Insurance Calculation')).toBeInTheDocument();
    expect(screen.getByText('Pension SMR')).toBeInTheDocument();

    // Check for capped value
    expect(screen.getAllByText('¥650,000').length).toBeGreaterThan(0);
    expect(screen.getByText(/\(Maximum Cap\)/)).toBeInTheDocument();
  });

  it('assesses National Health Insurance after the stepped residence tax basic deduction', () => {
    // 国民健康保険法施行令第29条の7第2項第4号 points at the 地方税法 basic deduction, which is
    // ¥150,000 at ¥25,000,000 of 合計所得金額; the calculation applies the same figure.
    const inputs = {
      ...mockInputs,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      incomeStreams: [{ id: 'b1', type: 'business' as const, amount: 25_000_000 }],
    };
    const results = {
      ...mockResults,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      hasEmploymentIncome: false,
      grossEmploymentIncome: 0,
      salaryIncome: 0,
      commutingAllowance: 0,
      netBusinessAndMiscIncome: 25_000_000,
      totalNetIncome: 25_000_000,
      residenceTaxBasicDeduction: 150_000,
      nhiBreakdown: makeNHIBreakdown({
        medicalPortion: 670_000,
        elderlySupportPortion: 260_000,
      }),
    };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(resultRowText('Basic Deduction')).toContain('-¥150,000');
    expect(resultRowText('NHI Calculation Base')).toContain('¥24,850,000');
  });

  it('displays the full basic deduction and a zero base for non-taxable net income', () => {
    // When net income is within the municipal non-taxable threshold, residence tax is exempt,
    // but the engine returns the statutory 地方税法 basic deduction of ¥430,000 in
    // results.residenceTaxBasicDeduction, and NHI assesses after it.
    const inputs = {
      ...mockInputs,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      incomeStreams: [{ id: 'b1', type: 'business' as const, amount: 430_000 }],
    };
    const results = {
      ...mockResults,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      hasEmploymentIncome: false,
      grossEmploymentIncome: 0,
      salaryIncome: 0,
      commutingAllowance: 0,
      netBusinessAndMiscIncome: 430_000,
      totalNetIncome: 430_000,
      residenceTaxBasicDeduction: 430_000,
    };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(resultRowText('Basic Deduction')).toContain('-¥430,000');
    expect(resultRowText('NHI Calculation Base')).toContain('¥0');
  });

  it('displays a positive NHI calculation base when net income is non-taxable for residence tax but exceeds ¥430,000', () => {
    // At ¥436,000 of miscellaneous income, the taxpayer is within the municipal non-taxable
    // threshold (e.g. ≤ ¥450,000 in Tokyo), so residence tax is 0. However, NHI assesses on
    // income after the statutory basic deduction of ¥430,000, leaving a ¥6,000 calculation base.
    const inputs = {
      ...mockInputs,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      incomeStreams: [{ id: 'm1', type: 'miscellaneous' as const, amount: 436_000 }],
    };
    const results = {
      ...mockResults,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      hasEmploymentIncome: false,
      grossEmploymentIncome: 0,
      salaryIncome: 0,
      commutingAllowance: 0,
      netBusinessAndMiscIncome: 436_000,
      totalNetIncome: 436_000,
      residenceTaxBasicDeduction: 430_000,
    };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(resultRowText('Basic Deduction')).toContain('-¥430,000');
    expect(resultRowText('NHI Calculation Base')).toContain('¥6,000');
  });

  it('keeps the pension row with a zero value and an age tooltip for an NHI user outside 20-59', () => {
    const inputs = {
      ...mockInputs,
      ageRange: 'age60to64' as const,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      incomeStreams: [{ id: 'm1', type: 'miscellaneous' as const, amount: 4_000_000 }],
    };
    const results = {
      ...mockResults,
      ageRange: 'age60to64' as const,
      healthInsuranceProvider: 'NationalHealthInsurance' as const,
      region: 'Tokyo-Shinjuku',
      hasEmploymentIncome: false,
      grossEmploymentIncome: 0,
      netBusinessAndMiscIncome: 4_000_000,
      totalNetIncome: 4_000_000,
      pensionPayments: 0,
      nhiBreakdown: makeNHIBreakdown({
        medicalPortion: 300_000,
        elderlySupportPortion: 100_000,
      }),
    };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(screen.getByText('National Pension')).toBeInTheDocument();
    expect(screen.getByText('Annual Contribution')).toBeInTheDocument();
    expect(screen.getByText('¥0')).toBeInTheDocument();
    expect(
      screen.getByText(/no compulsory National Pension .* enrollment covers ages 20-59/),
    ).toBeInTheDocument();
    // The contribution-table tooltip is not shown while nothing is due.
    expect(screen.queryByTitle('Pension Contribution')).not.toBeInTheDocument();
  });

  it('keeps the pension rows with zero values and an age tooltip for a 70-74 employee', () => {
    const inputs = { ...mockInputs, ageRange: 'age70to74' as const };
    const results = { ...mockResults, ageRange: 'age70to74' as const, pensionPayments: 0 };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(screen.getByText("Employees' Pension")).toBeInTheDocument();
    expect(screen.getByText('Salary Contribution')).toBeInTheDocument();
    expect(screen.getByText('Annual Contribution')).toBeInTheDocument();
    expect(
      screen.getByText(/no compulsory Employees' Pension .* enrollment ends at age 70/),
    ).toBeInTheDocument();
    // The SMR-based contribution tooltip is not shown while nothing is due.
    expect(screen.queryByTitle('Pension Contribution')).not.toBeInTheDocument();
  });

  it('shows simple tooltip and omits breakdown table when commuting allowance is 0', () => {
    const noCommutingInputs = {
      ...mockInputs,
      incomeStreams: [{ id: '1', type: 'salary', amount: 500000, frequency: 'monthly' }],
    } as TakeHomeInputs;

    render(
      <SocialInsuranceTab
        inputs={noCommutingInputs}
        results={{ ...mockResults, commutingAllowance: 0 }}
      />,
    );

    // Simple tooltip explanation should be present
    expect(
      screen.getByText(/Monthly remuneration includes base salary plus regular allowances/),
    ).toBeInTheDocument();

    // Breakdown table should NOT be present
    expect(screen.queryByText('Breakdown')).not.toBeInTheDocument();
    expect(screen.queryByText('Base Monthly Salary:')).not.toBeInTheDocument();
    expect(screen.queryByText('Monthly Commuting Allowance:')).not.toBeInTheDocument();
  });

  it('displays SMR Grade sublabel in Health Insurance and Pension rows', () => {
    render(<SocialInsuranceTab inputs={mockInputs} results={mockResults} />);

    expect(screen.getAllByText('Salary Premium').length).toBeGreaterThan(0);
    expect(screen.getByText('(SMR Grade 31)')).toBeInTheDocument();
    expect(screen.getByText('Salary Contribution')).toBeInTheDocument();
    expect(screen.getByText('(SMR Grade 28)')).toBeInTheDocument();
  });
});

describe('SocialInsuranceTab at ages 65 and over', () => {
  const baseInputs: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [{ id: 'm1', type: 'miscellaneous', amount: 4_000_000 }],
    ageRange: 'age75plus',
    region: 'Tokyo',
    healthInsuranceProvider: 'LatterStageElderly',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    longTermCareCategory1Premium: 150_000,
    incomeYear: 2026,
  };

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
    longTermCareCategory1Premium: 150_000,
  });

  it('renders the latter-stage premium breakdown and no-pension note at 75+', () => {
    render(<SocialInsuranceTab inputs={baseInputs} results={baseResults} />);

    expect(screen.getByText('Medical System for the Elderly (75+)')).toBeInTheDocument();
    expect(screen.getByText('Premium Calculation Base')).toBeInTheDocument();
    expect(screen.getByText('Medical Portion')).toBeInTheDocument();
    expect(screen.getByText('Child Support Portion')).toBeInTheDocument();
    expect(screen.getAllByText('¥401,500').length).toBeGreaterThan(0);
    expect(screen.getByText(/enrollment ends at age 70 and National Pension/)).toBeInTheDocument();
    expect(screen.queryByText('Salary Contribution')).not.toBeInTheDocument();
  });

  it('assesses the 後期高齢者医療 premium after the residence tax basic deduction', () => {
    // Like National Health Insurance, this premium takes the 地方税法 deduction, which steps
    // down above ¥24,000,000 of net income.
    render(
      <SocialInsuranceTab
        inputs={baseInputs}
        results={{
          ...baseResults,
          totalNetIncome: 25_000_000,
          residenceTaxBasicDeduction: 150_000,
        }}
      />,
    );

    expect(resultRowText('Basic Deduction')).toContain('-¥150,000');
    expect(resultRowText('Premium Calculation Base')).toContain('¥24,850,000');
  });

  it('renders the 第1号 long-term care premium row and includes it in the total at 75+', () => {
    render(<SocialInsuranceTab inputs={baseInputs} results={baseResults} />);

    expect(screen.getByText('Age 65+ Long-term Care Insurance')).toBeInTheDocument();
    expect(screen.getAllByText('¥150,000').length).toBeGreaterThan(0);
    // 408,500 health insurance + 0 pension + 150,000 第1号.
    expect(screen.getByText('Annual Social Insurance')).toBeInTheDocument();
    expect(screen.getByText('¥558,500')).toBeInTheDocument();
  });

  const tooltipText = () =>
    screen
      .getAllByTestId('detail-info-tooltip-content')
      .map(node => node.textContent)
      .join('\n');

  it('shows one ≈ row and leaves the derivation to the tooltip when estimated', () => {
    render(
      <SocialInsuranceTab
        inputs={baseInputs}
        results={{
          ...baseResults,
          longTermCareCategory1Premium: 128_900,
          longTermCareCategory1Estimate: {
            currentFiscalYear: {
              tier: 9,
              multiplier: 1.7,
              annualBase: 75_840,
              premium: 128_900,
            },
            baseScope: 'Tokyo',
            total: 128_900,
          },
        }}
      />,
    );

    expect(screen.getByText('Estimated Annual Premium')).toBeInTheDocument();
    expect(screen.getByText('≈ ¥128,900')).toBeInTheDocument();
    // 408,500 health insurance + 0 pension + the 128,900 estimate.
    expect(screen.getByText('¥537,400')).toBeInTheDocument();
    // The tier and 基準額 belong to the tooltip, not to rows that would read as the total's
    // arithmetic. The region is named in English alone, unlike the bilingual dropdown.
    expect(screen.queryByText('Income Tier (所得段階)')).not.toBeInTheDocument();
    expect(tooltipText()).toContain('the Tokyo average');
    expect(tooltipText()).not.toContain('東京都');
    expect(tooltipText()).toContain('Tier 9 of 13: ¥75,840 × 1.7 = ¥128,900');
  });

  it('names the national average when the region resolves to no prefecture', () => {
    render(
      <SocialInsuranceTab
        inputs={baseInputs}
        results={{
          ...baseResults,
          longTermCareCategory1Premium: 89_600,
          longTermCareCategory1Estimate: {
            currentFiscalYear: { tier: 6, multiplier: 1.2, annualBase: 74_700, premium: 89_600 },
            baseScope: 'national',
            total: 89_600,
          },
        }}
      />,
    );

    expect(tooltipText()).toContain('the national average');
    expect(tooltipText()).not.toContain('東京都');
  });

  it('explains the premium without a derivation when the amount was entered', () => {
    // baseResults carries an entered premium and no estimate. The same tooltip serves both the
    // input form and this tab, so it has to drop the estimate's arithmetic and keep the rest
    // rather than disappear.
    render(<SocialInsuranceTab inputs={baseInputs} results={baseResults} />);

    const text = tooltipText();

    expect(text).toContain('billed by the municipality through income tiers');
    expect(text).toContain('entered rather than estimated');
    expect(text).not.toContain('Tier');
    expect(text).not.toContain('weighted');
  });

  it('shows each fiscal year separately when the total is a blend', () => {
    // The case the flattened rows could not express: no single tier and multiplier derive
    // ¥26,200, so the tooltip has to show both years and how they are weighted.
    render(
      <SocialInsuranceTab
        inputs={baseInputs}
        results={{
          ...baseResults,
          longTermCareCategory1Premium: 26_200,
          longTermCareCategory1Estimate: {
            previousFiscalYear: {
              tier: 2,
              multiplier: 0.485,
              annualBase: 74_700,
              premium: 36_200,
            },
            currentFiscalYear: { tier: 1, multiplier: 0.285, annualBase: 74_700, premium: 21_200 },
            baseScope: 'national',
            total: 26_200,
          },
        }}
      />,
    );

    expect(screen.getByText('≈ ¥26,200')).toBeInTheDocument();

    const text = tooltipText();

    expect(text).toContain('Tier 2 of 13: ¥74,700 × 0.485 = ¥36,200');
    expect(text).toContain('Tier 1 of 13: ¥74,700 × 0.285 = ¥21,200');
    // The weights are stated as weights, not as a share of elapsed time: January-March is a
    // quarter of the calendar year, not a third.
    expect(text).toContain('January-March (weighted 1⁄3)');
    expect(text).toContain('April-December (weighted 2⁄3)');
    expect(text).toContain('¥36,200 × 1⁄3 + ¥21,200 × 2⁄3 = ¥26,200');
  });

  it('omits the 第1号 section when no premium applies at 75+', () => {
    render(
      <SocialInsuranceTab
        inputs={{ ...baseInputs, longTermCareCategory1Premium: 0 }}
        results={{ ...baseResults, longTermCareCategory1Premium: undefined }}
      />,
    );

    expect(screen.queryByText('Age 65+ Long-term Care Insurance')).not.toBeInTheDocument();
    // The annual premium and the social insurance total are both 408,500 with nothing else due.
    expect(screen.getAllByText('¥408,500')).toHaveLength(2);
  });

  it('renders the 第1号 section alongside employee health insurance at 65-69', () => {
    const inputs: TakeHomeInputs = {
      ...baseInputs,
      incomeStreams: [{ id: 's1', type: 'salary', amount: 300_000, frequency: 'monthly' }],
      ageRange: 'age65to69',
      healthInsuranceProvider: 'KyokaiKenpo',
    };
    const results: TakeHomeResults = {
      ...baseResults,
      ageRange: 'age65to69',
      healthInsuranceProvider: 'KyokaiKenpo',
      hasEmploymentIncome: true,
      grossEmploymentIncome: 3_600_000,
      salaryIncome: 3_600_000,
      healthInsurance: 200_000,
      pensionPayments: 300_000,
      employmentInsurance: 18_000,
      latterStageBreakdown: undefined,
    };

    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(screen.getByText("Employees' Health Insurance")).toBeInTheDocument();
    expect(screen.queryByText('Medical System for the Elderly (75+)')).not.toBeInTheDocument();
    expect(screen.getByText('Age 65+ Long-term Care Insurance')).toBeInTheDocument();
    // 200,000 + 300,000 + 18,000 + 150,000.
    expect(screen.getByText('¥668,000')).toBeInTheDocument();
  });
});

/**
 * The tab divides the calculation's yearly salary and commuting allowance down to a monthly
 * remuneration and looks up the standard remuneration (標準報酬月額) band from it. A commuting
 * allowance entered per three months, per six months or per year reaches the calculation as a
 * yearly amount, so these cases put the result on each side of a band boundary at every
 * frequency, including the amounts whose division does not terminate in binary.
 */
describe('SocialInsuranceTab standard-remuneration band boundaries', () => {
  const baseInputs: TakeHomeInputs = {
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [],
    ageRange: 'age40to59',
    region: 'Tokyo',
    healthInsuranceProvider: 'KyokaiKenpo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2025,
  };

  interface BandCase {
    /** Frequency the commuting allowance is entered at. */
    frequency: CommutingAllowanceIncomeStream['frequency'];
    /** Commuting allowance per period, as entered. */
    commuting: number;
    /** Monthly salary, chosen to place the total beside a band boundary. */
    salary: number;
    /** The commuting allowance per month, as the tab displays it. */
    monthlyCommuting: string;
    /** The monthly remuneration the bands are read from, as the tab displays it. */
    remuneration: string;
    /** Health insurance standard remuneration for that monthly remuneration. */
    healthSMR: string;
    /** Employees' pension standard remuneration for that monthly remuneration. */
    pensionSMR: string;
  }

  // The boundary at 515,000 separates 500,000 from 530,000 in both tables. The one at 665,000
  // separates 650,000 from 680,000 for health insurance while the pension table has already
  // reached its 650,000 ceiling, so it reads the same monthly remuneration differently.
  const BAND_CASES: BandCase[] = [
    {
      frequency: 'monthly',
      commuting: 20_000,
      salary: 494_999,
      monthlyCommuting: '¥20,000',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: 'monthly',
      commuting: 20_000,
      salary: 495_000,
      monthlyCommuting: '¥20,000',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: '3-months',
      commuting: 60_000,
      salary: 494_999,
      monthlyCommuting: '¥20,000',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: '3-months',
      commuting: 60_000,
      salary: 495_000,
      monthlyCommuting: '¥20,000',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: '3-months',
      commuting: 100_000,
      salary: 481_666,
      monthlyCommuting: '¥33,333',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: '3-months',
      commuting: 100_000,
      salary: 481_667,
      monthlyCommuting: '¥33,333',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: '6-months',
      commuting: 120_000,
      salary: 494_999,
      monthlyCommuting: '¥20,000',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: '6-months',
      commuting: 120_000,
      salary: 495_000,
      monthlyCommuting: '¥20,000',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: '6-months',
      commuting: 100_000,
      salary: 498_333,
      monthlyCommuting: '¥16,667',
      remuneration: '¥515,000',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: '6-months',
      commuting: 100_000,
      salary: 498_334,
      monthlyCommuting: '¥16,667',
      remuneration: '¥515,001',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: 'annual',
      commuting: 240_000,
      salary: 494_999,
      monthlyCommuting: '¥20,000',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: 'annual',
      commuting: 240_000,
      salary: 495_000,
      monthlyCommuting: '¥20,000',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: 'annual',
      commuting: 100_000,
      salary: 506_666,
      monthlyCommuting: '¥8,333',
      remuneration: '¥514,999',
      healthSMR: '¥500,000',
      pensionSMR: '¥500,000',
    },
    {
      frequency: 'annual',
      commuting: 100_000,
      salary: 506_667,
      monthlyCommuting: '¥8,333',
      remuneration: '¥515,000',
      healthSMR: '¥530,000',
      pensionSMR: '¥530,000',
    },
    {
      frequency: '3-months',
      commuting: 100_000,
      salary: 631_666,
      monthlyCommuting: '¥33,333',
      remuneration: '¥664,999',
      healthSMR: '¥650,000',
      pensionSMR: '¥650,000',
    },
    {
      frequency: '3-months',
      commuting: 100_000,
      salary: 631_667,
      monthlyCommuting: '¥33,333',
      remuneration: '¥665,000',
      healthSMR: '¥680,000',
      pensionSMR: '¥650,000',
    },
  ];

  /** The value cell of a `label` row in the monthly remuneration breakdown table. */
  const breakdownValue = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

  /** Every `label` row of a tooltip's supporting-details block, as its displayed value. */
  const detailValues = (label: string) =>
    screen
      .getAllByText(label)
      .map(node => node.parentElement?.textContent.slice(label.length) ?? '')
      .filter(text => text.startsWith('¥'));

  it.each(BAND_CASES)(
    'reads $remuneration and health SMR $healthSMR from a commuting allowance of $commuting every $frequency',
    ({ frequency, commuting, salary, monthlyCommuting, remuneration, healthSMR, pensionSMR }) => {
      const inputs: TakeHomeInputs = {
        ...baseInputs,
        incomeStreams: [
          { id: 's1', type: 'salary', amount: salary, frequency: 'monthly' },
          { id: 'c1', type: 'commutingAllowance', amount: commuting, frequency },
        ],
      };

      render(<SocialInsuranceTab inputs={inputs} results={calculateTaxes(inputs)} />);

      expect(breakdownValue('Monthly Commuting Allowance:')).toBe(monthlyCommuting);
      expect(breakdownValue('Total:')).toBe(remuneration);
      // The health insurance and the pension tooltip each restate the monthly remuneration.
      expect(detailValues('Monthly Remuneration')).toEqual([remuneration, remuneration]);
      expect(detailValues('Standard Monthly Remuneration')).toEqual([healthSMR, pensionSMR]);
    },
  );
});

describe('SocialInsuranceTab household NHI calculation base display', () => {
  it('displays Taxpayer Calculation Base, Other Enrolled Members, and NHI Calculation Base', () => {
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 's1', type: 'business', amount: 5_000_000 }],
      incomeYear: 2026,
      ageRange: 'age40to59',
      region: 'Tokyo-Setagaya',
      healthInsuranceProvider: 'NationalHealthInsurance',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '40to59',
          // Net employment income in 2026: 1,190,000 - 740,000 = 450,000.
          // Base: 450,000 - 430,000 = 20,000.
          income: {
            grossEmploymentIncome: 1_190_000,
            grossPublicPensionIncome: 0,
            otherNetIncome: 0,
          },
          healthInsurance: 'nhi',
        }),
      ],
    };

    render(<SocialInsuranceTab inputs={inputs} results={calculateTaxes(inputs)} />);

    // Taxpayer base: 5,000,000 - 430,000 = 4,570,000
    expect(resultRowText('Taxpayer Calculation Base')).toContain('¥4,570,000');

    // Other members base: 20,000
    expect(resultRowText('Other Enrolled Members')).toContain('¥20,000');

    // Household total base: 4,570,000 + 20,000 = 4,590,000
    expect(resultRowText('NHI Calculation Base')).toContain('¥4,590,000');
  });

  it('renders manual social insurance amount rather than ¥0 when manual entry is active', () => {
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 's1', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      incomeYear: 2026,
      ageRange: 'age20to39',
      region: 'Tokyo',
      healthInsuranceProvider: 'KyokaiKenpo',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 680_000,
      dependents: [],
    };

    render(<SocialInsuranceTab inputs={inputs} results={calculateTaxes(inputs)} />);

    expect(resultRowText('Total Social Insurance')).toContain('¥680,000');
  });

  it('renders deemed-head Household NHI portion rows and cap indicators for EHI taxpayer', () => {
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'salary', type: 'salary', amount: 5_000_000, frequency: 'annual' }],
      incomeYear: 2026,
      ageRange: 'age20to39',
      region: 'Tokyo-Setagaya',
      healthInsuranceProvider: 'KyokaiKenpo',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '40to59',
          income: {
            grossEmploymentIncome: 0,
            grossPublicPensionIncome: 0,
            otherNetIncome: 20_000_000, // Very high income to hit caps
          },
          healthInsurance: 'nhi',
        }),
      ],
    };

    const results = calculateTaxes(inputs);
    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    // Deemed-head household NHI section should display all portion rows
    expect(screen.getByText('National Health Insurance')).toBeDefined();
    expect(resultRowText('NHI Calculation Base')).toBeDefined();
    expect(resultRowText('Medical Portion')).toBeDefined();
    expect(resultRowText('Elderly Support Portion')).toBeDefined();
    expect(resultRowText('Long-term Care Portion')).toBeDefined();
    expect(resultRowText('Child Support Portion')).toBeDefined();
    expect(resultRowText('Household NHI Premium')).toBeDefined();

    // Verify portions are non-zero and sum to household NHI premium
    const summary = results.nhiHousehold!;

    expect(summary.householdPortions.medical).toBeGreaterThan(0);
    expect(summary.householdPortions.elderlySupport).toBeGreaterThan(0);
    expect(summary.householdPortions.longTermCare).toBeGreaterThan(0);
    expect(summary.householdPortions.childSupport).toBeGreaterThan(0);

    // Caps should be flagged on the summary
    expect(summary.householdCaps.medicalCapped).toBe(true);
  });

  it('does not mix household NHI bases into the 75+ Latter-Stage Elderly income-basis block when 2+ dependents are on NHI', () => {
    // 75+ taxpayer on 後期高齢者医療制度 with high business income (base: 5,000,000 - 430,000 = 4,570,000)
    // plus 2 cohabiting NHI members with lower income (spouse base: 570,000; child base: 0).
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'b1', type: 'business', amount: 5_000_000 }],
      incomeYear: 2026,
      ageRange: 'age75plus',
      region: 'Tokyo',
      healthInsuranceProvider: 'LatterStageElderly',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '65to69',
          income: {
            grossEmploymentIncome: 0,
            grossPublicPensionIncome: 0,
            otherNetIncome: 1_000_000,
          },
          isClaimedAsDependent: false,
          healthInsurance: 'nhi',
        }),
        makeDependent({
          id: 'child',
          relationship: 'child',
          ageRange: '23to39',
          income: {
            grossEmploymentIncome: 0,
            grossPublicPensionIncome: 0,
            otherNetIncome: 0,
          },
          disability: 'none',
          isSameHousehold: true,
          isClaimedAsDependent: true,
          healthInsurance: 'nhi',
          isHouseholdHead: false,
        }),
      ],
    };

    const results = calculateTaxes(inputs);
    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    // Latter-Stage Elderly block shows only the taxpayer's own Premium Calculation Base,
    // without Taxpayer Calculation Base / negative Other Enrolled Members rows.
    expect(screen.queryByText('Taxpayer Calculation Base')).not.toBeInTheDocument();
    expect(screen.queryByText('Other Enrolled Members')).not.toBeInTheDocument();
    expect(resultRowText('Premium Calculation Base')).toContain('¥4,570,000');

    // Separate Household NHI Calculation Base row shows the 2 NHI dependents' combined base (570,000).
    expect(resultRowText('NHI Calculation Base')).toContain('¥570,000');
    expect(resultRowText('Household NHI Premium')).toBeDefined();
  });

  it('keeps Long-term Care and Child Support portion rows visible at ¥0 when paymentAttribution is none', () => {
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'b1', type: 'business', amount: 4_000_000 }],
      incomeYear: 2026,
      ageRange: 'age40to59',
      region: 'Tokyo-Setagaya',
      healthInsuranceProvider: 'NationalHealthInsurance',
      nhiPaymentAttribution: 'none',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [],
    };

    const results = calculateTaxes(inputs);
    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(screen.getByText(/Paid separately \/ not by taxpayer/)).toBeInTheDocument();
    expect(resultRowText('Medical Portion')).toContain('¥0');
    expect(resultRowText('Elderly Support Portion')).toContain('¥0');
    expect(resultRowText('Long-term Care Portion')).toContain('¥0');
    expect(resultRowText('Child Support Portion')).toContain('¥0');
    expect(resultRowText('Annual Premium')).toContain('¥0');
  });

  it('renders Family row with collapsible member breakdown under National Pension for employee taxpayer', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'salary', type: 'salary', amount: 6_000_000, frequency: 'annual' }],
      incomeYear: 2026,
      ageRange: 'age40to59',
      region: 'Tokyo',
      healthInsuranceProvider: 'KyokaiKenpo',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [
        makeDependent({
          id: 'child-1',
          relationship: 'child',
          ageRange: '20to22',
          isSameHousehold: false,
          taxpayerPaysNationalPension: true,
        }),
        makeDependent({
          id: 'child-2',
          relationship: 'child',
          ageRange: '20to22',
          isSameHousehold: false,
          taxpayerPaysNationalPension: true,
          nationalPensionCustomAmount: 107_520,
        }),
      ],
    };

    const results = calculateTaxes(inputs);
    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    expect(screen.queryByText('Family National Pension')).not.toBeInTheDocument();

    const npHeading = screen.getByText('National Pension').closest('h6')!;
    const npSection = npHeading.parentElement!;

    // NationalPensionTooltip (Annual Total) is shown once on the heading, not duplicated
    expect(within(npHeading).getByTitle('Pension Contribution')).toBeInTheDocument();
    expect(screen.getAllByTitle('Pension Contribution')).toHaveLength(2); // Employees' Pension + National Pension

    const familyToggle = within(npSection).getByRole('button', { name: 'Family' });

    expect(familyToggle).toHaveAttribute('aria-expanded', 'false');
    expect(familyToggle.closest('div')!.parentElement!.textContent).toContain('¥321,330');
    expect(
      within(npSection).getByText('Annual Contribution').closest('div')!.parentElement!.textContent,
    ).toContain('¥321,330');

    await user.click(familyToggle);

    expect(familyToggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(npSection).getByText('Child 1').closest('div')!.parentElement!.textContent,
    ).toContain('¥213,810');
    expect(
      within(npSection).getByText('Child 2 (custom)').closest('div')!.parentElement!.textContent,
    ).toContain('¥107,520');

    expect(resultRowText('Annual Social Insurance')).toContain(
      `¥${(results.healthInsurance + results.pensionPayments + (results.employmentInsurance ?? 0) + 321_330).toLocaleString('en-US')}`,
    );

    const tooltipTexts = screen
      .getAllByTestId('detail-info-tooltip-content')
      .map(node => node.textContent)
      .join('\n');

    expect(tooltipTexts).toContain('Annual Total');
    expect(tooltipTexts).toContain('deductible under the Social Insurance Deduction');
    expect(tooltipTexts).toContain(
      'standard full-year Category 1 contribution or the custom amount',
    );
    expect(
      screen.getByRole('link', {
        name: /NTA: Social Insurance Deduction \(国税庁: 社会保険料控除 No\.1130\)/,
      }),
    ).toHaveAttribute('href', 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm');
  });

  it('renders Taxpayer and Family rows under a single National Pension section for NHI taxpayer', async () => {
    const user = userEvent.setup();
    const inputs: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: 'biz', type: 'business', amount: 4_000_000 }],
      incomeYear: 2026,
      ageRange: 'age40to59',
      region: 'Tokyo-Setagaya',
      healthInsuranceProvider: 'NationalHealthInsurance',
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      dependents: [
        makeSpouse({
          id: 'spouse-np',
          ageRange: '40to59',
          taxpayerPaysNationalPension: true,
        }),
      ],
    };

    const results = calculateTaxes(inputs);
    render(<SocialInsuranceTab inputs={inputs} results={results} />);

    const npHeadings = screen.getAllByText('National Pension');

    expect(npHeadings).toHaveLength(1);

    const npHeading = npHeadings[0]!.closest('h6')!;
    const npSection = npHeading.parentElement!.parentElement!;

    // NationalPensionTooltip appears once on the heading rather than duplicated on Taxpayer and Family
    expect(within(npHeading).getByTitle('Pension Contribution')).toBeInTheDocument();
    expect(screen.getAllByTitle('Pension Contribution')).toHaveLength(1);
    expect(screen.getAllByText('Annual Total')).toHaveLength(1);

    expect(
      within(npSection).getByText('Taxpayer').closest('div')!.parentElement!.textContent,
    ).toContain('¥213,810');

    const familyToggle = within(npSection).getByRole('button', { name: 'Family' });

    expect(familyToggle).toHaveAttribute('aria-expanded', 'false');
    expect(familyToggle.closest('div')!.parentElement!.textContent).toContain('¥213,810');
    expect(
      within(npSection).getByText('Annual Contribution').closest('div')!.parentElement!.textContent,
    ).toContain('¥427,620');

    await user.click(familyToggle);

    expect(familyToggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(npSection).getByText('Spouse').closest('div')!.parentElement!.textContent,
    ).toContain('¥213,810');
  });

  it('shows period-split SMR grade range and breakdown in 2027 when pension cap rises to Grade 33', () => {
    const inputs2027: TakeHomeInputs = {
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [{ id: '1', type: 'salary', amount: 8_400_000, frequency: 'annual' }],
      ageRange: 'age40to59',
      region: 'Tokyo',
      healthInsuranceProvider: 'KyokaiKenpo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2027,
    };

    const results2027 = calculateTaxes(inputs2027);
    render(<SocialInsuranceTab inputs={inputs2027} results={results2027} />);

    expect(screen.getByText('(SMR Grade 32 → 33)')).toBeInTheDocument();
    expect(screen.getByText('Salary Contribution (2027)')).toBeInTheDocument();
    expect(screen.getByText('Employee Rate')).toBeInTheDocument();
    expect(screen.getByText('9.15% of SMR')).toBeInTheDocument();
    expect(screen.getByText('Jan–Sep')).toBeInTheDocument();
    expect(screen.getByText('Oct–Dec')).toBeInTheDocument();
    expect(screen.getAllByText('¥721,935')).toHaveLength(3);
    expect(screen.queryByText(/September billing/)).not.toBeInTheDocument();
  });
});
