import { round2 } from '../common/money.js';

export function slugify(value: string) {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || 'item';
}

export function uniqueSlug(base: string, taken: Set<string>) {
  const root = slugify(base);
  if (!taken.has(root)) return root;
  let index = 2;
  while (taken.has(`${root}-${index}`)) index += 1;
  return `${root}-${index}`;
}

/** A typed slug must be free. A blank slug is generated from the title. */
export function collectionSlug(requested: string | null, title: string, taken: Set<string>) {
  if (!requested) return uniqueSlug(title, taken);
  const slug = slugify(requested);
  return taken.has(slug) ? null : slug;
}

export function collectionMemberships(items: { productId: string; sortOrder?: number }[]) {
  const unique = new Map<string, number>();
  items.forEach((item, index) => {
    const productId = item.productId.trim();
    if (!productId || unique.has(productId)) return;
    unique.set(productId, Number.isInteger(item.sortOrder) ? (item.sortOrder as number) : index + 1);
  });
  return [...unique.entries()].map(([productId, sortOrder]) => ({ productId, sortOrder }));
}

export function imagesOf(product: { imageUrl: string | null; imageUrls: string[] | null }) {
  const stored = Array.isArray(product.imageUrls) ? product.imageUrls.filter((url) => url.trim()) : [];
  if (stored.length) return stored.slice(0, 3);
  return product.imageUrl ? [product.imageUrl] : [];
}

export function pageOf<T>(items: T[], pageRaw?: string, limitRaw?: string) {
  const limit = Math.min(100, Math.max(1, Number(limitRaw) || 20));
  const page = Math.max(1, Number(pageRaw) || 1);
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    page,
    limit,
    total: items.length,
    pages: Math.max(1, Math.ceil(items.length / limit) || 1),
  };
}

export type DiscountInput = {
  active: boolean;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal: number | null;
  startsAt: Date | string | null;
  endsAt: Date | string | null;
  usageLimit: number | null;
  usedCount: number;
  productId: string | null;
  category: string | null;
};

export type DiscountLine = {
  productId: string;
  category: string | null;
  lineTotal: number;
};

export type DiscountResult = { ok: true; amount: number } | { ok: false; reason: string };

export function applyDiscount(rule: DiscountInput, subtotal: number, lines: DiscountLine[], now = new Date()): DiscountResult {
  if (!rule.active) return { ok: false, reason: 'This code is not active' };
  const start = rule.startsAt ? new Date(rule.startsAt).getTime() : null;
  const end = rule.endsAt ? new Date(rule.endsAt).getTime() : null;
  const time = now.getTime();
  if (start !== null && !Number.isNaN(start) && start > time) return { ok: false, reason: 'This code is not active yet' };
  if (end !== null && !Number.isNaN(end) && end < time) return { ok: false, reason: 'This code has expired' };
  if (rule.usageLimit !== null && rule.usedCount >= rule.usageLimit) {
    return { ok: false, reason: 'This code has been used up' };
  }
  if (rule.minSubtotal !== null && subtotal + 0.001 < rule.minSubtotal) {
    return { ok: false, reason: `This code needs an order of at least ${rule.minSubtotal}` };
  }
  let base = subtotal;
  if (rule.productId) {
    base = round2(lines.filter((line) => line.productId === rule.productId).reduce((sum, line) => sum + line.lineTotal, 0));
  } else if (rule.category) {
    const category = rule.category.toLowerCase();
    base = round2(
      lines.filter((line) => line.category?.toLowerCase() === category).reduce((sum, line) => sum + line.lineTotal, 0),
    );
  }
  if (base <= 0) return { ok: false, reason: 'This code does not apply to these items' };
  const raw = rule.type === 'percent' ? (base * rule.value) / 100 : rule.value;
  const amount = round2(Math.min(Math.max(raw, 0), base));
  if (amount <= 0) return { ok: false, reason: 'This code does not reduce the total' };
  return { ok: true, amount };
}

export function quoteTotals(input: { subtotal: number; discount: number; taxPercent: number; shipping: number }) {
  const subtotal = round2(input.subtotal);
  const discount = round2(Math.min(Math.max(input.discount, 0), subtotal));
  const merchandise = round2(subtotal - discount);
  const tax = round2((merchandise * Math.max(input.taxPercent, 0)) / 100);
  const shipping = round2(Math.max(input.shipping, 0));
  return {
    subtotal,
    discount,
    merchandise,
    tax,
    shipping,
    payable: round2(merchandise + tax + shipping),
  };
}

export function lineAmount(qty: number, unitPrice: number) {
  return round2(qty) * round2(unitPrice);
}
