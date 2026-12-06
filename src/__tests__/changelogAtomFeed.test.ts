// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import changelogContent from '../../CHANGELOG.md?raw';
import {
  generateChangelogAtomFeed,
  renderChangelogEntryHtml,
  type AtomFeedOptions,
} from '../utils/changelogAtomFeed';
import { CHANGELOG_FEED_PATH } from '../utils/changelogLinks';
import { parseChangelog } from '../utils/changelogUtils';

const BASE_OPTIONS: AtomFeedOptions = {
  siteOrigin: 'https://kei3.japanfinance.org',
  feedPath: CHANGELOG_FEED_PATH,
  pagePath: '/take-home/',
  title: 'Japan Take-Home Pay Calculator — Changelog',
  subtitle: 'Notable updates, tax law changes, and fixes for the Japan Take-Home Pay Calculator.',
  authorName: 'JapanFinance',
  iconPath: '/apple-touch-icon.png',
};

describe('renderChangelogEntryHtml', () => {
  it('renders single flat bullets as paragraphs and multi-item or nested lists as unordered lists', () => {
    const parsed = parseChangelog(`
## 2026-12-01: Mixed sections

### New

- Single flat bullet with **bold** and \`code\`.

### Updated

- Parent bullet
  - Nested child bullet
- Second bullet
`);
    const entry = parsed.entries[0]!;

    const html = renderChangelogEntryHtml(entry, BASE_OPTIONS.siteOrigin);

    expect(html).toBe(
      [
        '<h3>New</h3>',
        '<p>Single flat bullet with <strong>bold</strong> and <code>code</code>.</p>',
        '<h3>Updated</h3>',
        '<ul><li>Parent bullet<ul><li>Nested child bullet</li></ul></li><li>Second bullet</li></ul>',
      ].join('\n'),
    );
  });

  it('renders paragraphs, aligned GFM tables, absolute links, PDF labels, and escapes HTML', () => {
    const parsed = parseChangelog(`
## 2026-11-27: Tables & Links <test>

### Fixed

Intro paragraph with [internal feed](/take-home/changelog.atom), [MIC survey](https://www.soumu.go.jp/doc.pdf), and [unsafe](javascript:alert).

| Range | Overstatement | Notes |
| --- | ---: | :---: |
| ¥4.4M–¥5.25M | ¥3,000 | **A & B** |
`);
    const entry = parsed.entries[0]!;

    const html = renderChangelogEntryHtml(entry, BASE_OPTIONS.siteOrigin);

    expect(html).toContain(
      '<p>Intro paragraph with <a href="https://kei3.japanfinance.org/take-home/changelog.atom">internal feed</a>, <a href="https://www.soumu.go.jp/doc.pdf">MIC survey (PDF)</a>, and [unsafe](javascript:alert).</p>',
    );
    expect(html).toContain(
      '<table><thead><tr><th>Range</th><th style="text-align:right">Overstatement</th><th style="text-align:center">Notes</th></tr></thead><tbody><tr><td>¥4.4M–¥5.25M</td><td style="text-align:right">¥3,000</td><td style="text-align:center"><strong>A &amp; B</strong></td></tr></tbody></table>',
    );
  });

  it('does not duplicate the PDF suffix when the link label already mentions PDF', () => {
    const parsed = parseChangelog(`
## 2026-11-23: PDF label test

### Updated

- Based on [FY2025 survey (PDF)](https://example.com/report.pdf).
`);

    const html = renderChangelogEntryHtml(parsed.entries[0]!, BASE_OPTIONS.siteOrigin);

    expect(html).toContain('<a href="https://example.com/report.pdf">FY2025 survey (PDF)</a>');
    expect(html).not.toContain('(PDF) (PDF)');
  });

  it('renders a single bullet with nested children as an unordered list rather than a paragraph', () => {
    const parsed = parseChangelog(`
## 2026-12-01: Single parent bullet

### New

- Parent item
  - Child item
`);

    const html = renderChangelogEntryHtml(parsed.entries[0]!, BASE_OPTIONS.siteOrigin);

    expect(html).toBe(
      ['<h3>New</h3>', '<ul><li>Parent item<ul><li>Child item</li></ul></li></ul>'].join('\n'),
    );
  });

  it('includes entry date and href in errors for malformed link URLs', () => {
    const parsed = parseChangelog(`
## 2026-12-01: Broken link

### Fixed

- Broken [link](https://[invalid).
`);

    expect(() => renderChangelogEntryHtml(parsed.entries[0]!, BASE_OPTIONS.siteOrigin)).toThrow(
      /Invalid link URL "https:\/\/\[invalid" in changelog entry 2026-12-01/,
    );
  });
});

