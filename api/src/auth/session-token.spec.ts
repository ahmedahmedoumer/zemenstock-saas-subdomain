import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { credentialFromRequest, verifySignedSession } from './session-token.js';

const secret = 'test-secret-value';

function sign(payload: string, encoding: 'base64' | 'base64url' = 'base64') {
  const signature = createHmac('sha256', secret).update(payload).digest(encoding);
  return `${payload}.${signature}`;
}

describe('verifySignedSession', () => {
  it('returns the session id when the signature matches', () => {
    const payload = 'k7H3mN9pQ2rT5vX8yZ1aB4cD6eF0gH';
    expect(verifySignedSession(sign(payload), secret)).toBe(payload);
  });

  it('accepts a url-encoded token and a base64url signature', () => {
    const payload = 'k7H3mN9pQ2rT5vX8yZ1aB4cD6eF0gH';
    expect(verifySignedSession(encodeURIComponent(sign(payload)), secret)).toBe(payload);
    expect(verifySignedSession(sign(payload, 'base64url'), secret)).toBe(payload);
  });

  it('rejects a tampered signature, a raw id, and the wrong secret', () => {
    const payload = 'k7H3mN9pQ2rT5vX8yZ1aB4cD6eF0gH';
    expect(verifySignedSession(`${payload}.not-the-signature`, secret)).toBeNull();
    expect(verifySignedSession(payload, secret)).toBeNull();
    expect(verifySignedSession(sign(payload), 'other-secret')).toBeNull();
  });
});

describe('credentialFromRequest', () => {
  it('reads a bearer token and the better-auth session cookie', () => {
    expect(credentialFromRequest({ authorization: 'Bearer signed.token' })).toBe('signed.token');
    expect(
      credentialFromRequest({
        cookie: 'other=1; better-auth.session_token=signed.token; theme=light',
      }),
    ).toBe('signed.token');
  });
});
