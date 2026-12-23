// Copies apps/ops/dist → ops/hosting-public so firebase hosting deploy
// (public dir must be inside the ops/ firebase project root) can serve it.
import { cpSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = join(root, 'apps/ops/dist');
const dst = join(root, 'ops/hosting-public');
if (!existsSync(src)) {
  console.error('apps/ops/dist missing — run npm --prefix apps/ops run build first');
  process.exit(1);
}
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true });
console.log(`synced ${src} -> ${dst}`);
