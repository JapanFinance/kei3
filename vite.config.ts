// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { cloudflare, type WorkerConfig } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type PluginOption } from 'vite';

import { changelogDefine } from './changelogDate.ts';
import { generateChangelogAtomFeed } from './src/utils/changelogAtomFeed.ts';
import { CHANGELOG_FEED_PATH } from './src/utils/changelogLinks.ts';
import { parseChangelog } from './src/utils/changelogUtils.ts';

const SITE_ORIGIN = 'https://kei3.japanfinance.org';
const TAKE_HOME_ROUTE = '/take-home/';
const SITEMAP_ROUTES = [TAKE_HOME_ROUTE];
const CHANGELOG_FEED_TITLE = 'Japan Take-Home Pay Calculator — Changelog';
const CHANGELOG_FEED_SUBTITLE =
  'Notable updates, tax law changes, and fixes for the Japan Take-Home Pay Calculator.';

// Vite does not minify index.html, so HTML comments (e.g. the documentation
// block for the inline stale-build probe) would ship to every visitor.
// Removal is repeated until the output stabilizes because deleting a comment
// can join surrounding text into a new "<!--" (CodeQL js/incomplete-multi-
// character-sanitization); a single pass could leave such a comment in place.
const stripHtmlComments = (): PluginOption => ({
  name: 'strip-html-comments',
  apply: 'build',
  transformIndexHtml: html => {
    let previous;
    do {
      previous = html;
      html = html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '');
    } while (html !== previous);
    return html;
  },
});

/**
 * Removes the standalone importmap.json that build.chunkImportMap emits in
 * addition to the copy inlined into index.html. Browsers only use the inline
 * copy, so the file would deploy as a stray servable asset.
 *
 * Removal waits for writeBundle: vite:build-import-analysis consumes the
 * asset during generateBundle, so it cannot be deleted from the bundle there.
 */
const dropImportMapAsset = (): PluginOption => ({
  name: 'drop-import-map-asset',
  apply: 'build',
  writeBundle(outputOptions) {
    rmSync(resolve(outputOptions.dir ?? 'dist', 'importmap.json'), { force: true });
  },
});

/**
 * Computes a script-src source expression for each executable inline script in
 * the built HTML, so the policy can allow them without 'unsafe-inline'.
 *
 * A hash covers the exact script text, so deriving them from the emitted HTML
 * on every build means editing an inline script cannot leave a stale hash
 * behind. A JSON-LD block is data rather than code, so script-src does not
 * apply to it and it is skipped.
 *
 * @param html - The emitted index.html
 * @returns Quoted 'sha256-...' source expressions
 */
const inlineScriptHashes = (html: string): string[] => {
  const scriptTag = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi;
  const hashes: string[] = [];
  for (let match = scriptTag.exec(html); match; match = scriptTag.exec(html)) {
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(match[1] ?? '')) continue;
    const digest = createHash('sha256')
      .update(match[2] ?? '', 'utf8')
      .digest('base64');
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
};

// Empty disables all report directives.
const CSP_REPORT_ENDPOINT =
  'https://o4511773324738560.ingest.us.sentry.io/api/4511773344661504/security/?sentry_key=4126ad22f0024108b9020384ab4b71fc';

// Cloudflare Web Analytics is injected at the edge, into browser requests only:
// a plain curl does not receive the beacon tag, so check for it with a browser
// User-Agent and Accept. The beacon reports to /cdn-cgi/rum on this origin, so
// connect-src needs no entry of its own; were a later version to post to
// cloudflareinsights.com instead, the violation reports would show it.
const CLOUDFLARE_ANALYTICS_SCRIPT = 'https://static.cloudflareinsights.com';

// `vite build --mode preview` retargets the build at the preview Worker, which
// serves a copy of the site for feedback from people outside the project. Only
// the fields naming the deploy target are overridden; compatibility date and
// asset handling still come from wrangler.toml, so the two cannot drift apart.
const PREVIEW_HOST = 'preview.kei3.japanfinance.org';
const applyPreviewWorkerConfig = (config: WorkerConfig): void => {
  config.name = 'kei3-preview';
  // Routes must be assigned over rather than returned: the plugin merges a
  // returned object into the file config, concatenating the two arrays, which
  // would attach the production custom domain to the preview Worker.
  // Declaring the domain at all means deploying recreates the route and its
  // DNS record, so taking the preview down is just deleting them again.
  config.routes = [{ pattern: PREVIEW_HOST, custom_domain: true }];
  // Production also answers on workers.dev because CI audits that host as the
  // Lighthouse baseline. The preview has no such role, so it gets exactly one
  // entry point, and removing that domain takes it fully offline.
  config.workers_dev = false;
  config.preview_urls = false;
};

