// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import AnnouncementIcon from '@mui/icons-material/Announcement';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import { alpha, useTheme, type Theme } from '@mui/material/styles';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useId, useMemo, useState } from 'react';

import changelogContent from '../../../CHANGELOG.md?raw';
import {
  CHANGELOG_CATEGORIES,
  formatChangelogDateShort,
  getChangelogEntryCategories,
  matchesChangelogFilter,
  parseChangelog,
  splitChangelogEntries,
  type ChangelogCategory,
  type ParsedChangelog,
} from '../../utils/changelogUtils';
import type { DialogTransitionSlotProps } from '../ui/ModalLoadingDialog';
import { CATEGORY_META } from './ChangelogEntryContent';
import { AtomFeedLink, EarlierAccordionItem, ReleaseCard } from './ChangelogReleaseCards';

interface ChangelogModalProps {
  open: boolean;
  onClose: () => void;
  /** Called while open, to record the newest entry as read. */
  onViewed: () => void;
  /** Last viewed ISO date captured before opening, used to highlight unread updates. */
  previousLastViewedDate?: string | null | undefined;
  /** Optional ISO date from `#changelog-YYYY-MM-DD` to auto-expand and scroll to. */
  targetDate?: string | null | undefined;
  /** Disables the initial appear fade when replacing a visible loading dialog. */
  transitionSlotProps?: DialogTransitionSlotProps | undefined;
}

