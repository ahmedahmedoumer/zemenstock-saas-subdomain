import type { NextFunction, Request, Response } from 'express';
import type { DataSource } from 'typeorm';
import { runWithAccess, type StaffAccess } from '../access/context.js';
import { ACCOUNT_DISABLED, resolveStaffAccess } from '../access/resolve.js';
import { runWithActor } from '../common/actor.js';
import { credentialFromRequest, verifySignedSession } from './session-token.js';
import { runWithTenant } from '../tenancy/context.js';
import { findTenant } from '../tenancy/lookup.js';
import { internalApiToken, tokensMatch } from '../tenancy/internal-token.js';
import { defaultTenantSlug, normalizeSlug, slugFromHost } from '../tenancy/slug.js';

const OPEN_PREFIXES = ['/store', '/api/storefront', '/uploads'];

function authSecret() {
  let secret = process.env.BETTER_AUTH_SECRET?.trim() ?? '';
  if ((secret.startsWith("'") && secret.endsWith("'")) || (secret.startsWith('"') && secret.endsWith('"'))) {
    secret = secret.slice(1, -1);
  }
  return secret;
}

function headerValue(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim() ?? '';
}

export function isPublicProbe(path: string) {
  const clean = path.split('?')[0] ?? path;
  return clean === '/' || clean === '/health' || clean.startsWith('/uploads');
}

export function isOpenPath(path: string) {
  const clean = path.split('?')[0] ?? path;
  return isPublicProbe(clean) || OPEN_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function requestedSlug(req: Request) {
  const host = headerValue(req.headers['x-forwarded-host']) || headerValue(req.headers.host);
  const fromHost = slugFromHost(host, process.env.ROOT_DOMAIN);
  if (fromHost) return fromHost;
  const explicit = headerValue(req.headers['x-tenant-slug']);
  if (explicit) return normalizeSlug(explicit);
  return null;
}

export async function bindActor(dataSource: DataSource, req: Request, res: Response, next: NextFunction) {
  try {
    await bindRequest(dataSource, req, res, next);
  } catch (error) {
    next(error);
  }
}

async function bindRequest(dataSource: DataSource, req: Request, res: Response, next: NextFunction) {
  const path = req.path || req.url || '/';
  // About a login and every stock it belongs to, so it carries no stock address.
  if (/^\/internal(\/|$)/i.test(path)) {
    if (!tokensMatch(headerValue(req.headers['x-internal-token']), internalApiToken())) {
      res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
      return;
    }
    runWithTenant(null, () => runWithAccess(null, () => runWithActor(null, () => next())));
    return;
  }
  const open = isOpenPath(path);
  const slug = requestedSlug(req) ?? (isOpenPath(path) && !isPublicProbe(path) ? defaultTenantSlug() : null);
  if (!slug) {
    if (isPublicProbe(path)) {
      runWithTenant(null, () => runWithActor(null, () => next()));
      return;
    }
    res.status(400).json({ message: 'Enter the stock address for this account.' });
    return;
  }

  const tenant = await findTenant(dataSource, slug);
  if (!tenant) {
    if (isPublicProbe(path)) {
      runWithTenant(null, () => runWithActor(null, () => next()));
      return;
    }
    res.status(404).json({ message: 'This stock address does not exist.' });
    return;
  }
  res.setHeader('x-tenant-slug', slug);
  res.setHeader('x-tenant-id', tenant.id);
  if (tenant.status !== 'active') {
    res.status(403).json({ message: 'This stock is not active.' });
    return;
  }

  const presentedInternal = headerValue(req.headers['x-internal-token']);
  if (presentedInternal && !tokensMatch(presentedInternal, internalApiToken())) {
    res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
    return;
  }
  const internal = tokensMatch(presentedInternal, internalApiToken());
  const credential = credentialFromRequest(req.headers);

  // The web app has already checked the session. It says whose it was, and only its token makes that count.
  const proxiedUserId = internal ? headerValue(req.headers['x-auth-user-id']) : '';
  if (proxiedUserId) {
    const access = await resolveStaffAccess(dataSource, tenant.id, proxiedUserId);
    if (access === ACCOUNT_DISABLED) {
      refuseDisabled(res);
      return;
    }
    if (!access) {
      res.status(403).json({ message: 'This account is not a member of this stock.' });
      return;
    }
    runAsStaff(tenant.id, access, next);
    return;
  }

  if (!credential) {
    if (internal || open) {
      runAnonymously(tenant.id, next);
      return;
    }
    res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
    return;
  }

  const sessionToken = verifySignedSession(credential, authSecret());
  const rows: Array<{ userId: string }> = sessionToken
    ? await dataSource.query('select "userId" from "session" where token = $1 and "expiresAt" > now() limit 1', [sessionToken])
    : [];
  const userId = rows[0]?.userId;
  if (!userId) {
    if (open) {
      runAnonymously(tenant.id, next);
      return;
    }
    // Switching an account off ends its sessions. An app that says who was signed in learns why, so it can close.
    const claimed = sessionToken ? headerValue(req.headers['x-account-id']) : '';
    if (claimed && (await resolveStaffAccess(dataSource, tenant.id, claimed)) === ACCOUNT_DISABLED) {
      refuseDisabled(res);
      return;
    }
    res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
    return;
  }
  const access = await resolveStaffAccess(dataSource, tenant.id, userId);
  if (access === ACCOUNT_DISABLED && !open) {
    refuseDisabled(res);
    return;
  }
  if (access && access !== ACCOUNT_DISABLED) {
    runAsStaff(tenant.id, access, next);
    return;
  }
  if (open) {
    runAnonymously(tenant.id, next);
    return;
  }
  res.status(403).json({ message: 'This account is not a member of this stock.' });
}

/** 401, so the apps end their session as they do when it expires. */
function refuseDisabled(res: Response) {
  res.status(401).json({ code: 'account_disabled', message: 'This account is switched off. Ask the owner of the stock to turn it on.' });
}

/** Records are signed with the People record behind the login, never with an id the caller sent. */
function runAsStaff(tenantId: string, access: StaffAccess, next: NextFunction) {
  runWithTenant(tenantId, () => runWithAccess(access, () => runWithActor(access.personId ?? access.userId, () => next())));
}

function runAnonymously(tenantId: string, next: NextFunction) {
  runWithTenant(tenantId, () => runWithAccess(null, () => runWithActor(null, () => next())));
}
