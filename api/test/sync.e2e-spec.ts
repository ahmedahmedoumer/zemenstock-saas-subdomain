import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addLogin, addPerson, addStock, startApi, temporaryDatabase } from './stock.js';

type Login = Awaited<ReturnType<typeof addLogin>>;
type Change = { entityType: string; entityId: string; operation: string; record?: Record<string, unknown> };

describe('phone synchronization', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;
  let app: INestApplication<App>;
  let stock: { id: string; slug: string };
  let owner: Login;
  let outsider: Login;
  let cashier: Login;
  const ids = { warehouse: '', customer: '', product: '' };

  const operation = (entityType: string, operationType: string, payload: object, id = randomUUID()) => ({
    id,
    idempotencyKey: id,
    entityType,
    operationType,
    payload,
  });
  const push = async (login: Login, ...operations: object[]) =>
    (await login.send('post', '/sync/push', { deviceId: 'phone', operations }).expect(201)).body.results;
  const latest = async () => Number((await client.query('select coalesce(max(id), 0) as id from sync_changes')).rows[0].id);
  const changesAfter = async (cursor: number, login = owner) =>
    (await login.send('get', `/sync/pull?cursor=${cursor}`).expect(200)).body.changes as Change[];
  const sale = (qty = 1, extra: object = {}) => ({
    partyId: ids.customer,
    warehouseId: ids.warehouse,
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    lines: [{ productId: ids.product, qty, unitPrice: 20 }],
    ...extra,
  });
  const held = async () => (await owner.send('get', `/products/${ids.product}`).expect(200)).body.totalQty as number;

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
    ({ app } = await startApi(database.name, client));
    stock = await addStock(client, 'sync-shop');
    const other = await addStock(client, 'other-shop');
    await addPerson(client, stock, { email: 'owner@sync.test', owner: true, all: true });
    owner = await addLogin(client, app, stock, { email: 'owner@sync.test', role: 'owner' });
    outsider = await addLogin(client, app, other, { email: 'owner@other.test', role: 'owner' });
    ids.warehouse = (await owner.send('post', '/warehouses', { name: 'Main' }).expect(201)).body.id;
    ids.customer = (await owner.send('post', '/people', { role: 'customer', name: 'Sara' }).expect(201)).body.id;
    ids.product = (
      await owner
        .send('post', '/products', {
          name: 'Soap',
          code: 'S1',
          unit: 'pc',
          cost: '10',
          price: '20',
          note: 'Keep dry',
          warehouseId: ids.warehouse,
          initialQty: '100',
        })
        .expect(201)
    ).body.id;
    await addPerson(client, stock, { email: 'cashier@sync.test', group: 'cashier', warehouses: [ids.warehouse] });
    cashier = await addLogin(client, app, stock, { email: 'cashier@sync.test', role: 'member' });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.end();
    await database?.drop();
  });

  it('saves a change once, however many times and however fast the phone sends it', async () => {
    const before = await held();
    const change = operation('sale', 'create', { ...sale(2), clientId: randomUUID() });
    const answers = await Promise.all([1, 2, 3, 4].map(() => push(owner, change)));
    expect(new Set(answers.map(([result]) => result.serverId)).size).toBe(1);
    expect(answers[0][0]).toMatchObject({ status: 'synced', payments: [{ amount: 40, method: 'cash' }] });
    expect(await held()).toBe(before - 2);
  });

  it('gives sales saved at the same moment different numbers', async () => {
    const made = await Promise.all(Array.from({ length: 8 }, () => owner.send('post', '/sales', sale())));
    expect(made.map((response) => response.status)).toEqual(Array(8).fill(201));
    expect(new Set(made.map((response) => response.body.reference)).size).toBe(8);
  });

  it('undoes the whole change when a part of it fails', async () => {
    const before = await held();
    const count = async () => Number((await client.query('select count(*) from sales')).rows[0].count);
    const sales = await count();
    const [tooMany] = await push(owner, operation('sale', 'create', sale(5000)));
    expect(tooMany).toMatchObject({ status: 'conflict', code: 'stock_conflict' });
    const [unpaid] = await push(owner, operation('sale', 'create', sale(1, { paymentMethod: 'bank', bankId: 'nowhere' })));
    expect(unpaid).toMatchObject({ status: 'conflict', code: 'rejected' });
    expect(await held()).toBe(before);
    expect(await count()).toBe(sales);
  });

  it('follows records the phone made offline through their own ids', async () => {
    const local = { customer: randomUUID(), sale: randomUUID(), category: randomUUID() };
    const results = await push(
      owner,
      operation('person', 'create', { clientId: local.customer, role: 'customer', name: 'Offline Abel' }),
      operation('sale', 'create', { ...sale(1, { partyId: local.customer, paymentStatus: 'pending' }), clientId: local.sale }),
      operation('sale', 'update', { ...sale(3, { partyId: local.customer }), id: local.sale }),
      operation('payment', 'create', { kind: 'sale', documentId: local.sale, amount: 60, paymentMethod: 'cash' }),
      operation('sale_return', 'create', { sourceId: local.sale, lines: [{ productId: ids.product, qty: 1 }] }),
      operation('expense_category', 'create', { clientId: local.category, name: 'Fuel' }),
      operation('expense', 'create', {
        categoryId: local.category,
        warehouseId: ids.warehouse,
        amount: 15,
        paymentMethod: 'cash',
        schedule: 'fixed',
        date: '2026-12-01',
      }),
    );
    expect(results.map((result: { status: string; message?: string }) => result.message ?? result.status)).toEqual(Array(7).fill('synced'));
    expect(results[3].record).toMatchObject({ partyName: 'Offline Abel', grandTotal: 60, paymentStatus: 'paid' });
    expect(results[6].payments).toMatchObject([{ amount: 15, direction: 'out' }]);
  });

  it('reports edits, payments and deletes made on the web', async () => {
    const { id } = (await owner.send('post', '/sales', sale(2, { paymentStatus: 'pending' })).expect(201)).body;
    let cursor = await latest();
    await owner.send('patch', `/sales/${id}`, sale(4)).expect(200);
    expect((await changesAfter(cursor)).find((row) => row.entityId === id)?.record).toMatchObject({ grandTotal: 80 });
    cursor = await latest();
    await owner.send('post', `/sales/${id}/payments`, { amount: 30, paymentMethod: 'cash' }).expect(201);
    const paid = await changesAfter(cursor);
    expect(paid.find((row) => row.entityId === id)?.record).toMatchObject({ paidAmount: 30, paymentStatus: 'partial' });
    const payment = paid.find((row) => row.entityType === 'payment');
    cursor = await latest();
    await owner.send('delete', `/sales/${id}`).expect(200);
    const removed = await changesAfter(cursor);
    expect(removed.find((row) => row.entityId === id)).toMatchObject({ entityType: 'sale', operation: 'delete' });
    expect(removed.find((row) => row.entityId === payment?.entityId)).toMatchObject({ entityType: 'payment', operation: 'delete' });
    expect(removed.find((row) => row.entityId === ids.product)?.record).toMatchObject({ totalQty: await held() });
  });

  it('sends a record that changed many times once, and skips past ones that are gone', async () => {
    const cursor = await latest();
    const { id } = (await owner.send('post', '/people', { role: 'customer', name: 'Short stay' }).expect(201)).body;
    for (const name of ['A', 'B', 'C']) await owner.send('patch', `/people/${id}`, { role: 'customer', name }).expect(200);
    const seen = (await changesAfter(cursor)).filter((row) => row.entityId === id);
    expect(seen).toMatchObject([{ operation: 'upsert', record: { name: 'C' } }]);
    await owner.send('delete', `/people/${id}`).expect(200);
    expect((await changesAfter(cursor)).filter((row) => row.entityId === id)).toMatchObject([{ operation: 'delete' }]);
  });

  it('keeps the cursor behind changes that may still be saving', async () => {
    const start = await latest();
    await owner.send('post', '/people', { role: 'customer', name: 'Just now' }).expect(201);
    const recent = (await owner.send('get', `/sync/pull?cursor=${start}`).expect(200)).body;
    expect(recent.changes.length).toBeGreaterThan(0);
    expect(Number(recent.cursor)).toBe(start);
    await client.query(`update sync_changes set "createdAt" = now() - interval '1 minute'`);
    expect(Number((await owner.send('get', `/sync/pull?cursor=${start}`).expect(200)).body.cursor)).toBe(await latest());
    const first = (await owner.send('get', '/sync/pull').expect(200)).body;
    expect(Number(first.cursor)).toBe(await latest());
    expect(Object.keys(first.snapshot)).toEqual(expect.arrayContaining(['sales', 'expenses', 'expenseCategories']));
  });

  it('joins an offline edit with a web edit, and asks when they disagree', async () => {
    const product = (await owner.send('get', `/products/${ids.product}`).expect(200)).body;
    const base = { name: product.name, price: product.price, cost: product.cost };
    await owner
      .send('patch', `/products/${ids.product}`, { name: 'Soap bar', code: 'S1', unit: 'pc', cost: '10', price: '20', note: 'Keep dry' })
      .expect(200);
    const [joined] = await push(owner, operation('product', 'update', { id: ids.product, name: 'Soap', price: 25, cost: 10, base }));
    expect(joined).toMatchObject({ status: 'synced', record: { name: 'Soap bar', price: 25, note: 'Keep dry' } });

    const stale = { id: ids.product, name: 'Soap', price: 30, cost: 10, base };
    const [clash] = await push(owner, operation('product', 'update', stale));
    expect(clash).toMatchObject({ status: 'conflict', code: 'edit_conflict', details: { fields: ['price'], current: { price: 25 } } });
    const [forced] = await push(owner, operation('product', 'update', { ...stale, force: true }));
    expect(forced).toMatchObject({ status: 'synced', record: { price: 30 } });
  });

  it('does not lose sale lines two people changed', async () => {
    const made = (await owner.send('post', '/sales', sale(2, { paymentStatus: 'pending', notes: 'first' })).expect(201)).body;
    const base = { partyId: made.partyId, warehouseId: made.warehouseId, notes: made.notes, lines: made.lines };
    await owner.send('patch', `/sales/${made.id}`, sale(5, { notes: 'first' })).expect(200);
    const [noted] = await push(owner, operation('sale', 'update', { ...sale(2, { notes: 'from the phone' }), id: made.id, base }));
    expect(noted).toMatchObject({ status: 'synced', record: { notes: 'from the phone', grandTotal: 100 } });
    const [clash] = await push(owner, operation('sale', 'update', { ...sale(9, { notes: 'first' }), id: made.id, base }));
    expect(clash).toMatchObject({ status: 'conflict', code: 'edit_conflict' });
  });

  it('treats deleting something already deleted as done', async () => {
    const { id } = (await owner.send('post', '/people', { role: 'customer', name: 'Gone' }).expect(201)).body;
    await owner.send('delete', `/people/${id}`).expect(200);
    const [again] = await push(owner, operation('person', 'delete', { id }));
    expect(again.status).toBe('synced');
    const [edit] = await push(owner, operation('person', 'update', { id, role: 'customer', name: 'Back' }));
    expect(edit).toMatchObject({ status: 'conflict', code: 'missing' });
  });

  it('answers unreadable changes instead of failing the whole request', async () => {
    const results = await push(owner, operation('sale', 'create', { lines: 'none' }), operation('rocket', 'create', {}), {
      id: 7,
      entityType: null,
    });
    expect(results.map((result: { status: string }) => result.status)).toEqual(['conflict', 'conflict', 'conflict']);
    const many = Array.from({ length: 130 }, () => operation('rocket', 'create', {}));
    expect(await push(owner, ...many)).toHaveLength(100);
  });

  it('holds a cashier to their role', async () => {
    const [refused] = await push(cashier, operation('product', 'update', { id: ids.product, name: 'Free soap', price: 0 }));
    expect(refused).toMatchObject({ status: 'conflict', code: 'not_allowed' });
    const snapshot = (await cashier.send('get', '/sync/pull').expect(200)).body.snapshot;
    expect(snapshot.sales).toEqual([]);
    expect(snapshot.expenses).toEqual([]);
  });

  it('keeps stocks apart', async () => {
    const start = await latest();
    await owner.send('post', '/people', { role: 'customer', name: 'Private' }).expect(201);
    expect(await changesAfter(Math.max(1, start - 50), outsider)).toEqual([]);
    const snapshot = (await outsider.send('get', '/sync/pull').expect(200)).body.snapshot;
    expect(snapshot.products).toEqual([]);
    expect(snapshot.people.map((person: { name: string }) => person.name)).not.toContain('Sara');
    const [stolen] = await push(outsider, operation('person', 'update', { id: ids.customer, role: 'customer', name: 'Taken' }));
    expect(stolen).toMatchObject({ status: 'conflict', code: 'missing' });
  });

  it('refuses modules the package leaves out, one change at a time', async () => {
    await client.query(
      `insert into packages (id, name, "monthlyPrice", "yearlyPrice", modules) values ('p1', 'Small', 1, 1, '["products","people"]')`,
    );
    await client.query(
      `insert into client_subscriptions (id, "tenantId", "packageId", cycle, amount, status) values ('s1', $1, 'p1', 'monthly', 1, 'paid')`,
      [stock.id],
    );
    const [blocked, allowed] = await push(
      owner,
      operation('sale', 'create', sale()),
      operation('person', 'create', { role: 'customer', name: 'Allowed' }),
    );
    expect(blocked).toMatchObject({ status: 'conflict', code: 'not_allowed', message: expect.stringContaining('Sales') });
    expect(allowed.status).toBe('synced');
    await client.query(`delete from client_subscriptions where id = 's1'`);
  });
});
