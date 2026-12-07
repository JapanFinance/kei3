// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
  EMPTY_PERSONAL_CIRCUMSTANCES,
} from '../types/deductionsAndCredits';
import {
  DEFAULT_PROVIDER,
  NATIONAL_HEALTH_INSURANCE_ID,
  DEPENDENT_COVERAGE_ID,
} from '../types/healthInsurance';
import type { TakeHomeInputs } from '../types/tax';
import { calculateNetIncomeComponents } from '../utils/incomeBreakdown';
import { calculateTaxes } from '../utils/taxCalculations';
import { makeSpouse } from './fixtures/dependents';

describe('calculateTaxes with investment income streams', () => {
  // Baseline: the 5,000,000-yen salary case from the top-level describe block above.
  const salaryInputs = (streams: TakeHomeInputs['incomeStreams'] = []) => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary' as const, amount: 5_000_000, frequency: 'annual' as const, id: 'salary' },
      ...streams,
    ],
    ageRange: 'age20to39' as const,
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });

  it('counts a withheld-only amount in annual income and in take-home net of the tax withheld', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: 1_000_000,
          dividends: 200_000,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
          id: 'account',
        },
      ]),
    );

    expect(result.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
    expect(result.residenceTax.totalResidenceTax).toBe(baseline.residenceTax.totalResidenceTax);
    expect(result.healthInsurance).toBe(baseline.healthInsurance);
    expect(result.pensionPayments).toBe(baseline.pensionPayments);
    expect(result.totalNetIncome).toBe(baseline.totalNetIncome);

    // base = max(0, 1,000,000 + 200,000) = 1,200,000; 15.315% = 183,780; 5% = 60,000
    expect(result.investmentIncome).toEqual({
      withheld: {
        accounts: [{ position: 1, capitalGains: 1_000_000, dividends: 200_000, base: 1_200_000 }],
        dividends: 0,
        interest: 0,
        received: 1_200_000,
        taxedAmount: 1_200_000,
        tax: { national: 183_780, residence: 60_000, total: 243_780 },
      },
    });
    // The 1,200,000 is income received; the 243,780 withheld on it is a tax like any other.
    expect(result.annualIncome).toBe(baseline.annualIncome + 1_200_000);
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome + 1_200_000 - 243_780);
  });

  it('nets a capital loss against dividends down to zero tax when the loss is larger', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: -500_000,
          dividends: 300_000,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
          id: 'account',
        },
      ]),
    );

    expect(result.investmentIncome?.withheld?.tax.total).toBe(0);
    // The net loss of 200,000 is money gone, so it lowers take-home with nothing withheld.
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome - 200_000);
  });

  it('taxes only the remainder when a capital loss partially offsets dividends', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: -500_000,
          dividends: 800_000,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
          id: 'account',
        },
      ]),
    );

    // base = 300,000; national = 45,945; residence = 15,000; total = 60,945
    expect(result.investmentIncome?.withheld?.tax.total).toBe(60_945);
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome + 300_000 - 60_945);
  });

  it('does not change National Health Insurance when only deposit interest is reported', () => {
    // Non-employment-income NHI baseline: 5,000,000-yen miscellaneous income.
    const nhiInputs = (streams: TakeHomeInputs['incomeStreams'] = []) => ({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        { type: 'miscellaneous' as const, amount: 5_000_000, id: 'misc' },
        ...streams,
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });
    const baseline = calculateTaxes(nhiInputs());
    const result = calculateTaxes(
      nhiInputs([
        {
          type: 'interest',
          payerDomicile: 'domestic',
          amount: 100_000,
          id: 'interest',
          foreignTax: 0,
        },
      ]),
    );

    expect(result.healthInsurance).toBe(baseline.healthInsurance);
    expect(result.totalNetIncome).toBe(baseline.totalNetIncome);
    expect(result.investmentIncome?.withheld?.tax).toEqual({
      national: 15_315,
      residence: 5_000,
      total: 20_315,
    });
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome + 100_000 - 20_315);
  });

  it('handles a capital loss with no dividends to net against (withheld tax is zero)', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: -300_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
          id: 'account',
        },
      ]),
    );

    // The loss has no dividends in its account to net against, so the base is max(0, −300,000).
    expect(result.investmentIncome).toEqual({
      withheld: {
        accounts: [{ position: 1, capitalGains: -300_000, dividends: 0, base: 0 }],
        dividends: 0,
        interest: 0,
        received: -300_000,
        taxedAmount: 0,
        tax: { national: 0, residence: 0, total: 0 },
      },
    });
    expect(result.annualIncome).toBe(baseline.annualIncome - 300_000);
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome - 300_000);
  });

  it('truncates withholding to the whole yen on top of earned income', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'dividends',
          shareType: 'listed',
          paymentChannel: 'domestic',
          isReported: false,
          issuerDomicile: 'domestic',
          foreignTax: 0,
          amount: 1_234_567,
          id: 'dividends',
        },
      ]),
    );

    // 1,234,567 * 0.15315 = 189,073.93...; 1,234,567 * 0.05 = 61,728.35
    expect(result.investmentIncome?.withheld?.tax).toEqual({
      national: 189_073,
      residence: 61_728,
      total: 250_801,
    });
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome + 1_234_567 - 250_801);
  });

  it('leaves investmentIncome absent and results identical when every stream amount is zero', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: 0,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
          id: 'account',
        },
        { type: 'interest', payerDomicile: 'domestic', amount: 0, id: 'interest', foreignTax: 0 },
      ]),
    );

    expect(result.investmentIncome).toBeUndefined();
    expect(result).toEqual(baseline);
  });

  it('gives an investment-only taxpayer the dividend net of the withholding as take-home', () => {
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          type: 'dividends',
          shareType: 'listed',
          paymentChannel: 'domestic',
          isReported: false,
          issuerDomicile: 'domestic',
          foreignTax: 0,
          amount: 1_000_000,
          id: 'dividends',
        },
      ],
      ageRange: 'age20to39' as const,
      healthInsuranceProvider: DEFAULT_PROVIDER,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      // Manual social insurance entry isolates this case from the NHI/pension data tables,
      // which are unaffected by 申告不要 investment income and are exercised elsewhere.
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.annualIncome).toBe(1_000_000);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    // base = 1,000,000; national = 153,150; residence = 50,000
    expect(result.investmentIncome?.withheld?.tax.total).toBe(203_150);
    expect(result.takeHomeIncome).toBe(1_000_000 - 203_150);
  });

  // The UI offers only the supported variant, so these guard the engine against a stream
  // built elsewhere being silently taxed under the wrong regime.
  it('rejects 一般株式等 gains and dividends, which are a separate 分離課税 class', () => {
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'capitalGains',
            shareType: 'other',
            account: 'domesticNoWithholding',
            amount: 500_000,
            id: 'gains',
          },
        ]),
      ),
    ).toThrow(/一般株式等/);
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'dividends',
            shareType: 'other',
            paymentChannel: 'domestic',
            isReported: false,
            issuerDomicile: 'domestic',
            foreignTax: 0,
            amount: 500_000,
            id: 'dividends',
          },
        ]),
      ),
    ).toThrow(/一般株式等/);
  });

  it('rejects a dividend received outside Japan left off the return, which 措令4条の3② excludes from 申告不要', () => {
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'dividends',
            shareType: 'listed',
            paymentChannel: 'abroad',
            isReported: false,
            issuerDomicile: 'domestic',
            foreignTax: 0,
            amount: 1_000_000,
            id: 'dividends',
          },
        ]),
      ),
    ).toThrow(/措令4条の3/);
  });

  it('rejects a negative interest amount, paid in Japan or outside it', () => {
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'interest',
            payerDomicile: 'domestic',
            amount: -1,
            id: 'interest',
            foreignTax: 0,
          },
        ]),
      ),
    ).toThrow(/Interest cannot be negative/);
    expect(() =>
      calculateTaxes(
        salaryInputs([
          { type: 'interest', payerDomicile: 'foreign', amount: -1, id: 'interest', foreignTax: 0 },
        ]),
      ),
    ).toThrow(/Interest cannot be negative/);
  });
});

