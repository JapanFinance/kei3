// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import { EMPTY_ADDITIONAL_DEDUCTION_INPUTS } from '../types/deductionsAndCredits';
import { DEFAULT_PROVIDER, NATIONAL_HEALTH_INSURANCE_ID } from '../types/healthInsurance';
import type { PublicPensionTreatyCredit } from '../types/incomeStreams';
import type { TakeHomeInputs } from '../types/tax';
import { getFurusatoOutOfPocketCost } from '../utils/furusatoNozei';
import { calculateTaxes, incomeTaxPaid, residenceTaxPaid } from '../utils/taxCalculations';

describe('calculateTaxes with foreign tax (外国税額控除)', () => {
  // The 5,000,000-yen employee of the investment cases, income year 2026: 給与所得 3,560,000;
  // social insurance 722,252; 基礎控除 1,040,000 up to a 合計所得金額 of 4,890,000; 所得税 91,700;
  // 住民税 課税総所得金額 2,407,000 → 市 144,420 − 1,500 = 142,920 / 県 96,280 − 1,000 = 95,280,
  // floored to 142,900 / 95,200, plus 5,000 均等割 = 243,100; take-home 3,942,948.
  //
  // The credit (所法95条①, 復興財確法14条①, 地方税法37条の3・314条の8): B is the 所得税額 after the
  // home loan credit, R = ⌊B × 2.1%⌋, T the 合計所得金額 and A the foreign-source income capped at
  // T; L = ⌊B × A / T⌋ and L_R = ⌊R × A / T⌋; the residence limits are ⌊L × 12%⌋ (道府県) and
  // ⌊L × 18%⌋ (市町村). National tax is ⌊(B + R − credits) / 100⌋ × 100; each residence side is
  // floored to ¥100 after its credit.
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
  // A dividend from a foreign company, paid in Japan through a Japanese broker.
  const foreignDividend = (isReported: boolean, foreignTax = 100_000, amount = 1_000_000) => ({
    type: 'dividends' as const,
    shareType: 'listed' as const,
    paymentChannel: 'domestic' as const,
    isReported,
    issuerDomicile: 'foreign' as const,
    foreignTax,
    amount,
    id: 'dividends',
  });
  const foreignInterest = (amount: number, foreignTax: number) => ({
    type: 'interest' as const,
    payerDomicile: 'foreign' as const,
    foreignTax,
    amount,
    id: 'interest',
  });
  const account = (
    capitalGains: number,
    dividends: number,
    foreignDividends: number,
    foreignTax: number,
    reported: boolean,
  ) => ({
    type: 'withholdingAccount' as const,
    id: 'account',
    capitalGains,
    dividends,
    foreignDividends,
    foreignTax,
    reportsCapitalGains: reported,
    reportsDividends: reported,
  });
  // Interest only, with manual social insurance of 0 to keep the premium tables out.
  const interestOnly = (amount: number, foreignTax: number): TakeHomeInputs => ({
    ...salaryInputs(),
    incomeStreams: [foreignInterest(amount, foreignTax)],
    manualSocialInsuranceEntry: true,
    manualSocialInsuranceAmount: 0,
  });

  describe('case A: a foreign dividend of 1,000,000 with 100,000 foreign tax, reported under 申告分離課税', () => {
    const result = calculateTaxes(salaryInputs([foreignDividend(true)]), { furusato: 'full' });

    it('credits the foreign tax up to each limit', () => {
      // T = 3,560,000 + 1,000,000 = 4,560,000; B = 89,850 (課税総所得金額 1,797,000 at 5%) +
      // 150,000 (15% of the dividend) = 239,850; R = ⌊5,036.85⌋ = 5,036; A = 1,000,000.
      // L = ⌊239,850 × 1,000,000 / 4,560,000⌋ = ⌊52,598.68⌋ = 52,598;
      // L_R = ⌊5,036 × 1,000,000 / 4,560,000⌋ = ⌊1,104.39⌋ = 1,104;
      // 道府県 ⌊52,598 × 12%⌋ = ⌊6,311.76⌋ = 6,311; 市町村 ⌊52,598 × 18%⌋ = ⌊9,467.64⌋ = 9,467.
      // All used: 100,000 − 52,598 − 1,104 − 6,311 − 9,467 = 30,520 left over.
      const limits = {
        incomeTax: 52_598,
        reconstructionSurtax: 1_104,
        prefecture: 6_311,
        city: 9_467,
      };

      expect(result.foreignTaxCredit).toEqual({
        foreignTax: 100_000,
        foreignSourceIncome: 1_000_000,
        adjustedForeignSourceIncome: 1_000_000,
        totalIncome: 4_560_000,
        incomeTax: 239_850,
        limit: limits,
        credit: limits,
        statutoryExcess: 30_520,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 30_520,
      });
      expect(result.reconstructionSurtax).toBe(5_036);
    });

    it('takes the credits off both taxes', () => {
      // ⌊(239,850 + 5,036 − 52,598 − 1,104) / 100⌋ × 100 = ⌊191,184 / 100⌋ × 100 = 191,100.
      expect(result.nationalIncomeTax).toBe(191_100);
      // 市 144,420 + 30,000 − 1,500 = 172,920 − 9,467 = 163,453 → 163,400;
      // 県 96,280 + 20,000 − 1,000 = 115,280 − 6,311 = 108,969 → 108,900; + 5,000 = 277,300. The
      // 所得割 before the credit is 172,900 + 115,200 = 288,100.
      expect(result.residenceTax.foreignTaxCredit).toEqual({ city: 9_467, prefecture: 6_311 });
      expect(result.residenceTax.city.cityIncomeTax).toBe(163_400);
      expect(result.residenceTax.prefecture.prefecturalIncomeTax).toBe(108_900);
      expect(result.residenceTax.totalResidenceTax).toBe(277_300);
      expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(288_100);
      expect(result.residenceTaxIncomeBasedBeforeHomeLoanCredit).toBeUndefined();
    });

    it('subtracts the foreign tax paid from take-home and folds it into the income tax paid', () => {
      expect(result.foreignTaxPaid).toBe(100_000);
      expect(result.annualIncome).toBe(6_000_000);
      // 191,100 + 100,000 foreign tax; the residence tax has nothing withheld beside it.
      expect(incomeTaxPaid(result)).toBe(291_100);
      expect(residenceTaxPaid(result)).toBe(277_300);
      // 6,000,000 − 191,100 − 277,300 − 722,252 − 100,000.
      expect(result.takeHomeIncome).toBe(4_709_348);
    });

    it('applies the residence credit after the furusato donation credits', () => {
      // Limit as without the foreign tax (69,000; the 20% cap is on the 所得割 before either
      // credit). A donation lowers the base tax, which also lowers the foreign tax credit limit:
      // national income tax falls from 191,100 to 188,500 (a 2,600 net reduction), and residence
      // tax falls from 277,300 to 214,000 (a 63,300 net reduction).
      // Out-of-pocket cost is 69,000 − 63,300 − 2,600 = 3,100.
      expect(result.furusatoNozei).toMatchObject({
        limit: 69_000,
        incomeTaxReduction: 2_600,
        residenceTaxDonationBasicDeduction: 6_700,
        residenceTaxSpecialDeduction: 56_880,
        residenceTaxReduction: 63_300,
        calculationBreakdown: {
          residenceTaxableIncome: 2_407_000,
          personalDeductionDifference: 50_000,
          basicDeductionAdjustment: 560_000,
          adjustedTaxableIncome: 1_797_000,
          isSeparateTaxationRate: false,
          residenceTaxIncomeBasedForCap: 288_100,
          maxSpecialDeduction: 57_620,
          donationIncomeCeiling: 1_368_000,
        },
        oneStop: {
          eligible: false,
          ineligibleReasons: ['reportedInvestmentIncome', 'foreignTaxCredit'],
        },
      });
      expect(result.furusatoNozei.calculationBreakdown.specialDeductionRate.toPercent(3)).toBe(
        '84.895%',
      );
      expect(getFurusatoOutOfPocketCost(result.furusatoNozei)).toBe(3_100);
      expect(
        calculateTaxes(salaryInputs([{ ...foreignDividend(true), foreignTax: 0 }]), {
          furusato: 'full',
        }).furusatoNozei.residenceTaxReduction,
      ).toBe(63_600);
    });

    it('credits nothing more once every limit is used (case A plus 5,000 paid with a return)', () => {
      const withManual = calculateTaxes({
        ...salaryInputs([foreignDividend(true)]),
        foreignTaxCredit: { foreignTaxOnTaxReturn: 5_000 },
      });

      // F = 105,000 with the same limits: 30,520 + 5,000 left over, taxes unchanged.
      expect(withManual.foreignTaxCredit).toMatchObject({
        foreignTax: 105_000,
        manualForeignTax: 5_000,
        statutoryExcess: 35_520,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 35_520,
      });
      expect(withManual.nationalIncomeTax).toBe(191_100);
      expect(withManual.residenceTax.totalResidenceTax).toBe(277_300);
      expect(withManual.foreignTaxPaid).toBe(105_000);
      // 4,709,348 − 5,000.
      expect(withManual.takeHomeIncome).toBe(4_704_348);
    });
  });

  it('case B: charges the withholding on the dividend after the foreign tax and credits none of it', () => {
    const result = calculateTaxes(salaryInputs([foreignDividend(false)]));

    // 措法9条の2③: base 1,000,000 − 100,000 = 900,000; ⌊900,000 × 15.315%⌋ = 137,835 and 45,000.
    // 措令4条の5⑫: no credit for a dividend left to withholding.
    expect(result.investmentIncome).toEqual({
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
    });
    expect(result.foreignTaxCredit).toBeUndefined();
    expect(result.nationalIncomeTax).toBe(91_700);
    expect(result.residenceTax.totalResidenceTax).toBe(243_100);
    expect(result.foreignTaxPaid).toBe(100_000);
    // 91,700 + 137,835 + 100,000; 243,100 + 45,000.
    expect(incomeTaxPaid(result)).toBe(329_535);
    expect(residenceTaxPaid(result)).toBe(288_100);
    // 6,000,000 − 91,700 − 243,100 − 722,252 − 182,835 − 100,000.
    expect(result.takeHomeIncome).toBe(4_660_113);
  });

  it('case C: credits it under 総合課税 against the tax on the brackets', () => {
    const result = calculateTaxes({
      ...salaryInputs([foreignDividend(true)]),
      reportedDividendsTaxation: 'aggregate',
    });

    // 課税総所得金額 4,560,000 − 722,252 − 1,040,000 = 2,797,748 → 2,797,000 at 10%: B = 279,700 −
    // 97,500 = 182,200; R = ⌊3,826.2⌋ = 3,826. L = ⌊182,200 × 1,000,000 / 4,560,000⌋ =
    // ⌊39,956.14⌋ = 39,956; L_R = ⌊3,826 / 4.56⌋ = ⌊839.04⌋ = 839; ⌊39,956 × 12%⌋ = ⌊4,794.72⌋ =
    // 4,794; ⌊39,956 × 18%⌋ = ⌊7,192.08⌋ = 7,192. Left over: 100,000 − 39,956 − 839 − 4,794 −
    // 7,192 = 47,219.
    const limits = { incomeTax: 39_956, reconstructionSurtax: 839, prefecture: 4_794, city: 7_192 };

    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 100_000,
      foreignSourceIncome: 1_000_000,
      adjustedForeignSourceIncome: 1_000_000,
      totalIncome: 4_560_000,
      incomeTax: 182_200,
      limit: limits,
      credit: limits,
      statutoryExcess: 47_219,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 47_219,
    });
    // ⌊(182,200 + 3,826 − 39,956 − 839) / 100⌋ × 100 = ⌊145,231 / 100⌋ × 100 = 145,200.
    expect(result.nationalIncomeTax).toBe(145_200);
    // 3,407,000: 市 204,420 − 1,500 − 7,192 = 195,728 → 195,700; 県 136,280 − 1,000 − 4,794 =
    // 130,486 → 130,400; + 5,000 = 331,100 (before the credit 202,900 + 135,200 = 338,100).
    expect(result.residenceTax.totalResidenceTax).toBe(331_100);
    expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(338_100);
    // 6,000,000 − 145,200 − 331,100 − 722,252 − 100,000.
    expect(result.takeHomeIncome).toBe(4_701_448);
  });

  it('case D: charges an account left to withholding on its dividends after the foreign tax', () => {
    // 措法9条の2③ with 37条の11の6⑥: base 0 + 800,000 − 50,000 = 750,000; ⌊750,000 × 15.315%⌋ =
    // ⌊114,862.5⌋ = 114,862 and 37,500.
    const result = calculateTaxes(salaryInputs([account(0, 800_000, 500_000, 50_000, false)]));

    expect(result.investmentIncome).toEqual({
      withheld: {
        accounts: [
          { position: 1, capitalGains: 0, dividends: 800_000, foreignTax: 50_000, base: 750_000 },
        ],
        dividends: 0,
        interest: 0,
        received: 800_000,
        foreignTax: 50_000,
        taxedAmount: 750_000,
        tax: { national: 114_862, residence: 37_500, total: 152_362 },
      },
    });
    expect(result.foreignTaxCredit).toBeUndefined();
    expect(result.foreignTaxPaid).toBe(50_000);
    // 3,942,948 + 800,000 − 152,362 − 50,000.
    expect(result.takeHomeIncome).toBe(4_540_586);

    // A −500,000 loss nets against the dividends after the foreign tax: −500,000 + 800,000 −
    // 50,000 = 250,000; ⌊38,287.5⌋ = 38,287 and 12,500.
    const withLoss = calculateTaxes(
      salaryInputs([account(-500_000, 800_000, 500_000, 50_000, false)]),
    );

    expect(withLoss.investmentIncome?.withheld?.accounts).toEqual([
      {
        position: 1,
        capitalGains: -500_000,
        dividends: 800_000,
        foreignTax: 50_000,
        base: 250_000,
      },
    ]);
    expect(withLoss.investmentIncome?.withheld?.tax).toEqual({
      national: 38_287,
      residence: 12_500,
      total: 50_787,
    });
    // 3,942,948 + 300,000 − 50,787 − 50,000.
    expect(withLoss.takeHomeIncome).toBe(4_142_161);
  });

  it('case E: keeps the whole foreign dividend as foreign-source income when a reported loss nets against it', () => {
    const result = calculateTaxes(
      salaryInputs([account(-500_000, 800_000, 800_000, 80_000, true)]),
    );
    const withoutForeignTax = calculateTaxes(
      salaryInputs([account(-500_000, 800_000, 0, 0, true)]),
    );

    // The loss offsets 500,000 of the dividends, so T = 3,560,000 + 300,000 = 3,860,000, but it is
    // not foreign-source and does not reduce A = 800,000. B = 89,850 + 45,000 = 134,850;
    // R = ⌊2,831.85⌋ = 2,831. L = ⌊134,850 × 800,000 / 3,860,000⌋ = ⌊27,948.19⌋ = 27,948;
    // L_R = ⌊2,831 × 800,000 / 3,860,000⌋ = ⌊586.74⌋ = 586; ⌊27,948 × 12%⌋ = ⌊3,353.76⌋ = 3,353;
    // ⌊27,948 × 18%⌋ = ⌊5,030.64⌋ = 5,030. Left over 80,000 − 27,948 − 586 − 3,353 − 5,030 = 43,083.
    const limits = { incomeTax: 27_948, reconstructionSurtax: 586, prefecture: 3_353, city: 5_030 };

    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 80_000,
      foreignSourceIncome: 800_000,
      adjustedForeignSourceIncome: 800_000,
      totalIncome: 3_860_000,
      incomeTax: 134_850,
      limit: limits,
      credit: limits,
      statutoryExcess: 43_083,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 43_083,
    });
    // The surtax on the return drops the fraction: 2,831, not 2,831.85.
    expect(result.reconstructionSurtax).toBe(2_831);
    // ⌊(134,850 + 2,831 − 27,948 − 586) / 100⌋ × 100 = ⌊109,147 / 100⌋ × 100 = 109,100; without
    // the credit ⌊137,681 / 100⌋ × 100 = 137,600.
    expect(result.nationalIncomeTax).toBe(109_100);
    expect(withoutForeignTax.nationalIncomeTax).toBe(137_600);
    // 市 144,420 + 9,000 − 1,500 = 151,920 − 5,030 = 146,890 → 146,800; 県 96,280 + 6,000 − 1,000 =
    // 101,280 − 3,353 = 97,927 → 97,900; + 5,000 = 249,700; without it 151,900 + 101,200 + 5,000 =
    // 258,100.
    expect(result.residenceTax.totalResidenceTax).toBe(249_700);
    expect(withoutForeignTax.residenceTax.totalResidenceTax).toBe(258_100);
    expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(253_100);
    // 5,300,000 − 109,100 − 249,700 − 722,252 − 80,000.
    expect(result.takeHomeIncome).toBe(4_138_948);
  });

  describe('case F: interest of 100,000 paid outside Japan with 10,000 foreign tax', () => {
    it('credits the foreign tax against every tax in turn', () => {
      const result = calculateTaxes(salaryInputs([foreignInterest(100_000, 10_000)]));

      // T = 3,660,000; 課税総所得金額 1,897,000 → B = 94,850; R = ⌊1,991.85⌋ = 1,991.
      // L = ⌊94,850 × 100,000 / 3,660,000⌋ = ⌊2,591.53⌋ = 2,591; L_R = ⌊1,991 / 36.6⌋ = ⌊54.40⌋ =
      // 54; ⌊2,591 × 12%⌋ = ⌊310.92⌋ = 310; ⌊2,591 × 18%⌋ = ⌊466.38⌋ = 466. Left over 10,000 −
      // 2,591 − 54 − 310 − 466 = 6,579.
      const limits = { incomeTax: 2_591, reconstructionSurtax: 54, prefecture: 310, city: 466 };

      expect(result.foreignTaxCredit).toEqual({
        foreignTax: 10_000,
        foreignSourceIncome: 100_000,
        adjustedForeignSourceIncome: 100_000,
        totalIncome: 3_660_000,
        incomeTax: 94_850,
        limit: limits,
        credit: limits,
        statutoryExcess: 6_579,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 6_579,
      });
      // ⌊(94,850 + 1,991 − 2,591 − 54) / 100⌋ × 100 = ⌊94,196 / 100⌋ × 100 = 94,100.
      expect(result.nationalIncomeTax).toBe(94_100);
      // 2,507,000: 市 150,420 − 1,500 − 466 = 148,454 → 148,400; 県 100,280 − 1,000 − 310 =
      // 98,970 → 98,900; + 5,000 = 252,300.
      expect(result.residenceTax.totalResidenceTax).toBe(252_300);
      // 5,100,000 − 94,100 − 252,300 − 722,252 − 10,000.
      expect(result.takeHomeIncome).toBe(4_021_348);
    });

    it('measures the limits on the income tax after a home loan credit it absorbs', () => {
      const result = calculateTaxes({
        ...salaryInputs([foreignInterest(100_000, 10_000)]),
        homeLoanTaxCredit: { creditAmount: 50_000, moveInYear: 2024 },
      });

      // B = 94,850 − 50,000 = 44,850; R = ⌊941.85⌋ = 941. L = ⌊44,850 × 100,000 / 3,660,000⌋ =
      // ⌊1,225.41⌋ = 1,225; L_R = ⌊941 / 36.6⌋ = ⌊25.71⌋ = 25; ⌊1,225 × 12%⌋ = 147; ⌊1,225 ×
      // 18%⌋ = ⌊220.5⌋ = 220.
      expect(result.homeLoanTaxCredit).toMatchObject({
        appliedToIncomeTax: 50_000,
        appliedToResidenceTax: 0,
      });
      expect(result.foreignTaxCredit).toMatchObject({
        incomeTax: 44_850,
        limit: { incomeTax: 1_225, reconstructionSurtax: 25, prefecture: 147, city: 220 },
        credit: { incomeTax: 1_225, reconstructionSurtax: 25, prefecture: 147, city: 220 },
      });
      // ⌊(44,850 + 941 − 1,225 − 25) / 100⌋ × 100 = ⌊44,541 / 100⌋ × 100 = 44,500.
      expect(result.nationalIncomeTax).toBe(44_500);
      // 市 148,920 − 220 = 148,700; 県 99,280 − 147 = 99,133 → 99,100; + 5,000 = 252,800.
      expect(result.residenceTax.totalResidenceTax).toBe(252_800);
    });

    it('credits nothing when a home loan credit takes all the income tax and spills over', () => {
      const result = calculateTaxes({
        ...salaryInputs([foreignInterest(100_000, 10_000)]),
        homeLoanTaxCredit: { creditAmount: 200_000, moveInYear: 2024 },
      });

      // 94,850 comes off the income tax, so B = 0 and there is no limit; the other 105,150 spills
      // over up to min(97,500, ⌊1,897,000 × 5%⌋ = 94,850) = 94,850.
      expect(result.foreignTaxCredit).toMatchObject({
        incomeTax: 0,
        limit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
        credit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
        statutoryExcess: 10_000,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 10_000,
      });
      expect(result.nationalIncomeTax).toBe(0);
      // Spillover 94,850 splits 56,910 / 37,940: 市 148,920 − 56,910 = 92,010 → 92,000; 県 99,280 −
      // 37,940 = 61,340 → 61,300; + 5,000 = 158,300. Only the home loan's reconciliation figure
      // (148,900 + 99,200) is present.
      expect(result.residenceTax.totalResidenceTax).toBe(158_300);
      expect(result.residenceTax.foreignTaxCredit).toBeUndefined();
      expect(result.residenceTaxIncomeBasedBeforeHomeLoanCredit).toBe(248_100);
      expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBeUndefined();
    });
  });

  it('case G: credits nothing with no income tax to credit against', () => {
    const result = calculateTaxes(interestOnly(1_000_000, 100_000));

    // 合計所得金額 1,000,000 is under the 1,040,000 基礎控除, so B = 0 and every limit is 0.
    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 100_000,
      foreignSourceIncome: 1_000_000,
      adjustedForeignSourceIncome: 1_000_000,
      totalIncome: 1_000_000,
      incomeTax: 0,
      limit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      credit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      statutoryExcess: 100_000,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 100_000,
    });
    expect(result.nationalIncomeTax).toBe(0);
    // As without foreign tax: 32,700 + 21,800 + 5,000.
    expect(result.residenceTax.totalResidenceTax).toBe(59_500);
    // 1,000,000 − 59,500 − 100,000.
    expect(result.takeHomeIncome).toBe(840_500);
  });

  it('case H: caps each residence side at its own 所得割', () => {
    const result = calculateTaxes(interestOnly(60_000_000, 30_000_000), { furusato: 'full' });

    // Over 25,000,000 there is no 基礎控除 and no 調整控除. B = 60,000,000 × 45% − 4,796,000 =
    // 22,204,000; R = 466,284; A = T, so L = B and L_R = R; 道府県 ⌊22,204,000 × 12%⌋ = 2,664,480,
    // 市町村 ⌊22,204,000 × 18%⌋ = 3,996,720. The 所得割 is 3,600,000 / 2,400,000, under both
    // residence credits, so each is capped at it.
    expect(result.foreignTaxCredit?.credit).toEqual({
      incomeTax: 22_204_000,
      reconstructionSurtax: 466_284,
      prefecture: 2_664_480,
      city: 3_996_720,
    });
    // 30,000,000 − 22,204,000 − 466,284 − 2,400,000 − 3,600,000.
    // Statutory excess is 668,516; unabsorbed residence credit is 264,480 + 396,720 = 661,200.
    expect(result.foreignTaxCredit?.statutoryExcess).toBe(668_516);
    expect(result.foreignTaxCredit?.unabsorbedResidenceCredit).toBe(661_200);
    expect(result.foreignTaxCredit?.uncreditedTax).toBe(1_329_716);
    expect(result.nationalIncomeTax).toBe(0);
    expect(result.residenceTax.foreignTaxCredit).toEqual({
      city: 3_600_000,
      prefecture: 2_400_000,
    });
    expect(result.residenceTax.totalResidenceTax).toBe(5_000);
    expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(6_000_000);
    // With nothing left to reduce, the furusato donation reduces neither tax.
    expect(result.furusatoNozei.incomeTaxReduction).toBe(0);
    expect(result.furusatoNozei.residenceTaxReduction).toBe(0);
  });

  it('case H′: does not move a prefectural credit the 所得割 cannot absorb to the municipal side', () => {
    const result = calculateTaxes(interestOnly(50_000_000, 22_000_000));

    // B = 50,000,000 × 45% − 4,796,000 = 17,704,000; R = 371,784; 道府県 limit ⌊17,704,000 × 12%⌋ =
    // 2,124,480, 市町村 ⌊17,704,000 × 18%⌋ = 3,186,720. Left for residence tax: 22,000,000 −
    // 17,704,000 − 371,784 = 3,924,216 → 2,124,480 prefectural, 1,799,736 municipal.
    expect(result.foreignTaxCredit?.credit).toEqual({
      incomeTax: 17_704_000,
      reconstructionSurtax: 371_784,
      prefecture: 2_124_480,
      city: 1_799_736,
    });
    // 県 2,000,000 absorbs 2,000,000 of its 2,124,480; the other 124,480 is not added to the city's
    // 1,799,736: 市 3,000,000 − 1,799,736 = 1,200,264 → 1,200,200; + 5,000 = 1,205,200.
    // The unabsorbed 124,480 prefectural credit is included in uncreditedTax.
    expect(result.foreignTaxCredit?.statutoryExcess).toBe(0);
    expect(result.foreignTaxCredit?.unabsorbedResidenceCredit).toBe(124_480);
    expect(result.foreignTaxCredit?.uncreditedTax).toBe(124_480);
    expect(result.residenceTax.foreignTaxCredit).toEqual({
      city: 1_799_736,
      prefecture: 2_000_000,
    });
    expect(result.residenceTax.totalResidenceTax).toBe(1_205_200);
    // 50,000,000 − 1,205,200 − 22,000,000.
    expect(result.takeHomeIncome).toBe(26_794_800);
  });

  it('includes residence-tax FTC capped by 所得割 in uncreditedTax when residence tax is 非課税', () => {
    // Under 18 with total income at or below 1,350,000 is fully exempt from residence tax (地方税法第24条の5第1項第1号).
    // National income tax: 1,200,000 − 1,040,000 basic deduction = 160,000 @ 5% = 8,000; surtax = 168.
    // Statutory FTC limits: incomeTax 8,000, surtax 168, prefecture 960, city 1,440.
    // With foreign tax of 12,000:
    // incomeTax credit = 8,000, surtax credit = 168, prefecture credit = 960, city credit = 1,440.
    // Statutory excess = 12,000 − 8,000 − 168 − 960 − 1,440 = 1,432.
    // But residence tax is fully 非課税 (所得割 is 0), so prefecture absorbs 0 and city absorbs 0.
    // The entire residence credit 960 + 1,440 = 2,400 is unabsorbed and must be included in uncreditedTax:
    // uncreditedTax = 1,432 + 2,400 = 3,832 (i.e. 12,000 − 8,000 − 168).
    const result = calculateTaxes({
      ...interestOnly(1_200_000, 12_000),
      ageRange: 'under18',
    });

    expect(result.foreignTaxCredit?.credit).toEqual({
      incomeTax: 8_000,
      reconstructionSurtax: 168,
      prefecture: 960,
      city: 1_440,
    });
    expect(result.residenceTax.foreignTaxCredit).toBeUndefined();
    expect(result.residenceTax.totalResidenceTax).toBe(0);
    expect(result.foreignTaxCredit?.statutoryExcess).toBe(1_432);
    expect(result.foreignTaxCredit?.unabsorbedResidenceCredit).toBe(2_400);
    expect(result.foreignTaxCredit?.uncreditedTax).toBe(3_832);
    expect(result.nationalIncomeTax).toBe(0);
  });

  it('case I: counts a foreign dividend with no foreign tax toward the limit', () => {
    const result = calculateTaxes(
      salaryInputs([foreignInterest(100_000, 10_000), foreignDividend(true, 0)]),
    );

    // A = 100,000 + 1,000,000; T = 4,660,000; B = 94,850 + 150,000 = 244,850; R = ⌊5,141.85⌋ =
    // 5,141. L = ⌊244,850 × 1,100,000 / 4,660,000⌋ = ⌊57,797.21⌋ = 57,797 ≥ 10,000, so all of it
    // comes off the income tax. L_R = ⌊5,141 × 1,100,000 / 4,660,000⌋ = ⌊1,213.54⌋ = 1,213;
    // ⌊57,797 × 12%⌋ = ⌊6,935.64⌋ = 6,935; ⌊57,797 × 18%⌋ = ⌊10,403.46⌋ = 10,403.
    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 10_000,
      foreignSourceIncome: 1_100_000,
      adjustedForeignSourceIncome: 1_100_000,
      totalIncome: 4_660_000,
      incomeTax: 244_850,
      limit: { incomeTax: 57_797, reconstructionSurtax: 1_213, prefecture: 6_935, city: 10_403 },
      credit: { incomeTax: 10_000, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      statutoryExcess: 0,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 0,
    });
    // ⌊(244,850 + 5,141 − 10,000) / 100⌋ × 100 = ⌊239,991 / 100⌋ × 100 = 239,900.
    expect(result.nationalIncomeTax).toBe(239_900);
    // No residence credit: 市 150,420 + 30,000 − 1,500 = 178,920 → 178,900; 県 100,280 + 20,000 −
    // 1,000 = 119,280 → 119,200; + 5,000 = 303,100.
    expect(result.residenceTax.foreignTaxCredit).toBeUndefined();
    expect(result.residenceTax.totalResidenceTax).toBe(303_100);
    expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBeUndefined();
  });

  it('case J: taxes a foreign dividend with no foreign tax as a Japanese one', () => {
    // Left to withholding it is not on the return, so it is not foreign-source income there.
    expect(calculateTaxes(salaryInputs([foreignDividend(false, 0)]))).toEqual(
      calculateTaxes(salaryInputs([{ ...foreignDividend(false, 0), issuerDomicile: 'domestic' }])),
    );

    // Reported, the taxes are the same, and the result shows the limit with nothing to credit:
    // the limits of case A (B 239,850, T 4,560,000, A 1,000,000).
    const { foreignTaxCredit, ...foreign } = calculateTaxes(
      salaryInputs([foreignDividend(true, 0)]),
    );

    expect(foreign).toEqual(
      calculateTaxes(salaryInputs([{ ...foreignDividend(true, 0), issuerDomicile: 'domestic' }])),
    );
    expect(foreignTaxCredit).toEqual({
      foreignTax: 0,
      foreignSourceIncome: 1_000_000,
      adjustedForeignSourceIncome: 1_000_000,
      totalIncome: 4_560_000,
      incomeTax: 239_850,
      limit: { incomeTax: 52_598, reconstructionSurtax: 1_104, prefecture: 6_311, city: 9_467 },
      credit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      statutoryExcess: 0,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 0,
    });
  });

  it('case K: credits tax paid with a foreign return against the foreign-source income of an entry', () => {
    const result = calculateTaxes({
      ...salaryInputs([foreignInterest(500_000, 0)]),
      foreignTaxCredit: { foreignTaxOnTaxReturn: 20_000 },
    });

    // T = 3,560,000 + 500,000 = 4,060,000; 課税総所得金額 4,060,000 − 722,252 − 1,040,000 =
    // 2,297,748 → 2,297,000 at 10%: B = 229,700 − 97,500 = 132,200; R = ⌊2,776.2⌋ = 2,776.
    // L = ⌊132,200 × 500,000 / 4,060,000⌋ = ⌊16,280.79⌋ = 16,280; L_R = ⌊2,776 × 500,000 /
    // 4,060,000⌋ = ⌊341.87⌋ = 341; ⌊16,280 × 12%⌋ = ⌊1,953.6⌋ = 1,953; ⌊16,280 × 18%⌋ =
    // ⌊2,930.4⌋ = 2,930. F = 20,000: 16,280 and 341 national, then 3,379 left: 1,953 prefectural
    // and 1,426 municipal, under its 2,930 limit. Nothing left over.
    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 20_000,
      foreignSourceIncome: 500_000,
      adjustedForeignSourceIncome: 500_000,
      totalIncome: 4_060_000,
      incomeTax: 132_200,
      manualForeignTax: 20_000,
      limit: { incomeTax: 16_280, reconstructionSurtax: 341, prefecture: 1_953, city: 2_930 },
      credit: { incomeTax: 16_280, reconstructionSurtax: 341, prefecture: 1_953, city: 1_426 },
      statutoryExcess: 0,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 0,
    });
    // ⌊(132,200 + 2,776 − 16,280 − 341) / 100⌋ × 100 = ⌊118,355 / 100⌋ × 100 = 118,300.
    expect(result.nationalIncomeTax).toBe(118_300);
    // 住民税 課税総所得金額 4,060,000 − 722,252 − 430,000 = 2,907,748 → 2,907,000: 市 174,420 −
    // 1,500 = 172,920 − 1,426 = 171,494 → 171,400; 県 116,280 − 1,000 = 115,280 − 1,953 =
    // 113,327 → 113,300; + 5,000. Before the credit 172,900 + 115,200 = 288,100.
    expect(result.residenceTax.city.cityIncomeTax).toBe(171_400);
    expect(result.residenceTax.prefecture.prefecturalIncomeTax).toBe(113_300);
    expect(result.residenceTax.totalResidenceTax).toBe(289_700);
    expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(288_100);
    expect(result.foreignTaxPaid).toBe(20_000);
    // 118,300 + 20,000.
    expect(incomeTaxPaid(result)).toBe(138_300);
    // 5,500,000 − 118,300 − 289,700 − 722,252 − 20,000.
    expect(result.takeHomeIncome).toBe(4_349_748);
  });

  it('case K′: has no limit with no foreign-source income, so the foreign tax is only paid', () => {
    const result = calculateTaxes({
      ...salaryInputs(),
      foreignTaxCredit: { foreignTaxOnTaxReturn: 20_000 },
    });

    expect(result.foreignTaxCredit).toEqual({
      foreignTax: 20_000,
      foreignSourceIncome: 0,
      adjustedForeignSourceIncome: 0,
      totalIncome: 3_560_000,
      incomeTax: 89_850,
      manualForeignTax: 20_000,
      limit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      credit: { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 },
      statutoryExcess: 20_000,
      unabsorbedResidenceCredit: 0,
      uncreditedTax: 20_000,
    });
    expect(result.nationalIncomeTax).toBe(91_700);
    expect(result.residenceTax.totalResidenceTax).toBe(243_100);
    // 3,942,948 − 20,000.
    expect(result.takeHomeIncome).toBe(3_922_948);
  });

  it('leaves the results unchanged when nothing is entered by hand', () => {
    expect(
      calculateTaxes({
        ...salaryInputs(),
        foreignTaxCredit: { foreignTaxOnTaxReturn: 0 },
      }),
    ).toEqual(calculateTaxes(salaryInputs()));
  });

  it('rejects foreign-tax figures that cannot apply', () => {
    expect(() =>
      calculateTaxes(salaryInputs([{ ...foreignDividend(true), issuerDomicile: 'domestic' }])),
    ).toThrow('Only a dividend from a foreign company or fund has foreign tax withheld.');
    expect(() => calculateTaxes(salaryInputs([foreignDividend(true, 1_000_001)]))).toThrow(
      'Foreign tax cannot be more than the gross dividend.',
    );
    expect(() => calculateTaxes(salaryInputs([foreignDividend(false, -1)]))).toThrow(
      'Foreign tax cannot be negative.',
    );
    expect(() =>
      calculateTaxes(
        salaryInputs([{ ...foreignInterest(100_000, 10_000), payerDomicile: 'domestic' }]),
      ),
    ).toThrow('Foreign tax on interest paid in Japan is not supported.');
    expect(() => calculateTaxes(salaryInputs([foreignInterest(100_000, 100_001)]))).toThrow(
      'Foreign tax cannot be more than the gross interest.',
    );
    expect(() => calculateTaxes(salaryInputs([account(0, 800_000, 800_001, 0, false)]))).toThrow(
      'Foreign dividends cannot be more than the dividends received into the account.',
    );
    expect(() =>
      calculateTaxes(salaryInputs([account(0, 800_000, 500_000, 500_001, true)])),
    ).toThrow('Foreign tax cannot be more than the foreign dividends.');
    expect(() =>
      calculateTaxes({
        ...salaryInputs(),
        foreignTaxCredit: { foreignTaxOnTaxReturn: -1 },
      }),
    ).toThrow('Foreign tax cannot be negative.');
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'publicPension',
            id: 'pension',
            amount: 1_000_000,
            payerDomicile: 'domestic',
            foreignTax: 1,
          },
        ]),
      ),
    ).toThrow('Foreign tax can be entered only for a pension from a foreign system.');
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'publicPension',
            id: 'pension',
            amount: 1_000_000,
            payerDomicile: 'foreign',
            treatyCredit: 'unavailable',
            foreignTax: 1,
          },
        ]),
      ),
    ).toThrow('Foreign tax can be entered only when a tax credit is available in Japan.');
    expect(() =>
      calculateTaxes(
        salaryInputs([
          {
            type: 'publicPension',
            id: 'pension',
            amount: 1_000_000,
            payerDomicile: 'foreign',
            foreignTax: 1_000_001,
          },
        ]),
      ),
    ).toThrow('Foreign tax cannot be more than the gross pension.');
  });

  describe('pensions from a foreign system (所令221条の6①)', () => {
    // A 65–69 pensioner in Tokyo with social insurance entered as 0, income year 2026. The
    // 公的年金等控除 at 65 and over, with other income up to 10,000,000, is the larger of 1,100,000
    // and 400,000 + 25% of the gross above 500,000 (up to 3,600,000 of it).
    const pensionerInputs = (streams: TakeHomeInputs['incomeStreams']): TakeHomeInputs => ({
      ...salaryInputs(),
      incomeStreams: streams,
      ageRange: 'age65to69',
      healthInsuranceProvider: NATIONAL_HEALTH_INSURANCE_ID,
      manualSocialInsuranceEntry: true,
      manualSocialInsuranceAmount: 0,
    });
    const pension = (
      id: string,
      amount: number,
      payerDomicile: 'domestic' | 'foreign',
      foreignTax = 0,
      treatyCredit: PublicPensionTreatyCredit = payerDomicile === 'foreign'
        ? 'available'
        : 'unavailable',
    ) => ({ type: 'publicPension' as const, id, amount, payerDomicile, foreignTax, treatyCredit });
    const noCredit = { incomeTax: 0, reconstructionSurtax: 0, prefecture: 0, city: 0 };

    it('credits nothing on a foreign pension alone that leaves no income tax', () => {
      const result = calculateTaxes(
        pensionerInputs([pension('foreign', 2_000_000, 'foreign', 100_000)]),
      );

      // 400,000 + 25% × 1,500,000 = 775,000 < 1,100,000, so the deduction is 1,100,000:
      // T = A = 900,000, under the 1,040,000 基礎控除, so B = 0 and there is no limit.
      expect(result.netPublicPensionIncome).toBe(900_000);
      expect(result.foreignTaxCredit).toEqual({
        foreignTax: 100_000,
        foreignSourceIncome: 900_000,
        adjustedForeignSourceIncome: 900_000,
        totalIncome: 900_000,
        incomeTax: 0,
        limit: noCredit,
        credit: noCredit,
        statutoryExcess: 100_000,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 100_000,
      });
      expect(result.nationalIncomeTax).toBe(0);
      // 900,000 − 430,000 = 470,000: 市 28,200 − 1,500 = 26,700; 県 18,800 − 1,000 = 17,800;
      // + 5,000 = 49,500.
      expect(result.residenceTax.totalResidenceTax).toBe(49_500);
      expect(result.foreignTaxPaid).toBe(100_000);
      // 2,000,000 − 49,500 − 100,000.
      expect(result.takeHomeIncome).toBe(1_850_500);
    });

    it("takes the foreign pension's own deduction beside a Japanese pension", () => {
      const result = calculateTaxes(
        pensionerInputs([
          pension('foreign', 2_000_000, 'foreign', 100_000),
          pension('japanese', 1_500_000, 'domestic'),
        ]),
      );

      // Together: 400,000 + 25% × 3,000,000 = 1,150,000 ≥ 1,100,000, so T = 3,500,000 −
      // 1,150,000 = 2,350,000. The foreign pension alone: 2,000,000 − 1,100,000 = 900,000 = A.
      // 課税総所得金額 2,350,000 − 1,040,000 = 1,310,000 at 5%: B = 65,500; R = ⌊1,375.5⌋ = 1,375.
      // L = ⌊65,500 × 900,000 / 2,350,000⌋ = ⌊25,085.10⌋ = 25,085; L_R = ⌊1,375 × 900,000 /
      // 2,350,000⌋ = ⌊526.59⌋ = 526; ⌊25,085 × 12%⌋ = ⌊3,010.2⌋ = 3,010; ⌊25,085 × 18%⌋ =
      // ⌊4,515.3⌋ = 4,515. All used: 100,000 − 25,085 − 526 − 3,010 − 4,515 = 66,864 left over.
      expect(result.netPublicPensionIncome).toBe(2_350_000);

      const limits = {
        incomeTax: 25_085,
        reconstructionSurtax: 526,
        prefecture: 3_010,
        city: 4_515,
      };

      expect(result.foreignTaxCredit).toEqual({
        foreignTax: 100_000,
        foreignSourceIncome: 900_000,
        adjustedForeignSourceIncome: 900_000,
        totalIncome: 2_350_000,
        incomeTax: 65_500,
        limit: limits,
        credit: limits,
        statutoryExcess: 66_864,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 66_864,
      });
      // ⌊(65,500 + 1,375 − 25,085 − 526) / 100⌋ × 100 = ⌊41,264 / 100⌋ × 100 = 41,200.
      expect(result.nationalIncomeTax).toBe(41_200);
      // 2,350,000 − 430,000 = 1,920,000: 市 115,200 − 1,500 = 113,700 − 4,515 = 109,185 →
      // 109,100; 県 76,800 − 1,000 = 75,800 − 3,010 = 72,790 → 72,700; + 5,000 = 186,800. Before
      // the credit 113,700 + 75,800 = 189,500.
      expect(result.residenceTax.totalResidenceTax).toBe(186_800);
      expect(result.residenceTaxIncomeBasedBeforeForeignTaxCredit).toBe(189_500);
      // 3,500,000 − 41,200 − 186,800 − 100,000.
      expect(result.takeHomeIncome).toBe(3_172_000);
    });

    it('adds no foreign-source income for a foreign pension under its own minimum deduction', () => {
      const result = calculateTaxes(
        pensionerInputs([
          pension('foreign', 1_000_000, 'foreign', 50_000),
          pension('japanese', 2_500_000, 'domestic'),
        ]),
      );

      // The foreign pension alone is under the 1,100,000 minimum, so A = 0, while the pensions
      // together are the 3,500,000 above: T = 2,350,000, B = 65,500, R = 1,375, and no limit.
      expect(result.foreignTaxCredit).toEqual({
        foreignTax: 50_000,
        foreignSourceIncome: 0,
        adjustedForeignSourceIncome: 0,
        totalIncome: 2_350_000,
        incomeTax: 65_500,
        limit: noCredit,
        credit: noCredit,
        statutoryExcess: 50_000,
        unabsorbedResidenceCredit: 0,
        uncreditedTax: 50_000,
      });
      // ⌊(65,500 + 1,375) / 100⌋ × 100 = ⌊66,875 / 100⌋ × 100 = 66,800; 住民税 113,700 + 75,800 +
      // 5,000 = 194,500.
      expect(result.nationalIncomeTax).toBe(66_800);
      expect(result.residenceTax.totalResidenceTax).toBe(194_500);
      // 3,500,000 − 66,800 − 194,500 − 50,000.
      expect(result.takeHomeIncome).toBe(3_188_700);
    });

    it('judges the band of the foreign pension on the other foreign-source income only', () => {
      // Beside 11,000,000 of Japanese miscellaneous income the pensions fall in the second band
      // (other income over 10,000,000): max(300,000 + 375,000, 1,000,000) = 1,000,000, net
      // 1,000,000. The foreign-source part is judged with no other foreign-source income, in the
      // first band: 2,000,000 − 1,100,000 = 900,000.
      const beside = calculateTaxes(
        pensionerInputs([
          pension('foreign', 2_000_000, 'foreign'),
          { type: 'miscellaneous', id: 'misc', amount: 11_000_000 },
        ]),
      );

      expect(beside.netPublicPensionIncome).toBe(1_000_000);
      expect(beside.foreignTaxCredit?.foreignSourceIncome).toBe(900_000);

      // Beside 11,000,000 of interest paid outside Japan, which is foreign-source, both are in the
      // second band: A = 11,000,000 + 1,000,000.
      const withForeignInterest = calculateTaxes(
        pensionerInputs([pension('foreign', 2_000_000, 'foreign'), foreignInterest(11_000_000, 0)]),
      );

      expect(withForeignInterest.netPublicPensionIncome).toBe(1_000_000);
      expect(withForeignInterest.foreignTaxCredit?.foreignSourceIncome).toBe(12_000_000);
    });

    it('treats a foreign pension with unavailable tax credit in Japan as having no foreign-source income', () => {
      const result = calculateTaxes(
        pensionerInputs([
          pension('foreign', 2_000_000, 'foreign', 0, 'unavailable'),
          foreignInterest(11_000_000, 0),
        ]),
      );

      // Net pension income is calculated in Japan (1,000,000 in band 2)
      expect(result.netPublicPensionIncome).toBe(1_000_000);
      // But only the foreign interest contributes to foreignSourceIncome
      expect(result.foreignTaxCredit?.foreignSourceIncome).toBe(11_000_000);
    });
  });

  describe('2027 surtax split (1.1% reconstruction + 1.0% defense)', () => {
    it('splits surtaxes into 1.1% reconstruction and 1.0% defense and applies FTC in statutory order', () => {
      // Same 1,200,000 foreign interest under 18 (residence tax 非課税):
      // Net income: 1,200,000; 2027 basic deduction: 1,040,000; taxable: 160,000; B = 8,000.
      // R = ⌊8,000 × 1.1%⌋ = 88; D = ⌊8,000 × 1.0%⌋ = 80.
      // Limits with A = T: incomeTax 8,000, reconstructionSurtax 88, defenseSurtax 80, pref 960, city 1,440.
      const result = calculateTaxes({
        ...interestOnly(1_200_000, 12_000),
        ageRange: 'under18',
        incomeYear: 2027,
      });

      expect(result.reconstructionSurtax).toBe(88);
      expect(result.defenseSurtax).toBe(80);
      expect(result.foreignTaxCredit?.limit).toEqual({
        incomeTax: 8_000,
        reconstructionSurtax: 88,
        defenseSurtax: 80,
        prefecture: 960,
        city: 1_440,
      });
      expect(result.foreignTaxCredit?.credit).toEqual({
        incomeTax: 8_000,
        reconstructionSurtax: 88,
        defenseSurtax: 80,
        prefecture: 960,
        city: 1_440,
      });
      expect(result.nationalIncomeTax).toBe(0);
    });
  });
});
