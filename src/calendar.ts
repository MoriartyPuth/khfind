import { toKhmerDigits } from './numbers.js';

/**
 * Standard Khmer Gregorian month names (0-indexed: January .. December).
 */
export const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
] as const;

/**
 * Standard Khmer weekday names (0-indexed: Sunday .. Saturday).
 */
export const KHMER_WEEKDAYS = [
  'ថ្ងៃអាទិត្យ',
  'ថ្ងៃចន្ទ',
  'ថ្ងៃអង្គារ',
  'ថ្ងៃពុធ',
  'ថ្ងៃព្រហស្បតិ៍',
  'ថ្ងៃសុក្រ',
  'ថ្ងៃសៅរ៍',
] as const;

/**
 * Options for formatting dates in Khmer.
 */
export interface KhmerDateOptions {
  /** Include the Khmer weekday prefix (e.g., `ថ្ងៃអង្គារ`). Default: false. */
  weekday?: boolean;
  /** Render day and year using Khmer digits (`០`-`៩`). Default: true. */
  khmerDigits?: boolean;
  /** Output style: `'long'` (`ថ្ងៃទី៨ ខែធ្នូ ឆ្នាំ២០២៦`) or `'short'` (`៨ ធ្នូ ២០២៦`). Default: `'long'`. */
  format?: 'long' | 'short';
  /** Read date components in `'local'` or `'utc'` time. Default: `'local'`. */
  timeZone?: 'local' | 'utc';
}

/** ISO strings with no time (`2026-12-08`, `2026-12`, `2026`), which JavaScript reads as UTC midnight. */
const DATE_ONLY_RE = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/;

/**
 * Format a `Date` (or timestamp / ISO date string) into a Khmer Gregorian date string.
 * A string with no time, such as `'2026-12-08'`, always gives that calendar day,
 * whatever the time zone.
 */
export function formatKhmerDate(
  date: Date | number | string,
  options: KhmerDateOptions = {},
): string {
  const {
    weekday = false,
    khmerDigits = true,
    format = 'long',
    timeZone = 'local',
  } = options;

  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    throw new RangeError(`Invalid date: ${String(date)}`);
  }

  const utc = timeZone === 'utc' || (typeof date === 'string' && DATE_ONLY_RE.test(date));
  const day = utc ? d.getUTCDate() : d.getDate();
  const monthIdx = utc ? d.getUTCMonth() : d.getMonth();
  const year = utc ? d.getUTCFullYear() : d.getFullYear();
  const weekdayIdx = utc ? d.getUTCDay() : d.getDay();

  const monthName = KHMER_MONTHS[monthIdx]!;
  const weekdayName = KHMER_WEEKDAYS[weekdayIdx]!;
  const dayStr = khmerDigits ? toKhmerDigits(day) : String(day);
  const yearStr = khmerDigits ? toKhmerDigits(year) : String(year);

  if (format === 'short') {
    const base = `${dayStr} ${monthName} ${yearStr}`;
    return weekday ? `${weekdayName} ${base}` : base;
  }

  return weekday
    ? `${weekdayName} ទី${dayStr} ខែ${monthName} ឆ្នាំ${yearStr}`
    : `ថ្ងៃទី${dayStr} ខែ${monthName} ឆ្នាំ${yearStr}`;
}
