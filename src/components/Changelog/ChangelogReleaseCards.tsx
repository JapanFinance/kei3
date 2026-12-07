// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LinkIcon from '@mui/icons-material/Link';
import RssFeedIcon from '@mui/icons-material/RssFeed';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import { alpha, type Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useEffect, useRef, useState, type MouseEvent } from 'react';

import { CHANGELOG_FEED_PATH, changelogEntryHash } from '../../utils/changelogLinks';
import {
  formatChangelogDate,
  formatChangelogDateShort,
  getChangelogEntryCategories,
  getChangelogEntryTitle,
  type ChangelogCategory,
  type ChangelogEntry,
} from '../../utils/changelogUtils';
import { CategoryBadge, EntryBody } from './ChangelogEntryContent';

const VISUALLY_HIDDEN_SX = {
  position: 'absolute',
  width: 1,
  height: 1,
  p: 0,
  m: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

function useCopiedFeedback(): { copied: boolean; markCopied: () => void } {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const markCopied = () => {
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2000);
  };

  return { copied, markCopied };
}

function CopyLinkButton({ date }: { date: string }) {
  const { copied, markCopied } = useCopiedFeedback();

  const handleCopy = () => {
    const url = `${window.location.origin}${window.location.pathname}${changelogEntryHash(date)}`;
    // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined in non-HTTPS contexts and jsdom
    if (!navigator.clipboard?.writeText) return;

    navigator.clipboard
      .writeText(url)
      .then(markCopied)
      .catch(() => {});
  };

  return (
    <IconButton
      size="small"
      onClick={handleCopy}
      aria-label={`Copy link to ${formatChangelogDate(date)} update`}
      title={copied ? 'Copied link' : 'Copy link to this release'}
      sx={{ color: copied ? 'success.main' : 'text.secondary' }}
    >
      {copied ? <CheckIcon fontSize="small" /> : <LinkIcon fontSize="small" />}
    </IconButton>
  );
}

export function AtomFeedLink({ isMobile }: { isMobile: boolean }) {
  const { copied, markCopied } = useCopiedFeedback();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined in non-HTTPS contexts and jsdom
      !navigator.clipboard?.writeText
    ) {
      return;
    }

    event.preventDefault();
    const url = `${window.location.origin}${CHANGELOG_FEED_PATH}`;
    navigator.clipboard
      .writeText(url)
      .then(markCopied)
      .catch(() => {
        window.open(url, '_blank', 'noopener,noreferrer');
      });
  };

  const icon = copied ? <CheckIcon fontSize="small" /> : <RssFeedIcon fontSize="small" />;
  const sharedProps = {
    component: 'a' as const,
    href: CHANGELOG_FEED_PATH,
    target: '_blank',
    rel: 'noopener noreferrer',
    type: 'application/atom+xml',
    size: 'small' as const,
    onClick: handleClick,
    title: copied ? 'Copied Atom feed URL' : 'Copy Atom feed URL',
    sx: {
      color: copied ? 'success.main' : 'text.secondary',
      '&:hover': { color: copied ? 'success.main' : 'text.primary' },
    },
  };

  return (
    <>
      {isMobile ? (
        <IconButton
          {...sharedProps}
          aria-label={copied ? 'Copied Atom feed URL' : 'Copy Atom feed URL'}
        >
          {icon}
        </IconButton>
      ) : (
        <Button {...sharedProps} startIcon={icon}>
          {copied ? 'Copied feed URL' : 'Atom feed'}
        </Button>
      )}
      <Box component="span" role="status" aria-live="polite" sx={VISUALLY_HIDDEN_SX}>
        {copied ? 'Copied Atom feed URL' : ''}
      </Box>
    </>
  );
}

