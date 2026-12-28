import { defineConfig } from 'vite';
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __ARTIFACT__: JSON.stringify(mode === 'artifact') },
  build: { target: 'es2022', outDir: mode === 'artifact' ? 'dist-artifact' : 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
}));
