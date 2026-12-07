// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Types for dependent-related deductions in Japanese tax system
 */

import { NATIONAL_PENSION_AGE_BAND } from '../data/nationalPensionContribution';
import { PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND } from '../data/publicPensionDeduction';
import {
  assertAgeRangesDoNotCrossBands,
  ageRangeCoversBand,
  type AgeBand,
  type AgeRange,
} from './age';

/**
 * Income input for dependents
 * We ask for gross employment income and other net income separately to calculate
 * total net income (合計所得金額) accurately, rather than asking users to calculate it themselves
 */
export interface DependentIncome {
  /** Gross employment income (給与収入) - we'll calculate the net using employment income deduction */
  grossEmploymentIncome: number;

  /**
   * Gross public pension income (公的年金等の収入金額), as shown on the 公的年金等の源泉徴収票 -
   * we'll calculate the net using the public pension deduction (公的年金等控除), which depends on
   * whether the recipient is 65 or older. Survivor and disability pensions (遺族年金・障害年金) are
   * non-taxable and are not included.
   */
  grossPublicPensionIncome: number;

  /**
   * Other net income (その他の所得) - business income, capital gains, etc., excluding employment
   * and public pension income, which are entered gross in their own fields
   */
  otherNetIncome: number;
}

/**
 * Which 障害者控除 category applies, if any. These name the statutory brackets rather than
 * describing a person, and the labels in {@link DISABILITY_LEVELS} follow suit.
 * - none: the deduction does not apply
 * - regular: 一般の障害者
 * - special: 特別障害者
 *
 * Note: 同居特別障害者 is determined by combining disability='special' with isSameHousehold=true
 */
export type DisabilityLevel = 'none' | 'regular' | 'special';

/**
 * Relationship type for dependent
 */
export type DependentRelationship = 'spouse' | 'child' | 'parent' | 'other';

/**
 * Age range for spouse
 * - under20: Under 20 years old (not yet subject to compulsory National Pension)
 * - 20to39: Age 20-39 (subject to National Pension Category 1/3)
 * - 40to59: Age 40-59 (subject to National Pension Category 1/3 and 介護保険第2号)
 * - 60to64: Age 60-64 (National Pension ends at 60; still subject to 介護保険第2号)
 * - 65to69: Age 65-69 (higher public pension deduction minimum)
 * - 70to74: Age 70-74 (老人控除対象配偶者, higher spouse deduction)
 * - 75plus: 75 years or older (老人控除対象配偶者; moves to 後期高齢者医療制度)
 */
export type SpouseAgeRange =
  | 'under20'
  | '20to39'
  | '40to59'
  | '60to64'
  | '65to69'
  | '70to74'
  | '75plus';

/**
 * Age range for non-spouse dependents
 * - under6: Under 6 years old (未就学児, eligible for 50% NHI per-capita reduction)
 * - 6to15: Age 6-15 (minor, not eligible for income tax dependent deduction)
 * - 16to18: Age 16-18 (eligible for standard dependent deduction)
 * - 19: Age 19 (eligible for 特定扶養控除 / 特定親族特別控除; not yet subject to National Pension)
 * - 20to22: Age 20-22 (eligible for 特定扶養控除 / 特定親族特別控除; subject to National Pension Category 1)
 * - 23to39: Age 23-39 (eligible for standard dependent deduction; subject to National Pension Category 1)
 * - 40to59: Age 40-59 (eligible for standard dependent deduction; subject to National Pension Category 1 and 介護保険第2号)
 * - 60to64: Age 60-64 (eligible for standard dependent deduction; subject to 介護保険第2号)
 * - 65to69: Age 65-69 (eligible for standard dependent deduction; higher public pension deduction minimum)
 * - 70to74: Age 70-74 (eligible for elderly dependent deduction)
 * - 75plus: 75 years or older (eligible for elderly dependent deduction; moves to 後期高齢者医療制度)
 */
export type DependentAgeRange =
  | 'under6'
  | '6to15'
  | '16to18'
  | '19'
  | '20to22'
  | '23to39'
  | '40to59'
  | '60to64'
  | '65to69'
  | '70to74'
  | '75plus';