describe('calculateTaxes with interest paid outside Japan', () => {
  // The same 5,000,000-yen employee, income year 2026: 給与所得 3,560,000; social insurance
  // 722,252; 所得税 91,700; 住民税 243,100; take-home 3,942,948. 措法3条① settles by
  // 源泉分離課税 only the 一般利子等 国内において支払を受けるべき, so interest with no Japanese
  // payer is 利子所得 inside 総所得金額 (所法22条②一) and is taxed with the rest.
  const salaryInputs = (streams: TakeHomeInputs['incomeStreams'] = []): TakeHomeInputs => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary', amount: 5_000_000, frequency: 'annual', id: 'salary' },
      ...streams,
    ],
    ageRange: 'age20to39',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });
  const foreignInterest = (amount: number, id = 'interest') => ({
    type: 'interest' as const,
    payerDomicile: 'foreign' as const,
    foreignTax: 0,
    amount,
    id,
  });

  it('taxes it in the brackets as 利子所得 inside 総所得金額, with nothing withheld', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(salaryInputs([foreignInterest(100_000)]));

    // 合計所得金額 3,560,000 + 100,000 = 3,660,000, still inside the 1,040,000 基礎控除 tier
    // (up to 4,890,000).
    expect(result.annualIncome).toBe(5_100_000);
    expect(result.totalNetIncome).toBe(3_660_000);
    expect(result.nationalIncomeTaxBasicDeduction).toBe(1_040_000);
    // Nothing is left to withholding, so only the reported part is present.
    expect(result.investmentIncome).toEqual({
      reported: { aggregate: { dividends: 0, interest: 100_000 } },
    });

    // 課税総所得金額 3,660,000 − 722,252 − 1,040,000 = 1,897,748 → 1,897,000, in the 5% bracket:
    // 94,850; with the 2.1% 復興特別所得税 96,841.85 → 96,800.
    expect(result.taxableIncomeForNationalIncomeTax).toBe(1_897_000);
    expect(result.nationalIncomeTaxBase).toBe(94_850);
    expect(result.nationalIncomeTax).toBe(96_800);
    // 住民税: 3,660,000 − 722,252 − 430,000 = 2,507,748 → 2,507,000. The 調整控除 stays 2,500:
    // 課税総所得金額 is over 2,000,000, so it is 5% of max(50,000 人的控除差 − (2,507,000 −
    // 2,000,000), 50,000). 市 150,420 − 1,500 = 148,920 → 148,900; 県 100,280 − 1,000 = 99,280
    // → 99,200; plus the 5,000 均等割 = 253,100.
    expect(result.taxableIncomeForResidenceTax).toBe(2_507_000);
    expect(result.residenceTax.city.cityAdjustmentCredit).toBe(1_500);
    expect(result.residenceTax.prefecture.prefecturalAdjustmentCredit).toBe(1_000);
    expect(result.residenceTax.separate).toBeUndefined();
    expect(result.residenceTax.totalResidenceTax).toBe(253_100);

    // Only the two assessed taxes move: 96,800 − 91,700 and 253,100 − 243,100.
    expect(baseline.nationalIncomeTax).toBe(91_700);
    expect(baseline.residenceTax.totalResidenceTax).toBe(243_100);
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome + 100_000 - 5_100 - 10_000);
    expect(result.takeHomeIncome).toBe(4_027_848);
  });

  it('raises the National Health Insurance base, unlike the same interest paid in Japan', () => {
    // 5,000,000 of miscellaneous income in Chiyoda Ward, where the calendar year blends the
    // FY2025 and FY2026 rate tables (3/10 + 7/10).
    const nhiInputs = (streams: TakeHomeInputs['incomeStreams'] = []): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: [{ type: 'miscellaneous', amount: 5_000_000, id: 'misc' }, ...streams],
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      region: 'Tokyo-Chiyoda',
    });
    const baseline = calculateTaxes(nhiInputs());
    const result = calculateTaxes(nhiInputs([foreignInterest(100_000)]));
    const domestic = calculateTaxes(
      nhiInputs([
        {
          type: 'interest',
          payerDomicile: 'domestic',
          amount: 100_000,
          id: 'interest',
          foreignTax: 0,
        },
      ]),
    );

    expect(result.totalNetIncome).toBe(baseline.totalNetIncome + 100_000);
    // NHI base 4,570,000 → 4,670,000 (総所得金額等 less the 430,000 基礎控除). The extra
    // 100,000 adds, per fiscal year: FY2025 7,710 medical (7.71%) + 2,690 support (2.69%);
    // FY2026 7,510 medical (7.51%) + 2,800 support (2.8%) + 270 child support (0.27%). Blended,
    // 3/10 × 10,400 + 7/10 × 10,580 = 3,120 + 7,406 = 10,526.
    expect(result.healthInsurance - baseline.healthInsurance).toBe(10_526);

    // Interest paid in Japan is settled by the 20.315% withholding and reaches neither figure.
    expect(domestic.totalNetIncome).toBe(baseline.totalNetIncome);
    expect(domestic.healthInsurance).toBe(baseline.healthInsurance);
  });

  it('computes real results for a taxpayer with foreign interest and no other income', () => {
    const result = calculateTaxes({
      ...salaryInputs(),
      incomeStreams: [foreignInterest(1_000_000)],
      // Manual social insurance keeps the NHI and pension tables out of this case.
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    // 合計所得金額 1,000,000 (所法23条②: the whole receipt, no deduction). The 1,040,000
    // 基礎控除 leaves no 課税総所得金額, so no 所得税. 住民税: over the 450,000 非課税限度額
    // at 1級地, 課税総所得金額 1,000,000 − 430,000 = 570,000 → 市 34,200 / 県 22,800 less the
    // 1,500 / 1,000 調整控除 (5% of the 50,000 人的控除差) → 32,700 / 21,800; plus the 5,000
    // 均等割 = 59,500.
    expect(result.annualIncome).toBe(1_000_000);
    expect(result.totalNetIncome).toBe(1_000_000);
    expect(result.investmentIncome?.reported?.aggregate?.interest).toBe(1_000_000);
    expect(result.investmentIncome?.withheld).toBeUndefined();
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(59_500);
    expect(result.takeHomeIncome).toBe(940_500);
  });

  it('counts it in the 公的年金等控除 band base (所法35条④一) and in 総所得金額', () => {
    const components = calculateNetIncomeComponents(
      [
        {
          type: 'publicPension',
          payerDomicile: 'domestic',
          foreignTax: 0,
          amount: 3_000_000,
          id: 'pension',
        },
        foreignInterest(10_500_000),
      ],
      2026,
      'age65to69',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
    );

    // 公的年金等に係る雑所得以外の合計所得金額 of 10,500,000 is over 10,000,000, so the 65+
    // deduction is 300,000 + 25% × (3,000,000 − 500,000) = 925,000, raised to its 1,000,000
    // floor → 雑所得 2,000,000.
    expect(components.aggregateInterestIncome).toBe(10_500_000);
    expect(components.netPublicPensionIncome).toBe(2_000_000);
    expect(components.aggregateNetIncome).toBe(12_500_000);
    expect(components.totalNetIncome).toBe(12_500_000);
  });
});

