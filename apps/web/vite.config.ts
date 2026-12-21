import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRAND = process.env.BRAND || 'total-meat';
const brandDir = path.resolve(__dirname, `../../brands/${BRAND}`);

if (!fs.existsSync(brandDir)) {
  throw new Error(`Brand folder not found: ${brandDir} (set BRAND env var)`);
}

const brand = JSON.parse(
  fs.readFileSync(path.join(brandDir, 'brand.json'), 'utf8'),
) as {
  displayName: string;
  tagline: Record<string, string>;
  defaultLocale: string;
  firebaseProjectId: string;
  pwa: { themeColor: string; backgroundColor: string; shortName: string };
  cfBeaconToken?: string;
  fonts?: string[];
  hero?: { image?: string };
};

const siteUrl = `https://${brand.firebaseProjectId}.web.app`;
const tagline = brand.tagline[brand.defaultLocale] ?? brand.displayName;

const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /checkout
Disallow: /cart
Disallow: /orders
Disallow: /profile
Disallow: /order-success

Sitemap: ${siteUrl}/sitemap.xml
`;

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${siteUrl}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;

let resolvedOutDir = path.resolve(__dirname, 'dist');

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: brand.displayName,
        short_name: brand.pwa.shortName,
        description: brand.displayName,
        theme_color: brand.pwa.themeColor,
        background_color: brand.pwa.backgroundColor,
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/brand/logo.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Firebase Auth serves /__/auth/handler etc. on this origin — the SW
        // must not answer those navigations with index.html (breaks popups).
        navigateFallbackDenylist: [/^\/__\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'product-images',
              expiration: { maxEntries: 200, maxAgeSeconds: 86400 },
            },
          },
        ],
      },
    }),
    // Per-brand SEO meta injection (title, description, og).
    {
      name: 'brand-seo',
      transformIndexHtml(html) {
        // Cloudflare RUM beacon — needed for gray-clouded sites (Firebase-hosted).
        const beacon = brand.cfBeaconToken
          ? `\n    <script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token":"${brand.cfBeaconToken}"}'></script>`
          : '';
        // Brand webfonts as parallel <link>s (not CSS @import — that serializes
        // font discovery behind the CSS download and delays first paint).
        const fonts = (brand.fonts ?? [])
          .map(
            (href) =>
              `\n    <link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    <link rel="stylesheet" href="${href}" />`,
          )
          .join('');
        // LCP image is client-rendered — preload it so discovery doesn't wait
        // for the JS bundle to boot. fetchpriority=high matches the <img>.
        const heroPreload = brand.hero?.image
          ? `\n    <link rel="preload" as="image" href="${brand.hero.image}" fetchpriority="high" />`
          : '';
        return html
          .replace(/<title>.*?<\/title>/, `${fonts}${heroPreload}\n    <title>${brand.displayName}</title>`)
          .replace('</body>', `${beacon}\n  </body>`)
          .replace(
            '<meta name="theme-color"',
            `<meta name="description" content="${tagline}" />\n    <meta property="og:title" content="${brand.displayName}" />\n    <meta property="og:description" content="${tagline}" />\n    <meta property="og:type" content="website" />\n    <meta property="og:url" content="${siteUrl}/" />\n    <meta property="og:image" content="${siteUrl}/brand/logo.svg" />\n    <link rel="canonical" href="${siteUrl}/" />\n    <meta name="theme-color"`,
          );
      },
    },
    // Serve brand assets (logo, icons) under /brand/ in dev; copy at build.
    // Also serves robots.txt + sitemap.xml generated from the brand config.
    {
      name: 'brand-assets',
      configResolved(config) {
        resolvedOutDir = config.build.outDir;
      },
      configureServer(server) {
        server.middlewares.use('/brand', (req, res, next) => {
          const rel = req.url?.split('?')[0] ?? '';
          const file = path.join(brandDir, 'assets', rel);
          if (fs.existsSync(file) && fs.statSync(file).isFile()) {
            res.setHeader(
              'Content-Type',
              file.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream',
            );
            fs.createReadStream(file).pipe(res);
            return;
          }
          next();
        });
        for (const [route, body] of [
          ['/robots.txt', robotsTxt],
          ['/sitemap.xml', sitemapXml],
        ]) {
          server.middlewares.use(route, (_req, res) => {
            res.setHeader('Content-Type', 'text/plain');
            res.end(body);
          });
        }
      },
      closeBundle() {
        const out = path.join(resolvedOutDir, 'brand');
        fs.mkdirSync(out, { recursive: true });
        const assetsDir = path.join(brandDir, 'assets');
        if (fs.existsSync(assetsDir)) {
          for (const f of fs.readdirSync(assetsDir)) {
            fs.copyFileSync(path.join(assetsDir, f), path.join(out, f));
          }
        }
        fs.writeFileSync(path.join(resolvedOutDir, 'robots.txt'), robotsTxt);
        fs.writeFileSync(path.join(resolvedOutDir, 'sitemap.xml'), sitemapXml);
      },
    },
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@brand': brandDir,
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Framework vendor chunks — change rarely, cache forever.
          if (id.includes('node_modules')) {
            if (id.includes('react-router') || id.includes('@remix-run')) {
              return 'vendor-router';
            }
            if (
              id.includes('/react-dom/') ||
              id.includes('/react/') ||
              id.includes('/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('i18next')) {
              return 'vendor-i18n';
            }
          }
        },
      },
    },
  },
});
