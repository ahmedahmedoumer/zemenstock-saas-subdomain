import type { NextFunction, Request, Response } from 'express';
import type { DataSource } from 'typeorm';
import { runWithActor } from '../common/actor.js';
import { credentialFromRequest, verifySignedSession } from './session-token.js';
import { runWithTenant } from '../tenancy/context.js';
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
  const open = isOpenPath(path);
  const headerActor = typeof req.headers['x-actor-id'] === 'string' ? req.headers['x-actor-id'].trim() : '';
  const slug = requestedSlug(req) ?? (isOpenPath(path) && !isPublicProbe(path) ? defaultTenantSlug() : null);
  if (!slug) {
    if (isPublicProbe(path)) {
      runWithTenant(null, () => runWithActor(null, () => next()));
      return;
    }
    res.status(400).json({ message: 'Enter the stock address for this account.' });
    return;
  }

  const tenants: Array<{ id: string; status: string }> = await dataSource.query(
    'select id, status from tenants where slug = $1 limit 1',
    [slug],
  );
  const tenant = tenants[0];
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

  if (!credential) {
    if (internal || open) {
      runWithTenant(tenant.id, () => runWithActor(headerActor || null, () => next()));
      return;
    }
    res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
    return;
  }

  const secret = authSecret();
  const sessionToken = verifySignedSession(credential, secret);
  if (!sessionToken) {
    if (open) {
      runWithTenant(tenant.id, () => runWithActor(null, () => next()));
      return;
    }
    res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
    return;
  }

  try {
    const rows: Array<{ userId: string }> = await dataSource.query(
      'select "userId" from "session" where token = $1 and "expiresAt" > now() limit 1',
      [sessionToken],
    );
    const userId = rows[0]?.userId;
    if (!userId) {
      if (open) {
        runWithTenant(tenant.id, () => runWithActor(null, () => next()));
        return;
      }
      res.status(401).json({ message: 'Your session is not authorized. Sign in again.' });
      return;
    }
    if (!open) {
      const members: Array<{ role: string }> = await dataSource.query(
        'select role from memberships where "userId" = $1 and "tenantId" = $2 limit 1',
        [userId, tenant.id],
      );
      if (!members[0]) {
        res.status(403).json({ message: 'This account is not a member of this stock.' });
        return;
      }
    }
    runWithTenant(tenant.id, () => runWithActor(headerActor || userId, () => next()));
  } catch (error) {
    next(error);
  }
}