/** The ages each {@link SpouseAgeRange} and {@link DependentAgeRange} spans. */
const AGE_RANGE_BOUNDS = {
  under6: { minAgeInclusive: 0, maxAgeExclusive: 6 },
  '6to15': { minAgeInclusive: 6, maxAgeExclusive: 16 },
  '16to18': { minAgeInclusive: 16, maxAgeExclusive: 19 },
  '19': { minAgeInclusive: 19, maxAgeExclusive: 20 },
  '20to22': { minAgeInclusive: 20, maxAgeExclusive: 23 },
  '23to39': { minAgeInclusive: 23, maxAgeExclusive: 40 },
  under20: { minAgeInclusive: 0, maxAgeExclusive: 20 },
  '20to39': { minAgeInclusive: 20, maxAgeExclusive: 40 },
  '40to59': { minAgeInclusive: 40, maxAgeExclusive: 60 },
  '60to64': { minAgeInclusive: 60, maxAgeExclusive: 65 },
  '65to69': { minAgeInclusive: 65, maxAgeExclusive: 70 },
  '70to74': { minAgeInclusive: 70, maxAgeExclusive: 75 },
  '75plus': { minAgeInclusive: 75, maxAgeExclusive: Infinity },
} satisfies Record<SpouseAgeRange | DependentAgeRange, AgeRange>;

/**
 * The age bands a spouse's rules are written on. The DEV block at the end of this module rejects
 * any {@link SpouseAgeRange} that only partly falls inside one of these, since no single answer
 * would hold for everyone in such a range.
 *
 * @see https://laws.e-gov.go.jp/law/340AC0000000033#Mp-Pa_1-Ch_1-At_2 — 所得税法第2条第1項第33号の3
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_3-Se_1-Ss_2-At_314_2 — 地方税法第314条の2第1項第10号イ
 * @see https://laws.e-gov.go.jp/law/325AC0000000226#Mp-Ch_2-Se_1-Ss_2-Di_1-At_34 — 地方税法第34条第1項第10号イ
 */
export const SPOUSE_AGE_BANDS = {
  /** The higher 公的年金等控除 minimum, on the band exported by the module that owns the table. */
  publicPensionDeductionElderly: PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
  /**
   * 老人控除対象配偶者 for national tax: a 控除対象配偶者 aged 70 or older, who draws the higher
   * 配偶者控除 (所得税法第2条第1項第33号の3).
   */
  elderlySpouse: { minAgeInclusive: 70 },
  /**
   * 老人控除対象配偶者 for residence tax, which 地方税法 defines for itself rather than by
   * reference to 所得税法 (第314条の2第1項第10号イ, 道府県民税は第34条第1項第10号イ). It sets both
   * the 配偶者控除 amount and the 調整控除 statutory difference.
   */
  residenceTaxElderlySpouse: { minAgeInclusive: 70 },
  /** 介護保険第2号被保険者: ages 40 to 64 */
  longTermCareCategory2: { minAgeInclusive: 40, maxAgeExclusive: 65 },
  /** 国民健康保険被保険者適格: ages under 75 */
  nhiEligible: { maxAgeExclusive: 75 },
  /** 国民年金第1号被保険者適格: ages 20 to 59 (国民年金法第7条第1項第1号) */
  nationalPension: NATIONAL_PENSION_AGE_BAND,
} satisfies Record<string, AgeBand>;

/**
 * The age bands a non-spouse dependent's rules are written on, checked the same way as
 * {@link SPOUSE_AGE_BANDS}.
 *
 * Bands that coincide today stay separate when their definitions are separate, since one can be
 * amended without the other: 老人扶養親族 and the two 老人控除対象配偶者 bands in
 * {@link SPOUSE_AGE_BANDS} are all drawn at 70, and 特定扶養親族 and 特定親族 both at 19 and 23,
 * but each is defined in its own provision.
 *
 * @see https://laws.e-gov.go.jp/law/340AC0000000033#Mp-Pa_1-Ch_1-At_2 — 所得税法第2条第1項（各定義）
 * @see https://laws.e-gov.go.jp/law/340AC0000000033#Mp-Pa_2-Ch_2-Se_4-At_84_2 — 所得税法第84条の2第1項（特定親族）
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm — 扶養控除
 * @see https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm — 所得金額調整控除
 */
