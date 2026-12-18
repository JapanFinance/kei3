// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { defineConfig } from 'cf/config';

const PRODUCTION_HOST = 'kei3.japanfinance.org';
const PREVIEW_HOST = 'preview.kei3.japanfinance.org';

// `vite build --mode preview` retargets the build at the shared preview Worker,
// which serves a copy of the site for feedback from people outside the project.
export default defineConfig(({ mode }) => {
  const isSharedPreview = mode === 'preview';

  return {
    worker: {
      name: isSharedPreview ? 'kei3-preview' : 'kei3',
      compatibilityDate: '2026-12-18',
      // Declaring the domain means deploying recreates the route and its DNS
      // record, so taking the preview down is just deleting them again.
      domains: [isSharedPreview ? PREVIEW_HOST : PRODUCTION_HOST],
      // Serve deployed main on kei3.ts6081.workers.dev as well: CI audits it as
      // the Lighthouse baseline, in the same environment class as the per-PR
      // preview URLs (no zone-level layer such as the injected bot-detection
      // script), so pull requests can diff their preview metrics against main
      // apples-to-apples. public/_headers serves every workers.dev host with
      // X-Robots-Tag: noindex, so this second route is not indexed;
      // kei3.japanfinance.org stays canonical.
      // The shared preview has no such role, so it gets exactly one entry
      // point, and removing that domain takes it fully offline.
      workersDev: !isSharedPreview,
      previewUrls: !isSharedPreview,
      assets: {
        notFoundHandling: '404-page',
      },
    },
  };
});
