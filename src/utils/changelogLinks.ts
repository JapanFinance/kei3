// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Lightweight URL hash and feed path constants shared by Wave 2
// (`useChangelogModal`), the lazily loaded `ChangelogModal`, and the Vite
// build/Atom feed generator. Kept separate from `changelogUtils.ts` so the
// changelog parser stays exclusively in the lazy `ChangelogModal` chunk.

export const CHANGELOG_HASH = '#changelog';
export const CHANGELOG_FEED_PATH = '/take-home/changelog.atom';

export function changelogEntryHash(date: string): string {
  return `#changelog-${date}`;
}