export const DEPENDENT_AGE_BANDS = {
  /** The higher 公的年金等控除 minimum, on the band exported by the module that owns the table. */
  publicPensionDeductionElderly: PUBLIC_PENSION_DEDUCTION_ELDERLY_AGE_BAND,
  /**
   * 控除対象扶養親族: a 扶養親族 aged 16 or older, the ages the 扶養控除 is available for
   * (所得税法第2条第1項第34号の2イ). The 非居住者 form of the definition (同号ロ) is bounded
   * differently and is not modeled.
   */
  dependentDeduction: { minAgeInclusive: 16 },
  /** 特定扶養親族: a 控除対象扶養親族 aged 19 or older and under 23 (所得税法第2条第1項第34号の3). */
  specialDependent: { minAgeInclusive: 19, maxAgeExclusive: 23 },
  /** 特定親族: a relative aged 19 or older and under 23, for the 特定親族特別控除 (所得税法第84条の2第1項). */
  specificRelative: { minAgeInclusive: 19, maxAgeExclusive: 23 },
  /** 老人扶養親族: a 控除対象扶養親族 aged 70 or older (所得税法第2条第1項第34号の4). */
  elderlyDependent: { minAgeInclusive: 70 },
  /** 年齢23歳未満の扶養親族, condition ロ of the 所得金額調整控除（子ども・特別障害者等）. */
  dependentUnder23: { maxAgeExclusive: 23 },
  /** 16歳未満の扶養親族 (住民税非課税限度額加算対象・未成年者判定) */
  dependentUnder16: { maxAgeExclusive: 16 },
  /** 未就学児 (国民健康保険均等割5割軽減対象) */
  nhiPreschool: { maxAgeExclusive: 6 },
  /** 子ども・子育て支援納付金分均等割10割軽減対象 (18歳年度末まで) */
  nhiChildSupportExempt: { maxAgeExclusive: 19 },
  /** 介護保険第2号被保険者: ages 40 to 64 */
  longTermCareCategory2: { minAgeInclusive: 40, maxAgeExclusive: 65 },
  /** 国民健康保険被保険者適格: ages under 75 */
  nhiEligible: { maxAgeExclusive: 75 },
  /** 国民年金第1号被保険者適格: ages 20 to 59 (国民年金法第7条第1項第1号) */
  nationalPension: NATIONAL_PENSION_AGE_BAND,
} satisfies Record<string, AgeBand>;

/**
 * The ages a spouse's or a dependent's chosen {@link ageRange} spans, for the rules that take an
 * {@link AgeRange} because they serve the taxpayer and the dependents alike.
 */
export function dependentAgeRangeBounds(ageRange: SpouseAgeRange | DependentAgeRange): AgeRange {
  return AGE_RANGE_BOUNDS[ageRange];
}

/**
 * Whether every age in {@link ageRange} falls inside {@link band}. Spouse and non-spouse
 * ranges are answered by the same predicate, so a rule shared by both reads one band.
 */
export function dependentAgeCoversBand(
  ageRange: SpouseAgeRange | DependentAgeRange,
  band: AgeBand,
): boolean {
  return ageRangeCoversBand(dependentAgeRangeBounds(ageRange), band);
}

/**
 * Whether a spouse or other dependent falls within the compulsory National Pension (国民年金)
 * enrollment age band (ages 20–59, 国民年金法第7条第1項第1号).
 */
export function isDependentSubjectToNationalPension(
  ageRange: SpouseAgeRange | DependentAgeRange,
): boolean {
  return dependentAgeCoversBand(ageRange, NATIONAL_PENSION_AGE_BAND);
}

/**
 * Deduction amount for national and residence tax
 */
export interface DeductionAmount {
  national: number;
  residence: number;
}

/**
 * Health insurance coverage status for a cohabiting household member:
 * - 'auto': Follows taxpayer's insurance (enrolled in NHI if taxpayer is on NHI, otherwise not)
 * - 'nhi': Explicitly enrolled in National Health Insurance in this household
 * - 'non_nhi': Covered under Employees' Health Insurance or other system (excluded from household NHI)
 */