// CSP is emitted once per deployed environment, host-scoped, so each carries a
// distinct Sentry environment tag and a request matches exactly one rule. Every
// host is listed in every build: a rule for a host that build never serves is
// inert, and keeping one list means the preview cannot ship a weaker policy.
const CSP_ENVIRONMENTS = [
  { host: 'https://kei3.japanfinance.org/*', sentryEnvironment: 'production' },
  { host: `https://${PREVIEW_HOST}/*`, sentryEnvironment: 'preview' },
  { host: 'https://:version.:subdomain.workers.dev/*', sentryEnvironment: 'staging' },
];

/**
 * Appends Content-Security-Policy, Permissions-Policy,
 * Cross-Origin-Opener-Policy, and Cross-Origin-Resource-Policy to the _headers
 * file copied from public/, hashing the built take-home/index.html for script-src.
 *
 * One CSP rule is written per entry in {@link CSP_ENVIRONMENTS}, so each
 * deployed host reports under its own Sentry environment. The remaining
 * security headers are host-independent and apply to every path.
 *
 * @param options - Plugin configuration
 * @param options.cspReportOnly - Deliver as Content-Security-Policy-Report-Only,
 *   which observes violations without blocking, and drop the directives such a
 *   policy ignores (default: false)
 * @param options.reportEndpoint - Violation collector URL; empty omits every
 *   reporting directive and header
 */
const securityHeaders = ({
  cspReportOnly = false,
  reportEndpoint,
}: {
  cspReportOnly?: boolean;
  reportEndpoint: string;
}): PluginOption => ({
  name: 'security-headers',
  apply: 'build',
  writeBundle(outputOptions) {
    const outDir = resolve(outputOptions.dir ?? 'dist');
    const headersPath = resolve(outDir, '_headers');
    const indexPath = resolve(outDir, 'take-home/index.html');

    const scriptSrc = [
      "'self'",
      CLOUDFLARE_ANALYTICS_SCRIPT,
      ...inlineScriptHashes(readFileSync(indexPath, 'utf8')),
    ].join(' ');
    const cspField = cspReportOnly
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy';

    // Report ingest host must be in connect-src (or default-src), otherwise
    // the browser blocks the report submission and the collector silently
    // receives nothing.
    const reportOrigin = reportEndpoint ? new URL(reportEndpoint).origin : '';
    const connectSrc = reportOrigin ? `connect-src 'self' ${reportOrigin}` : "connect-src 'self'";

    const cspFor = (reportUrl: string): string =>
      [
        "default-src 'none'",
        "base-uri 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
        "img-src 'self'",
        // emotion (MUI) inserts <style> rules whose content varies per render,
        // so they cannot be hashed, and a nonce would need per-request HTML
        // that static-asset serving cannot produce.
        "style-src 'self' 'unsafe-inline'",
        `script-src ${scriptSrc}`,
        connectSrc,
        // upgrade-insecure-requests is silently ignored in a report-only policy,
        // and the browser logs a console warning
        cspReportOnly ? null : 'upgrade-insecure-requests',
        // report-to is the current Reporting API; report-uri is the legacy
        // mechanism still needed by browsers that have not implemented report-to.
        reportUrl ? 'report-to csp-endpoint' : null,
        reportUrl ? `report-uri ${reportUrl}` : null,
      ]
        .filter(Boolean)
        .join('; ');

    const reportUrlFor = (env: string): string =>
      reportEndpoint ? `${reportEndpoint}&sentry_environment=${env}` : '';

    // Opt out of browser features the calculator never uses, so a future
    // injected script cannot silently reach for them.
    const permissionsPolicy = [
      'accelerometer',
      'autoplay',
      'bluetooth',
      'browsing-topics',
      'camera',
      'display-capture',
      'encrypted-media',
      'geolocation',
      'gyroscope',
      'hid',
      'magnetometer',
      'microphone',
      'midi',
      'payment',
      'picture-in-picture',
      'serial',
      'usb',
      'xr-spatial-tracking',
    ]
      .map(feature => `${feature}=()`)
      .join(', ');

    const envBlocks = CSP_ENVIRONMENTS.map(({ host, sentryEnvironment }) => {
      const reportUrl = reportUrlFor(sentryEnvironment);
      return [
        host,
        `  ${cspField}: ${cspFor(reportUrl)}`,
        reportUrl
          ? `  Report-To: {"group":"csp-endpoint","max_age":10886400,"endpoints":[{"url":"${reportUrl}"}],"include_subdomains":true}`
          : null,
        reportUrl ? `  Reporting-Endpoints: csp-endpoint="${reportUrl}"` : null,
      ]
        .filter(Boolean)
        .join('\n');
    });

    const sharedSecurityBlock = [
      '# Security headers. The Content-Security-Policy script-src hashes are',
      '# regenerated from the emitted take-home/index.html on every build by the',
      '# security-headers plugin in vite.config.',
      '/*',
      `  Permissions-Policy: ${permissionsPolicy}`,
      // Isolate the browsing context group from cross-origin popups/windows
      // (XS-Leaks defense) and block third-party sites from embedding assets.
      '  Cross-Origin-Opener-Policy: same-origin',
      '  Cross-Origin-Resource-Policy: same-origin',
    ].join('\n');

    const block = [sharedSecurityBlock, ...envBlocks].join('\n\n');
    writeFileSync(headersPath, `${readFileSync(headersPath, 'utf8').trimEnd()}\n\n${block}\n`);
  },
});

