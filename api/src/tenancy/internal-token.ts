import { timingSafeEqual } from 'node:crypto';

export function internalApiToken() {
  const configured = process.env.INTERNAL_API_TOKEN?.trim() ?? '';
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') return '';
  return 'zemen-dev-internal';
}

export function tokensMatch(provided: string, expected: string) {
  if (!provided || !expected) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
