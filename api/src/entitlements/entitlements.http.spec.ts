import { Controller, Get, Global, INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterEach, describe, expect, it } from 'vitest';
import { runWithTenant } from '../tenancy/context.js';
import { RequiresModule } from './entitlement.decorators.js';
import { EntitlementsModule } from './entitlements.module.js';

@RequiresModule('sales')
@Controller('sales')
class SalesStub {
  @Get()
  list() {
    return [];
  }
}

@RequiresModule('products', { readable: true })
@Controller('products')
class ProductsStub {
  @Get()
  list() {
    return [];
  }
  @Post()
  create() {
    return { ok: true };
  }
}

@Controller('dashboard')
class DashboardStub {
  @Get()
  report() {
    return { ok: true };
  }
}

type Row = Record<string, unknown>;

async function start(subscription: Row | undefined) {
  const dataSource = {
    query: async (sql: string) => (sql.includes('from client_subscriptions') && subscription ? [subscription] : []),
  };
  @Global()
  @Module({ providers: [{ provide: DataSource, useValue: dataSource }], exports: [DataSource] })
  class FakeDatabase {}

  const fixture = await Test.createTestingModule({
    imports: [FakeDatabase, EntitlementsModule],
    controllers: [SalesStub, ProductsStub, DashboardStub],
  }).compile();
  const app: INestApplication<App> = fixture.createNestApplication();
  app.use((_req: Request, _res: Response, next: NextFunction) => runWithTenant('tenant-1', () => next()));
  await app.init();
  return app;
}

const starter = { packageName: 'Starter', status: 'paid', expiresAt: null, modules: ['products'], maxProducts: null, maxWarehouses: null };

describe('package rules over HTTP', () => {
  let app: INestApplication<App> | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('answers with the package and blocks modules it leaves out', async () => {
    app = await start(starter);
    const server = app.getHttpServer();
    const entitlements = await request(server).get('/entitlements').expect(200);
    expect(entitlements.body).toMatchObject({ restricted: true, packageName: 'Starter', modules: ['products'], expired: false });
    await request(server).get('/products').expect(200);
    await request(server).post('/products').expect(201);
    await request(server).get('/dashboard').expect(200);
    const blocked = await request(server).get('/sales').expect(403);
    expect(blocked.body).toMatchObject({ code: 'module_disabled' });
  });

  it('keeps lookups readable when the module is off', async () => {
    app = await start({ ...starter, modules: ['sales'] });
    const server = app.getHttpServer();
    await request(server).get('/products').expect(200);
    await request(server).post('/products').expect(403);
    await request(server).get('/sales').expect(200);
  });

  it('shuts the stock after the expiry date but still reports why', async () => {
    app = await start({ ...starter, expiresAt: new Date(Date.now() - 1000) });
    const server = app.getHttpServer();
    const blocked = await request(server).get('/dashboard').expect(403);
    expect(blocked.body).toMatchObject({ code: 'package_expired' });
    await request(server).get('/products').expect(403);
    const entitlements = await request(server).get('/entitlements').expect(200);
    expect(entitlements.body.expired).toBe(true);
  });

  it('leaves a stock without a package open', async () => {
    app = await start(undefined);
    const server = app.getHttpServer();
    await request(server).get('/sales').expect(200);
    const entitlements = await request(server).get('/entitlements').expect(200);
    expect(entitlements.body.restricted).toBe(false);
  });
});