export default function ChangelogModal({
  open,
  onClose,
  onViewed,
  previousLastViewedDate = null,
  targetDate = null,
  transitionSlotProps,
}: ChangelogModalProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const earlierHeadingId = useId();

  // Parse changelog once using lazy initialization - it's static content.
  const [{ changelog, error }] = useState<{
    changelog: ParsedChangelog | null;
    error: string | null;
  }>(() => {
    try {
      return { changelog: parseChangelog(changelogContent), error: null };
    } catch (err) {
      return {
        changelog: null,
        error: err instanceof Error ? err.message : 'Failed to parse changelog',
      };
    }
  });

  const scopeKey = open ? (targetDate ?? '__open__') : '__closed__';
  const [filterState, setFilterState] = useState<{
    scopeKey: string;
    query: string;
    category: ChangelogCategory | 'all';
  }>(() => ({ scopeKey, query: '', category: 'all' }));

  const searchQuery = filterState.scopeKey === scopeKey ? filterState.query : '';
  const selectedCategory = filterState.scopeKey === scopeKey ? filterState.category : 'all';

  const [expandedState, setExpandedState] = useState<{
    scopeKey: string;
    dates: Set<string>;
  }>(() => ({
    scopeKey,
    dates: targetDate ? new Set([targetDate]) : new Set(),
  }));

  const expandedDates = useMemo(() => {
    if (expandedState.scopeKey === scopeKey) {
      return expandedState.dates;
    }
    return targetDate ? new Set([targetDate]) : new Set<string>();
  }, [expandedState, scopeKey, targetDate]);

  // Reporting from here rather than from the click keeps "read" tied to the
  // entries having been rendered, and still covers #changelog deep links.
  useEffect(() => {
    if (open) {
      onViewed();
    }
  }, [open, onViewed]);

  useEffect(() => {
    if (!open || !targetDate) return;

    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(`changelog-entry-${targetDate}`);
      if (!element) return;
      const prefersReducedMotion =
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- jsdom omits matchMedia
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- jsdom omits scrollIntoView
      element.scrollIntoView?.({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open, targetDate]);

  const entries = useMemo(() => changelog?.entries ?? [], [changelog]);

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<ChangelogCategory, number>> = {};
    for (const entry of entries) {
      for (const category of getChangelogEntryCategories(entry)) {
        counts[category] = (counts[category] ?? 0) + 1;
      }
    }
    return counts;
  }, [entries]);

  const availableCategories = useMemo(
    () => CHANGELOG_CATEGORIES.filter(category => (categoryCounts[category] ?? 0) > 0),
    [categoryCounts],
  );

  const { recent, earlier, hasUnread } = useMemo(
    () => splitChangelogEntries(entries, previousLastViewedDate),
    [entries, previousLastViewedDate],
  );

  const isFiltered = selectedCategory !== 'all' || searchQuery.trim() !== '';

  const filteredEntries = useMemo(() => {
    if (!isFiltered) return [];
    return entries.filter(entry => matchesChangelogFilter(entry, selectedCategory, searchQuery));
  }, [entries, isFiltered, selectedCategory, searchQuery]);

  const allEarlierExpanded =
    earlier.length > 0 && earlier.every(entry => expandedDates.has(entry.date));

  const toggleExpanded = (date: string) => {
    setExpandedState(prev => {
      const base =
        prev.scopeKey === scopeKey
          ? prev.dates
          : targetDate
            ? new Set([targetDate])
            : new Set<string>();
      const next = new Set(base);
      if (next.has(date)) {
        next.delete(date);
      } else {
        next.add(date);
      }
      return { scopeKey, dates: next };
    });
  };

  const syncExpanded = (date: string, isExpanded: boolean) => {
    setExpandedState(prev => {
      const base =
        prev.scopeKey === scopeKey
          ? prev.dates
          : targetDate
            ? new Set([targetDate])
            : new Set<string>();
      if (base.has(date) === isExpanded) return prev;
      const next = new Set(base);
      if (isExpanded) {
        next.add(date);
      } else {
        next.delete(date);
      }
      return { scopeKey, dates: next };
    });
  };

  const handleToggleAllEarlier = () => {
    setExpandedState({
      scopeKey,
      dates: allEarlierExpanded ? new Set() : new Set(earlier.map(entry => entry.date)),
    });
  };

  const setSearchQuery = (query: string) => {
    setFilterState(prev => ({
      scopeKey,
      query,
      category: prev.scopeKey === scopeKey ? prev.category : 'all',
    }));
  };

  const setSelectedCategory = (category: ChangelogCategory | 'all') => {
    setFilterState(prev => ({
      scopeKey,
      query: prev.scopeKey === scopeKey ? prev.query : '',
      category,
    }));
  };

  const handleClearFilters = () => {
    setFilterState({ scopeKey, query: '', category: 'all' });
  };

  const footerSummary = changelog?.latestDate
    ? `${entries.length} update${entries.length === 1 ? '' : 's'} · Last updated ${formatChangelogDateShort(changelog.latestDate)}`
    : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      fullWidth
      fullScreen={isMobile}
      scroll="paper"
      slotProps={{
        ...transitionSlotProps,
        paper: {
          sx: {
            maxWidth: isMobile ? '100%' : 720,
            minHeight: isMobile ? '100dvh' : '60vh',
            maxHeight: isMobile ? '100dvh' : '90vh',
            ...(isMobile && {
              '@supports not (height: 100dvh)': {
                minHeight: '100vh',
                maxHeight: '100vh',
              },
            }),
          },
        },
      }}
    >
      <DialogTitle
        component="div"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          pt: isMobile ? 'max(14px, env(safe-area-inset-top))' : 2,
          pb: 1.5,
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
          pr: isMobile ? 'max(16px, env(safe-area-inset-right))' : 3,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
          <Box
            aria-hidden="true"
            sx={(t: Theme) => ({
              width: 36,
              height: 36,
              borderRadius: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              bgcolor: alpha(t.palette.primary.main, 0.1),
              color: 'primary.main',
              ...t.applyStyles('dark', {
                bgcolor: alpha(t.palette.primary.main, 0.2),
                color: 'primary.light',
              }),
            })}
          >
            <AnnouncementIcon fontSize="small" />
          </Box>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 600, lineHeight: 1.25 }}>
            What's New
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
          <AtomFeedLink isMobile={isMobile} />

          <IconButton
            edge="end"
            size="small"
            aria-label="Close"
            onClick={onClose}
            sx={{ color: 'text.secondary' }}
          >
            <CloseIcon />
          </IconButton>
        </Box>
      </DialogTitle>

      {changelog && !error && entries.length > 0 && (
        <Box
          sx={{
            borderTop: '1px solid',
            borderBottom: '1px solid',
            borderColor: 'divider',
            bgcolor: 'action.hover',
            px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
            pr: isMobile ? 'max(16px, env(safe-area-inset-right))' : 3,
            py: 1.25,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'stretch', sm: 'center' },
            gap: 1.25,
          }}
        >
          <TextField
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            placeholder="Search updates..."
            type="search"
            size="small"
            sx={{
              flex: { sm: '1 1 220px' },
              maxWidth: { sm: 280 },
              bgcolor: 'background.paper',
              borderRadius: 1,
            }}
            slotProps={{
              htmlInput: { 'aria-label': 'Search updates' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                  </InputAdornment>
                ),
                ...(searchQuery && {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        aria-label="Clear search"
                        onClick={() => setSearchQuery('')}
                      >
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ),
                }),
              },
            }}
          />

          <Box
            role="group"
            aria-label="Filter by category"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              overflowX: 'auto',
              pb: { xs: 0.25, sm: 0 },
              flexShrink: 0,
            }}
          >
            <Chip
              label={`All (${entries.length})`}
              size="small"
              clickable
              color={selectedCategory === 'all' ? 'primary' : 'default'}
              variant={selectedCategory === 'all' ? 'filled' : 'outlined'}
              aria-pressed={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              sx={selectedCategory === 'all' ? undefined : { bgcolor: 'background.paper' }}
            />
            {availableCategories.map(category => {
              const selected = selectedCategory === category;
              const { label } = CATEGORY_META[category];
              return (
                <Chip
                  key={category}
                  label={`${label} (${categoryCounts[category] ?? 0})`}
                  size="small"
                  clickable
                  color={selected ? 'primary' : 'default'}
                  variant={selected ? 'filled' : 'outlined'}
                  aria-pressed={selected}
                  onClick={() => setSelectedCategory(category)}
                  sx={selected ? undefined : { bgcolor: 'background.paper' }}
                />
              );
            })}
          </Box>
        </Box>
      )}

      <DialogContent
        sx={{
          overscrollBehavior: 'contain',
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
          pr: isMobile ? 'max(16px, env(safe-area-inset-right))' : 3,
          py: { xs: 2, sm: 2.5 },
        }}
      >
        {error && (
          <Box sx={{ textAlign: 'center', py: 4 }}>
            <Typography color="error">{error}</Typography>
          </Box>
        )}

        {changelog && !error && entries.length === 0 && (
          <Typography sx={{ color: 'text.secondary', textAlign: 'center', py: 4 }}>
            No changelog entries found.
          </Typography>
        )}

        {changelog && !error && entries.length > 0 && isFiltered && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Typography
                component="h3"
                variant="overline"
                sx={{ color: 'text.secondary', fontWeight: 600, letterSpacing: '0.06em' }}
              >
                Matching updates ({filteredEntries.length})
              </Typography>
              {filteredEntries.length > 0 && (
                <Button size="small" onClick={handleClearFilters}>
                  Clear filters
                </Button>
              )}
            </Box>

            {filteredEntries.length === 0 ? (
              <Box
                sx={{
                  textAlign: 'center',
                  py: 5,
                  px: 2,
                  border: '1px dashed',
                  borderColor: 'divider',
                  borderRadius: 1.5,
                }}
              >
                <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
                  No updates match the current filter.
                </Typography>
                <Button size="small" variant="outlined" onClick={handleClearFilters}>
                  Clear filters
                </Button>
              </Box>
            ) : (
              filteredEntries.map(entry => (
                <ReleaseCard
                  key={entry.date}
                  entry={entry}
                  targeted={targetDate === entry.date}
                  filterCategory={selectedCategory}
                />
              ))
            )}
          </Box>
        )}

        {changelog && !error && entries.length > 0 && !isFiltered && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <Box component="section">
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  mb: 1.25,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {hasUnread && (
                    <Box
                      aria-hidden="true"
                      sx={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: 'primary.main',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <Typography
                    component="h3"
                    variant="overline"
                    sx={{
                      color: hasUnread ? 'primary.main' : 'text.secondary',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      lineHeight: 1.4,
                    }}
                  >
                    {hasUnread ? `New since last visit (${recent.length})` : 'Latest updates'}
                  </Typography>
                </Box>
                {hasUnread && previousLastViewedDate && (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Since {formatChangelogDateShort(previousLastViewedDate)}
                  </Typography>
                )}
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {recent.map(entry => (
                  <ReleaseCard
                    key={entry.date}
                    entry={entry}
                    highlighted={hasUnread}
                    targeted={targetDate === entry.date}
                  />
                ))}
              </Box>
            </Box>

            {earlier.length > 0 && (
              <Box component="section" aria-labelledby={earlierHeadingId}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                    mb: 1,
                  }}
                >
                  <Typography
                    id={earlierHeadingId}
                    component="h3"
                    variant="overline"
                    sx={{
                      color: 'text.secondary',
                      fontWeight: 600,
                      letterSpacing: '0.06em',
                      lineHeight: 1.4,
                    }}
                  >
                    Earlier updates ({earlier.length})
                  </Typography>
                  <Button
                    size="small"
                    aria-expanded={allEarlierExpanded}
                    onClick={handleToggleAllEarlier}
                    sx={{ color: 'text.secondary', minWidth: 'auto', px: 1 }}
                  >
                    {allEarlierExpanded ? 'Collapse all' : 'Expand all'}
                  </Button>
                </Box>

                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {earlier.map(entry => (
                    <EarlierAccordionItem
                      key={entry.date}
                      entry={entry}
                      expanded={expandedDates.has(entry.date)}
                      targeted={targetDate === entry.date}
                      isMobile={isMobile}
                      onToggle={toggleExpanded}
                      onSyncExpanded={syncExpanded}
                    />
                  ))}
                </Box>
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          borderTop: '1px solid',
          borderColor: 'divider',
          px: isMobile ? 'max(16px, env(safe-area-inset-left))' : 3,
          pr: isMobile ? 'max(16px, env(safe-area-inset-right))' : 3,
          py: 1.5,
          pb: isMobile ? 'max(16px, env(safe-area-inset-bottom))' : 1.5,
          gap: 2,
        }}
      >
        {footerSummary && (
          <Typography variant="caption" sx={{ color: 'text.secondary', mr: 'auto' }}>
            {footerSummary}
          </Typography>
        )}
        <Button onClick={onClose} variant="contained" sx={{ flexShrink: 0 }}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