// Vendor chunk strategy, chosen by measuring builds (Brotli bytes per load
// wave, re-download cost after a deploy, and throttled Lighthouse traces)
// against rolldown's automatic splitting and several alternatives. Manual
// grouping keeps vendor code out of app chunks, so the large, rarely-changing
// vendor chunks keep their hashes (and stay immutable-cached) across app-code
// deploys; automatic splitting instead places react-dom in the entry chunk
// and MUI inside app chunks, making a typical deploy re-download most of the
// bundle. react and charts get dedicated groups so their bytes have cache
// lifetimes independent of the more frequently updated MUI-dominated rest.
//
// The remaining vendor modules are split by when they are first needed:
// - vendor-eager: statically reachable from the entry, so downloaded and
//   evaluated before the loading screen (Root's Suspense fallback) can paint.
// - vendor-deferred: reachable only through a dynamic import; it loads with
//   the first lazy chunk that needs it, fetched in parallel via that chunk's
//   preload list, and can never delay first paint — the entry cannot
//   statically import it, so index.html can never modulepreload it.
// Matching Rolldown's `$initial` tag lets the bundler classify from the live
// static entry chain after tree-shaking, avoiding pre-shake barrel re-exports
// (such as unused helpers in @mui/material/styles, @mui/material/utils, and
// @mui/system) that a raw importer walk would pull into vendor-eager, while
// still deriving the split automatically from the module graph.

// Groups are matched in order; a module claimed by an earlier group is
// excluded from later ones.
const codeSplitting = {
  groups: [
    {
      name: 'react',
      test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
    },
    {
      name: 'charts',
      test: /node_modules[\\/](chart\.js|react-chartjs-2|@kurkle)[\\/]/,
    },
    {
      name: 'vendor-eager',
      test: /node_modules/,
      tags: ['$initial' as const],
      // Only claim the entry-chain modules themselves; let the fallback group
      // capture deferred dependencies rather than pulling through un-shaken edges.
      includeDependenciesRecursively: false,
    },
    {
      name: 'vendor-deferred',
      test: /node_modules/,
      includeDependenciesRecursively: false,
    },
  ],
};

const devRootRedirect = (): PluginOption => ({
  name: 'dev-root-redirect',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === '/' || req.url?.startsWith('/?')) {
        const query = req.url.slice(1);
        res.writeHead(307, { Location: `/take-home/${query}` });
        res.end();
        return;
      }
      next();
    });
  },
});

/**
 * Generates sitemap.xml and robots.txt for the configured routes while
 * preserving exact trailing slashes (unlike vite-plugin-sitemap, which strips
 * them).
 */
