import type { INestApplication } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import type { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addLogin, addPerson, addStock, startApi, temporaryDatabase } from './stock.js';

type Login = Awaited<ReturnType<typeof addLogin>>;
type Verb = 'get' | 'post' | 'put' | 'patch' | 'delete';

const VERBS: Partial<Record<RequestMethod, Verb>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};
/** Reached without a login on purpose. */
const PUBLIC = /^\/($|health|store(\/|$)|api\/storefront)/;

const JUNK = {
  name: { nested: true },
  code: ['x'],
  role: 'customer',
  phone: 5,
  email: {},
  amount: 'lots',
  cost: 'x',
  price: {},
  unit: 1,
  lines: [null, { productId: {}, qty: 'many', unitPrice: [] }],
  payments: 'none',
  partyId: { id: 1 },
  warehouseId: 12,
  warehouseIds: 'all',
  fromWarehouseId: [],
  toWarehouseId: {},
  receiverId: 4,
  sourceId: {},
  categoryId: [],
  paymentStatus: 'paid',
  paymentMethod: 'bank',
  bankId: {},
  date: 'yesterday',
  startDate: 'x',
  endDate: 5,
  schedule: 'fixed',
  day: 'x',
  month: 'x',
  personId: {},
  status: {},
  permissions: 'all',
  strings: 'x',
};

