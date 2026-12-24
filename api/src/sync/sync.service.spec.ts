import { describe, expect, it } from 'vitest';

function asConflict(message: string) {
  if (/enough stock|already exists|already paid|already decided|already has a return/i.test(message)) return 'stock_conflict';
  return null;
}

describe('sync conflict classification', () => {
  it('treats insufficient stock as a conflict instead of a silent overwrite', () => {
    expect(asConflict('Soap does not have enough stock in this warehouse')).toBe('stock_conflict');
    expect(asConflict('This sale already has a return')).toBe('stock_conflict');
    expect(asConflict('Validation failed')).toBeNull();
  });
});
