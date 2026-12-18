import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode demo` builds a single self-contained HTML file that runs on sample
// data only (no sign-in, no network). It is used for previews and screenshots.
export default defineConfig(({ mode }) => ({
  plugins: [preact(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  define: { __DEMO_ONLY__: JSON.stringify(mode === 'demo') },
  server: { proxy: { '/api': 'http://localhost:8787', '/auth': 'http://localhost:8787' } },
}));
