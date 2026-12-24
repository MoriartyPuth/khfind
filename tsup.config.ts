import { defineConfig } from 'tsup';

export default defineConfig({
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
});
