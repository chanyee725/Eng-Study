import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { studyDataPlugin } from './vite-plugin-study-data';

/**
 * Apps Script HtmlService serves one HTML file, so inline the JS and CSS into index.html.
 * The script goes in as a classic script at the end of <body>.
 */
function inlineSingleFile(): Plugin {
  return {
    name: 'inline-single-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') return;
      let source = String(html.source);
      let scripts = '';
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          source = source.replace(new RegExp(`<script[^>]*src="[^"]*${name}"[^>]*></script>\\s*`), '');
          scripts += `<script>${file.code.replace(/<\/script/gi, '<\\/script')}</script>\n`;
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          source = source.replace(
            new RegExp(`<link[^>]*href="[^"]*${name}"[^>]*>`),
            () => `<style>${String(file.source).replace(/<\/style/gi, '<\\/style')}</style>`,
          );
          delete bundle[name];
        }
      }
      html.source = source.replace('</body>', () => `${scripts}</body>`);
    },
  };
}

export default defineConfig(({ mode }) => {
  // vercel: the 노랭이 보카 web app in web/, a separate app from the extension
  if (mode === 'vercel') {
    return {
      root: path.resolve(__dirname, 'web'),
      plugins: [react(), tailwindcss()],
      resolve: { alias: { '@': path.resolve(__dirname, 'web/src') } },
      build: { outDir: path.resolve(__dirname, 'dist-vercel'), emptyOutDir: true },
    };
  }

  // web: the extension UI as one file for Apps Script HtmlService
  const web = mode === 'web';
  return {
    // Relative asset paths so the build loads from chrome-extension://<id>/index.html
    base: './',
    plugins: [react(), tailwindcss(), studyDataPlugin({ empty: web }), web && inlineSingleFile()],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    // The Apps Script page skips the extension files in public/
    publicDir: web ? false : 'public',
    build: web
      ? {
          outDir: 'dist-web',
          emptyOutDir: true,
          assetsInlineLimit: Number.MAX_SAFE_INTEGER,
          cssCodeSplit: false,
          modulePreload: false,
          rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
        }
      : { outDir: 'dist', emptyOutDir: true },
  };
});
