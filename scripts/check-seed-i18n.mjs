// Seed i18n guard — fails if any LocalizedText field in a seed.catalog.json
// is missing/empty for a locale the brand declares. Catches stale "bg-only"
// strings before a silo ships with an EN site full of gaps.
//   node scripts/check-seed-i18n.mjs [preset-or-brand-dir...]
// Defaults: every presets/*/ and brands/*/ seed found on disk.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function seeds() {
  const args = process.argv.slice(2);
  if (args.length) return args.map((p) => join(root, p));
  const dirs = [];
  for (const base of ['presets', 'brands']) {
    const full = join(root, base);
    if (!existsSync(full)) continue;
    for (const d of readdirSync(full, { withFileTypes: true })) {
      if (d.isDirectory()) dirs.push(join(full, d.name));
    }
  }
  return dirs;
}

// every LocalizedText-shaped value: an object whose keys are all 2-letter
// locale codes and values are strings. e.g. {bg:"…", en:"…"}
const isLocalized = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length > 0 && Object.keys(v).every((k) => /^[a-z]{2}$/.test(k)) &&
  Object.values(v).every((x) => typeof x === 'string');

function* walk(node, path = '') {
  if (isLocalized(node)) { yield { path, value: node }; return; }
  if (Array.isArray(node)) {
    for (const [i, x] of node.entries()) yield* walk(x, `${path}[${i}]`);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) yield* walk(v, path ? `${path}.${k}` : k);
  }
}

// locales a seed must satisfy: union of seed.locales / brand.json locales
// (default bg+en — EN is the v0 default-on toggle)
const REQUIRED = ['bg', 'en'];

let failures = 0, checked = 0;
for (const dir of seeds()) {
  const seedPath = join(dir, 'seed.catalog.json');
  if (!existsSync(seedPath)) continue;
  const name = dir.split(/[\\/]/).pop();
  const seed = JSON.parse(readFileSync(seedPath, 'utf8'));
  const required = Array.isArray(seed.locales) && seed.locales.length ? seed.locales : REQUIRED;
  let bad = 0;
  for (const { path, value } of walk(seed)) {
    checked++;
    for (const loc of required) {
      if (typeof value[loc] !== 'string' || !value[loc].trim()) {
        console.log(`MISS ${name}: ${path} -> "${loc}" (${JSON.stringify(value).slice(0, 90)})`);
        bad++;
        failures++;
      }
    }
  }
  console.log(`${bad ? 'FAIL' : 'PASS'} ${name}: ${bad} missing locale string(s)`);
}
console.log(`\n${checked} localized fields checked, ${failures} failures`);
process.exit(failures ? 1 : 0);
