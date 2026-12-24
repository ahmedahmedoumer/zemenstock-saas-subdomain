import { createHmac, timingSafeEqual } from 'node:crypto';

const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=([^;]+)/;

function decodeSignature(signature: string) {
  const normalized = signature.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

export function verifySignedSession(raw: string, secret: string) {
  let token = raw.trim();
  if (!token || !secret) return null;
  try {
    token = decodeURIComponent(token);
  } catch {
    return null;
  }
  const dot = token.lastIndexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = createHmac('sha256', secret).update(payload).digest();
  const actual = decodeSignature(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return payload;
}

export function credentialFromRequest(headers: {
  authorization?: string | string[] | undefined;
  cookie?: string | string[] | undefined;
}) {
  const authorization = headerValue(headers.authorization);
  if (authorization && authorization.slice(0, 7).toLowerCase() === 'bearer ') {
    const token = authorization.slice(7).trim();
    return token || null;
  }
  const cookie = headerValue(headers.cookie);
  const match = cookie ? SESSION_COOKIE.exec(cookie) : null;
  return match?.[1] ? match[1] : null;
}

function headerValue(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}
