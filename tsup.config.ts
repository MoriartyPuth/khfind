import { defineConfig } from 'tsup';

export default defineConfig([{
  entry: [
    'src/index.ts',
    'src/search.ts',
    'src/match.ts',
    'src/document.ts',
    'src/normalizer.ts',
    'src/syllables.ts',
    'src/numbers.ts',
    'src/calendar.ts',
    'src/pipeline.ts',
  ],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  treeshake: true,
  splitting: false,
  target: 'es2022',
  outExtension({ format }) {
    return {
      js: format === 'cjs' ? '.cjs' : '.js',
    };
  },
}, {
  // The search box for websites: one file for a <script> tag, with the library inside.
  entry: ['site-search/khfind-search.js'],
  outDir: 'site-search/build',
  format: ['iife'],
  minify: true,
  target: 'es2020', // older phones
  outExtension: () => ({ js: '.js' }),
}]);
