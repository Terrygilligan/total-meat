// Brand scaffold (template clone + preset overlay + generated firebase.ts),
// vite build, and the silo deploy via a generated per-client firebase.json.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const FIREBASE_TS = (cfg) => `/**
 * Firebase web SDK config — provisioned ${new Date().toISOString().slice(0, 10)}.
 * Public by design, not a secret.
 */
export const firebaseConfig = {
  projectId: '${cfg.projectId}',
  appId: '${cfg.appId || ''}',
  storageBucket: '${cfg.storageBucket || cfg.projectId + '.firebasestorage.app'}',
  apiKey: '${cfg.apiKey}',
  authDomain: '${cfg.authDomain || cfg.projectId + '.firebaseapp.com'}',
  messagingSenderId: '${cfg.messagingSenderId || ''}',
  vapidKey: '${cfg.vapidKey || ''}',
};
`;

export async function scaffoldBrand(ctx) {
  const { slug, preset = {} } = ctx;
  const dest = join(root, 'brands', slug);
  if (!existsSync(dest)) {
    cpSync(join(root, 'brands', '_template'), dest, { recursive: true });
    ctx.log(`brands/${slug} scaffolded`);
  }
  // brand.json: template defaults overlaid with the preset spec
  const bjPath = join(dest, 'brand.json');
  const base = JSON.parse(readFileSync(join(root, 'brands', '_template', 'brand.json'), 'utf8'));
  const bj = {
    ...base,
    ...preset.brandJson,
    brandId: slug,
    features: { ...base.features, ...(preset.brandJson?.features || {}) },
    firebaseProjectId: ctx.projectId,
  };
  writeFileSync(bjPath, JSON.stringify(bj, null, 2) + '\n');
  // firebase.ts from the silo's web config
  writeFileSync(join(dest, 'firebase.ts'), FIREBASE_TS(ctx.webConfig));
  // preset theme + i18n overlays when present
  const presetDir = join(root, 'presets', ctx.presetId || '');
  if (ctx.presetId && existsSync(join(presetDir, 'theme-draft.css'))) {
    cpSync(join(presetDir, 'theme-draft.css'), join(dest, 'theme.css'));
    ctx.log('preset theme applied');
  }
  // Generated-theme override (describe-my-business path): spec.themeCss is a
  // :root{} var block appended AFTER the base theme — later equal-specificity
  // rules win, so the generated palette overrides without rewriting the file.
  if (preset.themeCss) {
    const { appendFileSync } = await import('node:fs');
    appendFileSync(join(dest, 'theme.css'), `\n/* generated theme */\n${preset.themeCss}\n`);
    ctx.log('generated theme overlay applied');
  }
  if (ctx.presetId && existsSync(join(presetDir, 'i18n'))) {
    cpSync(join(presetDir, 'i18n'), join(dest, 'i18n'), { recursive: true });
  }
  ctx.brandDir = dest;
}

export async function buildWeb(ctx) {
  const { slug } = ctx;
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'build-brand.mjs'), slug], {
    cwd: root,
    stdio: 'inherit',
  });
  if (r.status !== 0) throw new Error(`build-brand ${slug} failed (${r.status})`);
  ctx.distDir = join(root, 'apps', 'web', slug === 'total-meat' ? 'dist' : `dist-${slug}`);
  ctx.log(`built ${ctx.distDir}`);
}

// Per-silo firebase.json in a deploy workspace OUTSIDE the repo — an
// in-repo workspace lets firebase-tools walk upward and merge the repo's
// .firebaserc (its hosting targets poison the silo deploy).
const WS_ROOT = join(root, '..', 'tm-deploy-workspace');
export async function writeDeployConfig(ctx) {
  const { slug, projectId, siteId, distDir } = ctx;
  const ws = join(WS_ROOT, slug);
  mkdirSync(ws, { recursive: true });
  const conf = {
    firestore: {
      rules: join(root, 'firestore.rules'),
      indexes: join(root, 'firestore.indexes.json'),
    },
    storage: { rules: join(root, 'storage.rules') },
    functions: [
      {
        source: join(root, 'functions'),
        codebase: 'default',
        ignore: ['node_modules', '*.log'],
        predeploy: ['npm --prefix "$RESOURCE_DIR" run build'],
      },
    ],
    hosting: [
      {
        site: siteId,
        public: distDir,
        ignore: ['firebase.json', '**/.*', '**/node_modules/**'],
        rewrites: [{ source: '**', destination: '/index.html' }],
        headers: JSON.parse(readFileSync(join(root, 'firebase.json'), 'utf8')).hosting.find((h) => h.target === 'app').headers,
      },
    ],
  };
  writeFileSync(join(ws, 'firebase.json'), JSON.stringify(conf, null, 2));
  writeFileSync(join(ws, '.firebaserc'), JSON.stringify({ projects: { default: projectId }, targets: {} }));
  ctx.deployDir = ws;
  ctx.log(`deploy config → ${ws}`);
}

export async function deploySilo(ctx) {
  const { projectId, deployDir } = ctx;
  const fb = join(root, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
  const local = 'C:\\\\Users\\\\terry\\\\AppData\\\\Roaming\\\\npm\\\\node_modules\\\\firebase-tools\\\\lib\\\\bin\\\\firebase.js';
  const bin = existsSync(local) ? local : fb;
  // Fresh projects fail the first functions deploy: the Eventarc Service Agent
  // needs minutes to gain its role (trigger functions like sendMail/
  // onOrderWritten 400) and the AR cleanup policy is unset (needs --force).
  // Retrying is safe — deployed functions skip, failed ones get created.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = spawnSync(
      process.execPath,
      [bin, 'deploy', '--project', projectId, '--non-interactive', '--force'],
      { cwd: deployDir, stdio: 'inherit', env: { ...process.env } },
    );
    if (r.status === 0) {
      ctx.log(`deployed to ${projectId}`);
      return;
    }
    if (attempt < 3) {
      ctx.log(`deploy attempt ${attempt} failed — waiting for Eventarc/AR propagation`);
      await new Promise((r) => setTimeout(r, 90_000));
    }
  }
  // The failing function names are in the deploy output above (stdio: inherit)
  // — surface them in the error so a stuck IAM/Eventarc permission isn't opaque.
  throw new Error(
    `firebase deploy ${projectId} failed after 3 attempts — ` +
      `check deploy output above for the exact trigger(s) still failing ` +
      `(usually Eventarc Service Agent IAM on sendMail/onOrderWritten)`,
  );
}
