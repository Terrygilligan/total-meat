import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Preset authoring artifacts live at repo root — the gallery needs the
// committed mockups and theme drafts, not copies checked into apps/ops.
const presetsDir = path.resolve(__dirname, '../../presets');
const PRESET_FILES = ['mockup.png', 'mockup.html', 'theme-draft.css'];

let resolvedOutDir = path.resolve(__dirname, 'dist');

export default defineConfig({
  plugins: [
    react(),
    // Serve /presets/<slug>/{mockup.png,mockup.html,theme-draft.css} from the
    // repo-level presets/ dir in dev; copy the same files into dist at build.
    {
      name: 'preset-assets',
      configResolved(config) {
        resolvedOutDir = config.build.outDir;
      },
      configureServer(server) {
        server.middlewares.use('/presets', (req, res, next) => {
          const rel = req.url?.split('?')[0] ?? '';
          const file = path.resolve(presetsDir, `.${rel}`);
          if (!file.startsWith(presetsDir + path.sep)) return next();
          if (fs.existsSync(file) && fs.statSync(file).isFile()) {
            const types: Record<string, string> = {
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.html': 'text/html',
              '.css': 'text/css',
            };
            res.setHeader(
              'Content-Type',
              types[path.extname(file)] || 'application/octet-stream',
            );
            fs.createReadStream(file).pipe(res);
            return;
          }
          next();
        });
      },
      closeBundle() {
        const out = path.join(resolvedOutDir, 'presets');
        for (const slug of fs.readdirSync(presetsDir)) {
          const dir = path.join(presetsDir, slug);
          if (!fs.statSync(dir).isDirectory()) continue;
          const dest = path.join(out, slug);
          fs.mkdirSync(dest, { recursive: true });
          for (const f of PRESET_FILES) {
            const src = path.join(dir, f);
            if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
          }
        }
      },
    },
  ],
});
