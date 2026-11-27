#!/usr/bin/env node
/**
 * Scaffold a new brand: node scripts/new-brand.mjs <brand-id> "Display Name" <firebase-project-id>
 * Then: create a Firebase project pinned to europe-west3, enable services, deploy.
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

console.log(`Created brands/${brandId}. Next steps:
1. Create Firebase project "${projectId}" (Blaze plan for functions)
2. Create (default) Firestore DB in europe-west3 FIRST (locks project location), then Storage, then Auth (email+phone)
3. Register a web app → copy config into brands/${brandId}/firebase.ts
4. Add "${brandId}": "${projectId}" to .firebaserc projects
5. Replace brands/${brandId}/theme.css palette + assets/logo.svg
6. BRAND=${brandId} npm run build -w @totalmeat/web
7. firebase deploy --project ${projectId}`);
