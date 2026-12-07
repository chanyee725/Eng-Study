import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { studyDataPlugin } from './vite-plugin-study-data';

export default defineConfig({
  plugins: [react(), studyDataPlugin()],
});