export type HouseholdMemberHealthInsurance = 'auto' | 'nhi' | 'non_nhi';

/**
 * Represents a spouse for tax deduction purposes and household social insurance modeling
 */
export interface Spouse {
  /** Unique identifier */
  id: string;

  /** Relationship - always 'spouse' */
  relationship: 'spouse';

  /** Age range of the spouse */
  ageRange: SpouseAgeRange;

  /** Income details for calculating total net income */
  income: DependentIncome;

  /** Disability status and level */
  disability: DisabilityLevel;

  /** Whether the spouse is in the same municipal household as the taxpayer */
  isSameHousehold: boolean;

  /**
   * Whether to claim this spouse for tax deductions (配偶者控除 / 配偶者特別控除 / 障害者控除),
   * residence-tax non-taxable limits, and National Pension exemption headcounts.
   * When false, tax-dependent rules exclude this spouse, while same-household municipal rules
   * (household NHI and age 65+ LTC Category 1 household taxability) still include them when
   * `isSameHousehold` is true.
   */
  isClaimedAsDependent: boolean;

  /**
   * Health insurance enrollment for this same-household member.
   * Ignored when not in the same household or aged 75+.
   */
  healthInsurance: HouseholdMemberHealthInsurance;

  /**
   * Whether this same-household member is registered as the household head (世帯主)
   * on the municipal resident record (住民票).
   *
   * By default, the taxpayer is assumed to be the household head. If this member is designated
   * as head, they are the head for municipal NHI purposes. A non-enrolled head acts as a
   * deemed head (擬制世帯主, 国民健康保険法第9条). In either case, the head's income is included
   * in the low-income reduction test (国民健康保険法施行令第29条の7第5項第1号). At most one
   * same-household member can be head.
   */
  isHouseholdHead: boolean;

  /**
   * Whether the taxpayer pays this family member's National Pension (国民年金) contributions,
   * deductible under 所得税法第74条第1項・第2項第1号 and 地方税法第34条第1項第3号・第314条の2第1項第3号.
   * Requires neither cohabitation (isSameHousehold) nor claiming a dependent deduction
   * (isClaimedAsDependent) — only 生計を一にする. Ignored outside ages 20–59.
   */
  taxpayerPaysNationalPension: boolean;

  /**
   * Optional custom annual yen amount paid for this family member's National Pension
   * (e.g. partial year turning 20, 前納 / 2年前納 advance payment, 付加保険料, or 追納 back-payment).
   * When undefined, defaults to {@link getNationalPensionAnnualTotal} for the income year.
   */
  nationalPensionCustomAmount?: number | undefined;
}

/**
 * Represents a non-spouse dependent for tax deduction purposes and household social insurance modeling
 */
export interface OtherDependent {
  /** Unique identifier */
  id: string;

  /** Relationship to the taxpayer (not spouse) */
  relationship: Exclude<DependentRelationship, 'spouse'>;

  /** Age range of the dependent */
  ageRange: DependentAgeRange;

  /** Income details for calculating total net income */
  income: DependentIncome;

  /** Disability status and level */
  disability: DisabilityLevel;

  /** Whether the dependent is in the same municipal household as the taxpayer */
  isSameHousehold: boolean;

  /**
   * Whether to claim this dependent for tax deductions (扶養控除 / 特定親族特別控除 / 障害者控除 /
   * 所得金額調整控除), residence-tax non-taxable limits, and National Pension exemption headcounts.
   * When false, tax-dependent rules exclude this person (e.g. child claimed by the other parent
   * under 所得税法第85条第5項, or independent same-household relative), while same-household
   * municipal rules (household NHI and age 65+ LTC Category 1 household taxability) still include
   * them when `isSameHousehold` is true.
   */
  isClaimedAsDependent: boolean;

  /**
   * Health insurance enrollment for this same-household member.
   * Ignored when not in the same household or aged 75+.
   */
  healthInsurance: HouseholdMemberHealthInsurance;