describe('every route', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;
  let app: INestApplication<App>;
  let owner: Login;
  let outsider: Login;
  let routes: Array<{ verb: Verb; path: string }>;
  const made: Record<string, string> = {};

  /** Runs one request per route, a few at a time, and lists the answers that break the rule. */
  async function broken(login: Login, body: object | undefined, bad: (status: number, body: unknown) => boolean, list = routes) {
    const found: string[] = [];
    const queue = [...list];
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        for (let route = queue.shift(); route; route = queue.shift()) {
          const path = route.path.replace(/:\w+/g, 'no-such-record');
          const response = await login.send(route.verb, path, route.verb === 'get' ? undefined : body);
          if (bad(response.status, response.body))
            found.push(`${route.verb} ${route.path} -> ${response.status} ${response.text.slice(0, 120)}`);
        }
      }),
    );
    return found;
  }

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
    ({ app } = await startApi(database.name, client));
    const stock = await addStock(client, 'first-shop');
    const other = await addStock(client, 'second-shop');
    await addPerson(client, stock, { email: 'owner@first.test', owner: true, all: true });
    await addPerson(client, other, { email: 'owner@second.test', owner: true, all: true });
    owner = await addLogin(client, app, stock, { email: 'owner@first.test', role: 'owner' });
    outsider = await addLogin(client, app, other, { email: 'owner@second.test', role: 'owner' });

    routes = [];
    for (const module of app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const base = String(Reflect.getMetadata('path', metatype) ?? '');
        const prototype = metatype.prototype as Record<string, unknown>;
        for (const name of Object.getOwnPropertyNames(prototype)) {
          const handler = prototype[name];
          if (typeof handler !== 'function' || !Reflect.hasMetadata('path', handler)) continue;
          const verb = VERBS[Reflect.getMetadata('method', handler) as RequestMethod];
          const path = `/${[base, Reflect.getMetadata('path', handler)].join('/')}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
          if (verb) routes.push({ verb, path });
        }
      }
    }

    const create = async (key: string, path: string, body: object) => {
      made[key] = (await owner.send('post', path, body).expect(201)).body.id;
    };
    await create('warehouse', '/warehouses', { name: 'Main' });
    await create('second', '/warehouses', { name: 'Second' });
    await create('customer', '/people', { role: 'customer', name: 'Sara' });
    await create('supplier', '/people', { role: 'supplier', name: 'Abebe' });
    await create('receiver', '/people', { role: 'user', name: 'Keeper', allWarehouses: true, permissionGroupId: 'admin' });
    await create('product', '/products', {
      name: 'Soap',
      code: 'S1',
      unit: 'pc',
      cost: '10',
      price: '20',
      warehouseId: made.warehouse,
      initialQty: '50',
    });
    await create('bank', '/banks', { name: 'CBE', openingBalance: 100 });
    await create('category', '/expense-categories', { name: 'Fuel' });
    const lines = [{ productId: made.product, qty: 2, unitPrice: 20 }];
    const paid = { warehouseId: made.warehouse, paymentStatus: 'partial', paymentMethod: 'bank', bankId: made.bank, paidAmount: 10, lines };
    await create('sale', '/sales', { ...paid, partyId: made.customer });
    await create('purchase', '/purchases', { ...paid, partyId: made.supplier });
    await create('quotation', '/quotations', { partyId: made.customer, warehouseId: made.warehouse, lines });
    await create('adjustment', '/adjustments', { warehouseId: made.warehouse, lines: [{ productId: made.product, actualQty: 45 }] });
    await create('transfer', '/transfers', {
      fromWarehouseId: made.warehouse,
      toWarehouseId: made.second,
      receiverId: made.receiver,
      lines,
    });
    await create('saleReturn', '/sale-returns', { sourceId: made.sale, lines: [{ productId: made.product, qty: 1 }] });
    await create('purchaseReturn', '/purchase-returns', { sourceId: made.purchase, lines: [{ productId: made.product, qty: 1 }] });
    await create('expense', '/expenses', {
      categoryId: made.category,
      warehouseId: made.warehouse,
      amount: 5,
      paymentMethod: 'cash',
      schedule: 'fixed',
      date: '2026-12-01',
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.end();
    await database?.drop();
  });

  it('asks for a login', async () => {
    const open: string[] = [];
    for (const { verb, path } of routes.filter((route) => !PUBLIC.test(route.path))) {
      const { status } = await request(app.getHttpServer())[verb](path.replace(/:\w+/g, 'x')).set('x-tenant-slug', 'first-shop');
      if (status !== 401) open.push(`${verb} ${path} -> ${status}`);
    }
    expect(open).toEqual([]);
    await owner.send('get', '/sales', undefined, { authorization: 'Bearer forged.token' }).expect(401);
    await owner.send('get', '/sales', undefined, { 'x-tenant-slug': 'no-such-shop' }).expect(404);
    await owner.send('get', '/sales', undefined, { 'x-tenant-slug': 'second-shop' }).expect(403);
  });

  it('answers empty and unreadable requests without breaking', async () => {
    const crashed = (status: number) => status >= 500;
    const writes = routes.filter((route) => route.verb !== 'get');
    expect(await broken(outsider, undefined, crashed)).toEqual([]);
    expect(await broken(outsider, {}, crashed, writes)).toEqual([]);
    expect(await broken(outsider, JUNK, crashed, writes)).toEqual([]);
  });

  it("never lists, opens or changes another stock's records", async () => {
    const leaks: string[] = [];
    const values = Object.values(made);
    for (const { path } of routes.filter((route) => route.verb === 'get' && !route.path.includes(':') && !PUBLIC.test(route.path))) {
      const { text } = await outsider.send('get', `${path}?from=2026-01-01&to=2026-12-31`);
      if (values.some((id) => text.includes(id))) leaks.push(path);
    }
    const records: Array<[string, string]> = [
      ['/products', made.product],
      ['/sales', made.sale],
      ['/purchases', made.purchase],
      ['/quotations', made.quotation],
      ['/adjustments', made.adjustment],
      ['/sale-returns', made.saleReturn],
      ['/purchase-returns', made.purchaseReturn],
    ];
    for (const [path, id] of records) {
      const { status } = await outsider.send('get', `${path}/${id}`);
      if (status !== 404) leaks.push(`get ${path} -> ${status}`);
    }
    for (const [path, id] of [
      ...records,
      ['/people', made.customer],
      ['/warehouses', made.second],
      ['/banks', made.bank],
      ['/expenses', made.expense],
      ['/expense-categories', made.category],
    ]) {
      const { status } = await outsider.send('delete', `${path}/${id}`);
      if (status !== 404) leaks.push(`delete ${path} -> ${status}`);
    }
    const borrowed = {
      partyId: made.customer,
      warehouseId: made.warehouse,
      paymentStatus: 'pending',
      lines: [{ productId: made.product, qty: 1, unitPrice: 1 }],
    };
    await outsider.send('post', '/sales', borrowed).expect(400);
    await outsider.send('post', '/quotations', borrowed).expect(400);
    await outsider.send('patch', `/sales/${made.sale}`, borrowed).expect(404);
    await outsider.send('post', `/sales/${made.sale}/payments`, { amount: 1, paymentMethod: 'cash' }).expect(404);
    await outsider.send('post', `/transfers/${made.transfer}/approve`, {}).expect(404);
    await outsider.send('post', `/people/${made.customer}/pay-due`, { paymentMethod: 'cash' }).expect(404);
    expect(leaks).toEqual([]);
    expect((await owner.send('get', `/sales/${made.sale}`).expect(200)).body.paidAmount).toBe(10);
  });

  it('adds up what people owe and what each account holds', async () => {
    const people = (await owner.send('get', '/people').expect(200)).body as Array<{ id: string; due: number; returnDue: number }>;
    expect(people.find((person) => person.id === made.customer)).toMatchObject({ due: 30, returnDue: 20 });
    expect(people.find((person) => person.id === made.supplier)).toMatchObject({ due: 30, returnDue: 20 });
    const banks = (await owner.send('get', '/banks').expect(200)).body;
    expect(banks.find((bank: { id: string }) => bank.id === made.bank)).toMatchObject({ balance: 100 });
    expect(banks.find((bank: { kind: string }) => bank.kind === 'cash')).toMatchObject({ balance: -5 });
  });

  it('filters and pages lists in the database', async () => {
    const total = async (path: string) => (await owner.send('get', path).expect(200)).body.total as number;
    expect(await total('/sales?page=1&limit=5&party=SAR')).toBe(1);
    expect(await total('/sales?page=1&limit=5&party=%25')).toBe(0);
    expect(await total(`/sales?page=1&limit=5&warehouseId=${made.second}`)).toBe(0);
    expect(await total('/sales?page=1&limit=5&reference=sl_0001&status=partial')).toBe(1);
    expect(await total(`/products?page=1&limit=5&product=oa&warehouseId=${made.warehouse}`)).toBe(1);
    expect(await total('/products?page=1&limit=5&code=zzz')).toBe(0);
    expect(await total('/products?page=1&limit=5&search=oa')).toBe(1);
    expect(await total('/products?page=1&limit=5&search=%25')).toBe(0);
    expect(await total('/sales?page=1&limit=5&search=sar')).toBe(1);
    expect(await total('/sales?page=1&limit=5&search=sl_0001&status=partial&party=sar')).toBe(1);
    expect(await total('/sales?page=1&limit=5&search=sar&party=zzz')).toBe(0);
    expect(await total('/sales?page=1&limit=5&search=nobody')).toBe(0);
  });
});
