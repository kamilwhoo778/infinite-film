import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        lab: resolve(import.meta.dirname, 'lab.html'),
        process: resolve(import.meta.dirname, 'process.html'),
        filmLibrary: resolve(import.meta.dirname, 'film-library.html')
      }
    }
  }
});
