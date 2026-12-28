import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const pkg = require('./package.json');

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  test: { environment: 'jsdom' },
  plugins: [react(), viteSingleFile()],
  build: {
    // Полифил preload делает fetch() даже в однофайловой сборке — отключаем.
    modulePreload: { polyfill: false },
    target: 'es2020',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 8000,
    cssCodeSplit: false,
    reportCompressedSize: false,
    sourcemap: false,
  },
  worker: {
    // Классический формат для максимальной совместимости blob-воркеров из file://
    format: 'iife',
  },
});
