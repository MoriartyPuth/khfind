import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatKhmerDate } from '../src/calendar.js';

describe('calendar', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('formats Khmer date with Khmer digits by default', () => {
    const d = new Date(Date.UTC(2026, 11, 8)); // Tuesday, Dec 8, 2026
    expect(formatKhmerDate(d, { timeZone: 'utc' })).toBe('ថ្ងៃទី៨ ខែធ្នូ ឆ្នាំ២០២៦');
  });

  it('includes weekday when weekday: true', () => {
    const d = new Date(Date.UTC(2026, 11, 8)); // Tuesday = ថ្ងៃអង្គារ
    expect(formatKhmerDate(d, { weekday: true, timeZone: 'utc' })).toBe(
      'ថ្ងៃអង្គារ ទី៨ ខែធ្នូ ឆ្នាំ២០២៦',
    );
  });

  it('supports Arabic digits and short format', () => {
    const d = new Date(Date.UTC(2026, 0, 15)); // Thursday, Jan 15, 2026
    expect(
      formatKhmerDate(d, {
        weekday: true,
        khmerDigits: false,
        format: 'short',
        timeZone: 'utc',
      }),
    ).toBe('ថ្ងៃព្រហស្បតិ៍ 15 មករា 2026');
  });

  it('keeps the calendar day of a date-only string in every time zone', () => {
    for (const tz of ['America/New_York', 'Asia/Phnom_Penh', 'UTC']) {
      vi.stubEnv('TZ', tz);
      expect(formatKhmerDate('2026-12-08', { weekday: true })).toBe('ថ្ងៃអង្គារ ទី៨ ខែធ្នូ ឆ្នាំ២០២៦');
    }
    // Strings with a time still use the local time zone.
    vi.stubEnv('TZ', 'America/New_York');
    expect(formatKhmerDate('2026-12-08T00:00:00Z')).toBe('ថ្ងៃទី៧ ខែធ្នូ ឆ្នាំ២០២៦');
  });

  it('throws on invalid dates', () => {
    expect(() => formatKhmerDate('2026-13-45')).toThrow(RangeError);
    expect(() => formatKhmerDate('not-a-date')).toThrow(RangeError);
  });
});
