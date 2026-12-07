import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { studyDataPlugin } from './vite-plugin-study-data';

export default defineConfig({
  plugins: [react(), tailwindcss(), studyDataPlugin()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
});