const sitemapAndRobots = (origin: string, routes: readonly string[]): PluginOption => ({
  name: 'sitemap-and-robots',
  transformIndexHtml: () => [
    {
      tag: 'link',
      injectTo: 'head',
      attrs: {
        rel: 'sitemap',
        type: 'application/xml',
        title: 'Sitemap',
        href: '/sitemap.xml',
      },
    },
  ],
  writeBundle(outputOptions) {
    const outDir = resolve(outputOptions.dir ?? 'dist');
    const lastmod = new Date().toISOString();
    const urls = routes
      .map(
        route =>
          `<url><loc>${new URL(route, origin).href}</loc><lastmod>${lastmod}</lastmod></url>`,
      )
      .join('');
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
    writeFileSync(resolve(outDir, 'sitemap.xml'), sitemap);
    writeFileSync(
      resolve(outDir, 'robots.txt'),
      `Sitemap: ${new URL('/sitemap.xml', origin).href}\n`,
    );
  },
});

/**
 * Generates the RFC 4287 Atom 1.0 changelog feed at build time, serves it live
 * during `vite dev`, sets its RFC 4287 media type in `vite preview`, and
 * injects the `<link rel="alternate">` autodiscovery tag into HTML.
 */
const changelogAtomFeed = ({
  origin,
  feedPath,
  pagePath,
  title,
  subtitle,
}: {
  origin: string;
  feedPath: string;
  pagePath: string;
  title: string;
  subtitle: string;
}): PluginOption => {
  const buildFeedXml = (): string =>
    generateChangelogAtomFeed(parseChangelog(readFileSync('CHANGELOG.md', 'utf8')), {
      siteOrigin: origin,
      feedPath,
      pagePath,
      title,
      subtitle,
      authorName: 'JapanFinance',
      iconPath: '/apple-touch-icon.png',
    });

  return {
    name: 'changelog-atom-feed',
    transformIndexHtml: () => [
      {
        tag: 'link',
        injectTo: 'head',
        attrs: {
          rel: 'alternate',
          type: 'application/atom+xml',
          title,
          href: new URL(feedPath, origin).href,
        },
      },
    ],
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname === feedPath && (req.method === 'GET' || req.method === 'HEAD')) {
          const xml = buildFeedXml();
          res.writeHead(200, { 'Content-Type': 'application/atom+xml; charset=utf-8' });
          res.end(req.method === 'HEAD' ? undefined : xml);
          return;
        }
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname === feedPath) {
          res.setHeader('Content-Type', 'application/atom+xml; charset=utf-8');
        }
        next();
      });
    },
    writeBundle(outputOptions) {
      const outDir = resolve(outputOptions.dir ?? 'dist');
      const outputPath = resolve(outDir, feedPath.replace(/^\/+/, ''));
      mkdirSync(dirname(outputPath), { recursive: true });
      writeFileSync(outputPath, buildFeedXml(), 'utf8');
    },
  };
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  define: changelogDefine(),
  plugins: [
    cloudflare(mode === 'preview' ? { config: applyPreviewWorkerConfig } : undefined),
    devRootRedirect(),
    stripHtmlComments(),
    dropImportMapAsset(),
    securityHeaders({ reportEndpoint: CSP_REPORT_ENDPOINT }),
    react(),
    sitemapAndRobots(SITE_ORIGIN, SITEMAP_ROUTES),
    changelogAtomFeed({
      origin: SITE_ORIGIN,
      feedPath: CHANGELOG_FEED_PATH,
      pagePath: TAKE_HOME_ROUTE,
      title: CHANGELOG_FEED_TITLE,
      subtitle: CHANGELOG_FEED_SUBTITLE,
    }),
    mode === 'analyze'
      ? (visualizer({
          filename: 'dist/stats.html',
          open: true,
          gzipSize: true,
          brotliSize: true,
        }) as PluginOption)
      : null,
  ],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    // Chunks reference each other through stable ids resolved by an import
    // map in index.html, so a deploy re-downloads only the chunks whose own
    // modules changed instead of every chunk that imports them.
    chunkImportMap: true,
    sourcemap: true,
    rolldownOptions: {
      input: {
        'take-home': resolve(import.meta.dirname, 'take-home/index.html'),
      },
      // Emit Rolldown's Markdown/JSON build report to
      // node_modules/.rolldown/report/dist/ only in analyze mode so default
      // builds stay free of report-collection overhead.
      ...(mode === 'analyze' ? { devtools: { mode: 'report' as const } } : {}),
      output: {
        codeSplitting,
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client'],
  },
}));
