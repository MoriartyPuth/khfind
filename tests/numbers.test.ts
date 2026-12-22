import { describe, expect, it } from 'vitest';
import { formatRiel, numberToWords, toArabicDigits, toKhmerDigits } from '../src/numbers.js';

describe('numbers', () => {
  it('converts between Arabic and Khmer digits', () => {
    expect(toKhmerDigits(2026)).toBe('២០២៦');
    expect(toKhmerDigits('Price: 4,500 KHR')).toBe('Price: ៤,៥០០ KHR');
    expect(toArabicDigits('ថ្ងៃទី១៥ ខែ១២ ឆ្នាំ២០២៦')).toBe('ថ្ងៃទី15 ខែ12 ឆ្នាំ2026');
  });

  it('converts numbers to Khmer words accurately', () => {
    expect(numberToWords(0)).toBe('សូន្យ');
    expect(numberToWords(5)).toBe('ប្រាំ');
    expect(numberToWords(10)).toBe('ដប់');
    expect(numberToWords(15)).toBe('ដប់ប្រាំ');
    expect(numberToWords(21)).toBe('ម្ភៃមួយ');
    expect(numberToWords(100)).toBe('មួយរយ');
    expect(numberToWords(1234)).toBe('មួយពាន់ពីររយសាមសិបបួន');
    expect(numberToWords(10_000)).toBe('មួយម៉ឺន');
    expect(numberToWords(100_000)).toBe('មួយសែន');
    expect(numberToWords(1_000_000)).toBe('មួយលាន');
    expect(numberToWords(2_500_000)).toBe('ពីរលានប្រាំសែន');
    expect(numberToWords(-42)).toBe('ដកសែសិបពីរ');
    expect(numberToWords('3.14')).toBe('បីចុចមួយបួន');
    expect(numberToWords('១២៥')).toBe('មួយរយម្ភៃប្រាំ');
  });

  it('formats Riel amounts with options', () => {
    expect(formatRiel(4000)).toBe('4,000 ៛');
    expect(formatRiel(12500, { khmerDigits: true })).toBe('១២,៥០០ ៛');
    expect(formatRiel(1000000, { symbol: 'word' })).toBe('1,000,000 រៀល');
    expect(formatRiel(5000, { symbol: 'code', symbolPosition: 'before' })).toBe('KHR 5,000');
    expect(formatRiel(-2500, { khmerDigits: true })).toBe('-២,៥០០ ៛');
  });

  it('handles tiny decimals and negative values that round to zero', () => {
    expect(numberToWords(0.0000001)).toBe('សូន្យចុចសូន្យសូន្យសូន្យសូន្យសូន្យសូន្យមួយ');
    expect(formatRiel(-0.4)).toBe('0 ៛');
  });

  it('reads scientific notation in strings the same as the number', () => {
    expect(numberToWords('1.5e3')).toBe(numberToWords(1500));
    expect(numberToWords('1E5')).toBe(numberToWords(100_000));
    expect(numberToWords('1e-7')).toBe(numberToWords(0.0000001));
    expect(numberToWords('-2.5e1')).toBe(numberToWords(-25));
    expect(numberToWords('១.៥e៣')).toBe(numberToWords(1500));
    expect(() => numberToWords('1e30')).toThrow(RangeError);
  });
});
