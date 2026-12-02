// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Pure RFC 4287 Atom 1.0 feed generator for CHANGELOG.md.
// Imported at build/dev time by vite.config.ts and tested directly in Vitest;
// kept free of browser and Node APIs so it stays out of the client bundle.

import { CHANGELOG_HASH, changelogEntryHash } from './changelogLinks.ts';
import {
  CHANGELOG_CATEGORY_LABELS,
  getChangelogEntryCategories,
  getChangelogEntryTitle,
  parseInlineMarkdown,
  type ChangelogBlock,
  type ChangelogEntry,
  type ChangelogListItem,
  type ChangelogTableAlignment,
  type ChangelogTableBlock,
  type ParsedChangelog,
} from './changelogUtils.ts';

export interface AtomFeedOptions {
  /** Canonical origin without trailing slash (e.g. 'https://kei3.japanfinance.org'). */
  siteOrigin: string;
  /** Root-relative feed path (e.g. '/take-home/changelog.atom'). */
  feedPath: string;
  /** Root-relative calculator page path (e.g. '/take-home/'). */
  pagePath: string;
  /** Feed title displayed in feed readers. */
  title: string;
  /** Optional feed subtitle. */
  subtitle?: string;
  /** Feed-level author display name (RFC 4287 §4.1.1). */
  authorName: string;
  /** Optional root-relative path to a square 1:1 icon (e.g. '/apple-touch-icon.png'). */
  iconPath?: string;
  /** Optional cap on the number of entries included (defaults to all entries). */
  maxEntries?: number;
}

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDisallowedXmlCodeUnit(code: number): boolean {
  return (
    (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
    code === 0xfffe ||
    code === 0xffff
  );
}

/**
 * Strip characters disallowed by XML 1.0 §2.2, then escape XML markup delimiters.
 */
function escapeXml(value: string): string {
  let clean = value;
  for (let i = 0; i < value.length; i++) {
    if (isDisallowedXmlCodeUnit(value.charCodeAt(i))) {
      let result = value.slice(0, i);
      for (let j = i + 1; j < value.length; j++) {
        if (!isDisallowedXmlCodeUnit(value.charCodeAt(j))) {
          result += value[j]!;
        }
      }
      clean = result;
      break;
    }
  }

  return clean
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function assertValidIsoDate(date: string): void {
  const match = ISO_DATE_REGEX.exec(date);
  if (!match) {
    throw new Error(`Invalid changelog date "${date}": expected YYYY-MM-DD`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date "${date}" in changelog`);
  }
}

function toRfc3339UtcDate(isoDate: string): string {
  return `${isoDate}T00:00:00Z`;
}

function resolveEntryHref(href: string, siteOrigin: string, entryDate: string): string {
  try {
    return new URL(href, siteOrigin).href;
  } catch (error) {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    throw new Error(`Invalid link URL "${href}" in changelog entry ${entryDate}${detail}`, {
      cause: error,
    });
  }
}

function renderInlineHtml(text: string, siteOrigin: string, entryDate: string): string {
  return parseInlineMarkdown(text)
    .map(token => {
      switch (token.type) {
        case 'text':
          return escapeXml(token.value);
        case 'bold':
          return `<strong>${escapeXml(token.value)}</strong>`;
        case 'code':
          return `<code>${escapeXml(token.value)}</code>`;
        case 'link': {
          const absoluteHref = resolveEntryHref(token.href, siteOrigin, entryDate);
          const needsPdfLabel = token.isPdf && !/\bpdf\b/i.test(token.label);
          const label = needsPdfLabel ? `${token.label} (PDF)` : token.label;
          return `<a href="${escapeXml(absoluteHref)}">${escapeXml(label)}</a>`;
        }
      }
    })
    .join('');
}

function renderListHtml(
  items: readonly ChangelogListItem[],
  siteOrigin: string,
  entryDate: string,
): string {
  const renderedItems = items
    .map(item => {
      const text = renderInlineHtml(item.text, siteOrigin, entryDate);
      const nested =
        item.children && item.children.length > 0
          ? renderListHtml(item.children, siteOrigin, entryDate)
          : '';
      return `<li>${text}${nested}</li>`;
    })
    .join('');
  return `<ul>${renderedItems}</ul>`;
}

function tableAlignmentAttr(alignment: ChangelogTableAlignment | undefined): string {
  if (alignment === 'right' || alignment === 'center') {
    return ` style="text-align:${alignment}"`;
  }
  return '';
}

function renderTableHtml(
  block: ChangelogTableBlock,
  siteOrigin: string,
  entryDate: string,
): string {
  const headerCells = block.headers
    .map(
      (header, colIdx) =>
        `<th${tableAlignmentAttr(block.alignments[colIdx])}>${renderInlineHtml(header, siteOrigin, entryDate)}</th>`,
    )
    .join('');

  const bodyRows = block.rows
    .map(row => {
      const cells = row
        .map(
          (cell, colIdx) =>
            `<td${tableAlignmentAttr(block.alignments[colIdx])}>${renderInlineHtml(cell, siteOrigin, entryDate)}</td>`,
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  return `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`;
}

function renderBlockHtml(block: ChangelogBlock, siteOrigin: string, entryDate: string): string {
  switch (block.type) {
    case 'paragraph':
      return `<p>${renderInlineHtml(block.text, siteOrigin, entryDate)}</p>`;
    case 'list':
      return renderListHtml(block.items, siteOrigin, entryDate);
    case 'table':
      return renderTableHtml(block, siteOrigin, entryDate);
  }
}

/**
 * Render a parsed changelog entry into semantic HTML for Atom `<content type="html">`.
 */
export function renderChangelogEntryHtml(entry: ChangelogEntry, siteOrigin: string): string {
  const categories = getChangelogEntryCategories(entry);
  const parts: string[] = [];

  for (const category of categories) {
    const blocks = entry.sections[category];
    if (!blocks || blocks.length === 0) continue;

    parts.push(`<h3>${escapeXml(CHANGELOG_CATEGORY_LABELS[category])}</h3>`);

    const firstBlock = blocks[0];
    const isSingleFlatBullet =
      blocks.length === 1 &&
      firstBlock?.type === 'list' &&
      firstBlock.items.length === 1 &&
      !firstBlock.items[0]?.children?.length;

    if (isSingleFlatBullet && firstBlock.items[0]) {
      parts.push(`<p>${renderInlineHtml(firstBlock.items[0].text, siteOrigin, entry.date)}</p>`);
    } else {
      for (const block of blocks) {
        parts.push(renderBlockHtml(block, siteOrigin, entry.date));
      }
    }
  }

  return parts.join('\n');
}

/**
 * Generate a deterministic RFC 4287 Atom 1.0 XML feed from a parsed changelog.
 *
 * Validates that the changelog is non-empty and that every entry has a unique,
 * valid calendar ISO date so permanent `<id>` URIs cannot collide.
 */
export function generateChangelogAtomFeed(
  parsed: ParsedChangelog,
  options: AtomFeedOptions,
): string {
  if (parsed.entries.length === 0) {
    throw new Error('Cannot generate Atom feed: changelog has no entries');
  }

  const seenDates = new Set<string>();
  for (const entry of parsed.entries) {
    assertValidIsoDate(entry.date);
    if (seenDates.has(entry.date)) {
      throw new Error(
        `Cannot generate Atom feed: duplicate changelog date "${entry.date}" would produce colliding entry IDs`,
      );
    }
    seenDates.add(entry.date);
  }

  let entries = parsed.entries;
  if (options.maxEntries !== undefined) {
    if (!Number.isInteger(options.maxEntries) || options.maxEntries < 1) {
      throw new Error(`Invalid maxEntries (${options.maxEntries}): must be a positive integer`);
    }
    entries = entries.slice(0, options.maxEntries);
  }

  const feedUrl = new URL(options.feedPath, options.siteOrigin).href;
  const pageUrl = new URL(options.pagePath, options.siteOrigin).href;
  const changelogUrl = `${pageUrl}${CHANGELOG_HASH}`;

  let latestDate = entries[0]!.date;
  for (const entry of entries) {
    if (entry.date > latestDate) {
      latestDate = entry.date;
    }
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">',
    `  <id>${escapeXml(feedUrl)}</id>`,
    `  <title>${escapeXml(options.title)}</title>`,
  ];

  if (options.subtitle) {
    lines.push(`  <subtitle>${escapeXml(options.subtitle)}</subtitle>`);
  }

  lines.push(
    `  <link href="${escapeXml(feedUrl)}" rel="self" type="application/atom+xml"/>`,
    `  <link href="${escapeXml(changelogUrl)}" rel="alternate" type="text/html"/>`,
    `  <updated>${toRfc3339UtcDate(latestDate)}</updated>`,
    '  <author>',
    `    <name>${escapeXml(options.authorName)}</name>`,
    `    <uri>${escapeXml(pageUrl)}</uri>`,
    '  </author>',
  );

  if (options.iconPath) {
    const iconUrl = new URL(options.iconPath, options.siteOrigin).href;
    lines.push(`  <icon>${escapeXml(iconUrl)}</icon>`);
  }

  for (const entry of entries) {
    const entryUrl = `${pageUrl}${changelogEntryHash(entry.date)}`;
    const timestamp = toRfc3339UtcDate(entry.date);
    const title = getChangelogEntryTitle(entry);
    const categories = getChangelogEntryCategories(entry);
    const html = renderChangelogEntryHtml(entry, options.siteOrigin);

    lines.push(
      '  <entry>',
      `    <id>${escapeXml(entryUrl)}</id>`,
      `    <title>${escapeXml(title)}</title>`,
      `    <link href="${escapeXml(entryUrl)}" rel="alternate" type="text/html"/>`,
      `    <published>${timestamp}</published>`,
      `    <updated>${timestamp}</updated>`,
    );

    for (const category of categories) {
      lines.push(
        `    <category term="${escapeXml(category)}" label="${escapeXml(CHANGELOG_CATEGORY_LABELS[category])}"/>`,
      );
    }

    lines.push(`    <content type="html">${escapeXml(html)}</content>`, '  </entry>');
  }

  lines.push('</feed>', '');
  return lines.join('\n');
}
