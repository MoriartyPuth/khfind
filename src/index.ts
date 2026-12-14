export {
  normalizeKhmer,
  normalizeKhmerWithReport,
  type KhmerCleanupReport,
  khmerRatio,
  isKhmer,
  isKhmerCodePoint,
  type NormalizeKhmerOptions,
} from './normalizer.js';

export { splitClusters, type SplitClustersOptions } from './syllables.js';

export {
  toKhmerDigits,
  toArabicDigits,
  numberToWords,
  formatRiel,
  type FormatRielOptions,
} from './numbers.js';

export {
  formatKhmerDate,
  KHMER_MONTHS,
  KHMER_WEEKDAYS,
  type KhmerDateOptions,
} from './calendar.js';

export {
  parseKhmerSyllables,
  toPhonetic,
  toSkeleton,
  createKhmerSearch,
  type KhmerSeries,
  type KhmerSyllable,
  type KhmerSearchKeyOption,
  type KhmerSearchKey,
  type KhmerSearchOptions,
  type KhmerSearchResult,
  type KhmerSearchCallOptions,
  type KhmerSearchIndex,
} from './search.js';

export {
  DEFAULT_TEXT_THRESHOLD,
  findMatches,
  highlight,
  type FindMatchesOptions,
  type SpellingOptions,
  type HighlightOptions,
  type KhmerTextMatch,
  type KhmerTextRange,
} from './match.js';

export {
  searchDocument,
  searchDocuments,
  checkExtractedKhmer,
  type SearchDocumentOptions,
  type SearchDocumentsOptions,
  type KhmerDocumentHit,
  type KhmerMultiDocumentHit,
  type KhmerSearchableDocument,
} from './document.js';

export { KHMER_KNOWN_SPELLINGS, knownSpellingsFor, type KhmerKnownSpellings } from './spellings.js';

export { KhmerPipeline, type TextTransform } from './pipeline.js';
