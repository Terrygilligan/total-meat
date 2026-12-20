#!/usr/bin/env node
/**
 * Build a brand's web bundle into its own dist dir.
 *   node scripts/build-brand.mjs goliamo-vranovo   → apps/web/dist-goliamo-vranovo
 * Total-meat keeps the default `dist` via npm run build; other brands get
 * dist-<brandId> so a full `firebase deploy` can release multiple hosting
 * targets from one repo without builds clobbering each other.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const [brandId] = process.argv.slice(2);
if (!brandId) {
  console.error('usage: node scripts/build-brand.mjs <brand-id>');
  process.exit(1);
}
if (!existsSync(join(root, 'brands', brandId))) {
  console.error(`brands/${brandId} does not exist`);
  process.exit(1);
}

const outDir = brandId === 'total-meat' ? 'dist' : `dist-${brandId}`;
const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const r = spawnSync(process.execPath, [vite, 'build', '--outDir', outDir], {
  cwd: join(root, 'apps', 'web'),
  env: { ...process.env, BRAND: brandId },
  stdio: 'inherit',
});
process.exit(r.status ?? 1);
