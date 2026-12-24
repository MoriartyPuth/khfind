import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The Word add-in gets its copy of the library only when it is built; tests use the source.
    alias: [{ find: /^\.\/khmer-fuzzy\.js$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }],
  },
});
