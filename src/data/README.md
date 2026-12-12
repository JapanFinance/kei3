# Statutory Data Maintenance & Update Timeline

This directory contains the statutory rates, brackets, caps, and thresholds used by the calculation engine.

## Core Principles

- **Official Sources Only**: Never infer, guess, or extrapolate statutory amounts from patterns or ratios. Wait until official government sources (MOF, NTA, MHLW, MIC, Japan Pension Service, Kyokai Kenpo, health insurance societies, or municipal ordinances) publish the enacted figures, and document the source URL or statutory article in each file.
- **`DEFAULT_INCOME_YEAR` Policy**: `DEFAULT_INCOME_YEAR` in [`src/types/tax.ts`](../types/tax.ts) is deliberately pinned rather than derived from `new Date().getFullYear()`. Because newest-first period tables silently fall back to the latest authored period for future years, only bump `DEFAULT_INCOME_YEAR` to the new calendar year after the spring social insurance rates and enacted tax reform updates for that year have been added (typically **April–June**).

---

## Annual Update Calendar

Japanese tax years follow the **calendar year** (January–December), while social insurance rates and municipal levies follow the **fiscal year** (April–March). Because calendar-year calculators blend January–March (prior FY) with April–December (new FY), spring rate updates directly affect the current income year.

### December (Prior Year)

- **Tax Reform Outline (*税制改正大綱*)**: Review the ruling coalition's tax reform outline (followed by the Cabinet-approved outline) for changes taking effect in the upcoming income year or later. Key areas to check:
  - National income tax basic deduction (`nationalBasicDeduction.ts`)
  - Employment income deduction (`netEmploymentIncome.ts`)
  - Dependent / spouse / single-parent income thresholds (`dependentDeductionThresholds.ts`, `personalDeductions.ts`)
  - Home loan tax credit cohorts and spillover caps (`homeLoanTaxCredit.ts`)
  - Life / earthquake insurance deduction expansions (`insuranceDeductions.ts`)
  - High-income minimum tax (`highIncomeMinimumTax.ts`)
  - Furusato Nozei caps and formulas (`furusatoNozei.ts`)
  - Residence tax basic deduction and personal deductions (`residenceTaxBasicDeduction.ts`, `personalDeductions.ts`)
- **Employment Insurance Direction**: Check MHLW Labor Policy Council (*労働政策審議会雇用保険部会*) proposals for the upcoming FY's rate direction ahead of the formal ministerial notice.

### January

- **National Pension (*国民年金*) Monthly Contribution**: MHLW / Japan Pension Service publishes the monthly contribution amounts for the upcoming fiscal year (and often the following fiscal year as part of two-year announcements). Add the new FY entry (`effectiveFrom: { year, month: 3 }`) to `nationalPensionContribution.ts`.
- **Cabinet Order Drafts**: Watch MHLW Social Security Council (*社会保障審議会*) materials and public comments (*パブリックコメント*) for upcoming FY statutory cap proposals (NHI *賦課限度額*, Latter-Stage Elderly *子ども・子育て支援納付金* cap) and the LTC Category 1 pension-income boundary (*年金収入等*).

### February – March

- **Kyokai Kenpo (*協会けんぽ*)**: Prefects' health insurance rates (47 prefectures), the national Long-Term Care (介護保険) rate, and the uniform Child & Childcare Support Contribution (*子ども・子育て支援金*) rate are typically finalized in mid-to-late February for March billing (April paycheck under *翌月徴収*). Update `employeesHealthInsurance/providerRateData.ts`.
- **Corporate Health Insurance Societies (*健康保険組合*)**: Kanto ITS Kenpo and other modeled societies publish FY rates in February–March for April/May paychecks. Update `employeesHealthInsurance/providerRateData.ts`.
- **Employment Insurance (*雇用保険料率*)**: MHLW issues the formal ministerial notice (*告示*) in February–March for April–March FY applicability. Update `employmentInsurance.ts`.
- **Tax Reform Enactment**: The Diet typically enacts the Tax Reform Act in late March. Verify final statutory text (e-Gov / MOF / NTA) before finalizing any pending income-year rules.
- **NHI Reduction Thresholds & Statutory Caps**: Cabinet Order (*国民健康保険法施行令*) revisions setting CPI-adjusted 5割/2割 low-income reduction thresholds and `salaryEarnerGrossThreshold` are promulgated around late March (`nationalHealthInsurance/nhiPremiumReduction.ts`).
- **LTC Category 1 Pension Boundary**: Read the updated `年金収入等` boundary for tiers 1 and 4 from the promulgated text of 介護保険法施行令第38条 (`longTermCareCategory1Params.ts`).
- **Latter-Stage Elderly Annual Adjustments**: Check any annual Cabinet Order updates to the child-support portion cap or low-income reduction thresholds (`latterStageElderlyParams.ts`).

### April – June

- **Municipal NHI (*国民健康保険*) Rates**: Municipalities finalize and publish their FY medical, elderly support, LTC, and child-support rates, per-capita amounts, and local caps between March and June (many Tokyo wards and major cities publish in April–June). Update `nationalHealthInsurance/nhiParamsData.ts`.
- **Flip `DEFAULT_INCOME_YEAR`**: Once Kyokai Kenpo, Employment Insurance, NHI reduction thresholds, and major municipal NHI rates are updated for the current year, evaluate bumping `DEFAULT_INCOME_YEAR` in `src/types/tax.ts`.

