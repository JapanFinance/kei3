// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import {
  formatChangelogDate,
  formatChangelogDateShort,
  getChangelogEntryCategories,
  getChangelogEntryTitle,
  matchesChangelogFilter,
  parseChangelog,
  parseInlineMarkdown,
  splitChangelogEntries,
  stripInlineMarkdown,
  type ChangelogEntry,
} from '../utils/changelogUtils';

describe('parseChangelog', () => {
  it('parses optional colon-separated release titles and plain date headers', () => {
    const md = `
## 2026-11-23: Furusato Nozei return ratio updated to 26.5%

### Updated

- Updated ratio.

## 2026-11-22: Family National Pension contributions

### New

- Added family contributions.

## 2026-10-25

### New

- Added real estate income.
`;

    const parsed = parseChangelog(md);

    expect(parsed.latestDate).toBe('2026-11-23');
    expect(parsed.entries).toHaveLength(3);
    expect(parsed.entries[0]?.title).toBe('Furusato Nozei return ratio updated to 26.5%');
    expect(parsed.entries[1]?.title).toBe('Family National Pension contributions');
    expect(parsed.entries[2]?.title).toBeUndefined();
    expect('title' in (parsed.entries[2] ?? {})).toBe(false);
  });

  it('merges duplicate category headings under the same date without overwriting', () => {
    const md = `
## 2026-10-24: Sample

### New

- First item.

### New

- Second item.
`;

    const parsed = parseChangelog(md);

    expect(parsed.entries[0]?.sections.new).toEqual([
      {
        type: 'list',
        items: [{ text: 'First item.' }, { text: 'Second item.' }],
      },
    ]);
  });

  it('parses multi-level nested bullet lists and returns cleanly to parent or root levels', () => {
    const md = `
## 2026-11-27: Nested bullets

### New

- Root A
  - Child A1
    - Grandchild A1a
  - Child A2
- Root B
`;

    const parsed = parseChangelog(md);

    expect(parsed.entries[0]?.sections.new).toEqual([
      {
        type: 'list',
        items: [
          {
            text: 'Root A',
            children: [
              {
                text: 'Child A1',
                children: [{ text: 'Grandchild A1a' }],
              },
              { text: 'Child A2' },
            ],
          },
          { text: 'Root B' },
        ],
      },
    ]);
  });

  it('parses GFM pipe tables with alignments, escaped pipes, row normalization, and interleaved lists', () => {
    const md = `
## 2026-11-27: Table release

### Fixed

- Intro item.

| Range | Impact | Notes |
| --- | ---: | :---: |
| ¥4.40M–¥5.25M | ¥3,000 | Escaped \\| pipe |
| ¥6.45M–¥6.70M | ¥12,000 |

- Follow-up item.
`;

    const parsed = parseChangelog(md);

    expect(parsed.entries[0]?.sections.fixed).toEqual([
      {
        type: 'list',
        items: [{ text: 'Intro item.' }],
      },
      {
        type: 'table',
        headers: ['Range', 'Impact', 'Notes'],
        alignments: ['left', 'right', 'center'],
        rows: [
          ['¥4.40M–¥5.25M', '¥3,000', 'Escaped | pipe'],
          ['¥6.45M–¥6.70M', '¥12,000', ''],
        ],
      },
      {
        type: 'list',
        items: [{ text: 'Follow-up item.' }],
      },
    ]);
  });

  it('parses plain paragraphs separated by blank lines and joins wrapped lines', () => {
    const md = `
## 2026-11-27: Paragraph release

### Fixed

First line of paragraph one
continued on the next line.

Second standalone paragraph.
`;

    const parsed = parseChangelog(md);

    expect(parsed.entries[0]?.sections.fixed).toEqual([
      {
        type: 'paragraph',
        text: 'First line of paragraph one continued on the next line.',
      },
      {
        type: 'paragraph',
        text: 'Second standalone paragraph.',
      },
    ]);
  });

  it('does not parse malformed pipe lines as a table block', () => {
    const md = `
## 2026-11-27: Pipe edge cases

### Updated

- Valid bullet.
| Not | A | Table |
| --- | --- |
| Still | Not | Table |
`;

    const parsed = parseChangelog(md);
    const blocks = parsed.entries[0]?.sections.updated ?? [];

    expect(blocks.some(block => block.type === 'table')).toBe(false);
    expect(blocks).toEqual([
      {
        type: 'list',
        items: [{ text: 'Valid bullet.' }],
      },
      {
        type: 'paragraph',
        text: '| Not | A | Table | | --- | --- | | Still | Not | Table |',
      },
    ]);
  });
});