  /**
   * Whether this same-household member is registered as the household head (世帯主)
   * on the municipal resident record (住民票).
   *
   * By default, the taxpayer is assumed to be the household head. If this member is designated
   * as head, they are the head for municipal NHI purposes. A non-enrolled head acts as a
   * deemed head (擬制世帯主, 国民健康保険法第9条). In either case, the head's income is included
   * in the low-income reduction test (国民健康保険法施行令第29条の7第5項第1号). At most one
   * same-household member can be head.
   */
  isHouseholdHead: boolean;

  /**
   * Whether the taxpayer pays this family member's National Pension (国民年金) contributions,
   * deductible under 所得税法第74条第1項・第2項第1号 and 地方税法第34条第1項第3号・第314条の2第1項第3号.
   * Requires neither cohabitation (isSameHousehold) nor claiming a dependent deduction
   * (isClaimedAsDependent) — only 生計を一にする. Ignored outside ages 20–59.
   */
  taxpayerPaysNationalPension: boolean;

  /**
   * Optional custom annual yen amount paid for this family member's National Pension
   * (e.g. partial year turning 20, 前納 / 2年前納 advance payment, 付加保険料, or 追納 back-payment).
   * When undefined, defaults to {@link getNationalPensionAnnualTotal} for the income year.
   */
  nationalPensionCustomAmount?: number | undefined;
}

/**
 * Union type for any dependent
 */
export type Dependent = Spouse | OtherDependent;

/**
 * Disability level display information
 */
export interface DisabilityLevelInfo {
  value: DisabilityLevel;
  label: string;
}

/**
 * Dropdown labels for the 障害者控除 categories. Each names the statutory bracket the deduction
 * is claimed under, so that neither the wording nor the default asserts anything about the person
 * — "Not applicable" rather than a "not disabled" label, and no adjective attached to someone.
 */
export const DISABILITY_LEVELS: DisabilityLevelInfo[] = [
  {
    value: 'none',
    label: 'Not applicable',
  },
  {
    value: 'regular',
    label: 'General disability (一般の障害者)',
  },
  {
    value: 'special',
    label: 'Special disability (特別障害者)',
  },
];

/**
 * Relationship display information
 */
export interface RelationshipInfo {
  value: DependentRelationship;
  label: string;
}

/**
 * Relationship definitions
 */
export const RELATIONSHIPS: RelationshipInfo[] = [
  { value: 'spouse', label: 'Spouse' },
  { value: 'child', label: 'Child' },
  { value: 'parent', label: 'Parent or Grandparent' },
  { value: 'other', label: 'Other Relative' },
];

/**
 * Spouse age range display information
 */
export interface SpouseAgeRangeInfo {
  value: SpouseAgeRange;
  label: string;
}

/**
 * Spouse age range definitions
 */
export const SPOUSE_AGE_RANGES: SpouseAgeRangeInfo[] = [
  {
    value: 'under20',
    label: 'Under 20',
  },
  {
    value: '20to39',
    label: '20 - 39',
  },
  {
    value: '40to59',
    label: '40 - 59',
  },
  {
    value: '60to64',
    label: '60 - 64',
  },
  {
    value: '65to69',
    label: '65 - 69',
  },
  {
    value: '70to74',
    label: '70 - 74',
  },
  {
    value: '75plus',
    label: '75 or Older',
  },
];

/**
 * Dependent age range display information
 */
export interface DependentAgeRangeInfo {
  value: DependentAgeRange;
  label: string;
}

/**
 * Dependent age range definitions
 */
export const DEPENDENT_AGE_RANGES: DependentAgeRangeInfo[] = [
  {
    value: 'under6',
    label: 'Under 6',
  },
  {
    value: '6to15',
    label: '6 - 15',
  },
  {
    value: '16to18',
    label: '16 - 18',
  },
  {
    value: '19',
    label: '19',
  },
  {
    value: '20to22',
    label: '20 - 22',
  },
  {
    value: '23to39',
    label: '23 - 39',
  },
  {
    value: '40to59',
    label: '40 - 59',
  },
  {
    value: '60to64',
    label: '60 - 64',
  },
  {
    value: '65to69',
    label: '65 - 69',
  },
  {
    value: '70to74',
    label: '70 - 74',
  },
  {
    value: '75plus',
    label: '75 or Older',
  },
];

