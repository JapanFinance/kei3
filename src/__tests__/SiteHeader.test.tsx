// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import SiteHeader, { SITE_TITLE } from '../components/SiteHeader';

describe('SiteHeader', () => {
  it('renders the kei3 logo image to the left of the heading title', () => {
    const { container } = render(<SiteHeader title={SITE_TITLE} />);

    const logo = container.querySelector('img');
    const heading = screen.getByRole('heading', { level: 1, name: SITE_TITLE });

    expect(logo).toBeInTheDocument();
    expect(logo).toHaveAttribute('src', '/favicon.svg');
    expect(logo).toHaveAttribute('alt', '');
    expect(logo).toHaveAttribute('width', '32');
    expect(logo).toHaveAttribute('height', '32');
    expect(logo!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