export function ReleaseCard({
  entry,
  highlighted = false,
  targeted = false,
  filterCategory = 'all',
}: {
  entry: ChangelogEntry;
  highlighted?: boolean;
  targeted?: boolean;
  filterCategory?: ChangelogCategory | 'all';
}) {
  const categories =
    filterCategory !== 'all' ? [filterCategory] : getChangelogEntryCategories(entry);

  return (
    <Box
      component="article"
      id={`changelog-entry-${entry.date}`}
      sx={(theme: Theme) => ({
        border: '1px solid',
        borderColor: targeted
          ? 'primary.main'
          : highlighted
            ? alpha(theme.palette.primary.main, 0.45)
            : 'divider',
        borderRadius: 1.5,
        overflow: 'hidden',
        boxShadow: targeted || highlighted ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
        bgcolor: 'background.paper',
      })}
    >
      <Box
        sx={(theme: Theme) => ({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          flexWrap: 'wrap',
          px: 2,
          py: 1,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor:
            targeted || highlighted ? alpha(theme.palette.primary.main, 0.05) : 'action.hover',
          ...theme.applyStyles('dark', {
            bgcolor:
              targeted || highlighted ? alpha(theme.palette.primary.main, 0.14) : 'action.hover',
          }),
        })}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="subtitle2" component="span" sx={{ fontWeight: 600 }}>
            {formatChangelogDate(entry.date)}
          </Typography>
          {categories.map(category => (
            <CategoryBadge key={category} category={category} />
          ))}
        </Box>
        <CopyLinkButton date={entry.date} />
      </Box>

      <Box sx={{ px: 2, py: 1.75 }}>
        <Typography
          variant="subtitle1"
          component="h4"
          sx={{ fontWeight: 600, color: 'text.primary', lineHeight: 1.35, mb: 1 }}
        >
          {getChangelogEntryTitle(entry)}
        </Typography>
        <EntryBody entry={entry} filterCategory={filterCategory} hideSingleCategoryBadge />
      </Box>
    </Box>
  );
}

export function EarlierAccordionItem({
  entry,
  expanded,
  targeted,
  isMobile,
  onToggle,
  onSyncExpanded,
}: {
  entry: ChangelogEntry;
  expanded: boolean;
  targeted: boolean;
  isMobile: boolean;
  onToggle: (date: string) => void;
  onSyncExpanded: (date: string, isOpen: boolean) => void;
}) {
  const categories = getChangelogEntryCategories(entry);
  const title = getChangelogEntryTitle(entry);

  return (
    <Box
      component="details"
      id={`changelog-entry-${entry.date}`}
      open={expanded}
      onToggle={event => onSyncExpanded(entry.date, event.currentTarget.open)}
      sx={(theme: Theme) => ({
        border: '1px solid',
        borderColor: targeted ? 'primary.main' : 'divider',
        borderRadius: 1.5,
        overflow: 'hidden',
        bgcolor: 'background.paper',
        boxShadow: targeted ? `inset 3px 0 0 ${theme.palette.primary.main}` : 'none',
        '& summary': {
          listStyle: 'none',
          cursor: 'pointer',
          userSelect: 'none',
          '&::-webkit-details-marker': {
            display: 'none',
          },
          '&:hover': {
            bgcolor: 'action.hover',
          },
        },
      })}
    >
      <Box
        component="summary"
        onClick={event => {
          event.preventDefault();
          onToggle(entry.date);
        }}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          px: 2,
          py: isMobile ? 1.5 : 1.25,
          minHeight: isMobile ? 56 : 48,
        }}
      >
        {isMobile ? (
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box
              sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.5 }}
            >
              <Typography
                component="span"
                variant="caption"
                sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
              >
                {formatChangelogDateShort(entry.date)}
              </Typography>
              {categories.map(category => (
                <CategoryBadge key={category} category={category} />
              ))}
            </Box>
            <Typography
              component="span"
              variant="body2"
              sx={{ display: 'block', fontWeight: 600, color: 'text.primary', lineHeight: 1.4 }}
            >
              {title}
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              minWidth: 0,
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
            }}
          >
            <Typography
              component="span"
              variant="body2"
              sx={{
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
                minWidth: 96,
                flexShrink: 0,
              }}
            >
              {formatChangelogDateShort(entry.date)}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
              {categories.map(category => (
                <CategoryBadge key={category} category={category} />
              ))}
            </Box>
            <Typography
              component="span"
              variant="body2"
              sx={{
                fontWeight: 600,
                color: 'text.primary',
                minWidth: 0,
                lineHeight: 1.4,
              }}
            >
              {title}
            </Typography>
          </Box>
        )}

        <ExpandMoreIcon
          aria-hidden="true"
          sx={{
            color: 'text.secondary',
            flexShrink: 0,
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
          }}
        />
      </Box>

      <Box
        sx={{
          px: 2,
          py: 1.75,
          borderTop: '1px solid',
          borderColor: 'divider',
          bgcolor: 'action.hover',
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            mb: 1,
          }}
        >
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
            {formatChangelogDate(entry.date)}
          </Typography>
          <CopyLinkButton date={entry.date} />
        </Box>
        <EntryBody entry={entry} hideSingleCategoryBadge />
      </Box>
    </Box>
  );
}
