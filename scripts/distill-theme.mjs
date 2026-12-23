// Distill a Stitch preset's embedded design system into a theme-draft.css.
// Stitch writes a full Material-style tailwind config into each mockup
// (<script id="tailwind-config">) — named colors, fontFamily, radii. This
// maps them onto the platform's theme.css token contract so a generated
// look becomes a real brand theme without eyeballing.
//
//   node scripts/distill-theme.mjs [preset ...]     (default: all presets/*)
//
// Output: presets/<slug>/theme-draft.css — drop-in brands/<brand>/theme.css
// (font families reference Google Fonts names; self-host the .woff2 under
// brands/<brand>/assets/fonts/ per the tracker-disclosure rule before ship).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PRESETS = join(root, 'presets');

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function extractDesign(html) {
  const m = html.match(/theme:\s*\{[\s\S]*?extend:\s*\{([\s\S]*?)\}\s*,?\s*\}/);
  if (!m) return null;
  const block = m[1];
  const grab = (key) => {
    const k = block.match(new RegExp(key + ":\\s*\\{([\\s\\S]*?)\\}"));
    return k ? k[1] : '';
  };
  const pairs = (src) =>
    Object.fromEntries(
      [...src.matchAll(/'([a-z-]+)':\s*'([^']+)'/gi)]
        // older mockups namespace scheme colors: light-primary/dark-surface…
        .map(([, k, v]) => [k.toLowerCase().replace(/^(light|dark)-/, ''), v]),
    );
  const fonts = (src) =>
    Object.fromEntries(
      [...src.matchAll(/'([a-z-]+)':\s*\[\s*'?"?([^'",\]]+)"?'?/gi)].map(([, k, v]) => [k.toLowerCase(), v.trim()]),
    );
  const colors = pairs(grab('colors'));
  const fontFamily = fonts(grab('fontFamily'));
  // tailwind allows unquoted keys ('sm' or sm:)
  const radii = Object.fromEntries(
    [...grab('borderRadius').matchAll(/(?:'([a-z]+)'|([a-z]+)):\s*'([^']+)'/gi)]
      .map(([, a, b, v]) => [(a || b).toLowerCase(), v]),
  );
  return { colors, fontFamily, radii };
}

function darken(hex, f = 0.82) {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
  const d = (v) => Math.round(v * f).toString(16).padStart(2, '0');
  return '#' + d(r) + d(g) + d(b);
}

const pick = (c, ...names) => names.map((n) => c[n]).find(Boolean);

function emit(slug, { colors: c, fontFamily: f, radii: r }) {
  const bg = pick(c, 'background', 'surface') || '#ffffff';
  const ink = pick(c, 'on-surface', 'on-background') || '#1c1917';
  const sunken = pick(c, 'surface-container-low', 'surface-variant') || '#f7f5f1';
  const hover = pick(c, 'surface-container', 'surface-container-high') || sunken;
  const primary = pick(c, 'primary') || '#a32433';
  const secondary = pick(c, 'secondary');
  const error = pick(c, 'error') || '#b3261e';
  const line = pick(c, 'outline-variant') || '#e9e3d9';
  const lineStrong = pick(c, 'outline') || '#d7cfc2';
  const display = f['display'] || f['headline'] || 'inherit';
  const body = f['body'] || f['label'] || 'inherit';
  const fontList = [...new Set([display, body].filter((x) => x && x !== 'inherit'))];
  return `/**
 * ${slug} — distilled from Stitch design system (scripts/distill-theme.mjs).
 * Fonts referenced: ${fontList.join(', ') || 'system'}.
 * Self-host .woff2 under brands/<brand>/assets/fonts/ before shipping —
 * Google Fonts <link>s leak visitor IP (see AGENTS.md tracker rule).
 */
:root {
  --bg-base: ${bg};
  --bg-raised: ${c['surface'] || bg};
  --bg-sunken: ${sunken};
  --bg-hover: ${hover};
  --surface-paper: ${pick(c, 'primary-container') || sunken};
  --surface-paper-ink: ${pick(c, 'on-primary-container') || ink};

  --ink: ${ink};
  --ink-muted: ${pick(c, 'on-surface-variant') || ink};
  --ink-faint: ${pick(c, 'outline') || lineStrong};

  --accent-primary: ${primary};
  --accent-primary-hover: ${darken(primary)};
  --accent-primary-ink: ${pick(c, 'on-primary') || '#ffffff'};

  --accent-ember: ${secondary || primary};
  --accent-ember-ink: ${pick(c, 'on-secondary') || '#ffffff'};

  --accent-herb: ${secondary || '#4d7c4f'};

  --line: ${line};
  --line-strong: ${lineStrong};

  --status-success: ${secondary || '#2e7d4f'};
  --status-warn: #b45309;
  --status-error: ${error};
  --status-info: ${primary};

  --radius-sm: ${r['sm'] || '6px'};
  --radius-md: ${r['default'] || r['md'] || '10px'};
  --radius-lg: ${r['lg'] || '16px'};

  --font-display: '${display}', sans-serif;
  --font-body: '${body}', 'Segoe UI', system-ui, sans-serif;
}
`;
}

const slugs = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const targets = slugs.length
  ? slugs
  : readdirSync(PRESETS, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(PRESETS, d.name, 'mockup.html')))
      .map((d) => d.name);

let ok = 0;
for (const slug of targets) {
  const html = readFileSync(join(PRESETS, slug, 'mockup.html'), 'utf8');
  const design = extractDesign(html);
  if (!design || !design.colors['primary']) {
    console.log(`!! ${slug}: no stitch design block found`);
    continue;
  }
  writeFileSync(join(PRESETS, slug, 'theme-draft.css'), emit(slug, design));
  console.log(
    `OK ${slug}: primary=${design.colors['primary']} display=${design.fontFamily['display'] || '-'} body=${design.fontFamily['body'] || '-'}`,
  );
  ok++;
}
console.log(`\n${ok}/${targets.length} theme-draft.css written`);
