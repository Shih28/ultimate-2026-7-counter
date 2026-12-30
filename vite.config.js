import { defineConfig } from 'vite';
// Every supported browser reads woff2, so the older copies are left out.
const woff2Only = {
  name: 'woff2-only',
  enforce: 'pre',
  transform: (code, id) =>
    /@fontsource.*\.css/.test(id) ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '') : null,
};
const preview = {
  name: 'preview-meta',
  transformIndexHtml: (h) =>
    h.replace(
      '</title>',
      '</title>\n<meta name="claude:search" content="Ultimate 2026/7 Countdown: a New Year camera game preview. Swing both hands up and down to juggle a 3D 6 and 7 for 67 seconds, watch 2026 get knocked into 2027, then make an Instagram Story video. Dark brick wall with neon bubble graffiti.">',
    ),
};
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact';
  return {
    base: './',
    plugins: [woff2Only, ...(artifact ? [preview] : [])],
    define: { __ARTIFACT__: JSON.stringify(artifact) },
    build: {
      target: 'es2022',
      assetsDir: 'files',
      outDir: artifact ? 'dist-artifact' : 'dist',
      rollupOptions: artifact ? {} : { input: ['index.html', 'boss.html'] },
      assetsInlineLimit: artifact ? 1e6 : 0,
      chunkSizeWarningLimit: 1500,
    },
    server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  };
});