describe('calculateTaxes with a 特定口座（源泉徴収あり）', () => {
  // Same 5,000,000-yen employee baseline as above: 所得税 91,700, 住民税 243,100, social
  // insurance 722,252, take-home 3,942,948.
  const salaryInputs = (streams: TakeHomeInputs['incomeStreams'] = []): TakeHomeInputs => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary', amount: 5_000_000, frequency: 'annual', id: 'salary' },
      ...streams,
    ],
    ageRange: 'age20to39',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });
  const account = (
    capitalGains: number,
    dividends: number,
    reportsCapitalGains = false,
    reportsDividends = false,
    id = 'account',
  ) => ({
    type: 'withholdingAccount' as const,
    id,
    capitalGains,
    dividends,
    foreignDividends: 0,
    foreignTax: 0,
    reportsCapitalGains,
    reportsDividends,
  });

  it('does not net one account against another', () => {
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        account(-500_000, 300_000, false, false, 'a'),
        account(0, 600_000, false, false, 'b'),
      ]),
    );

    // base = max(0, −500,000 + 300,000) + max(0, 0 + 600,000) = 0 + 600,000 = 600,000;
    // 600,000 × 15.315% = 91,890; 600,000 × 5% = 30,000.
    // Each account's own base, so the taxed 600,000 differs from the 400,000 received.
    expect(result.investmentIncome).toEqual({
      withheld: {
        accounts: [
          { position: 1, capitalGains: -500_000, dividends: 300_000, base: 0 },
          { position: 2, capitalGains: 0, dividends: 600_000, base: 600_000 },
        ],
        dividends: 0,
        interest: 0,
        received: 400_000,
        taxedAmount: 600_000,
        tax: { national: 91_890, residence: 30_000, total: 121_890 },
      },
    });
    expect(result.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
    expect(result.residenceTax.totalResidenceTax).toBe(baseline.residenceTax.totalResidenceTax);
    expect(result.totalNetIncome).toBe(baseline.totalNetIncome);
    // −500,000 + 300,000 + 600,000 received on top of the salary.
    expect(result.annualIncome).toBe(5_400_000);
  });

  it('leaves a withheld loss in the account when only the dividends are reported', () => {
    // The migrated "does not net a withheld loss against reported dividends" case: the loss
    // stays in the account (base max(0, −500,000) = 0), so the return taxes the 800,000 whole.
    const result = calculateTaxes(salaryInputs([account(-500_000, 800_000, false, true)]));

    expect(result.investmentIncome?.withheld?.tax).toEqual({ national: 0, residence: 0, total: 0 });
    expect(result.investmentIncome?.reported?.separate).toMatchObject({
      gross: { capitalGains: 0, dividends: 800_000 },
      lossOffsetAgainstDividends: 0,
      taxable: { capitalGains: 0, dividends: 800_000 },
      nationalIncomeTaxBase: 120_000,
    });
    // 5,000,000 + 800,000 reported − 500,000 lost in the account.
    expect(result.annualIncome).toBe(5_300_000);
  });

  it('taxes each account on its own base when a loss in one exceeds its dividends', () => {
    // Account 1: max(0, −18,000 + 8,000) = 0; account 2: max(0, 0 + 10,000) = 10,000. The pooled
    // gross amounts net to 0, but the rates apply to 10,000: floor(10,000 × 15.315%) = 1,531 and
    // 10,000 × 5% = 500.
    const result = calculateTaxes(
      salaryInputs([
        account(-18_000, 8_000, false, false, 'a'),
        account(0, 10_000, false, false, 'b'),
      ]),
    );

    expect(result.investmentIncome?.withheld?.received).toBe(0);
    expect(result.investmentIncome?.withheld?.tax).toEqual({
      national: 1_531,
      residence: 500,
      total: 2_031,
    });
    expect(result.investmentIncome?.withheld?.accounts).toEqual([
      { position: 1, capitalGains: -18_000, dividends: 8_000, base: 0 },
      { position: 2, capitalGains: 0, dividends: 10_000, base: 10_000 },
    ]);
    expect(result.investmentIncome?.withheld?.taxedAmount).toBe(10_000);
  });

  it('numbers accounts among all account entries and leaves out a fully reported one', () => {
    // Account 1 is reported in full, so nothing of it is withheld; account 2 keeps its number.
    const result = calculateTaxes(
      salaryInputs([
        account(1_000_000, 0, true, false, 'a'),
        account(0, 50_000, false, false, 'b'),
      ]),
    );

    expect(result.investmentIncome?.withheld?.accounts).toEqual([
      { position: 2, capitalGains: 0, dividends: 50_000, base: 50_000 },
    ]);
  });

  it('has to report the dividends when a reported loss reduced their withholding (措法37条の11の6⑩)', () => {
    expect(() => calculateTaxes(salaryInputs([account(-500_000, 800_000, true, false)]))).toThrow(
      /措法37条の11の6/,
    );
  });

  it('nets a qualifying loss against reported dividends from the same account (損益通算)', () => {
    // The migrated 損益通算 case.
    const result = calculateTaxes(salaryInputs([account(-500_000, 800_000, true, true)]));

    expect(result.investmentIncome?.reported?.separate).toEqual({
      gross: { capitalGains: -500_000, dividends: 800_000 },
      lossOffsetAgainstDividends: 500_000,
      unabsorbedQualifyingLoss: 0,
      nonQualifyingLoss: 0,
      netIncome: { capitalGains: 0, dividends: 300_000 },
      taxable: { capitalGains: 0, dividends: 300_000 },
      nationalIncomeTaxBase: 45_000,
    });
    expect(result.annualIncome).toBe(5_300_000);
    // 89,850 + 45,000 = 134,850 × 1.021 = 137,681.85 → 137,600; 住民税 243,100 + (9,000 + 6,000) =
    // 258,100.
    expect(result.nationalIncomeTax).toBe(137_600);
    expect(result.residenceTax.totalResidenceTax).toBe(258_100);
    expect(result.takeHomeIncome).toBe(5_300_000 - 137_600 - 258_100 - 722_252);
  });

  it('reports a gain alone, leaving the dividends withheld', () => {
    const result = calculateTaxes(salaryInputs([account(1_000_000, 200_000, true, false)]));

    expect(result.investmentIncome?.reported?.separate?.taxable).toEqual({
      capitalGains: 1_000_000,
      dividends: 0,
    });
    // The sales are reported, so only the dividends are left to withholding.
    expect(result.investmentIncome?.withheld?.accounts).toEqual([
      { position: 1, capitalGains: 0, dividends: 200_000, base: 200_000 },
    ]);
    // 89,850 + 15% of 1,000,000 (150,000) = 239,850; × 1.021 = 244,886.85 → 244,800.
    expect(result.nationalIncomeTax).toBe(244_800);
    // 243,100 + 3%/2% of 1,000,000 (30,000 + 20,000) = 293,100.
    expect(result.residenceTax.totalResidenceTax).toBe(293_100);
    // base = 200,000; national = 30,630; residence = 10,000.
    expect(result.investmentIncome?.withheld?.tax).toEqual({
      national: 30_630,
      residence: 10_000,
      total: 40_630,
    });
    expect(result.annualIncome).toBe(6_200_000);
    // 6,000,000 − 244,800 − 293,100 − 722,252 = 4,739,848 on the return, plus the 200,000 of
    // dividends net of the 40,630 withheld on them.
    expect(result.takeHomeIncome).toBe(4_739_848 + 200_000 - 40_630);
  });

  it('includes withheld investment results even when two withholding accounts have equal and opposite capital gains', () => {
    const result = calculateTaxes({
      ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
      incomeStreams: [
        {
          id: 'acct-gain',
          type: 'withholdingAccount',
          capitalGains: 100_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
        {
          id: 'acct-loss',
          type: 'withholdingAccount',
          capitalGains: -100_000,
          dividends: 0,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: false,
          reportsDividends: false,
        },
      ],
      ageRange: 'age20to39',
      healthInsuranceProvider: DEPENDENT_COVERAGE_ID,
      region: 'Tokyo',
      dependents: [],
      dcPlanContributions: 0,
      manualSocialInsuranceEntry: false,
      manualSocialInsuranceAmount: 0,
      incomeYear: 2026,
    });

    expect(result.annualIncome).toBe(0);
    expect(result.investmentIncome?.withheld).toBeDefined();
    expect(result.investmentIncome?.withheld?.received).toBe(0);
    expect(result.investmentIncome?.withheld?.taxedAmount).toBe(100_000);
    expect(result.investmentIncome?.withheld?.tax.total).toBe(20_315);
    expect(result.takeHomeIncome).toBe(-20_315);
  });
});

