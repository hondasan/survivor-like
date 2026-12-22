import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  css: {
    postcss: {},
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: 'dist',
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4173,
    host: true,
  },
});