### July

- **Furusato Nozei Survey Ratios**: The Ministry of Internal Affairs and Communications (MIC / 総務省) publishes its annual *ふるさと納税に関する現況調査結果* around late July. Update `FURUSATO_AVERAGE_GIFT_COST_RATE` and `FURUSATO_AVERAGE_SHIPPING_COST_RATE` in `furusatoNozei.ts` and the citation in `FurusatoTemporaryIncomeTooltip.tsx` (used for the estimated return-gift temporary income calculation).

---

## Multi-Year Cycles & Scheduled Statutory Milestones

### Recurring Multi-Year Cycles

| Cycle | Cadence | Typical Month | Scope & Target File |
|---|---|---|---|
| **Latter-Stage Elderly (*後期高齢者医療*)** | Every 2 years (even FYs: FY2026, FY2028, …) | April | 47-prefecture *広域連合* base medical rates and per-capita amounts (`latterStageElderlyParams.ts`). |
| **Basic & Employment Income Deduction CPI Review** | Every 2 years | December (Tax Reform) | Inflation-indexed adjustment mechanism for basic deduction and employment income deduction floor introduced by the FY2026 Tax Reform (`nationalBasicDeduction.ts`, `netEmploymentIncome.ts`). |
| **LTC Category 1 (*介護保険 第1号*) 計画期間** | Every 3 years (FY2024, FY2027, FY2030, …) | May | MHLW publishes weighted-average monthly `基準額` per prefecture and nationwide; check for standard tier/multiplier revisions (`longTermCareCategory1Params.ts`). **Next: 第10期 (FY2027–2029) in May 2027.** |

### Enacted Multi-Year Schedules (Already on Calendar)

- **Employees' Pension (*厚生年金*) SMR Cap Step-Ups** (2025 Pension Reform Act):
  - September 2027: ¥650,000 → **¥680,000**
  - September 2028: ¥680,000 → **¥710,000**
  - September 2029: ¥710,000 → **¥750,000**
- **Child & Childcare Support Contribution (*子ども・子育て支援金*) Ramp-Up**:
  - Scaling from ~¥600B (FY2026, 0.23% employee/employer combined) → ~¥800B (FY2027) → ~¥1T full scale (FY2028) across Employees' Health Insurance, NHI, and Latter-Stage Elderly.
- **Sunset of 2026–2027 Temporary Tax Measures (*令和8・9年分*):**
  - The temporary +¥420k/+¥50k basic deduction additions (`nationalBasicDeduction.ts`), +¥50k employment income deduction floor for ≤¥2.2M (`netEmploymentIncome.ts`), and ¥60k child-rearing life insurance expansion (`insuranceDeductions.ts`) cover 2026–2027 and require explicit extension or sunset handling for 2028+.
- **Home Loan Tax Credit (*住宅ローン控除*)**:
  - Extended through 2030 move-ins by the FY2026 Tax Reform; disaster red-zone new-build exclusions begin from 2028 move-ins (`homeLoanTaxCredit.ts`).

---

## Quick Reference by File

| File / Module | Cadence | Typical Release | Primary Official Source |
|---|---|---|---|
| `nationalPensionContribution.ts` | Annual (FY) | January | [Japan Pension Service — 国民年金保険料](https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html) |
| `employeesHealthInsurance/providerRateData.ts` | Annual (FY) | Feb–Mar | [Kyokai Kenpo — 都道府県別保険料額表](https://www.kyoukaikenpo.or.jp/g7/cat330/sb3150/) |
| `employmentInsurance.ts` | Annual (FY) | Feb–Mar | [MHLW — 雇用保険料率](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html) |
| `nationalHealthInsurance/nhiPremiumReduction.ts` | Annual (FY) | Late March | [e-Gov — 国民健康保険法施行令](https://laws.e-gov.go.jp/law/333CO0000000362) |
| `nationalHealthInsurance/nhiParamsData.ts` | Annual (FY) | Mar–Jun | Municipal NHI notices (47 prefectures / wards / cities) |
| `longTermCareCategory1Params.ts` | Annual (`年金収入等`) / 3-year (`基準額`) | Apr / May | [e-Gov — 介護保険法施行令第38条](https://laws.e-gov.go.jp/law/410CO0000000412#Mp-Ch_6-At_38) & MHLW |
| `latterStageElderlyParams.ts` | 2-year cycle (annual child-support/cap check) | April | MHLW — *後期高齢者医療制度の保険料率について* |
| `furusatoNozei.ts` | Annual (survey) + Tax Reform | July / Dec | [MIC — ふるさと納税に関する現況調査](https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/archive/) |
| Tax brackets, deductions, thresholds (`nationalBasicDeduction.ts`, `netEmploymentIncome.ts`, `dependentDeductionThresholds.ts`, `personalDeductions.ts`, `insuranceDeductions.ts`, `highIncomeMinimumTax.ts`, `homeLoanTaxCredit.ts`) | Annual Tax Reform (CY) | Dec (outline) / Mar (enacted) | [MOF — 税制改正の概要](https://www.mof.go.jp/tax_policy/tax_reform/outline/index.html) & [NTA](https://www.nta.go.jp/) |