describe('date formatters', () => {
  it('formats ISO dates in long and short US English formats', () => {
    expect(formatChangelogDate('2026-11-23')).toBe('November 23, 2026');
    expect(formatChangelogDateShort('2026-11-23')).toBe('Nov 23, 2026');
  });

  it('falls back to the original string for invalid dates', () => {
    expect(formatChangelogDate('not-a-date')).toBe('not-a-date');
    expect(formatChangelogDateShort('not-a-date')).toBe('not-a-date');
  });
});

describe('parseInlineMarkdown and stripInlineMarkdown', () => {
  it('tokenizes links, PDF detection, bold, and inline code', () => {
    const tokens = parseInlineMarkdown(
      'See **bold** and `code` in [Survey](https://example.com/file.pdf?v=1).',
    );

    expect(tokens).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'bold', value: 'bold' },
      { type: 'text', value: ' and ' },
      { type: 'code', value: 'code' },
      { type: 'text', value: ' in ' },
      {
        type: 'link',
        label: 'Survey',
        href: 'https://example.com/file.pdf?v=1',
        isPdf: true,
      },
      { type: 'text', value: '.' },
    ]);
  });

  it('keeps unsafe link schemes and protocol-relative URLs as plain text', () => {
    const tokens = parseInlineMarkdown(
      'Click [here](javascript:alert) or [there](//example.com/path) safely.',
    );

    expect(tokens).toEqual([
      { type: 'text', value: 'Click ' },
      { type: 'text', value: '[here](javascript:alert)' },
      { type: 'text', value: ' or ' },
      { type: 'text', value: '[there](//example.com/path)' },
      { type: 'text', value: ' safely.' },
    ]);
  });

  it('strips inline markdown syntax down to readable plain text', () => {
    const plain = stripInlineMarkdown(
      'Updated **Furusato** `rate` per [MIC survey](https://www.soumu.go.jp/doc.pdf).',
    );

    expect(plain).toBe('Updated Furusato rate per MIC survey.');
  });
});

describe('getChangelogEntryTitle', () => {
  it('returns the explicit title when present', () => {
    const entry: ChangelogEntry = {
      date: '2026-11-23',
      title: 'Custom Release Title',
      sections: { updated: [{ type: 'list', items: [{ text: 'Long description here.' }] }] },
    };

    expect(getChangelogEntryTitle(entry)).toBe('Custom Release Title');
  });

  it('derives a concise fallback title from the first sentence without cutting decimals', () => {
    const entry: ChangelogEntry = {
      date: '2026-11-23',
      sections: {
        updated: [
          {
            type: 'list',
            items: [
              {
                text: 'Updated ratio from 25.2% to 26.5% per [MIC](https://example.com). Extra details follow.',
              },
            ],
          },
        ],
      },
    };

    expect(getChangelogEntryTitle(entry)).toBe('Updated ratio from 25.2% to 26.5% per MIC');
  });

  it('derives a fallback title from a leading paragraph block', () => {
    const entry: ChangelogEntry = {
      date: '2026-11-27',
      sections: {
        fixed: [
          {
            type: 'paragraph',
            text: 'Fixed **Furusato Nozei** limit calculation. Second sentence.',
          },
        ],
      },
    };

    expect(getChangelogEntryTitle(entry)).toBe('Fixed Furusato Nozei limit calculation');
  });
});