describe('generateChangelogAtomFeed', () => {
  it('emits an RFC 4287 Atom 1.0 feed with deterministic timestamps, categories, and escaped content', () => {
    const parsed = parseChangelog(`
## 2026-12-02: Feed & "XML" <escape>

### New

- Added [Atom feed](/take-home/changelog.atom).

### Fixed

- Escaped \`a < b & c > d\`.

## 2026-12-01

### Updated

- Earlier update.
`);

    const xml = generateChangelogAtomFeed(parsed, BASE_OPTIONS);

    expect(xml).toContain('<?xml version="1.0" encoding="utf-8"?>');
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">');
    expect(xml).toContain('<id>https://kei3.japanfinance.org/take-home/changelog.atom</id>');
    expect(xml).toContain(
      '<link href="https://kei3.japanfinance.org/take-home/changelog.atom" rel="self" type="application/atom+xml"/>',
    );
    expect(xml).toContain(
      '<link href="https://kei3.japanfinance.org/take-home/#changelog" rel="alternate" type="text/html"/>',
    );
    expect(xml).toContain('<updated>2026-12-02T00:00:00Z</updated>');
    expect(xml).toContain('<name>JapanFinance</name>');
    expect(xml).toContain('<uri>https://kei3.japanfinance.org/take-home/</uri>');
    expect(xml).toContain('<icon>https://kei3.japanfinance.org/apple-touch-icon.png</icon>');

    expect(xml).toContain('<id>https://kei3.japanfinance.org/take-home/#changelog-2026-12-02</id>');
    expect(xml).toContain('<title>Feed &amp; &quot;XML&quot; &lt;escape&gt;</title>');
    expect(xml).toContain(
      '<link href="https://kei3.japanfinance.org/take-home/#changelog-2026-12-02" rel="alternate" type="text/html"/>',
    );
    expect(xml).toContain('<published>2026-12-02T00:00:00Z</published>');
    expect(xml).toContain('<category term="new" label="New"/>');
    expect(xml).toContain('<category term="fixed" label="Fixed"/>');
    expect(xml).toContain(
      '&lt;a href=&quot;https://kei3.japanfinance.org/take-home/changelog.atom&quot;&gt;Atom feed&lt;/a&gt;',
    );
    expect(xml).toContain('&lt;code&gt;a &amp;lt; b &amp;amp; c &amp;gt; d&lt;/code&gt;');

    // Second entry falls back to derived title when no explicit title is provided.
    expect(xml).toContain('<id>https://kei3.japanfinance.org/take-home/#changelog-2026-12-01</id>');
    expect(xml).toContain('<title>Earlier update</title>');

    // Output is deterministic across repeated calls.
    expect(generateChangelogAtomFeed(parsed, BASE_OPTIONS)).toBe(xml);
  });

  it('strips disallowed XML 1.0 control characters from titles and content', () => {
    const parsed = parseChangelog(
      `## 2026-12-02: Clean\u0000Title\u0008\n\n### New\n\n- Body\u0007text.\n`,
    );

    const xml = generateChangelogAtomFeed(parsed, BASE_OPTIONS);

    expect(xml).toContain('<title>CleanTitle</title>');
    expect(xml).toContain('Bodytext.');
    expect(xml).not.toContain('\u0000');
    expect(xml).not.toContain('\u0007');
    expect(xml).not.toContain('\u0008');
  });

  it('respects maxEntries when provided', () => {
    const parsed = parseChangelog(`
## 2026-12-03: Third

### New

- Third entry.

## 2026-12-02: Second

### New

- Second entry.

## 2026-12-01: First

### New

- First entry.
`);

    const xml = generateChangelogAtomFeed(parsed, { ...BASE_OPTIONS, maxEntries: 2 });

    expect(xml).toContain('#changelog-2026-12-03');
    expect(xml).toContain('#changelog-2026-12-02');
    expect(xml).not.toContain('#changelog-2026-12-01');
  });

  it('omits optional subtitle and icon elements when not configured and uses the latest date across unsorted entries', () => {
    const parsed = parseChangelog(`
## 2026-11-01: Older first

### New

- Older.

## 2026-12-02: Newer second

### New

- Newer.
`);
    const minimalOptions: AtomFeedOptions = {
      siteOrigin: BASE_OPTIONS.siteOrigin,
      feedPath: BASE_OPTIONS.feedPath,
      pagePath: BASE_OPTIONS.pagePath,
      title: BASE_OPTIONS.title,
      authorName: BASE_OPTIONS.authorName,
    };

    const xml = generateChangelogAtomFeed(parsed, minimalOptions);

    expect(xml).not.toContain('<subtitle>');
    expect(xml).not.toContain('<icon>');
    expect(xml).toContain('<updated>2026-12-02T00:00:00Z</updated>');
  });

  it('throws on empty changelogs, duplicate dates, invalid calendar dates, and invalid maxEntries', () => {
    const empty = parseChangelog('# Changelog\n');
    const duplicate = parseChangelog(`
## 2026-12-02: First

### New

- One.

## 2026-12-02: Second

### Fixed

- Two.
`);
    const invalidDate = parseChangelog(`
## 2026-02-30: Impossible date

### Fixed

- Invalid.
`);
    const valid = parseChangelog(`
## 2026-12-02: Valid

### New

- Entry.
`);

    expect(() => generateChangelogAtomFeed(empty, BASE_OPTIONS)).toThrow(/no entries/i);
    expect(() => generateChangelogAtomFeed(duplicate, BASE_OPTIONS)).toThrow(/duplicate/i);
    expect(() => generateChangelogAtomFeed(invalidDate, BASE_OPTIONS)).toThrow(/invalid calendar/i);
    expect(() => generateChangelogAtomFeed(valid, { ...BASE_OPTIONS, maxEntries: 0 })).toThrow(
      /maxEntries/i,
    );
    expect(() => generateChangelogAtomFeed(valid, { ...BASE_OPTIONS, maxEntries: -1 })).toThrow(
      /maxEntries/i,
    );
    expect(() => generateChangelogAtomFeed(valid, { ...BASE_OPTIONS, maxEntries: 1.5 })).toThrow(
      /maxEntries/i,
    );
    expect(() =>
      generateChangelogAtomFeed(valid, { ...BASE_OPTIONS, maxEntries: Number.NaN }),
    ).toThrow(/maxEntries/i);
  });

  it('generates well-formed Atom XML with unique entry IDs from the repository CHANGELOG.md', () => {
    const parsed = parseChangelog(changelogContent);

    const xml = generateChangelogAtomFeed(parsed, BASE_OPTIONS);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');

    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.tagName).toBe('feed');
    expect(doc.documentElement.namespaceURI).toBe('http://www.w3.org/2005/Atom');

    const entryElements = [...doc.querySelectorAll('entry')];

    expect(entryElements).toHaveLength(parsed.entries.length);

    const entryIds = entryElements.map(entry => entry.querySelector('id')?.textContent);

    expect(entryIds.every(Boolean)).toBe(true);
    expect(new Set(entryIds).size).toBe(parsed.entries.length);
    expect(doc.querySelector('feed > updated')?.textContent).toBe(`${parsed.latestDate}T00:00:00Z`);
    expect(entryIds[0]).toBe(
      `https://kei3.japanfinance.org/take-home/#changelog-${parsed.latestDate}`,
    );
    expect(entryIds.at(-1)).toBe('https://kei3.japanfinance.org/take-home/#changelog-2025-07-21');
  });
});
