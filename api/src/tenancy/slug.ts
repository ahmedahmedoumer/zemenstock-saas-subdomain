import { RESERVED_SLUGS } from './constants.js';

export function defaultTenantSlug() {
  const configured = normalizeSlug(process.env.DEFAULT_TENANT_SLUG ?? '');
  return configured ?? 'zemen';
}

export function slugifyStockName(name: string) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

export function normalizeSlug(value: string) {
  const slug = value.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return slug;
}

export function slugError(slug: string) {
  if (slug.length < 2) return 'Use a stock name with at least two letters or numbers.';
  if (RESERVED_SLUGS.has(slug)) return 'That stock address is reserved. Choose a different stock name.';
  return null;
}

export function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizePhone(value: string) {
  const compact = value.trim().replace(/[^\d+]/g, '');
  const digits = compact.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return compact.startsWith('+') ? `+${digits}` : digits;
}

export function slugFromHost(host: string | null | undefined, rootDomain: string | null | undefined) {
  if (!host || !rootDomain) return null;
  const hostname = host.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
  const root = rootDomain.trim().toLowerCase().replace(/^\./, '');
  if (!hostname || !root || hostname === root || hostname === `www.${root}`) return null;
  const suffix = `.${root}`;
  if (!hostname.endsWith(suffix)) return null;
  const label = hostname.slice(0, -suffix.length);
  if (!label || label.includes('.') || RESERVED_SLUGS.has(label)) return null;
  return normalizeSlug(label);
}
