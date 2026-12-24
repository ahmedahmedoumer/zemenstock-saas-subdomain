import { createHmac } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { currentAccess } from '../access/context.js';
import { currentActor } from '../common/actor.js';
import { currentTenantId } from '../tenancy/context.js';
import { bindActor, isOpenPath } from './actor-context.js';

const secret = 'test-secret-value';

function sign(payload: string) {
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function response() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
  };
  return res;
}

function source(options: { tenant?: boolean; userId?: string | null; member?: boolean; role?: string; personId?: string }) {
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('from tenants')) {
        return options.tenant === false ? [] : [{ id: 'tenant-1', status: 'active' }];
      }
      if (sql.includes('"session"')) return options.userId ? [{ userId: options.userId }] : [];
      if (sql.includes('from memberships')) return options.member === false ? [] : [{ role: options.role ?? 'owner', personId: options.personId ?? null }];
      return [];
    }),
  } as unknown as DataSource;
}

describe('isOpenPath', () => {
  it('leaves the storefront and uploaded images open', () => {
    expect(isOpenPath('/')).toBe(true);
    expect(isOpenPath('/health')).toBe(true);
    expect(isOpenPath('/store/products')).toBe(true);
    expect(isOpenPath('/api/storefront/home')).toBe(true);
    expect(isOpenPath('/uploads/item.png')).toBe(true);
    expect(isOpenPath('/products')).toBe(false);
  });
});

describe('bindActor', () => {
  it('rejects a bearer token that is not a live session', async () => {
    process.env.BETTER_AUTH_SECRET = secret;
    const res = response();
    const next = vi.fn() as NextFunction;
    const dataSource = source({ userId: null });
    await bindActor(
      dataSource,
      { path: '/sales', url: '/sales', headers: { authorization: `Bearer ${sign('missing')}`, 'x-tenant-slug': 'zemen' } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a stock request that has no session', async () => {
    const res = response();
    const next = vi.fn() as NextFunction;
    await bindActor(
      source({}),
      { path: '/products', url: '/products', headers: { 'x-actor-id': 'person-1', 'x-tenant-slug': 'zemen' } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(res.statusCode).toBe(401);
    expect(res.headers['x-tenant-slug']).toBe('zemen');
    expect(res.headers['x-tenant-id']).toBe('tenant-1');
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts the web proxy token and keeps the request inside the stock', async () => {
    process.env.INTERNAL_API_TOKEN = 'test-internal';
    const res = response();
    let seen: string | null = null;
    const next = vi.fn(() => {
      seen = currentTenantId();
    }) as NextFunction;
    await bindActor(
      source({}),
      {
        path: '/products',
        url: '/products',
        headers: { 'x-actor-id': 'person-1', 'x-internal-token': 'test-internal', 'x-tenant-slug': 'abebe-shop' },
      } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(next).toHaveBeenCalledOnce();
    expect(seen).toBe('tenant-1');
    expect(res.headers['x-tenant-slug']).toBe('abebe-shop');
    expect(res.headers['x-tenant-id']).toBe('tenant-1');
    delete process.env.INTERNAL_API_TOKEN;
  });

  it('opens the public shop on the default stock when no address is sent', async () => {
    const res = response();
    let seen: string | null = null;
    const next = vi.fn(() => {
      seen = currentTenantId();
    }) as NextFunction;
    await bindActor(
      source({}),
      { path: '/api/storefront/home', url: '/api/storefront/home', headers: { host: 'api.adewire.com' } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(next).toHaveBeenCalledOnce();
    expect(seen).toBe('tenant-1');
    expect(res.headers['x-tenant-slug']).toBe('zemen');
  });

  it('rejects a request that does not name a stock', async () => {
    const res = response();
    const next = vi.fn() as NextFunction;
    await bindActor(
      source({}),
      { path: '/products', url: '/products', headers: {} } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(res.statusCode).toBe(400);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts a signed token for a member of the stock', async () => {
    process.env.BETTER_AUTH_SECRET = secret;
    const res = response();
    const next = vi.fn() as NextFunction;
    const dataSource = source({ userId: 'user-1' });
    await bindActor(
      dataSource,
      { path: '/products', url: '/products', headers: { authorization: `Bearer ${sign('session-1')}`, 'x-tenant-slug': 'zemen' } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(next).toHaveBeenCalledOnce();
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('session'), ['session-1']);
  });

  it('refuses a signed token for someone who is not a member', async () => {
    process.env.BETTER_AUTH_SECRET = secret;
    const res = response();
    const next = vi.fn() as NextFunction;
    await bindActor(
      source({ userId: 'user-1', member: false }),
      { path: '/products', url: '/products', headers: { authorization: `Bearer ${sign('session-1')}`, 'x-tenant-slug': 'zemen' } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  async function actorFor(options: Parameters<typeof source>[0], headers: Record<string, string>) {
    process.env.BETTER_AUTH_SECRET = secret;
    process.env.INTERNAL_API_TOKEN = 'test-internal';
    const res = response();
    let seen: { actor: string | null; owner: boolean | null } | null = null;
    const next = (() => {
      seen = { actor: currentActor(), owner: currentAccess()?.owner ?? null };
    }) as NextFunction;
    await bindActor(
      source(options),
      { path: '/sales', url: '/sales', headers: { 'x-tenant-slug': 'zemen', ...headers } } as unknown as Request,
      res as unknown as Response,
      next,
    );
    delete process.env.INTERNAL_API_TOKEN;
    return { seen: seen as { actor: string | null; owner: boolean | null } | null, status: res.statusCode };
  }

  it('signs records with the person behind the session, whatever id the caller sends', async () => {
    const { seen } = await actorFor(
      { userId: 'user-1', role: 'member', personId: 'person-1' },
      { authorization: `Bearer ${sign('session-1')}`, 'x-actor-id': 'someone-else', 'x-auth-user-id': 'someone-else' },
    );
    expect(seen).toEqual({ actor: 'person-1', owner: false });
  });

  it('believes the signed-in id only when the web app sends it with its token', async () => {
    const trusted = await actorFor({ role: 'member', personId: 'person-1' }, { 'x-internal-token': 'test-internal', 'x-auth-user-id': 'user-1' });
    expect(trusted.seen).toEqual({ actor: 'person-1', owner: false });
    const forged = await actorFor({ role: 'member', personId: 'person-1' }, { 'x-internal-token': 'wrong', 'x-auth-user-id': 'user-1' });
    expect(forged).toEqual({ seen: null, status: 401 });
  });

  it('refuses a proxied login that is not a member of the stock', async () => {
    const result = await actorFor({ member: false }, { 'x-internal-token': 'test-internal', 'x-auth-user-id': 'user-1' });
    expect(result).toEqual({ seen: null, status: 403 });
  });
});
