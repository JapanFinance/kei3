# Changelog

All notable changes to the Japan Take-Home Pay Calculator will be documented in this file.

## 2026-12-06: Support Temporary Income (一時所得)

### New

- **Temporary Income (一時所得)** can now be entered in Advanced income mode under **Miscellaneous & Temporary Income (雑所得・一時所得)** with separate **Gross Receipts (総収入金額)** and **Direct Expenses (収入を得るために支出した金額)** fields (for lump-sum life insurance maturity or cancellation payouts, prizes, sweepstakes, etc.).
- Multiple entries in the same year are pooled for internal offsetting ([内部通算](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1490.htm)) and share the single ¥500,000 annual special deduction with any Furusato Nozei return gifts, with half (½) of any remaining positive net balance included in aggregate taxable income. Under loss-netting rules ([損益通算](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2250.htm)), an overall temporary income loss cannot offset other income categories, whereas operating losses from business or real estate income offset net temporary income before the ½ reduction is applied.
- Added a **Taxable Temporary Income** breakdown row and tooltip on the Taxes and Social Insurance tabs, updated Furusato Nozei shared-deduction and One-Stop checks, and held temporary income constant across the Take-Home Pay Chart sweep.

## 2026-12-02: Changelog Atom feed

### New

- Added an [Atom feed](/take-home/changelog.atom) for calculator updates. Feed readers can subscribe directly to `/take-home/changelog.atom` or auto-discover it from the `/take-home/` page, and an **Atom feed** link is available in the "What's New" dialog.

## 2026-12-01: Custom Furusato Nozei donation amounts and return-gift benefit override

### New

- Added an **Annual Donation Total** input on the Furusato Nozei tab (defaulting to the calculated limit) to evaluate donations below or above the limit—showing exact income tax deductions, municipal and prefectural residence tax credits, and One-Stop vs. Tax Return out-of-pocket cost comparisons without altering the pre-donation Summary, Taxes, or Chart views.
- Added an optional **Return gifts** economic benefit override (`返礼品の経済的利益`) on the Furusato Nozei tab so taxpayers can replace the 32.2% national average with the actual value of gifts delivered during the calendar year.

## 2026-11-28: Furusato Nozei One-Stop comparison, temporary income estimate, and tab redesign

### New

