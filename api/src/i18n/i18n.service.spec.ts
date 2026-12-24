import { describe, expect, it } from 'vitest';
import { headerKey, parseCsv } from '../common/sheet.js';

describe('i18n sheet headers', () => {
  it('normalizes key columns', () => {
    expect(headerKey('Key')).toBe('key');
    expect(headerKey('locale_code')).toBe('localecode');
  });

  it('parses key/value csv rows', () => {
    const rows = parseCsv('key,en,am\nlanguage,Language,ቋንቋ\n');
    expect(rows[0]).toEqual(['key', 'en', 'am']);
    expect(rows[1]?.[0]).toBe('language');
  });
});
