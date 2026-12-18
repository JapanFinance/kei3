// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from 'vitest';

import {
  getBlueFilerDeductionTiers,
  normalizeBlueFilerDeduction,
} from '../data/blueFilerDeduction';

describe('blueFilerDeduction', () => {
  it('returns pre-2027 tiers for 2026 and earlier', () => {
    expect(getBlueFilerDeductionTiers(2026)).toEqual([0, 100_000, 550_000, 650_000]);
  });

  it('returns 2027+ tiers with ¥550k/¥650k revised to ¥650k/¥750k', () => {
    expect(getBlueFilerDeductionTiers(2027)).toEqual([0, 100_000, 650_000, 750_000]);
  });

  it('normalizes 550k to 650k when moving to 2027 and 750k to 650k when moving to 2026', () => {
    expect(normalizeBlueFilerDeduction(550_000, 2027)).toBe(650_000);
    expect(normalizeBlueFilerDeduction(650_000, 2027)).toBe(650_000);
    expect(normalizeBlueFilerDeduction(750_000, 2027)).toBe(750_000);

    expect(normalizeBlueFilerDeduction(750_000, 2026)).toBe(650_000);
    expect(normalizeBlueFilerDeduction(550_000, 2026)).toBe(550_000);
    expect(normalizeBlueFilerDeduction(999_999, 2027)).toBe(0);
  });
});
