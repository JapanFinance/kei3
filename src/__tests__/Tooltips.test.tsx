// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import useMediaQuery from '@mui/material/useMediaQuery';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DetailedTooltip, SimpleTooltip } from '../components/ui/Tooltips';

const mockMediaQueries = ({ touch, narrow }: { touch: boolean; narrow: boolean }) => {
  vi.mocked(useMediaQuery).mockImplementation(query => {
    const q = String(query);
    if (q.includes('hover: none')) {
      return touch;
    }
    if (q.includes('max-width')) {
      return narrow;
    }
    return false;
  });
};

describe('Tooltips', () => {
  afterEach(() => {
    vi.mocked(useMediaQuery).mockImplementation(() => false);
  });

  describe('touch devices (dialog mode)', () => {
    it('renders SimpleTooltip dialog content with 0.85rem font size on narrow viewports', async () => {
      const user = userEvent.setup();
      mockMediaQueries({ touch: true, narrow: true });

      render(<SimpleTooltip>Brief explanation</SimpleTooltip>);
      await user.click(screen.getByRole('button', { name: 'More information' }));

      const dialog = screen.getByRole('dialog');
      const content = dialog.querySelector('.MuiDialogContent-root');

      expect(content).toHaveTextContent('Brief explanation');
      expect(content).toHaveStyle({ fontSize: '13.6px' });
    });

    it('renders DetailedTooltip dialog content with title and 0.85rem font size on narrow viewports', async () => {
      const user = userEvent.setup();
      mockMediaQueries({ touch: true, narrow: true });

      render(
        <DetailedTooltip title="Tax Details">
          <div>Detailed breakdown</div>
        </DetailedTooltip>,
      );
      await user.click(screen.getByRole('button', { name: 'More information' }));

      const dialog = screen.getByRole('dialog');
      const content = dialog.querySelector('.MuiDialogContent-root');

      expect(screen.getByText('Tax Details')).toBeInTheDocument();
      expect(content).toHaveTextContent('Detailed breakdown');
      expect(content).toHaveStyle({ fontSize: '13.6px' });
    });

    it('renders touch dialog content with 1rem font size on wide viewports', async () => {
      const user = userEvent.setup();
      mockMediaQueries({ touch: true, narrow: false });

      render(
        <DetailedTooltip title="Tax Details">
          <div>Wide touch content</div>
        </DetailedTooltip>,
      );
      await user.click(screen.getByRole('button', { name: 'More information' }));

      const dialog = screen.getByRole('dialog');
      const content = dialog.querySelector('.MuiDialogContent-root');

      expect(content).toHaveStyle({ fontSize: '16px' });
    });
  });

  describe('pointer devices (hover tooltip mode)', () => {
    it('does not open a dialog on click and applies 0.85rem font size on narrow viewports', async () => {
      const user = userEvent.setup();
      mockMediaQueries({ touch: false, narrow: true });

      render(<SimpleTooltip>Hover explanation</SimpleTooltip>);
      const trigger = screen.getByRole('button', { name: 'More information' });
      await user.click(trigger);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.hover(trigger);
      const tooltipText = await screen.findByText('Hover explanation');

      expect(tooltipText).toHaveStyle({ fontSize: '13.6px' });
    });

    it('applies 1rem font size to hover tooltip content on wide viewports', async () => {
      const user = userEvent.setup();
      mockMediaQueries({ touch: false, narrow: false });

      render(
        <DetailedTooltip title="Wide Title">
          <div>Wide hover content</div>
        </DetailedTooltip>,
      );

      await user.hover(screen.getByRole('button', { name: 'More information' }));
      const tooltipText = await screen.findByText('Wide hover content');

      expect(tooltipText.parentElement).toHaveStyle({ fontSize: '16px' });
    });
  });
});
