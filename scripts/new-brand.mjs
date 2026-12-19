#!/usr/bin/env node
/**
 * Scaffold a new brand: node scripts/new-brand.mjs <brand-id> "Display Name" <firebase-project-id>
 * Then: create a Firebase project pinned to europe-west3, enable services, deploy.
 *
 * Also scaffolds preview/<brand-id>/ — the stakeholder landing mockup — and adds
 * a firebase.json hosting target for it. Create the site + deploy with:
 *   firebase hosting:sites:create <brand-id>-demo
 *   firebase target:apply hosting <brand-id>-demo <brand-id>-demo
 *   firebase deploy --only hosting:<brand-id>-demo
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [brandId, displayName, projectId] = process.argv.slice(2);
if (!brandId || !displayName || !projectId) {
  console.error('usage: node scripts/new-brand.mjs <brand-id> "Display Name" <firebase-project-id>');
  process.exit(1);
}

const src = join('brands', '_template');
const dest = join('brands', brandId);
if (existsSync(dest)) {
  console.error(`brands/${brandId} already exists`);
  process.exit(1);
}

cpSync(src, dest, { recursive: true });

const brandJsonPath = join(dest, 'brand.json');
const brandJson = JSON.parse(readFileSync(brandJsonPath, 'utf8'));
brandJson.brandId = brandId;
brandJson.displayName = displayName;
brandJson.pwa.shortName = displayName;
brandJson.firebaseProjectId = projectId;
writeFileSync(brandJsonPath, JSON.stringify(brandJson, null, 2) + '\n');

// Stakeholder preview mockup — the mockup → approval → real-brand funnel.
const prevSrc = join('preview', '_template');
const prevDest = join('preview', brandId);
if (existsSync(prevSrc) && !existsSync(prevDest)) {
  cpSync(prevSrc, prevDest, { recursive: true });
  for (const file of ['index.html']) {
    const p = join(prevDest, file);
    writeFileSync(
      p,
      readFileSync(p, 'utf8')
        .replaceAll('__DISPLAY_NAME__', displayName)
        .replaceAll('__BRAND_ID__', brandId)
        .replaceAll('__TAGLINE__', brandJson.tagline?.bg ?? displayName),
    );
  }

  // firebase.json hosting target (additive — app target untouched).
  const confPath = 'firebase.json';
  const conf = JSON.parse(readFileSync(confPath, 'utf8'));
  const target = `${brandId}-demo`;
  if (!Array.isArray(conf.hosting)) conf.hosting = [conf.hosting];
  if (!conf.hosting.some((h) => h.target === target)) {
    conf.hosting.push({
      target,
      public: `preview/${brandId}`,
      ignore: ['firebase.json', '**/.*', '**/node_modules/**'],
      headers: [
        {
          source: '**',
          headers: [
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            { key: 'X-Robots-Tag', value: 'noindex' },
          ],
        },
      ],
    });
    writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n');
  }
}

console.log(`Created brands/${brandId} + preview/${brandId}. Next steps:
1. Create Firebase project "${projectId}" (Blaze plan for functions)
2. Create (default) Firestore DB in europe-west3 FIRST (locks project location), then Storage, then Auth (email+phone)
3. Register a web app → copy config into brands/${brandId}/firebase.ts
4. Add "${brandId}": "${projectId}" to .firebaserc projects
5. Replace brands/${brandId}/theme.css palette + assets/logo.svg
6. BRAND=${brandId} npm run build -w @totalmeat/web
7. firebase deploy --project ${projectId}

Stakeholder preview (optional, deploys to the TOTAL-MEAT project — it's just static hosting):
   firebase hosting:sites:create ${brandId}-demo
   firebase target:apply hosting ${brandId}-demo ${brandId}-demo
   firebase deploy --only hosting:${brandId}-demo   → https://${brandId}-demo.web.app`);