describe('calculateTaxes with investment income reported under 申告分離課税', () => {
  // The 5,000,000-yen employee of the 申告不要 cases above, income year 2026: 給与所得 3,560,000;
  // social insurance 246,449 + 450,180 + 25,623 = 722,252; 基礎控除 1,040,000 (合計所得金額 ≤
  // 4,890,000); 課税総所得金額 1,797,000 → 所得税 89,850 (91,700 with the 復興特別所得税);
  // 住民税 課税総所得金額 2,407,000 → 市 144,420 / 県 96,280 less the 2,500 調整控除 split 60/40 →
  // 142,900 / 95,200, plus 5,000 均等割 = 243,100.
  const salaryInputs = (streams: TakeHomeInputs['incomeStreams'] = []): TakeHomeInputs => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary', amount: 5_000_000, frequency: 'annual', id: 'salary' },
      ...streams,
    ],
    ageRange: 'age20to39',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });
  const reportedDividends = (amount: number, id = 'dividends') => ({
    type: 'dividends' as const,
    shareType: 'listed' as const,
    paymentChannel: 'domestic' as const,
    isReported: true as const,
    issuerDomicile: 'domestic' as const,
    foreignTax: 0,
    amount,
    id,
  });
  const reportedGains = (
    amount: number,
    account: 'domesticNoWithholding' | 'foreign',
    id = 'gains',
  ) => ({
    type: 'capitalGains' as const,
    shareType: 'listed' as const,
    account,
    amount,
    id,
  });

  it('taxes reported dividends at 15% + 5% beside the earned income, inside take-home', () => {
    const result = calculateTaxes(salaryInputs([reportedDividends(1_000_000)]));

    // 合計所得金額 takes the reported amount (措法8条の4③一): 4,560,000, still ≤ 4,890,000, so the
    // 基礎控除 is unchanged. The income on the return is 6,000,000.
    expect(result.annualIncome).toBe(6_000_000);
    expect(result.totalNetIncome).toBe(4_560_000);
    expect(result.nationalIncomeTaxBasicDeduction).toBe(1_040_000);
    expect(result.investmentIncome?.reported?.separate).toEqual({
      gross: { capitalGains: 0, dividends: 1_000_000 },
      lossOffsetAgainstDividends: 0,
      unabsorbedQualifyingLoss: 0,
      nonQualifyingLoss: 0,
      netIncome: { capitalGains: 0, dividends: 1_000_000 },
      taxable: { capitalGains: 0, dividends: 1_000_000 },
      nationalIncomeTaxBase: 150_000,
    });
    // 所得税: 89,850 on 課税総所得金額 plus 1,000,000 × 15% (措法8条の4①); the 2.1% 復興特別所得税
    // is on the 239,850 together (5,036.85); 244,886 → 244,800.
    expect(result.taxableIncomeForNationalIncomeTax).toBe(1_797_000);
    expect(result.nationalIncomeTaxBase).toBe(89_850);
    expect(result.nationalIncomeTax).toBe(244_800);
    // 住民税: 3% 市 / 2% 県 on the 1,000,000 (地方税法附則第33条の2第1項・第5項) join each side's
    // 所得割 before its ¥100 floor: 144,420 + 30,000 − 1,500 → 172,900; 96,280 + 20,000 − 1,000 →
    // 115,200; with the 5,000 均等割, 293,100.
    expect(result.residenceTax.separate).toEqual({
      taxableDividends: 1_000_000,
      taxableCapitalGains: 0,
      cityIncomeTax: 30_000,
      prefecturalIncomeTax: 20_000,
    });
    expect(result.residenceTax.city.cityIncomeTax).toBe(172_900);
    expect(result.residenceTax.prefecture.prefecturalIncomeTax).toBe(115_200);
    expect(result.residenceTax.totalResidenceTax).toBe(293_100);
    // Nothing is withheld: the amount is assessed on the return, and take-home covers it:
    // 6,000,000 − 244,800 − 293,100 − 722,252.
    expect(result.investmentIncome?.withheld).toBeUndefined();
    expect(result.takeHomeIncome).toBe(4_739_848);
  });

  it('taxes a dividend received outside Japan the same way once it is reported', () => {
    // 措令4条の3② excludes a dividend received outside Japan from 申告不要, but says nothing about how a
    // reported one is taxed once it is on the return.
    const result = calculateTaxes(
      salaryInputs([{ ...reportedDividends(1_000_000), paymentChannel: 'abroad' as const }]),
    );

    expect(result.nationalIncomeTax).toBe(244_800);
    expect(result.residenceTax.totalResidenceTax).toBe(293_100);
  });

  it('taxes a reported capital gain the same way, in its own class', () => {
    const result = calculateTaxes(
      salaryInputs([reportedGains(1_000_000, 'domesticNoWithholding')]),
    );

    expect(result.investmentIncome?.reported?.separate?.taxable).toEqual({
      capitalGains: 1_000_000,
      dividends: 0,
    });
    expect(result.investmentIncome?.reported?.separate?.nationalIncomeTaxBase).toBe(150_000);
    expect(result.residenceTax.separate?.taxableCapitalGains).toBe(1_000_000);
    expect(result.nationalIncomeTax).toBe(244_800);
    expect(result.residenceTax.totalResidenceTax).toBe(293_100);
    expect(result.takeHomeIncome).toBe(4_739_848);
  });

  it('raises the furusato nozei limit through the 所得割 on the reported income', () => {
    const result = calculateTaxes(salaryInputs([reportedDividends(1_000_000)]), {
      furusato: 'full',
    });

    // 所得割 172,900 + 115,200 = 288,100 is the cap base (附則第33条の2第3項第4号); 20% = 57,620.
    // 特例控除割合 for 課税総所得金額 2,407,000 − (50,000 + 560,000) 人的控除差調整額 = 1,797,000
    // in the 5% band: 1 − 0.1 − 0.05105 = 0.84895; 57,620 / 0.84895 + 2,000 = 69,872 → 69,000
    // (58,000 without the dividends).
    expect(result.furusatoNozei.limit).toBe(69_000);
    // The 67,000 寄附金控除 comes off 課税総所得金額 (1,797,748 → 1,730,000 → 86,500) and leaves
    // the 15% class alone: (239,850 − 236,500) × 1.021 at the ¥100 floor is 244,800 − 241,400.
    expect(result.furusatoNozei.incomeTaxReduction).toBe(3_400);
  });

  it('counts the reported income toward the NHI premium, like any other 所得', () => {
    // 国保法施行令第29条の7第2項第4号: the 所得割 base is 総所得金額 plus the amounts taxed apart
    // from it, less 430,000 — so 5,000,000 of 雑所得 with 1,000,000 of reported dividends pays
    // what 6,000,000 of 雑所得 pays, and the same dividends under 申告不要 change nothing.
    const nhiInputs = (streams: TakeHomeInputs['incomeStreams']): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: streams,
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    });
    const miscellaneous = (amount: number) => ({
      type: 'miscellaneous' as const,
      amount,
      id: 'misc',
    });

    const reported = calculateTaxes(
      nhiInputs([miscellaneous(5_000_000), reportedDividends(1_000_000)]),
    );
    const sameIncomeEarned = calculateTaxes(nhiInputs([miscellaneous(6_000_000)]));

    expect(reported.totalNetIncome).toBe(6_000_000);
    expect(reported.healthInsurance).toBe(sameIncomeEarned.healthInsurance);
    expect(reported.healthInsurance).toBe(652_479);

    const withheld = calculateTaxes(
      nhiInputs([miscellaneous(5_000_000), { ...reportedDividends(1_000_000), isReported: false }]),
    );

    expect(withheld.healthInsurance).toBe(
      calculateTaxes(nhiInputs([miscellaneous(5_000_000)])).healthInsurance,
    );
    expect(withheld.healthInsurance).toBe(547_219);
  });

  describe('a 65–69 pensioner on NHI, whose 所得控除 exceed the other income', () => {
    const pensionerInputs = (
      grossPension: number,
      streams: TakeHomeInputs['incomeStreams'],
    ): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: [
        {
          type: 'publicPension',
          payerDomicile: 'domestic',
          foreignTax: 0,
          amount: grossPension,
          id: 'pension',
        },
        ...streams,
      ],
      ageRange: 'age65to69',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
    });

    it('lets the deductions the other income cannot use come off the reported income', () => {
      // 2,000,000 of pension at 65+: 公的年金等控除 1,100,000 — the band judged on the 1,000,000
      // of other 合計所得金額 (所法35条④) — leaves 雑所得 900,000; 合計所得金額 1,900,000. NHI
      // 220,913 on 1,900,000 − 430,000, and the 介護保険第1号 premium moves to tier 7 (合計所得金額
      // 1,200,000〜2,100,000) → 98,500: social insurance 319,413.
      const result = calculateTaxes(pensionerInputs(2_000_000, [reportedDividends(1_000_000)]));

      expect(result.totalNetIncome).toBe(1_900_000);
      expect(result.healthInsurance).toBe(220_913);
      expect(result.longTermCareCategory1Premium).toBe(98_500);
      // 所得税: 900,000 − 319,413 − 1,040,000 leaves 459,413 of deductions unused, which come off
      // the dividends (措法8条の4③三): 1,000,000 − 459,413 = 540,587 → 540,000 × 15% = 81,000;
      // 復興税 1,701 → 82,700.
      expect(result.taxableIncomeForNationalIncomeTax).toBe(0);
      expect(result.investmentIncome?.reported?.separate?.taxable).toEqual({
        capitalGains: 0,
        dividends: 540_000,
      });
      expect(result.nationalIncomeTax).toBe(82_700);
      // 住民税: 900,000 − 319,413 − 430,000 = 150,587 → 150,000 課税総所得金額, the dividends
      // untouched: 9,000 + 30,000 − 1,500 調整控除 → 37,500; 6,000 + 20,000 − 1,000 → 25,000; with
      // the 均等割, 67,500.
      expect(result.residenceTax.taxableIncome).toBe(150_000);
      expect(result.residenceTax.separate?.taxableDividends).toBe(1_000_000);
      expect(result.residenceTax.totalResidenceTax).toBe(67_500);
    });

    it('sets the furusato 特例控除割合 from the 15% rate once no 課税総所得金額 is left (附則第5条の5第1項第5号)', () => {
      // 1,500,000 of pension → 雑所得 400,000; 合計所得金額 1,400,000; NHI 168,283 + 第1号 98,500 =
      // 266,783. 住民税: 400,000 − 266,783 − 430,000 < 0 → 課税総所得金額 0, the 296,783 left over
      // comes off the dividends: 703,217 → 703,000, 所得割 21,090 + 14,060 → 21,000 + 14,000.
      const result = calculateTaxes(pensionerInputs(1_500_000, [reportedDividends(1_000_000)]), {
        furusato: 'full',
      });

      expect(result.residenceTax.taxableIncome).toBe(0);
      expect(result.residenceTax.separate?.taxableDividends).toBe(703_000);
      expect(result.residenceTax.totalResidenceTax).toBe(40_000);
      // 20% of the 35,000 所得割 is 7,000; the ratio is 1 − 0.1 − 0.15 × 1.021 = 0.74685 (附則第5条
      // の6 folds the 復興税 into the 100分の75); 7,000 / 0.74685 + 2,000 = 11,372 → 11,000.
      expect(result.furusatoNozei.limit).toBe(11_000);
      // 所得税 on the dividends: 1,000,000 − (1,040,000 + 266,783 − 400,000) = 93,217 → 93,000 ×
      // 15% = 13,950, 復興税 292.95 → 14,200; the 9,000 donation takes it to 84,000 × 15% × 1.021
      // → 12,800.
      expect(result.nationalIncomeTax).toBe(14_200);
      expect(result.furusatoNozei.incomeTaxReduction).toBe(1_400);
    });
  });

  it('judges the 障害者 住民税 exemption on 合計所得金額 with the reported income, and exempts its 所得割 too', () => {
    // 1,200,000 of salary → 給与所得 460,000 (the 2026 floor of 740,000); 890,000 of dividends
    // makes 合計所得金額 exactly the 1,350,000 limit (地方税法第24条の5第1項第2号).
    const inputs = (dividends: number): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: [
        { type: 'salary', amount: 1_200_000, frequency: 'annual', id: 'salary' },
        reportedDividends(dividends),
      ],
      personalCircumstances: { disability: 'regular', widowOrSingleParent: 'none' },
    });

    const atLimit = calculateTaxes(inputs(890_000));

    expect(atLimit.totalNetIncome).toBe(1_350_000);
    expect(atLimit.residenceTax.nonTaxableStatus).toBe('disability');
    expect(atLimit.residenceTax.totalResidenceTax).toBe(0);
    expect(atLimit.residenceTax.separate).toBeUndefined();

    // One yen over: social insurance 58,906 + 107,604 + 6,150 = 172,660; 460,000 − 172,660 −
    // 430,000 − 260,000 障害者控除 < 0 leaves 402,660 for the dividends: 890,001 − 402,660 =
    // 487,341 → 487,000; 14,610 + 9,740 → 14,600 + 9,700 + 5,000 = 29,300.
    const overLimit = calculateTaxes(inputs(890_001));

    expect(overLimit.residenceTax.nonTaxableStatus).toBeUndefined();
    expect(overLimit.residenceTax.taxableIncome).toBe(0);
    expect(overLimit.residenceTax.separate?.taxableDividends).toBe(487_000);
    expect(overLimit.residenceTax.totalResidenceTax).toBe(29_300);
  });

  it('moves the 基礎控除 tier when the reported income carries 合計所得金額 past 1,320,000 (2025)', () => {
    // 1,900,000 of salary in 2025 → 給与所得 1,250,000 (the 650,000 floor). 100,000 of dividends
    // withheld leaves 合計所得金額 at 1,250,000 → 950,000; reported, 1,350,000 → 880,000
    // (措法41条の16の2, 2025 amounts).
    const inputs = (dividends: TakeHomeInputs['incomeStreams'][number]): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: [
        { type: 'salary', amount: 1_900_000, frequency: 'annual', id: 'salary' },
        dividends,
      ],
      incomeYear: 2025,
    });

    const withheld = calculateTaxes(inputs({ ...reportedDividends(100_000), isReported: false }));

    expect(withheld.totalNetIncome).toBe(1_250_000);
    expect(withheld.nationalIncomeTaxBasicDeduction).toBe(950_000);

    const reported = calculateTaxes(inputs(reportedDividends(100_000)));

    expect(reported.totalNetIncome).toBe(1_350_000);
    expect(reported.nationalIncomeTaxBasicDeduction).toBe(880_000);
    // Social insurance 95,136 + 175,680 + 10,452 = 281,268: 1,250,000 − 281,268 − 880,000 =
    // 88,732 → 88,000 × 5% = 4,400, plus 15,000 on the dividends; × 1.021 = 19,807 → 19,800.
    expect(reported.taxableIncomeForNationalIncomeTax).toBe(88_000);
    expect(reported.nationalIncomeTax).toBe(19_800);
  });

  it('moves the 配偶者控除 tier when the reported income carries 合計所得金額 past 9,000,000', () => {
    // 10,500,000 of salary → 給与所得 8,550,000 (the 1,950,000 cap), spouse without income.
    // 500,000 of dividends withheld → 配偶者控除 380,000; reported → 9,050,000 → 260,000
    // (所法83条①二), 330,000 → 220,000 for the 住民税 (地方税法第314条の2第1項第10号の2).
    const inputs = (dividends: TakeHomeInputs['incomeStreams'][number]): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: [
        { type: 'salary', amount: 10_500_000, frequency: 'annual', id: 'salary' },
        dividends,
      ],
      dependents: [
        makeSpouse({
          id: 'spouse',
          ageRange: '20to39',
        }),
      ],
    });

    // Social insurance 528,968 + 713,700 + 53,811 = 1,296,479; 基礎控除 620,000 either way.
    const withheld = calculateTaxes(inputs({ ...reportedDividends(500_000), isReported: false }));

    expect(withheld.totalNetIncome).toBe(8_550_000);
    // 8,550,000 − 1,296,479 − 620,000 − 380,000 = 6,253,521 → 6,253,000.
    expect(withheld.taxableIncomeForNationalIncomeTax).toBe(6_253_000);
    expect(withheld.taxableIncomeForResidenceTax).toBe(6_493_000);

    const reported = calculateTaxes(inputs(reportedDividends(500_000)));

    expect(reported.totalNetIncome).toBe(9_050_000);
    // … − 260,000 = 6,373,521 → 6,373,000 × 20% − 427,500 = 847,100, plus 75,000; × 1.021 →
    // 941,400.
    expect(reported.taxableIncomeForNationalIncomeTax).toBe(6_373_000);
    expect(reported.taxableIncomeForResidenceTax).toBe(6_603_000);
    expect(reported.nationalIncomeTax).toBe(941_400);
  });

  // The single-account loss/dividends 損益通算 cases (both reported, and a withheld loss beside
  // reported dividends) moved to 'calculateTaxes with a 特定口座（源泉徴収あり）' above, since a
  // 特定口座 is now its own entry type.

  it('leaves a loss the dividends cannot absorb unused, changing no assessed figure', () => {
    // −500,000 and 300,000 of dividends in one account, both reported: 300,000 offsets, the
    // other 200,000 would carry forward (措法37条の12の2⑤), which is not modelled.
    const baseline = calculateTaxes(salaryInputs());
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'withholdingAccount',
          capitalGains: -500_000,
          dividends: 300_000,
          foreignDividends: 0,
          foreignTax: 0,
          reportsCapitalGains: true,
          reportsDividends: true,
          id: 'account',
        },
      ]),
    );

    expect(result.investmentIncome?.reported?.separate).toMatchObject({
      lossOffsetAgainstDividends: 300_000,
      unabsorbedQualifyingLoss: 200_000,
      netIncome: { capitalGains: 0, dividends: 0 },
      nationalIncomeTaxBase: 0,
    });
    expect(result.totalNetIncome).toBe(baseline.totalNetIncome);
    expect(result.nationalIncomeTax).toBe(baseline.nationalIncomeTax);
    expect(result.residenceTax).toEqual(baseline.residenceTax);
    // The income on the return is 200,000 lower, and so is take-home.
    expect(result.annualIncome).toBe(4_800_000);
    expect(result.takeHomeIncome).toBe(baseline.takeHomeIncome - 200_000);
  });

  it('caps the loss that offsets dividends at the losses realized through a Japanese account', () => {
    // A 1,000,000 gain and a −500,000 loss in domestic accounts, a −2,000,000 loss in a foreign
    // account, 1,000,000 of dividends. Every sale nets into one 譲渡所得等の金額 first (−1,500,000),
    // but only 500,000 of that is 上場株式等に係る譲渡損失の金額 — the losses through a licensed
    // 金融商品取引業者 (措法37条の12の2②一〜三; 措令25条の11の2②③) — so 500,000 offsets the
    // dividends; the 1,000,000 of the foreign-account loss offsets nothing and cannot carry forward.
    const result = calculateTaxes(
      salaryInputs([
        reportedGains(1_000_000, 'domesticNoWithholding', 'gain'),
        reportedGains(-500_000, 'domesticNoWithholding', 'loss'),
        reportedGains(-2_000_000, 'foreign', 'foreign-loss'),
        reportedDividends(1_000_000),
      ]),
    );

    expect(result.investmentIncome?.reported?.separate).toEqual({
      gross: { capitalGains: -1_500_000, dividends: 1_000_000 },
      lossOffsetAgainstDividends: 500_000,
      unabsorbedQualifyingLoss: 0,
      nonQualifyingLoss: 1_000_000,
      netIncome: { capitalGains: 0, dividends: 500_000 },
      taxable: { capitalGains: 0, dividends: 500_000 },
      nationalIncomeTaxBase: 75_000,
    });
    expect(result.annualIncome).toBe(4_500_000);
    expect(result.totalNetIncome).toBe(4_060_000);
  });

  it('applies the home loan credit to the 15% tax too, but caps the residence spillover on 課税総所得金額 alone', () => {
    // 3,000,000 of salary → 給与所得 2,020,000; 1,000,000 of dividends. Social insurance 156,286 +
    // 285,480 + 15,375 = 457,141; 課税総所得金額 522,000 → 26,100, plus 150,000 on the dividends.
    const result = calculateTaxes({
      ...salaryInputs([reportedDividends(1_000_000)]),
      incomeStreams: [
        { type: 'salary', amount: 3_000_000, frequency: 'annual', id: 'salary' },
        reportedDividends(1_000_000),
      ],
      homeLoanTaxCredit: { creditAmount: 300_000, moveInYear: 2024 },
    });

    expect(result.nationalIncomeTaxBase).toBe(26_100);
    expect(result.investmentIncome?.reported?.separate?.nationalIncomeTaxBase).toBe(150_000);
    // 176,100 comes off the whole 所得税額; the spillover is 5% of the 522,000 課税総所得金額
    // (地方税法附則第5条の4第1項), not of the classes together; 97,800 goes unused.
    expect(result.homeLoanTaxCredit).toMatchObject({
      appliedToIncomeTax: 176_100,
      appliedToResidenceTax: 26_100,
      unusedCredit: 97_800,
    });
    expect(result.nationalIncomeTax).toBe(0);
    // 住民税 課税総所得金額 1,132,000: 67,920 + 30,000 − 1,500 − 15,660 → 80,700; 45,280 + 20,000
    // − 1,000 − 10,440 → 53,800; plus 5,000 = 139,500.
    expect(result.residenceTax.totalResidenceTax).toBe(139_500);
  });
});

