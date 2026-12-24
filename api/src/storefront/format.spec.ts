import { describe, expect, it } from 'vitest';
import { applyDiscount, collectionMemberships, collectionSlug, quoteTotals, slugify, uniqueSlug } from './format.js';

describe('storefront pricing', () => {
  const rule = {
    active: true,
    type: 'percent' as const,
    value: 10,
    minSubtotal: null,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    usedCount: 0,
    productId: null,
    category: null,
  };

  it('takes a percent off the cart', () => {
    const result = applyDiscount(rule, 200, [{ productId: 'a', category: null, lineTotal: 200 }]);
    expect(result).toEqual({ ok: true, amount: 20 });
  });

  it('caps a fixed discount at the matching category total', () => {
    const result = applyDiscount(
      { ...rule, type: 'fixed', value: 50, category: 'Antibiotic' },
      80,
      [
        { productId: 'a', category: 'Antibiotic', lineTotal: 30 },
        { productId: 'b', category: 'Other', lineTotal: 50 },
      ],
    );
    expect(result).toEqual({ ok: true, amount: 30 });
  });

  it('rejects an expired code', () => {
    const result = applyDiscount({ ...rule, endsAt: '2020-01-01T00:00:00.000Z' }, 40, [
      { productId: 'a', category: null, lineTotal: 40 },
    ]);
    expect(result).toEqual({ ok: false, reason: 'This code has expired' });
  });

  it('adds tax and shipping after the discount', () => {
    expect(quoteTotals({ subtotal: 100, discount: 10, taxPercent: 15, shipping: 20 })).toEqual({
      subtotal: 100,
      discount: 10,
      merchandise: 90,
      tax: 13.5,
      shipping: 20,
      payable: 123.5,
    });
  });

  it('builds stable slugs', () => {
    expect(slugify('AMX 500')).toBe('amx-500');
    const taken = new Set(['amx-500']);
    expect(uniqueSlug('AMX 500', taken)).toBe('amx-500-2');
  });

  it('keeps a typed collection slug and generates one from the title', () => {
    const taken = new Set(['desktops']);
    expect(collectionSlug('Laptops', 'Laptops', taken)).toBe('laptops');
    expect(collectionSlug('desktops', 'Office', taken)).toBeNull();
    expect(collectionSlug(null, 'Office PCs', taken)).toBe('office-pcs');
  });

  it('keeps the first product order in a collection', () => {
    expect(
      collectionMemberships([
        { productId: 'a', sortOrder: 2 },
        { productId: 'a', sortOrder: 9 },
        { productId: ' b ' },
      ]),
    ).toEqual([
      { productId: 'a', sortOrder: 2 },
      { productId: 'b', sortOrder: 3 },
    ]);
  });
});