describe('splitChangelogEntries', () => {
  const sampleEntries: ChangelogEntry[] = [
    { date: '2026-11-23', sections: { updated: [{ type: 'list', items: [{ text: 'Newest' }] }] } },
    {
      date: '2026-11-22',
      sections: { updated: [{ type: 'list', items: [{ text: 'Second newest' }] }] },
    },
    { date: '2026-11-05', sections: { new: [{ type: 'list', items: [{ text: 'Older' }] }] } },
    { date: '2026-10-25', sections: { fixed: [{ type: 'list', items: [{ text: 'Oldest' }] }] } },
  ];

  it('places entries newer than previousLastViewedDate into recent with hasUnread true', () => {
    const result = splitChangelogEntries(sampleEntries, '2026-11-05');

    expect(result.hasUnread).toBe(true);
    expect(result.recent.map(e => e.date)).toEqual(['2026-11-23', '2026-11-22']);
    expect(result.earlier.map(e => e.date)).toEqual(['2026-11-05', '2026-10-25']);
  });

  it('falls back to latest two entries with hasUnread false for first-time visitors', () => {
    const result = splitChangelogEntries(sampleEntries, null);

    expect(result.hasUnread).toBe(false);
    expect(result.recent.map(e => e.date)).toEqual(['2026-11-23', '2026-11-22']);
    expect(result.earlier.map(e => e.date)).toEqual(['2026-11-05', '2026-10-25']);
  });

  it('falls back to latest two entries with hasUnread false when already caught up', () => {
    const result = splitChangelogEntries(sampleEntries, '2026-11-23');

    expect(result.hasUnread).toBe(false);
    expect(result.recent.map(e => e.date)).toEqual(['2026-11-23', '2026-11-22']);
    expect(result.earlier.map(e => e.date)).toEqual(['2026-11-05', '2026-10-25']);
  });
});

describe('getChangelogEntryCategories and matchesChangelogFilter', () => {
  const entry: ChangelogEntry = {
    date: '2026-10-24',
    title: 'National Pension exemption and NHI reductions',
    sections: {
      new: [
        {
          type: 'list',
          items: [
            {
              text: 'Added toggle for [国民年金保険料の全額免除](https://www.nenkin.go.jp/).',
              children: [{ text: 'Nested child detail with **threshold** info.' }],
            },
          ],
        },
      ],
      fixed: [
        { type: 'paragraph', text: 'Standalone paragraph about adjustment credit.' },
        { type: 'list', items: [{ text: 'Applied low-income reduction.' }] },
        {
          type: 'table',
          headers: ['Salary range', 'Impact'],
          alignments: ['left', 'right'],
          rows: [['¥4.40M–¥5.25M', '[Details](https://example.com/details)']],
        },
      ],
    },
  };

  it('returns categories in canonical order', () => {
    expect(getChangelogEntryCategories(entry)).toEqual(['new', 'fixed']);
  });

  it('filters by category, title, paragraphs, nested bullets, table cells, and formatted date', () => {
    expect(matchesChangelogFilter(entry, 'all', '')).toBe(true);
    expect(matchesChangelogFilter(entry, 'updated', '')).toBe(false);
    expect(matchesChangelogFilter(entry, 'new', '全額免除')).toBe(true);
    expect(matchesChangelogFilter(entry, 'new', 'nested child detail')).toBe(true);
    expect(matchesChangelogFilter(entry, 'fixed', '全額免除')).toBe(false);
    expect(matchesChangelogFilter(entry, 'fixed', 'adjustment credit')).toBe(true);
    expect(matchesChangelogFilter(entry, 'fixed', 'salary range')).toBe(true);
    expect(matchesChangelogFilter(entry, 'fixed', '¥4.40m')).toBe(true);
    expect(matchesChangelogFilter(entry, 'fixed', 'details')).toBe(true);
    expect(matchesChangelogFilter(entry, 'all', 'oct 24, 2026')).toBe(true);
    expect(matchesChangelogFilter(entry, 'all', 'nenkin.go.jp')).toBe(false);
    expect(matchesChangelogFilter(entry, 'fixed', 'example.com')).toBe(false);
  });
});