- Added comparison of the **One-Stop Exception** ([ワンストップ特例制度](https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/procedure.html)) and **Tax Return** filing methods on the Furusato Nozei tab. The One-Stop option is disabled when the entered tax profile requires filing a return. See details in the tooltips.
- Added Gift Temporary Income Effect ([一時所得](https://www.nta.go.jp/law/shitsugi/shotoku/02/37.htm)) breakdown in the Furusato Nozei tab for return gifts. When the estimated economic benefit of gifts exceeds the ¥500,000 special deduction for temporary income, the resulting incremental tax effect is shown in the Cost Breakdown.

## 2026-11-27: Fix Furusato Nozei limit for 2026 basic deduction increase

### Fixed

Fixed the Furusato Nozei special deduction rate ([特例控除割合](https://www.city.chiyoda.lg.jp/koho/kurashi/zekin/juminze/furusatonozei-seido-shinkoku.html)) calculation to also subtract the national basic deduction increase above ¥480,000 (`max(0, national basic deduction − ¥480,000)`) alongside the personal deduction difference when determining the applicable tax bracket. Previously, 2026 taxpayers whose taxable income sat just below a national income tax bracket boundary (¥1,950,000, ¥3,300,000, ¥6,950,000, ¥9,000,000, or ¥18,000,000) were evaluated in the next higher bracket with too low a special deduction rate, overstating their Furusato Nozei limit.

Impact on the Furusato Nozei limit for a single Tokyo salaried earner (age 20–39) in 2026:

| Salary range | Overstatement | Example |
| --- | ---: | --- |
| ¥4.4M–¥5.25M | ¥3,000–¥4,000 | ¥61,000 → ¥58,000 at ¥5M |
| ¥6.45M–¥6.7M | ¥12,000–¥13,000 | ¥98,000 → ¥86,000 at ¥6.5M |
| ¥10.7M–¥10.8M | ¥9,000–¥10,000 | ¥215,000 → ¥205,000 at ¥10.8M |
| ¥12.9M–¥13M | ¥49,000–¥50,000 | ¥327,000 → ¥277,000 at ¥13M |
| ¥22.1M–¥22.2M | ¥93,000–¥94,000 | ¥739,000 → ¥645,000 at ¥22.2M |

Anyone who calculated their Furusato Nozei limit using this calculator for 2026 before this fix should check again to see if they were affected.

## 2026-11-24: Re-design "What's New" dialog

### Updated

- Re-designed the "What's New" dialog with better usability, including search, filtering, and deep-linking.

## 2026-11-23: Furusato Nozei return ratio and chart household income comparison

### Updated

- Updated the Furusato Nozei estimated value of goods received from 25.2% to 26.5% of the donation amount based on the [FY2025 Furusato Nozei status survey (PDF)](https://www.soumu.go.jp/main_content/001085011.pdf) published by the Ministry of Internal Affairs and Communications (MIC).
- The Take-Home Pay Chart's income marker and percentile comparison can now be switched between individual income and combined household income (including same-address household members configured in the Household modal).

## 2026-11-22: Family National Pension contributions in Household modal

### Updated

- Family members' National Pension ([国民年金](https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html)) contributions paid by the taxpayer can now be configured in the Household modal for spouses and relatives aged 20–59. Paid amounts are deducted in full under the social insurance deduction ([社会保険料控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1130.htm)), using either the statutory full-year total or a custom yen amount for partial-year enrollment, advance payments (前納), additional pension (付加保険料), or back-payments (追納).

## 2026-11-05: Household modal and municipal NHI calculations

### Updated

- The Dependents modal has been renamed the Household modal and can now be used for calculating household National Health Insurance ([国民健康保険](https://www.hokeniryo.metro.tokyo.lg.jp/kenkou/kokuho/aramashi/index.html)) bills. National Health Insurance is assessed at the municipal household (世帯) level. Household members can now be entered with their own income, age, and insurance coverage. The calculator computes household premiums, evaluates low-income reduction thresholds, applies statutory 50% preschool discounts, and FY2026 child support exemptions through age 18.

## 2026-10-25: Real estate income in Advanced mode

### New

- Real estate income ([不動産所得](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1370.htm)) can now be entered in Advanced mode. The blue-filer special deduction ([青色申告特別控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2072.htm)) is shared across business and real estate income: applied first to real estate income, and any remainder to business income. Foreign income tax paid on foreign real estate income is creditable against income tax and residence tax via the [foreign tax credit](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1240.htm). When a real estate business operates at a loss, it reduces other aggregate income under loss netting ([損益通算](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1391.htm)), with adjustments for statutory disallowances: interest on debt to acquire land and certain depreciation on foreign used buildings.

## 2026-10-24: National Pension full exemption and NHI low-income reductions

### New

- Added an opt-in toggle for the National Pension contribution full exemption ([国民年金保険料の全額免除](https://www.nenkin.go.jp/service/kokunen/menjo/20150428.html)). The toggle appears under the social insurance input when National Health Insurance is selected and income is at or below the statutory threshold ((number of dependents + 1) × ¥350,000 + ¥320,000; ¥670,000 for a person with no dependents). When enabled, the pension contribution drops to ¥0 and the take-home chart shows the eligibility step across incomes. The exemption requires an application in reality and reduces future basic-pension accrual to one half for exempted periods, so it is never applied automatically. See the pension tooltip for details.

### Fixed

- National Health Insurance premiums now apply the statutory low-income reduction ([均等割額・平等割額の軽減](https://www.city.setagaya.lg.jp/02060/300.html)). Households with income at or below nationally set thresholds have the per capita (均等割) and household flat rate (平等割) amounts reduced by 70%, 50%, or 20%. Municipalities apply this reduction based on household income (determined through tax returns, employer wage reports, or pension statements). Premiums on low incomes were previously overstated. For example, at zero income in Osaka the 2026 premium is ¥27,563, not ¥91,881. The National Health Insurance portion tooltips show the applied reduction on the per capita and flat-rate amounts with thresholds and official municipal guidance.

## 2026-10-21: Investment income, withholding accounts, and reporting planner

### New

- Investment income can now be entered in Advanced mode: [capital gains on shares](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1463.htm), [dividends](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1330.htm) and [interest](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1310.htm), including a withholding designated account ([特定口座（源泉徴収あり）](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1476.htm)) entered as one entry from its annual transaction report. Each amount can be left to the tax withheld at source (if applicable) or reported on the tax return, under separate taxation (申告分離課税) or, for dividends, aggregate taxation (総合課税). Tax withheld abroad can be entered with the corresponding income (including eligible foreign pensions), and tax paid with a foreign tax return in the Additional Deductions & Credits dialog. Foreign tax paid on reported income is credited against income tax and residence tax up to the legal limits (see the [foreign tax credit](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1240.htm)). When investment income is entered, a reporting planner in the advanced income details dialog finds the choices that maximize take-home. The [Minimum Tax on Ultra-High Income](https://www.nta.go.jp/taxes/shiraberu/shinkoku/kiwataka/index.htm) is applied when applicable. The dividend tax credit (配当控除), the credit for foreign tax paid inside Japanese funds, and losses or foreign tax carried forward from earlier years are not supported yet.

## 2026-09-21: Employee health insurance rounding and SMR tooltip fixes

### Fixed

- Fixed employee health insurance premiums that were ¥1 too high for some rates. A premium that ends in exactly 0.50 yen is rounded down (50銭以下切り捨て), but in rare cases it was incorrectly being rounded up. Premiums on bonuses were affected in the same way. Amounts are now entered in whole yen, and custom provider rates accept up to four decimal places (for example, 3.9947%). A custom rate entered with more than four decimal places is rounded to four.
- Fixed the Social Insurance tab showing the wrong standard monthly remuneration (標準報酬月額) grade when three or more income streams were entered and their total landed exactly on a grade boundary. This was a display bug in the tooltip and did not affect the calculated premiums.

## 2026-09-10: Simplified income modes: Salary only and Advanced

### Updated

- The income mode selection is now a choice between "Salary only" and "Advanced". The separate Miscellaneous mode has been removed. Instead, enter miscellaneous income (雑所得) in the Advanced mode, where it can also be combined with other income types.

## 2026-09-06: Categorized Advanced income list and commuting allowance chart fix

### Updated

- The Advanced income mode's income list now shows every income type as its own section, each with an add button: sections with one income type open its form directly, and the employment section offers a menu of its types (salary, bonus, commuting allowance, stock-based compensation). This replaces the single Add Income/Benefit button and the type dropdown at the top of the form. An existing entry's type is fixed while editing; to change it, delete the entry and add a new one.

### Fixed

- Fixed a crash in the Advanced income mode when a commuting allowance (通勤手当) was entered alongside a salary. The take-home chart scales the entered income streams across its whole income range, and it was scaling the commuting allowance along with them, pushing it above the non-taxable limit (¥150,000 per month) at the upper end of the range. The commuting allowance is a fixed non-taxable benefit, so it is now held at the entered amount across the chart, as it already was in the income total.

## 2026-08-30: Automatic 65+ long-term care premium estimation

### Updated

- The 65+ long-term care premium (介護保険料, 第1号被保険者) is now estimated by default. The estimate multiplies the average base amount (基準額) for the selected prefecture (or the national average) from the [MHLW FY2024-2026 publication](https://www.mhlw.go.jp/stf/newpage_40211.html) by the standard 13-tier income multiplier ([介護保険料等における基準額の調整について, PDF](https://www.mhlw.go.jp/content/12300000/001576452.pdf)), based on the entered income and household. Actual premiums and tiers are set per municipality and can differ substantially; the estimate can be switched off to enter the billed amount from the notice (介護保険料決定通知書) as before.

## 2026-08-28: Personal Circumstances deductions and residence tax exemptions

### New

- A new "Personal Circumstances" card in "Additional Deductions & Credits" covers the taxpayer's own personal deductions (人的控除): disability ([障害者控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1160.htm)), widow ([寡婦控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1170.htm)), and single parent ([ひとり親控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1171.htm)). Deduction amounts are included in the Taxes tab's "Other Deductions" line, with a per-item breakdown in its tooltip. These deductions also affect the personal deduction difference used in the residence tax adjustment credit (調整控除).
- Two consequences of the taxpayer's status are now modelled: someone qualifying for special disability (特別障害者) with employment income over ¥8,500,000 gets the [所得金額調整控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm) (up to ¥150,000 off employment income) without needing a qualifying dependent, and anyone who qualifies for any of the added deductions whose total net income is ¥1,350,000 or less is [exempt from residence tax](https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju#gaiyo_06). Residence tax exemption previously applied only to minors (未成年者).

## 2026-08-23: Public pension income support

### New

- Public pension income ([公的年金等](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1600.htm)) is now available as an income type in the Advanced income mode and the Dependents modal. This covers annuities received from National Pension, Employees' Pension (厚生年金保険), foreign public pension, mutual-aid pensions, and pensions from past employment such as DB and DC plans (including iDeCo).

## 2026-08-22: Full age range, 65+ long-term care, and 75+ elderly medical system

### New

- The age input now covers every age. Age now determines National Pension (20-59) and Employees' Pension (under 70) contributions, the residence-tax exemption for minors, and the dependent-coverage income threshold. Details are in the Age tooltip.
- From age 65, long-term care premiums are billed directly by the municipality. For ages 65 and over, enter the billed annual amount from the notice (介護保険料決定通知書) received around June-July.
- From age 75, health insurance coverage moves to the Medical System for the Elderly ([後期高齢者医療制度](https://www.gov-online.go.jp/article/202209/entry-10482.html)). The calculator computes its premium based on the selected prefecture.

## 2026-07-18: 2025 income distribution survey and household type selector

### New

- Added a household type selector to the income distribution chart. The percentile estimates can now be compared against any of the household types the survey publishes instead of only the "all households" population.

### Updated

- Updated the income distribution to the Ministry of Health, Labour, and Welfare's [2025（令和７）年 国民生活基礎調査](https://www.mhlw.go.jp/toukei/saikin/hw/k-tyosa/k-tyosa25/index.html), which reports income earned during the 2024 calendar year.
- The percentile estimate is more precise below ¥10,000,000, where the survey's income brackets now resolve in ¥500,000 steps instead of ¥1,000,000.

## 2026-06-29: Life insurance, earthquake insurance, and medical expense deductions

### New

- Added support for more income deductions in the "Additional Deductions & Credits" section: life insurance ([生命保険料控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1140.htm)), earthquake insurance ([地震保険料控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1145.htm)), and medical expenses ([医療費控除](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1120.htm)). Enter the premiums or medical expenses and the deduction amount is calculated and applied to income tax, residence tax, and furusato nozei limit. The Taxes tab shows the combined total with a per-item breakdown in the "Other Deductions" tooltip. For 2026–2027, households with a dependent under 23 get the general life-insurance (new contract) income tax deduction cap raised from ¥40,000 to ¥60,000.

## 2026-06-21: Income amount adjustment deduction for dependents

### Fixed

- Added support for the income amount adjustment deduction ([所得金額調整控除（子ども・特別障害者等を有する者等）](https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm)) for taxpayers with employment income exceeding ¥8,500,000 and who have a qualifying dependent (a dependent relative under 23, or a spouse/dependent with special disability status). Up to ¥150,000 is deducted from employment income, which lowers total net income (合計所得金額). Because total net income is the basis for several eligibility limits, this also corrects cases where, for example, the home loan tax credit was wrongly denied near the ¥20,000,000 income limit. Details are in the Net Employment Income tooltip when eligible.

## 2026-06-18: Home loan tax credit, Additional Deductions section, and adjustment credit fix

### New

- Added support for the home loan tax credit (住宅ローン控除). Entering the calculated annual credit amount (控除可能額) and move-in year applies the credit to tax owed, up to the applicable cap. Found in the new "Additional Deductions & Credits" section.

### Updated

- The iDeCo / Corporate DC (defined contribution) input has moved into the new "Additional Deductions & Credits" section.

### Fixed

- Corrected the residence-tax adjustment credit (調整控除) for taxpayers whose taxable income is above ¥2,000,000 and claim a deduction for a spouse or dependents. Residence tax was being slightly under-stated for these households. Taxpayers not claiming a spouse or dependent deduction, anyone with taxable income at or below ¥2,000,000, and anyone with net income exceeding ¥25,000,000, were unaffected.

## 2026-04-05: FY2026 National Health Insurance rates and Childcare Support Contribution

### Updated

- Added FY2026 National Health Insurance rates for supported providers (except Tokyo's Chuo Ward and Nara prefecture), including the new Childcare Support Contribution (子ども・子育て支援納付金分). NHI rates are now applied considering that rates change mid calendar year. See the tooltips for details.

## 2026-04-02: 2026 tax deduction thresholds and FY2026 National Pension rate

### Updated

- Support 2026 tax deduction changes to income tax basic deduction, employment income, and spouse/dependent deduction income threshold.

- Updated National Pension contribution amount for FY2026.

## 2026-03-30: FY2026 employee health insurance rates with monthly mid-year calculation

### Updated

- Updated Employee Health Insurance rates for FY2026 for all supported providers, including the new Childcare Support Contribution (子ども・子育て支援金). Rates are now applied per-month, so premiums are calculated accurately when rates change mid-year.

## 2026-03-29: April 2026 Employment Insurance rate (0.5%)

### Updated

- Updated Employment Insurance calculation to use the new rate from April 2026 (0.55% to 0.5%)

## 2026-02-22: Foreign stock-based compensation (RSUs) in Advanced mode

### Updated

- Foreign stock-based compensation is supported in the "Advanced" income input mode. Taxpayers who receive compensation such as RSUs from a foreign parent company should enter such income using this.

## 2026-02-15: Commuting allowance support and capped-indicator fix

### Updated

- Commuting allowance can now be entered in the "Advanced" income input mode. While commuting allowance is generally non-taxable, it affects the calculation of social insurance premiums.

### Fixed

- The "capped" indicators for health insurance and pension premiums were being incorrectly shown in some mixed income scenarios (e.g. salary + bonus, salary + business income) even when the relevant income was not high enough to be capped. This has been fixed and the indicators will now only show on the specific premium component in the Social Insurance tab.

## 2026-02-10: Advanced multi-stream income mode and blue-filer deduction

### New

- Added an "Advanced" income input mode for multiple incomes (e.g. Salary, Bonus, Business). This mode also supports the Blue-Filer special deduction for sole proprietors.

## 2025-12-08: Manual Social Insurance entry

### New

- Added a "Manual Social Insurance Entry" option. This allows manually inputting the total social insurance amount when the exact deduction amount is already known, overriding the automatic calculation. Useful for situations not covered by the available options, such as employees without a fixed annual salary and residents enrolled in NHI in a municipality not listed in the dropdown options.

## 2025-12-07: Dependent deductions and custom health insurance providers

### New

- Added support for dependent-related deductions. Information about a spouse and other dependents can now be added, adjusting income tax and residence tax calculations based on applicable deductions.
- Added a "Custom Employee Health Insurance Provider" option to the Health Insurance Provider input. This allows manually inputting specific health insurance and long-term care insurance rates when a provider is not listed.

## 2025-11-07: Dependent health insurance coverage option

### New

- Added a new Health Insurance Provider option for individuals covered as a dependent under the employees' health insurance of someone in the same household (e.g. a spouse). When income is below the ¥1,300,000 threshold, "None (dependent of insured employee)" can be selected in the Health Insurance Provider dropdown.

## 2025-08-23: "What's New" changelog dialog

### New

- This "What's New" dialog to share new features and improvements

## 2025-08-17: NHI for Nara, Osaka, and Tokyo 23 wards; more employee providers

### New

- Support for National Health Insurance in Nara prefecture, Osaka prefecture, and Tokyo's special 23 wards
- Added more employee health insurance providers: Tokyo Securities, Rakuten, and Recruit

### Updated

- Employee health insurance providers are now sorted alphabetically for easier selecting
- Adds source links for health insurance premium information to the corresponding tooltip

## 2025-08-11: Complete Kyokai Kenpo regional rates and searchable region selector

### New

- Complete health insurance rate data for all Kyokai Kenpo regions across Japan

### Updated

- Updated region selection to use searchable dropdown for easier navigation
- Updated Furusato Nozei estimated gift values based on [latest 2024 statistics (PDF)](https://www.soumu.go.jp/main_content/001022815.crdownload)

## 2025-08-05: Capped and fixed indicators for health insurance and pension

### New

- Indicators showing when health insurance premiums or pension contributions are capped or fixed

## 2025-07-23: National Health Insurance with employment income

### Updated

- Allow selecting National Health Insurance with employment income

## 2025-07-21: Japan Take-Home Pay Calculator launch

### New

- Take-Home Pay Calculator [announced on r/JapanFinance](https://www.reddit.com/r/JapanFinance/comments/1m5jqjn/new_wiki_domain_and_takehome_pay_calculator/)
