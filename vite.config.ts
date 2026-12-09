import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { studyDataPlugin } from './vite-plugin-study-data';

export default defineConfig({
  // Relative asset paths so the build loads from chrome-extension://<id>/index.html
  base: './',
  plugins: [react(), tailwindcss(), studyDataPlugin()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: { outDir: 'dist', emptyOutDir: true },
});
