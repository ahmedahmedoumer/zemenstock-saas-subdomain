import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import type { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERMISSION_RULE } from '../src/access/access.decorators.js';
import { PeopleService } from '../src/people/people.service.js';
import { addLogin, addPerson, addStock, startApi, temporaryDatabase } from './stock.js';

const on = { view: true, create: true, edit: true, delete: true };

describe('roles, over HTTP against Postgres', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;
  let app: INestApplication<App>;
  let prepare: () => Promise<void>;
  let owner: Awaited<ReturnType<typeof addLogin>>;
  let cashier: typeof owner;
  let manager: typeof owner;
  let outsider: typeof owner;
  let stranger: typeof owner;
  const ids = { north: '', south: '', customer: '', product: '', cashier: '', manager: '', ownerSale: '', cashierSale: '', southSale: '' };

  const sale = (warehouseId: string) => ({
    partyId: ids.customer,
    warehouseId,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    lines: [{ productId: ids.product, qty: 1, unitPrice: 20 }],
  });

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
    ({ app, prepare } = await startApi(database.name, client));
    const stock = await addStock(client, 'abebe-shop');
    const other = await addStock(client, 'other-shop');
    await addPerson(client, stock, { email: 'owner@abebe.test', owner: true, all: true });
    owner = await addLogin(client, app, stock, { email: 'owner@abebe.test', role: 'owner' });
    outsider = await addLogin(client, app, other, { email: 'owner@other.test', role: 'owner' });
    stranger = await addLogin(client, app, stock, { email: 'signup@nowhere.test', role: 'member' });

    ids.north = (await owner.send('post', '/warehouses', { name: 'North', phone: '1', email: 'n@abebe.test' }).expect(201)).body.id;
    ids.south = (await owner.send('post', '/warehouses', { name: 'South', phone: '1', email: 's@abebe.test' }).expect(201)).body.id;
    ids.customer = (await owner.send('post', '/people', { role: 'customer', name: 'Sara', phone: '0911000000' }).expect(201)).body.id;
    ids.product = (
      await owner
        .send('post', '/products', {
          name: 'Soap',
          code: 'S1',
          unit: 'pc',
          cost: '10',
          price: '20',
          openings: JSON.stringify([
            { warehouseId: ids.north, qty: '100' },
            { warehouseId: ids.south, qty: '100' },
          ]),
        })
        .expect(201)
    ).body.id;
    await owner
      .send('post', '/permission-groups', {
        id: 'role-manager',
        name: 'Branch manager',
        permissions: {
          sales: on,
          people: on,
          'user-role': on,
          'view-others': { view: true },
          'sales-return': on,
          purchases: on,
          'purchase-return': on,
        },
      })
      .expect(201);
    ids.cashier = await addPerson(client, stock, { email: 'cashier@abebe.test', group: 'cashier', warehouses: [ids.north] });
    ids.manager = await addPerson(client, stock, { email: 'manager@abebe.test', group: 'role-manager', warehouses: [ids.north] });
    cashier = await addLogin(client, app, stock, { email: 'cashier@abebe.test', role: 'member' });
    manager = await addLogin(client, app, stock, { email: 'manager@abebe.test', role: 'member' });

    ids.ownerSale = (await owner.send('post', '/sales', sale(ids.north)).expect(201)).body.id;
    ids.southSale = (await owner.send('post', '/sales', sale(ids.south)).expect(201)).body.id;
    ids.cashierSale = (
      await cashier.send('post', '/sales', sale(ids.north), { 'x-actor-id': 'pretend-owner', 'x-auth-user-id': owner.userId }).expect(201)
    ).body.id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.end();
    await database?.drop();
  });

  it('serves the public name and health without a login', async () => {
    await request(app.getHttpServer()).get('/').expect(200).expect('Zemen Stock API');
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('has a permission rule on every route', () => {
    const open: string[] = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype || Reflect.hasMetadata(PERMISSION_RULE, metatype)) continue;
        const prototype = metatype.prototype as Record<string, unknown>;
        for (const name of Object.getOwnPropertyNames(prototype)) {
          const handler = prototype[name];
          if (typeof handler !== 'function' || !Reflect.hasMetadata('path', handler)) continue;
          if (!Reflect.hasMetadata(PERMISSION_RULE, handler)) open.push(`${metatype.name}.${name}`);
        }
      }
    }
    expect(open).toEqual([]);
  });

  it('signs a sale with the person who is logged in, not the id they send', async () => {
    const { rows } = await client.query('select "createdById" from sales where id = $1', [ids.cashierSale]);
    expect(rows[0].createdById).toBe(ids.cashier);
  });

  it('shows a cashier only their own sales, with a total to match', async () => {
    const list = await cashier.send('get', '/sales').expect(200);
    expect(list.body.map((row: { id: string }) => row.id)).toEqual([ids.cashierSale]);
    const page = await cashier.send('get', '/sales?page=1&limit=10').expect(200);
    expect(page.body.total).toBe(1);
    await cashier.send('get', `/sales/${ids.ownerSale}`).expect(403);
    await cashier.send('get', `/sales/${ids.cashierSale}`).expect(200);
    expect((await owner.send('get', '/sales').expect(200)).body).toHaveLength(3);
  });

  it('keeps a manager who sees everyone inside their own warehouse', async () => {
    const list = await manager.send('get', '/sales').expect(200);
    expect(list.body.map((row: { id: string }) => row.id).sort()).toEqual([ids.ownerSale, ids.cashierSale].sort());
    await manager.send('get', `/sales/${ids.southSale}`).expect(403);
    await manager.send('delete', `/sales/${ids.southSale}`).expect(403);
  });

  it('refuses actions the role leaves out', async () => {
    await cashier.send('delete', `/sales/${ids.cashierSale}`).expect(403);
    await cashier.send('patch', `/sales/${ids.cashierSale}`, sale(ids.north)).expect(403);
    await cashier.send('post', '/sales', sale(ids.south)).expect(403);
    await cashier.send('post', '/products', { name: 'X', code: 'X', unit: 'pc', cost: '1', price: '1' }).expect(403);
    await cashier.send('put', '/settings', { companyName: 'Mine now' }).expect(403);
    await cashier.send('delete', `/warehouses/${ids.north}`).expect(403);
    await cashier.send('get', '/hrm/payroll').expect(403);
    await cashier.send('get', '/dashboard').expect(403);
  });

  it('still gives a cashier the lists a sale is made from', async () => {
    for (const path of ['/products', '/people?role=customer', '/warehouses', '/banks', '/units', '/settings']) {
      await cashier.send('get', path).expect(200);
    }
    expect((await cashier.send('get', '/expenses').expect(200)).body).toEqual([]);
  });

  it('tells the apps what the login may do', async () => {
    const me = (await cashier.send('get', '/access/me').expect(200)).body;
    expect(me).toMatchObject({ owner: false, actorId: ids.cashier, allWarehouses: false, warehouseIds: [ids.north] });
    expect(me.permissions.sales).toEqual({ view: true, create: true, edit: false, delete: false });
    expect((await owner.send('get', '/access/me').expect(200)).body.owner).toBe(true);
  });

  it('stops anyone handing out, or taking over, more access than they have', async () => {
    const promote = { name: 'Me', email: 'manager@abebe.test', warehouseIds: [ids.north], permissionGroupId: 'admin' };
    await cashier.send('patch', `/people/${ids.cashier}`, promote).expect(403);
    await manager.send('patch', `/people/${ids.manager}`, promote).expect(403);
    await manager
      .send('patch', `/people/${ids.manager}`, { ...promote, permissionGroupId: 'role-manager', allWarehouses: true })
      .expect(403);
    await manager
      .send('post', '/people', {
        role: 'user',
        name: 'Admin friend',
        email: 'friend@abebe.test',
        permissionGroupId: 'admin',
        warehouseIds: [ids.north],
      })
      .expect(403);
    await manager.send('post', '/permission-groups', { name: 'More', permissions: { accounting: on } }).expect(403);
    await manager.send('patch', '/permission-groups/admin', { name: 'Admin', permissions: {} }).expect(400);
    await manager
      .send('post', '/people/check', {
        role: 'user',
        name: 'New',
        email: 'new@abebe.test',
        permissionGroupId: 'cashier',
        warehouseIds: [ids.north],
      })
      .expect(201);
    const { rows } = await client.query('select "permissionGroupId" from people where id = any($1) order by "permissionGroupId"', [
      [ids.cashier, ids.manager],
    ]);
    expect(rows.map((row) => row.permissionGroupId)).toEqual(['cashier', 'role-manager']);
  });

  it('keeps roles inside their own stock', async () => {
    const groups = (await outsider.send('get', '/permission-groups').expect(200)).body as Array<{ id: string }>;
    expect(groups.map((group) => group.id)).toEqual(['admin', 'cashier']);
    await outsider.send('delete', '/permission-groups/role-manager').expect(404);
    await owner.send('delete', '/permission-groups/role-manager').expect(400);
  });

  it('gives nothing to a login that is not on the staff list', async () => {
    await stranger.send('get', '/access/me').expect(200);
    await stranger.send('get', '/people').expect(403);
    await stranger.send('get', '/products').expect(403);
    await stranger.send('get', '/sync/pull').expect(403);
  });

  it('checks phone sync the same way, and marks a refusal so the phone stops retrying', async () => {
    const operation = (entityType: string, operationType: string, entityId: string, payload: object) => ({
      id: `op-${entityType}-${operationType}`,
      entityType,
      operationType,
      entityId,
      idempotencyKey: `key-${entityType}-${operationType}-${entityId}`,
      payload,
    });
    const pushed = await cashier
      .send('post', '/sync/push', {
        deviceId: 'phone-1',
        operations: [
          operation('sale', 'create', 'local-1', { id: 'local-1', ...sale(ids.north) }),
          operation('sale', 'delete', ids.ownerSale, { id: ids.ownerSale }),
          operation('product', 'delete', ids.product, { id: ids.product }),
        ],
      })
      .expect(201);
    expect(pushed.body.results.map((row: { status: string; code?: string }) => [row.status, row.code ?? null])).toEqual([
      ['synced', null],
      ['conflict', 'not_allowed'],
      ['conflict', 'not_allowed'],
    ]);
    const pulled = await cashier.send('get', '/sync/pull').expect(200);
    const sales = pulled.body.snapshot.sales as Array<{ createdById: string }>;
    expect(sales).toHaveLength(2);
    expect(sales.every((row) => row.createdById === ids.cashier)).toBe(true);
    expect(pulled.body.snapshot.products).toHaveLength(1);
  });

  it('puts back an owner flag that an earlier release cleared', async () => {
    await client.query(`update people set owner = false where email = 'owner@abebe.test'`);
    await prepare();
    const { rows } = await client.query(`select owner from people where email = 'owner@abebe.test'`);
    expect(rows).toEqual([{ owner: true }]);
  });

  it('leaves the owners of other stocks alone when it starts', async () => {
    await app.get(PeopleService).onModuleInit();
    const { rows } = await client.query(`select owner from people where email = 'owner@abebe.test'`);
    expect(rows).toEqual([{ owner: true }]);
  });
});