/**
 * Deduction type constants to ensure consistency across the codebase
 */
export const DEDUCTION_TYPES = {
  /** 配偶者控除 */
  SPOUSE: 'Spouse',
  /** 配偶者特別控除 */
  SPOUSE_SPECIAL: 'Spouse Special',
  /** 一般の控除対象扶養親族 (16-18歳, 23-69歳) */
  GENERAL_DEPENDENT: 'General Dependent',
  /** 特定扶養親族 (19-22歳) - Standard deduction for eligible dependents */
  SPECIAL_DEPENDENT: 'Special Dependent',
  /** 老人扶養控除 (70+) that is not 同居老親等 */
  ELDERLY_DEPENDENT: 'Elderly Dependent',
  /** 同居老親等 - cohabiting elderly (70+) 直系尊属 (parent/grandparent), the higher elderly deduction */
  ELDERLY_COHABITING_DEPENDENT: 'Elderly Dependent (Cohabiting)',
  /** 特定親族特別控除 - Phased deduction for 19-22 year olds with income above general dependent threshold */
  SPECIFIC_RELATIVE_SPECIAL: 'Specific Relative Special',
  /** 障害者控除（一般の障害者） */
  DISABILITY: 'Disability',
  /** 障害者控除（特別障害者） */
  SPECIAL_DISABILITY: 'Special Disability',
  /** 障害者控除（同居特別障害者） */
  SPECIAL_DISABILITY_COHABITING: 'Special Disability (Cohabiting)',
  NOT_ELIGIBLE: 'Not Eligible',
} as const;

export type DeductionType = (typeof DEDUCTION_TYPES)[keyof typeof DEDUCTION_TYPES];

/**
 * Represents the breakdown of deductions for a single dependent
 */
export interface DependentDeductionBreakdown {
  dependent: Dependent;
  nationalTaxAmount: number;
  residenceTaxAmount: number;
  deductionType: DeductionType;
}

/**
 * Results of dependent deduction calculations
 */
export interface DependentDeductionResults {
  // National income tax deductions
  nationalTax: {
    dependentDeduction: number; // 扶養控除
    spouseDeduction: number; // 配偶者控除
    spouseSpecialDeduction: number; // 配偶者特別控除
    specificRelativeDeduction: number; // 特定親族特別控除
    disabilityDeduction: number; // 障害者控除
    total: number;
  };

  // Residence tax deductions
  residenceTax: {
    dependentDeduction: number;
    spouseDeduction: number;
    spouseSpecialDeduction: number;
    specificRelativeDeduction: number;
    disabilityDeduction: number;
    total: number;
  };

  /**
   * Number of claimed dependents (spouse included, under-16 included) whose 合計所得金額 is
   * within the year's eligibility threshold (扶養親族等の数, 国民年金法施行令第6条の7 /
   * 地方税法施行令第47条の3第1号).
   */
  qualifiedDependentsCount: number;

  /**
   * Sum of statutory personal deduction differences (人的控除額の差, 地方税法第314条の6)
   * contributed by all claimed dependent deductions (excluding the taxpayer's own basic and
   * personal deductions).
   */
  statutoryDifference: number;

  // Breakdown by dependent
  breakdown: DependentDeductionBreakdown[];
}

if (import.meta.env.DEV) {
  const boundsOf = <Choice extends SpouseAgeRange | DependentAgeRange>(
    choices: ReadonlyArray<{ value: Choice }>,
  ): Record<Choice, AgeRange> =>
    Object.fromEntries(choices.map(({ value }) => [value, AGE_RANGE_BOUNDS[value]])) as Record<
      Choice,
      AgeRange
    >;

  assertAgeRangesDoNotCrossBands('Spouse age range', boundsOf(SPOUSE_AGE_RANGES), SPOUSE_AGE_BANDS);
  assertAgeRangesDoNotCrossBands(
    'Dependent age range',
    boundsOf(DEPENDENT_AGE_RANGES),
    DEPENDENT_AGE_BANDS,
  );
}
