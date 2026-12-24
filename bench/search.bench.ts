import { describe, test } from 'vitest';
// The built library, as people use it: measuring the separate source files adds overhead.
// @ts-ignore -- made by `npm run build`
import { createKhmerSearch } from '../dist/index.js';

const seeds = [
  'សួស្តី', 'ភ្នំពេញ', 'សៀមរាប', 'ព្រៃវែង', 'កំពង់ចាម', 'ផ្សារថ្មី', 'អរគុណ',
  'បាយសាច់ជ្រូក', 'ចម្រៀងខ្មែរ', 'សិស្សសាលា', 'បាត់ដំបង', 'កំពត', 'តាកែវ',
  'ព្រះសីហនុ', 'កោះកុង', 'នំបញ្ចុក', 'សម្លម្ជូរ', 'ការងារ', 'សាកលវិទ្យាល័យ', 'មន្ទីរពេទ្យ',
];

function makeDataset(size: number) {
  return Array.from({ length: size }, (_, i) => ({
    id: i,
    title: `${seeds[i % seeds.length]!} ${i}`,
  }));
}

const queries = ['sursdey', 'pnom pen', 'bay chrouk', 'កំពងចាម', 'សស្ស', 'ស'];

for (const size of [10_000, 50_000]) {
  const data = makeDataset(size);

  describe(`${size.toLocaleString('en-US')} records`, () => {
    test('build index', async ({ bench }) => {
      await bench('build index', () => {
        createKhmerSearch(data, { keys: ['title'] });
      }).run();
    }, 60_000);

    const index = createKhmerSearch(data, { keys: ['title'], threshold: 0.45, limit: 20 });
    for (const q of queries) {
      test(`search "${q}"`, async ({ bench }) => {
        await bench(`search "${q}"`, () => {
          index.search(q);
        }).run();
      }, 60_000);
    }
  });
}
