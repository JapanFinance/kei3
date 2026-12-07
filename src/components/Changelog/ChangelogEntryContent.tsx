// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import { alpha, type Theme } from '@mui/material/styles';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

import {
  CHANGELOG_CATEGORY_LABELS,
  getChangelogEntryCategories,
  parseInlineMarkdown,
  type ChangelogCategory,
  type ChangelogEntry,
  type ChangelogListItem,
  type ChangelogTableBlock,
} from '../../utils/changelogUtils';

type CategoryPaletteKey = 'success' | 'info' | 'warning' | 'secondary' | 'error';

export const CATEGORY_META: Record<
  ChangelogCategory,
  { label: string; paletteKey: CategoryPaletteKey | null }
> = {
  new: { label: CHANGELOG_CATEGORY_LABELS.new, paletteKey: 'success' },
  updated: { label: CHANGELOG_CATEGORY_LABELS.updated, paletteKey: 'info' },
  fixed: { label: CHANGELOG_CATEGORY_LABELS.fixed, paletteKey: 'warning' },
  deprecated: { label: CHANGELOG_CATEGORY_LABELS.deprecated, paletteKey: 'secondary' },
  removed: { label: CHANGELOG_CATEGORY_LABELS.removed, paletteKey: null },
  security: { label: CHANGELOG_CATEGORY_LABELS.security, paletteKey: 'error' },
};

export function CategoryBadge({ category }: { category: ChangelogCategory }) {
  const { label, paletteKey } = CATEGORY_META[category];

  return (
    <Chip
      component="span"
      label={label}
      size="small"
      sx={(theme: Theme) => {
        const tone = paletteKey
          ? {
              bgcolor: alpha(theme.palette[paletteKey].main, 0.12),
              color: `${paletteKey}.dark`,
              ...theme.applyStyles('dark', {
                bgcolor: alpha(theme.palette[paletteKey].main, 0.22),
                color: `${paletteKey}.light`,
              }),
            }
          : {
              bgcolor: 'action.selected',
              color: 'text.primary',
            };

        return {
          ...tone,
          fontWeight: 600,
          fontSize: '0.72rem',
          height: 22,
          borderRadius: 1,
          '& .MuiChip-label': {
            px: 1,
          },
        };
      }}
    />
  );
}

function renderInlineTokens(text: string): ReactNode[] {
  return parseInlineMarkdown(text).map((token, index) => {
    switch (token.type) {
      case 'text':
        return token.value;
      case 'bold':
        return <strong key={index}>{token.value}</strong>;
      case 'code':
        return (
          <Box
            key={index}
            component="code"
            sx={{
              fontFamily: 'monospace',
              fontSize: '0.85em',
              px: 0.5,
              py: 0.1,
              borderRadius: 0.5,
              bgcolor: 'action.hover',
            }}
          >
            {token.value}
          </Box>
        );
      case 'link': {
        const needsPdfLabel = token.isPdf && !/\bpdf\b/i.test(token.label);
        return (
          <Link
            key={index}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            sx={{ color: 'primary.main', textDecoration: 'underline' }}
          >
            {token.label}
            {needsPdfLabel ? ' (PDF)' : ''}
            <OpenInNewIcon
              aria-hidden="true"
              sx={{ fontSize: '0.85em', ml: 0.35, verticalAlign: '-0.12em' }}
            />
          </Link>
        );
      }
    }
  });
}

function ChangelogList({ items, depth = 0 }: { items: ChangelogListItem[]; depth?: number }) {
  const listStyleType = depth === 0 ? 'disc' : depth === 1 ? 'circle' : 'square';

  return (
    <Box
      component="ul"
      sx={{
        m: 0,
        mt: depth > 0 ? 0.5 : 0,
        pl: 2.25,
        listStyleType,
        display: 'flex',
        flexDirection: 'column',
        gap: depth > 0 ? 0.5 : 0.75,
        color: 'text.primary',
      }}
    >
      {items.map((item, idx) => (
        <Box
          key={idx}
          component="li"
          sx={{
            color: 'text.primary',
            typography: 'body2',
            lineHeight: 1.65,
          }}
        >
          {renderInlineTokens(item.text)}
          {item.children && item.children.length > 0 && (
            <ChangelogList items={item.children} depth={depth + 1} />
          )}
        </Box>
      ))}
    </Box>
  );
}

function ChangelogTable({ block }: { block: ChangelogTableBlock }) {
  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
      }}
    >
      <Table
        size="small"
        sx={{
          '& th, & td': {
            py: 0.75,
            px: 1.25,
            fontSize: '0.8125rem',
            lineHeight: 1.5,
            borderColor: 'divider',
          },
          '& th': {
            fontWeight: 600,
            bgcolor: 'action.hover',
            whiteSpace: 'nowrap',
          },
          '& td': {
            fontVariantNumeric: 'tabular-nums',
          },
          '& tbody tr:last-child td': {
            borderBottom: 0,
          },
        }}
      >
        <TableHead>
          <TableRow>
            {block.headers.map((header, colIdx) => (
              <TableCell key={colIdx} align={block.alignments[colIdx] ?? 'left'}>
                {renderInlineTokens(header)}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {block.rows.map((row, rowIdx) => (
            <TableRow key={rowIdx}>
              {row.map((cell, colIdx) => (
                <TableCell key={colIdx} align={block.alignments[colIdx] ?? 'left'}>
                  {renderInlineTokens(cell)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function EntryBody({
  entry,
  filterCategory = 'all',
  hideSingleCategoryBadge = false,
}: {
  entry: ChangelogEntry;
  filterCategory?: ChangelogCategory | 'all';
  hideSingleCategoryBadge?: boolean;
}) {
  const categories =
    filterCategory !== 'all'
      ? entry.sections[filterCategory]?.length
        ? [filterCategory]
        : []
      : getChangelogEntryCategories(entry);

  if (categories.length === 0) return null;

  const showCategoryBlockChrome = categories.length > 1 || !hideSingleCategoryBadge;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {categories.map(category => {
        const blocks = entry.sections[category];
        if (!blocks || blocks.length === 0) return null;

        const { paletteKey } = CATEGORY_META[category];
        const firstBlock = blocks[0];
        const isSingleFlatBullet =
          blocks.length === 1 &&
          firstBlock?.type === 'list' &&
          firstBlock.items.length === 1 &&
          !firstBlock.items[0]?.children?.length;

        return (
          <Box
            key={category}
            sx={(theme: Theme) =>
              showCategoryBlockChrome
                ? {
                    borderLeft: '3px solid',
                    borderColor: paletteKey ? theme.palette[paletteKey].main : 'divider',
                    pl: 1.5,
                  }
                : {}
            }
          >
            {showCategoryBlockChrome && (
              <Box sx={{ mb: 0.75 }}>
                <CategoryBadge category={category} />
              </Box>
            )}

            {isSingleFlatBullet && firstBlock.items[0] ? (
              <Typography variant="body2" sx={{ color: 'text.primary', lineHeight: 1.65 }}>
                {renderInlineTokens(firstBlock.items[0].text)}
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                {blocks.map((block, idx) => {
                  switch (block.type) {
                    case 'paragraph':
                      return (
                        <Typography
                          key={idx}
                          variant="body2"
                          sx={{ color: 'text.primary', lineHeight: 1.65 }}
                        >
                          {renderInlineTokens(block.text)}
                        </Typography>
                      );
                    case 'list':
                      return <ChangelogList key={idx} items={block.items} />;
                    case 'table':
                      return <ChangelogTable key={idx} block={block} />;
                  }
                })}
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
