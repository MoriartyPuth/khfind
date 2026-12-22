const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'] as const;

const ONES = [
  'សូន្យ',
  'មួយ',
  'ពីរ',
  'បី',
  'បួន',
  'ប្រាំ',
  'ប្រាំមួយ',
  'ប្រាំពីរ',
  'ប្រាំបី',
  'ប្រាំបួន',
] as const;

const TENS = [
  '',
  'ដប់',
  'ម្ភៃ',
  'សាមសិប',
  'សែសិប',
  'ហាសិប',
  'ហុកសិប',
  'ចិតសិប',
  'ប៉ែតសិប',
  'កៅសិប',
] as const;

/**
 * Convert ASCII digits (`0`-`9`) in a string or number to Khmer script digits (`០`-`៩`).
 */
export function toKhmerDigits(input: string | number): string {
  const str = String(input);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x30 && code <= 0x39) {
      out += KHMER_DIGITS[code - 0x30]!;
    } else {
      out += str[i]!;
    }
  }
  return out;
}

/**
 * Convert Khmer script digits (`០`-`៩`) in a string to ASCII digits (`0`-`9`).
 */
export function toArabicDigits(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x17e0 && code <= 0x17e9) {
      out += String(code - 0x17e0);
    } else {
      out += input[i]!;
    }
  }
  return out;
}

function integerToKhmerWords(n: number): string {
  if (n === 0) return ONES[0];

  if (n >= 1_000_000) {
    const millions = Math.floor(n / 1_000_000);
    const rem = n % 1_000_000;
    return integerToKhmerWords(millions) + 'លាន' + (rem > 0 ? integerToKhmerWords(rem) : '');
  }

  let out = '';

  if (n >= 100_000) {
    const saen = Math.floor(n / 100_000);
    out += ONES[saen]! + 'សែន';
    n %= 100_000;
  }

  if (n >= 10_000) {
    const moeuen = Math.floor(n / 10_000);
    out += ONES[moeuen]! + 'ម៉ឺន';
    n %= 10_000;
  }

  if (n >= 1_000) {
    const poan = Math.floor(n / 1_000);
    out += ONES[poan]! + 'ពាន់';
    n %= 1_000;
  }

  if (n >= 100) {
    const roy = Math.floor(n / 100);
    out += ONES[roy]! + 'រយ';
    n %= 100;
  }

  if (n >= 10) {
    const ten = Math.floor(n / 10);
    out += TENS[ten]!;
    n %= 10;
  }

  if (n > 0) {
    out += ONES[n]!;
  }

  return out;
}

/** Scientific notation, e.g. `1.5e3` (but not hex such as `0x1e3`). */
const EXPONENT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)e[+-]?\d+$/i;

/** Plain decimal notation: String(1e-7) is "1e-7", this gives "0.0000001". */
function toPlainDecimal(n: number): string {
  return n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}

/**
 * Convert a number (or numeric string in Arabic or Khmer digits) into Khmer words.
 * Supports negative numbers and decimal fractions.
 */
export function numberToWords(input: number | string): string {
  const asText = typeof input === 'number' && Number.isFinite(input) ? toPlainDecimal(input) : String(input);
  let raw = toArabicDigits(asText).replace(/,/g, '').trim();
  if (!raw) {
    throw new RangeError('Input cannot be empty');
  }

  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new RangeError(`Invalid finite number: ${String(input)}`);
  }

  if (EXPONENT_RE.test(raw)) raw = toPlainDecimal(num);

  const isNegative = raw.startsWith('-');
  const absStr = isNegative ? raw.slice(1) : raw;
  const parts = absStr.split('.');
  const intPart = Number(parts[0] || '0');

  if (!Number.isSafeInteger(intPart)) {
    throw new RangeError(`Number exceeds safe integer range: ${String(input)}`);
  }

  let words = integerToKhmerWords(intPart);

  if (parts.length > 1 && parts[1] !== undefined && parts[1].length > 0) {
    const fracDigits = parts[1];
    let fracWords = '';
    for (let i = 0; i < fracDigits.length; i++) {
      const digit = Number(fracDigits[i]);
      if (!Number.isNaN(digit)) {
        fracWords += ONES[digit]!;
      }
    }
    if (fracWords) {
      words += 'ចុច' + fracWords;
    }
  }

  return isNegative && (intPart !== 0 || (parts[1]?.length ?? 0) > 0) ? `ដក${words}` : words;
}

/**
 * Options for formatting Cambodian Riel currency values.
 */
export interface FormatRielOptions {
  /** Render digits using Khmer script (`០`-`៩`). Default: false. */
  khmerDigits?: boolean;
  /** Currency unit display: `'symbol'` (`៛`), `'word'` (`រៀល`), `'code'` (`KHR`), or `'none'`. Default: `'symbol'`. */
  symbol?: 'symbol' | 'word' | 'code' | 'none';
  /** Place the currency unit after or before the number. Default: `'after'`. */
  symbolPosition?: 'after' | 'before';
  /** Number of decimal digits (0..2). Default: 0. */
  decimals?: number;
}

/**
 * Format an amount in Cambodian Riel (KHR / ៛).
 */
export function formatRiel(amount: number, options: FormatRielOptions = {}): string {
  const {
    khmerDigits = false,
    symbol = 'symbol',
    symbolPosition = 'after',
    decimals = 0,
  } = options;

  if (!Number.isFinite(amount)) {
    throw new RangeError(`Invalid amount: ${String(amount)}`);
  }

  const abs = Math.abs(amount);
  const fixed = abs.toFixed(Math.max(0, Math.min(2, decimals)));
  // Only show a minus sign if the value is still non-zero after rounding (-0.4 -> "0", not "-0")
  const isNegative = amount < 0 && Number(fixed) !== 0;
  const [intStr = '0', decStr] = fixed.split('.');
  const groupedInt = intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let formattedNum = decStr !== undefined ? `${groupedInt}.${decStr}` : groupedInt;

  if (khmerDigits) {
    formattedNum = toKhmerDigits(formattedNum);
  }
  if (isNegative) {
    formattedNum = `-${formattedNum}`;
  }

  const unit =
    symbol === 'symbol'
      ? '៛'
      : symbol === 'word'
        ? 'រៀល'
        : symbol === 'code'
          ? 'KHR'
          : '';

  if (!unit) return formattedNum;
  return symbolPosition === 'before' ? `${unit} ${formattedNum}` : `${formattedNum} ${unit}`;
}