describe('calculateTaxes with dividends reported under 総合課税', () => {
  // The same 5,000,000-yen employee, income year 2026: 給与所得 3,560,000; social insurance
  // 722,252; 基礎控除 1,040,000 up to a 合計所得金額 of 4,890,000; 住民税 基礎控除 430,000 and
  // 調整控除 2,500 (人的控除差 50,000, 課税総所得金額 over 2,000,000). The election is made once
  // for every reported dividend (措法8条の4②), so it is an input beside the streams.
  const salaryInputs = (streams: TakeHomeInputs['incomeStreams'] = []): TakeHomeInputs => ({
    ...EMPTY_ADDITIONAL_DEDUCTION_INPUTS,
    incomeStreams: [
      { type: 'salary', amount: 5_000_000, frequency: 'annual', id: 'salary' },
      ...streams,
    ],
    reportedDividendsTaxation: 'aggregate',
    ageRange: 'age20to39',
    healthInsuranceProvider: DEFAULT_PROVIDER,
    region: 'Tokyo',
    dependents: [],
    dcPlanContributions: 0,
    manualSocialInsuranceEntry: false,
    manualSocialInsuranceAmount: 0,
    incomeYear: 2026,
  });
  const aggregateDividends = (amount: number, id = 'dividends') => ({
    type: 'dividends' as const,
    shareType: 'listed' as const,
    paymentChannel: 'domestic' as const,
    isReported: true as const,
    issuerDomicile: 'domestic' as const,
    foreignTax: 0,
    amount,
    id,
  });

  it('applies the election to every reported dividend and to no withheld-only one', () => {
    // 1,000,000 reported and 300,000 left to withholding: the reported amount is 配当所得 in
    // 総所得金額 and the withheld amount stays outside the return, as under 申告分離課税. With the
    // election absent, the same reported dividend is 申告分離課税.
    const streams = [
      aggregateDividends(600_000, 'd1'),
      aggregateDividends(400_000, 'd2'),
      { ...aggregateDividends(300_000, 'd3'), isReported: false as const },
    ];
    const elected = calculateTaxes(salaryInputs(streams));

    expect(elected.investmentIncome).toEqual({
      withheld: {
        accounts: [],
        dividends: 300_000,
        interest: 0,
        received: 300_000,
        taxedAmount: 300_000,
        tax: { national: 45_945, residence: 15_000, total: 60_945 },
      },
      reported: { aggregate: { dividends: 1_000_000, interest: 0 } },
    });
    expect(elected.nationalIncomeTax).toBe(186_000);

    const { reportedDividendsTaxation: _unused, ...withoutElection } = salaryInputs(streams);
    const separate = calculateTaxes(withoutElection);

    expect(separate.investmentIncome?.reported?.aggregate).toBeUndefined();
    expect(separate.investmentIncome?.reported?.separate?.taxable).toEqual({
      capitalGains: 0,
      dividends: 1_000_000,
    });
    expect(separate.nationalIncomeTax).toBe(244_800);
  });

  it('taxes them in the brackets as 配当所得 inside 総所得金額, with no 配当控除', () => {
    const result = calculateTaxes(salaryInputs([aggregateDividends(1_000_000)]), {
      furusato: 'limitOnly',
    });

    // 所法22条②一 counts the 配当所得 in 総所得金額, so 総所得金額 = 合計所得金額 = 4,560,000, still
    // within the 1,040,000 基礎控除 tier; the return covers 6,000,000.
    expect(result.annualIncome).toBe(6_000_000);
    expect(result.totalNetIncome).toBe(4_560_000);
    expect(result.nationalIncomeTaxBasicDeduction).toBe(1_040_000);
    expect(result.investmentIncome).toEqual({
      reported: { aggregate: { dividends: 1_000_000, interest: 0 } },
    });
    // 課税総所得金額 4,560,000 − 722,252 − 1,040,000 = 2,797,748 → 2,797,000; in the 10% bracket
    // 279,700 − 97,500 = 182,200; with the 2.1% 復興特別所得税 186,026.2 → 186,000.
    expect(result.taxableIncomeForNationalIncomeTax).toBe(2_797_000);
    expect(result.nationalIncomeTaxBase).toBe(182_200);
    expect(result.nationalIncomeTax).toBe(186_000);
    // 住民税: 4,560,000 − 722,252 − 430,000 = 3,407,748 → 3,407,000; 市 204,420 / 県 136,280 less
    // the 調整控除 split 60/40 → 202,900 / 135,200; plus the 5,000 均等割 = 343,100. Nothing is
    // taxed apart from the brackets.
    expect(result.taxableIncomeForResidenceTax).toBe(3_407_000);
    expect(result.residenceTax.separate).toBeUndefined();
    expect(result.residenceTax.totalResidenceTax).toBe(343_100);
    expect(result.takeHomeIncome).toBe(6_000_000 - 186_000 - 343_100 - 722_252);
    // Furusato: 所得割 338,100 × 20% = 67,620; 3,407,000 − (50,000 + 560,000) 人的控除差調整額
    // = 2,797,000 is in the 10% band, so the 特例控除割合 is 1 − 0.1 − 0.1 × 1.021 = 0.7979;
    // 67,620 / 0.7979 + 2,000 = 86,747 → 86,000.
    expect(result.furusatoLimit).toBe(86_000);
  });

  it('moves the 基礎控除 tier when they carry 合計所得金額 past 4,890,000', () => {
    // 3,560,000 + 1,500,000 = 5,060,000 → the 670,000 tier (2026).
    const result = calculateTaxes(salaryInputs([aggregateDividends(1_500_000)]));

    expect(result.totalNetIncome).toBe(5_060_000);
    expect(result.nationalIncomeTaxBasicDeduction).toBe(670_000);
  });

  it('nets no reported capital loss against them (措法37条の12の2① reaches 申告分離課税 dividends only)', () => {
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'capitalGains',
          shareType: 'listed',
          account: 'domesticNoWithholding',
          amount: -400_000,
          id: 'gains',
        },
        aggregateDividends(1_000_000),
      ]),
    );

    // The loss is a qualifying 上場株式等に係る譲渡損失の金額 with no 申告分離課税 dividends to
    // offset, so it is left over in full and the 配当所得 is taxed as if it were not there.
    expect(result.investmentIncome?.reported?.separate).toEqual({
      gross: { capitalGains: -400_000, dividends: 0 },
      lossOffsetAgainstDividends: 0,
      unabsorbedQualifyingLoss: 400_000,
      nonQualifyingLoss: 0,
      netIncome: { capitalGains: 0, dividends: 0 },
      taxable: { capitalGains: 0, dividends: 0 },
      nationalIncomeTaxBase: 0,
    });
    expect(result.investmentIncome?.reported?.aggregate?.dividends).toBe(1_000_000);
    expect(result.totalNetIncome).toBe(4_560_000);
    expect(result.nationalIncomeTax).toBe(186_000);
    expect(result.residenceTax.totalResidenceTax).toBe(343_100);
    // The return covers 5,000,000 − 400,000 + 1,000,000.
    expect(result.annualIncome).toBe(5_600_000);
    expect(result.takeHomeIncome).toBe(5_600_000 - 186_000 - 343_100 - 722_252);
  });

  it('sits beside a reported capital gain, each taxed in its own class', () => {
    const result = calculateTaxes(
      salaryInputs([
        {
          type: 'capitalGains',
          shareType: 'listed',
          account: 'domesticNoWithholding',
          amount: 500_000,
          id: 'gains',
        },
        aggregateDividends(200_000),
      ]),
    );

    // 総所得金額 3,760,000 plus the 500,000 分離 class: 合計所得金額 4,260,000. 課税総所得金額
    // 3,760,000 − 1,762,252 = 1,997,748 → 1,997,000, in the 10% bracket: 199,700 − 97,500 =
    // 102,200; plus 15% of 500,000 = 75,000; 177,200 × 1.021 = 180,921.2 → 180,900.
    expect(result.totalNetIncome).toBe(4_260_000);
    expect(result.taxableIncomeForNationalIncomeTax).toBe(1_997_000);
    expect(result.investmentIncome?.reported?.separate?.taxable).toEqual({
      capitalGains: 500_000,
      dividends: 0,
    });
    expect(result.investmentIncome?.reported?.aggregate?.dividends).toBe(200_000);
    expect(result.nationalIncomeTax).toBe(180_900);
    // 住民税: 3,760,000 − 722,252 − 430,000 = 2,607,748 → 2,607,000: 156,420 / 104,280, plus
    // 15,000 / 10,000 on the gain, less 1,500 / 1,000 → 169,900 / 113,200; plus 5,000 = 288,100.
    expect(result.residenceTax.separate?.taxableCapitalGains).toBe(500_000);
    expect(result.residenceTax.totalResidenceTax).toBe(288_100);
    expect(result.annualIncome).toBe(5_700_000);
    expect(result.takeHomeIncome).toBe(5_700_000 - 180_900 - 288_100 - 722_252);
  });

  it('computes real results for a taxpayer with 総合課税 dividends and no earned income', () => {
    const result = calculateTaxes({
      ...salaryInputs(),
      incomeStreams: [aggregateDividends(1_000_000)],
      // Manual social insurance keeps the NHI and pension tables out of this case.
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });

    // 合計所得金額 1,000,000: the 1,040,000 基礎控除 leaves no 課税総所得金額. 住民税 課税総所得金額
    // 570,000 → 34,200 / 22,800 less the 1,500 / 1,000 調整控除 → 32,700 / 21,800; plus 5,000 =
    // 59,500.
    expect(result.annualIncome).toBe(1_000_000);
    expect(result.totalNetIncome).toBe(1_000_000);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.totalResidenceTax).toBe(59_500);
    expect(result.takeHomeIncome).toBe(940_500);
  });

  it('counts them in the 公的年金等控除 band base (所法35条④一)', () => {
    const components = calculateNetIncomeComponents(
      [
        {
          type: 'publicPension',
          payerDomicile: 'domestic',
          foreignTax: 0,
          amount: 3_000_000,
          id: 'pension',
        },
        aggregateDividends(10_500_000),
      ],
      2026,
      'age65to69',
      [],
      EMPTY_PERSONAL_CIRCUMSTANCES,
      'aggregate',
    );

    // 公的年金等に係る雑所得以外の合計所得金額 of 10,500,000 is over 10,000,000, so the 65+ deduction
    // is 300,000 + 25% × (3,000,000 − 500,000) = 925,000, raised to its 1,000,000 floor → 雑所得
    // 2,000,000 (1,900,000 in the 1,000万円以下 band).
    expect(components.aggregateDividendIncome).toBe(10_500_000);
    expect(components.netPublicPensionIncome).toBe(2_000_000);
    expect(components.aggregateNetIncome).toBe(12_500_000);
    expect(components.totalNetIncome).toBe(12_500_000);
  });
});
