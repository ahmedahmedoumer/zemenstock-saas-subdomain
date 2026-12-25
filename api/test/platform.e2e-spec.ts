import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addLogin, addPerson, addStock, startApi, temporaryDatabase } from './stock.js';

type Login = Awaited<ReturnType<typeof addLogin>>;
type Stock = { id: string; slug: string };
type Summary = { productId: string; opening: number; received: number; issued: number; closing: number };

const DAY = 86_400_000;
/** The day in Ethiopia, some days ago. */
const day = (ago = 0) => new Date(Date.now() + 3 * 3_600_000 - ago * DAY).toISOString().slice(0, 10);

describe('stocks, products, reports and accounts', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;
  let app: INestApplication<App>;
  let prepare: () => Promise<void>;
  let shop: Stock;
  let other: Stock;
  let owner: Login;
  let stranger: Login;
  let main: string;
  let branch: string;
  let customer: string;
  let supplier: string;

  const product = async (body: object, status = 201) =>
    (await owner.send('post', '/products', { unit: 'pcs', cost: '10', price: '20', ...body }).expect(status)).body;
  const movements = async (productId: string, query = '') =>
    (await owner.send('get', `/stock-movements?productId=${productId}${query}`).expect(200)).body as Array<Record<string, unknown>>;
  const summary = async (productId: string, query = '', login = owner) => {
    const { body } = await login.send('get', `/stock-movements/summary?${query}`).expect(200);
    return (body.items as Summary[]).find((row) => row.productId === productId);
  };

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
    ({ app, prepare } = await startApi(database.name, client));
    shop = await addStock(client, 'platform-shop');
    other = await addStock(client, 'platform-other');
    await client.query('select create_tenant_defaults($1, $2, $3)', [shop.id, '0911', 'shop@test.et']);
    await client.query('select create_tenant_defaults($1, $2, $3)', [other.id, null, null]);
    await addPerson(client, shop, { email: 'owner@platform.test', owner: true, all: true });
    await addPerson(client, other, { email: 'owner@other.test', owner: true, all: true });
    owner = await addLogin(client, app, shop, { email: 'owner@platform.test', role: 'owner' });
    stranger = await addLogin(client, app, other, { email: 'owner@other.test', role: 'owner' });
    main = (await owner.send('get', '/warehouses').expect(200)).body[0].id;
    branch = (await owner.send('post', '/warehouses', { name: 'Branch' }).expect(201)).body.id;
    const people = (await owner.send('get', '/people').expect(200)).body as Array<{ id: string; role: string }>;
    customer = people.find((person) => person.role === 'customer')!.id;
    supplier = people.find((person) => person.role === 'supplier')!.id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.end();
    await database?.drop();
  });

  it('lists only products at or below their alert, for the bell', async () => {
    const low = async (login = owner) => (await login.send('get', '/products/low-stock').expect(200)).body as Array<Record<string, unknown>>;
    const alerts = JSON.stringify([{ warehouseId: main, qty: 5 }]);
    const made = await product({ name: 'Nearly out', code: 'LOW1', openings: JSON.stringify([{ warehouseId: main, qty: 5 }]), alerts });
    await product({ name: 'Plenty', code: 'LOW2', openings: JSON.stringify([{ warehouseId: main, qty: 6 }]), alerts });
    await product({ name: 'No alert', code: 'LOW3' });
    expect((await low()).filter((row) => ['Nearly out', 'Plenty', 'No alert'].includes(row.name as string))).toEqual([
      expect.objectContaining({ id: made.id, warehouseId: main, qty: 5, alert: 5 }),
    ]);
    expect(await low(stranger)).toEqual([]);
  });

  it('answers with the assistant only where the package has it and the stock turned it on', async () => {
    const ask = (login: Login, status: number, body: object = { question: 'What sold today?' }) => login.send('post', '/assistant/ask', body).expect(status);
    const settings = async () => (await owner.send('get', '/settings').expect(200)).body;
    expect((await settings()).assistantEnabled).toBe(false);
    expect((await ask(owner, 403)).body.code).toBe('assistant_off');

    await owner.send('put', '/settings', { ...(await settings()), assistantEnabled: true }).expect(200);
    expect((await ask(owner, 200)).body.reply).toMatch(/^Coming soon/);
    expect((await ask(owner, 200, { question: 'ዛሬ ምን ተሸጠ?', locale: 'am' })).body.reply).toMatch(/^በቅርብ ይመጣል/);
    await ask(owner, 400, { question: '  ' });
    await ask(owner, 400, {});
    await ask(stranger, 403);
    // A phone that does not know the setting yet leaves it as it is.
    const { assistantEnabled, ...older } = await settings();
    expect(assistantEnabled).toBe(true);
    expect((await owner.send('put', '/settings', older).expect(200)).body.assistantEnabled).toBe(true);

    await client.query(`insert into packages (id, name, "monthlyPrice", "yearlyPrice", modules) values ('no-ai', 'No AI', 0, 0, '["products"]')`);
    await client.query(`insert into client_subscriptions (id, "tenantId", "packageId", cycle, amount, status) values ('no-ai', $1, 'no-ai', 'yearly', 0, 'paid')`, [shop.id]);
    expect((await ask(owner, 403)).body.code).toBe('module_disabled');
    await client.query(`update packages set modules = '["products", "ai"]' where id = 'no-ai'`);
    await ask(owner, 200);
    await client.query(`delete from client_subscriptions where id = 'no-ai'`);
    await client.query(`delete from packages where id = 'no-ai'`);
  });

  it('manages categories and brands under products, each stock its own', async () => {
    for (const kind of ['categories', 'brands']) {
      const names = async (login = owner) =>
        ((await login.send('get', `/product-options/${kind}`).expect(200)).body[kind] as Array<{ name: string }>).map((row) => row.name);
      const made = (await owner.send('post', `/product-options/${kind}`, { name: 'Spices' }).expect(201)).body as { id: string };
      expect(await names()).toContain('Spices');
      expect(await names(stranger)).not.toContain('Spices');
      await stranger.send('delete', `/product-options/${kind}/${made.id}`).expect(404);
      await owner.send('delete', `/product-options/${kind}/${made.id}`).expect(200);
      expect(await names()).not.toContain('Spices');
    }
  });

  describe('a new stock', () => {
    it('starts with a warehouse, a unit, a category and a brand, in English', async () => {
      const names = async (sql: string, stock: Stock) => (await client.query(sql, [stock.id])).rows.map((row) => row.name);
      for (const stock of [shop, other]) {
        expect(await names(`select name from warehouses where "tenantId" = $1 order by "createdAt" limit 1`, stock)).toEqual([
          'Main Warehouse',
        ]);
        expect(await names(`select "shortName" as name from units where "tenantId" = $1`, stock)).toEqual(['pcs']);
        expect(await names(`select name from store_categories where "tenantId" = $1`, stock)).toEqual(['General Category']);
        expect(await names(`select name from store_brands where "tenantId" = $1`, stock)).toEqual(['General Brand']);
        expect(await names(`select language as name from company_settings where "tenantId" = $1`, stock)).toEqual(['en']);
      }
      expect((await owner.send('get', '/settings').expect(200)).body.language).toBe('en');
    });

    it('is undone completely when registering it fails', async () => {
      const id = randomUUID();
      await client.query('begin');
      await client.query(
        `insert into tenants (id, name, slug, phone, email, "ownerEmail", status, "createdAt") values ($1, 'x', 'undone', '', '', '', 'active', now())`,
        [id],
      );
      await client.query('select create_tenant_defaults($1, null, null)', [id]);
      await client.query('rollback');
      for (const table of ['tenants', 'warehouses', 'units', 'store_categories', 'store_brands', 'people', 'banks', 'company_settings']) {
        const column = table === 'tenants' ? 'id' : '"tenantId"';
        expect((await client.query(`select 1 from ${table} where ${column} = $1`, [id])).rowCount, table).toBe(0);
      }
      await expect(client.query('select create_tenant_defaults($1, null, null)', ['nobody'])).rejects.toThrow('does not exist');
    });

    it('gets nothing twice, and an older stock keeps its own names', async () => {
      const older = await addStock(client, 'older-shop');
      await client.query(`insert into warehouses (id, name, "tenantId", "createdAt") values ('old-wh', 'Main warehouse', $1, now())`, [
        older.id,
      ]);
      await client.query(`insert into units (id, name, "shortName", "tenantId", "createdAt") values ('old-pc', 'Piece', 'pc', $1, now())`, [
        older.id,
      ]);
      const count = async (stock: Stock) =>
        (
          await client.query(
            `select (select count(*) from warehouses where "tenantId" = $1) as w, (select count(*) from units where "tenantId" = $1) as u,
                    (select count(*) from people where "tenantId" = $1) as p, (select count(*) from store_categories where "tenantId" = $1) as c`,
            [stock.id],
          )
        ).rows[0];
      const before = await count(shop);
      await prepare();
      await prepare();
      expect(await count(shop)).toEqual(before);
      expect(await count(older)).toEqual({ w: '1', u: '1', p: '2', c: '1' });
    });
  });

  describe('a new product', () => {
    it('is put in the general category and brand, with its opening stock recorded', async () => {
      const made = await product({
        name: 'Pen',
        code: 'PEN',
        openings: JSON.stringify([
          { warehouseId: main, qty: 30 },
          { warehouseId: branch, qty: 12 },
        ]),
      });
      expect(made).toMatchObject({ category: 'General Category', brand: 'General Brand', totalQty: 42 });
      const rows = await movements(made.id);
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.warehouseId === branch)).toMatchObject({
        kind: 'opening',
        change: 12,
        balance: 12,
        warehouseName: 'Branch',
      });
      expect(rows[0].createdById).toBeTruthy();
      expect(await movements(made.id, `&warehouseId=${main}`)).toHaveLength(1);
    });

    it('keeps a category and brand that were chosen, and can start with nothing in stock', async () => {
      const made = await product({ name: 'Ink', code: 'INK', category: 'Supplies', brand: 'Bic', warehouseId: main, initialQty: '0' });
      expect(made).toMatchObject({ category: 'Supplies', brand: 'Bic', totalQty: 0 });
      expect(await movements(made.id)).toEqual([]);
      expect(await product({ name: 'Cap', code: 'CAP' })).toMatchObject({ warehouseId: main, totalQty: 0 });
      await product({ name: 'Lost', code: 'LOST', initialQty: '5' }, 400);
    });

    it('is not saved at all when its opening stock cannot be', async () => {
      await client.query(`alter table stocks add constraint refuse_test check (qty <> 777)`);
      try {
        await product({ name: 'Half', code: 'HALF', warehouseId: main, initialQty: '777' }, 500);
      } finally {
        await client.query('alter table stocks drop constraint refuse_test');
      }
      expect((await client.query(`select 1 from products where code = 'HALF'`)).rowCount).toBe(0);
    });

    it('can be imported without a category', async () => {
      const file = Buffer.from('name,code,cost,price,unit,quantity,warehouse\nBag,BAG,5,9,pcs,7,Branch\n');
      const { body } = await owner.send('post', '/products/import').attach('file', file, 'products.csv').expect(201);
      expect(body).toMatchObject({ created: 1, errors: [] });
      const [bag] = (await owner.send('get', '/products?code=BAG').expect(200)).body;
      expect(bag).toMatchObject({ category: 'General Category', brand: 'General Brand', totalQty: 7 });
      expect(await movements(bag.id)).toMatchObject([{ kind: 'opening', change: 7, warehouseId: branch }]);
    });
  });

  describe('stock movements', () => {
    it('follow every document and always add up to the balance', async () => {
      const { id } = await product({ name: 'Cup', code: 'CUP', warehouseId: main, initialQty: '100' });
      const lines = (qty: number) => [{ productId: id, qty, unitPrice: 20 }];
      const paid = { warehouseId: main, paymentStatus: 'paid', paymentMethod: 'cash' };
      const sale = (await owner.send('post', '/sales', { ...paid, paymentStatus: 'pending', partyId: customer, lines: lines(10) }).expect(201)).body;
      await owner.send('patch', `/sales/${sale.id}`, { ...paid, partyId: customer, lines: lines(4) }).expect(200);
      const gone = (await owner.send('post', '/sales', { ...paid, partyId: customer, lines: lines(5) }).expect(201)).body;
      await owner.send('delete', `/sales/${gone.id}`).expect(200);
      await owner.send('post', '/purchases', { ...paid, partyId: supplier, lines: lines(20) }).expect(201);
      await owner.send('post', '/sale-returns', { sourceId: sale.id, lines: [{ productId: id, qty: 1 }] }).expect(201);
      await owner.send('post', '/adjustments', { warehouseId: main, lines: [{ productId: id, actualQty: 110 }] }).expect(201);

      const rows = await movements(id);
      const current = (await owner.send('get', `/products/${id}`).expect(200)).body.totalQty;
      expect(current).toBe(110);
      expect(rows.reduce((sum, row) => sum + Number(row.change), 0)).toBe(110);
      expect(new Set(rows.map((row) => row.kind))).toEqual(new Set(['opening', 'sale', 'purchase', 'sale-return', 'adjustment']));
      expect(rows.filter((row) => row.undo)).toHaveLength(2);
      expect(rows.find((row) => row.sourceId === sale.id)).toMatchObject({ reference: sale.reference });
      // The edited sale counts as 4, the deleted one not at all.
      expect(await summary(id, `from=${day()}&to=${day()}`)).toMatchObject({ opening: 0, received: 121, issued: 11, closing: 110 });
      expect(await summary(id, `from=${day()}&to=${day()}&warehouseId=${branch}`)).toMatchObject({ received: 0, issued: 0, closing: 0 });
      expect(await summary(id, `from=${day(5)}&to=${day(1)}`)).toMatchObject({ opening: 0, received: 0, issued: 0, closing: 0 });
      const mismatch = await client.query(
        `select s."productId" from stocks s left join stock_movements m on m."productId" = s."productId" and m."warehouseId" = s."warehouseId"
         group by s.id having s.qty <> coalesce(sum(m.change), 0)`,
      );
      expect(mismatch.rows).toEqual([]);
    });

    it('stay inside the stock they belong to', async () => {
      expect((await stranger.send('get', '/stock-movements').expect(200)).body).toEqual([]);
      const { body } = await stranger.send('get', '/stock-movements/summary').expect(200);
      expect(body.items).toEqual([]);
    });
  });

  describe('date ranges', () => {
    it('count a document on its own day, in the warehouse it was made for', async () => {
      const { id } = await product({
        name: 'Mug',
        code: 'MUG',
        openings: JSON.stringify([
          { warehouseId: main, qty: 50 },
          { warehouseId: branch, qty: 50 },
        ]),
      });
      const sell = async (warehouseId: string, date: string, qty: number) =>
        (
          await owner
            .send('post', '/sales', {
              partyId: customer,
              warehouseId,
              date,
              paymentStatus: 'paid',
              paymentMethod: 'cash',
              lines: [{ productId: id, qty, unitPrice: 20 }],
            })
            .expect(201)
        ).body.id as string;
      const old = await sell(main, '2026-03-10', 1);
      const late = await sell(main, '2026-03-20', 2);
      const elsewhere = await sell(branch, '2026-03-20', 3);
      const ids = async (path: string) =>
        ((await owner.send('get', path).expect(200)).body as Array<{ id: string }>).map((row) => row.id).sort();
      expect(await ids('/sales?from=2026-03-01&to=2026-03-15')).toEqual([old]);
      expect(await ids('/sales?from=2026-03-20&to=2026-03-20')).toEqual([late, elsewhere].sort());
      expect(await ids(`/sales?from=2026-03-01&to=2026-03-31&warehouseId=${main}`)).toEqual([old, late].sort());
      expect(await ids('/sales?to=2026-03-10')).toEqual([old]);
      const paged = await owner.send('get', `/sales?from=2026-03-01&to=2026-03-31&warehouseId=${branch}&page=1&limit=5`).expect(200);
      expect(paged.body).toMatchObject({ total: 1, items: [{ id: elsewhere, date: '2026-03-20' }] });
      const money = (await owner.send('get', `/transactions?from=2026-03-20&to=2026-03-20&warehouseId=${main}`).expect(200)).body;
      expect(money).toMatchObject([{ sourceId: late, amount: 40 }]);
      const report = (await owner.send('get', '/dashboard?from=2026-03-01&to=2026-03-31').expect(200)).body;
      expect(report.sales).toBe(120);
      expect((await owner.send('get', `/dashboard?from=2026-03-01&to=2026-03-31&warehouseId=${branch}`).expect(200)).body.sales).toBe(60);
      await owner.send('get', '/sales?from=2026-03-31&to=2026-03-01').expect(400);
      await owner.send('get', '/sales?from=2026-02-31').expect(400);
      expect((await stranger.send('get', '/sales?from=2026-03-01&to=2026-03-31').expect(200)).body).toEqual([]);
    });

    it('put a change made offline on the day it was made', async () => {
      const { id } = await product({ name: 'Jar', code: 'JAR', warehouseId: main, initialQty: '9' });
      const madeAt = new Date(Date.now() - 2 * DAY).toISOString();
      const operation = {
        id: randomUUID(),
        entityType: 'sale',
        operationType: 'create',
        madeAt,
        payload: {
          partyId: customer,
          warehouseId: main,
          paymentStatus: 'paid',
          paymentMethod: 'cash',
          lines: [{ productId: id, qty: 1, unitPrice: 20 }],
        },
      };
      const { body } = await owner
        .send('post', '/sync/push', { deviceId: 'pc', operations: [{ ...operation, idempotencyKey: operation.id }] })
        .expect(201);
      expect(body.results[0]).toMatchObject({ status: 'synced', record: { date: day(2), createdAt: madeAt } });
      expect(body.results[0].payments[0].createdAt).toBe(madeAt);
    });
  });

  describe('switching an account off', () => {
    let staffId: string;
    let staff: Login;

    beforeAll(async () => {
      staffId = await addPerson(client, shop, { email: 'sara@platform.test', group: 'cashier', warehouses: [main] });
      staff = await addLogin(client, app, shop, { email: 'sara@platform.test', role: 'member' });
    });

    const sessions = async (login: Login) => (await client.query(`select 1 from "session" where "userId" = $1`, [login.userId])).rowCount;

    it('closes it at once, ends its sessions and writes it down', async () => {
      await staff.send('get', '/products').expect(200);
      const { body } = await owner.send('patch', `/people/${staffId}/status`, { active: false }).expect(200);
      expect(body.active).toBe(false);
      expect(await sessions(staff)).toBe(0);
      await staff.send('get', '/products').expect(401);
      // Even a session that was somehow left is refused, for ordinary requests, for sync and through the web app.
      const again = await addSession(staff);
      for (const [method, path] of [
        ['get', '/access/me'],
        ['get', '/sync/pull'],
        ['post', '/sync/push'],
      ] as const) {
        const answer = await owner.send(method, path, {}, { authorization: `Bearer ${again}` });
        expect(answer.status, path).toBe(401);
        expect(answer.body.code).toBe('account_disabled');
      }
      await owner
        .send('get', '/products', undefined, {
          authorization: '',
          'x-internal-token': 'e2e-internal-token',
          'x-auth-user-id': staff.userId,
        })
        .expect(401);

      await owner.send('patch', `/people/${staffId}/status`, { active: true }).expect(200);
      await owner.send('get', '/access/me', undefined, { authorization: `Bearer ${again}` }).expect(200);
      const log = (await owner.send('get', `/audit-logs?entityId=${staffId}`).expect(200)).body;
      expect(log.items.map((row: { action: string }) => row.action)).toEqual(['user.enabled', 'user.disabled']);
      expect(log.items[0]).toMatchObject({ entityName: 'sara@platform.test', actorName: 'owner@platform.test' });
      expect((await stranger.send('get', '/audit-logs').expect(200)).body.items).toEqual([]);
    });

    it('needs the permission, and never reaches the owner, oneself or another stock', async () => {
      const cashier = await addSession(staff);
      await owner.send('patch', `/people/${staffId}/status`, { active: false }, { authorization: `Bearer ${cashier}` }).expect(403);
      await owner.send('get', '/audit-logs', undefined, { authorization: `Bearer ${cashier}` }).expect(403);
      await stranger.send('patch', `/people/${staffId}/status`, { active: false }).expect(404);
      const people = (await owner.send('get', '/people?role=user').expect(200)).body as Array<{ id: string; owner: boolean }>;
      await owner.send('patch', `/people/${people.find((person) => person.owner)!.id}/status`, { active: false }).expect(400);
      await owner.send('patch', `/people/${customer}/status`, { active: false }).expect(400);
      await owner.send('patch', `/people/${staffId}/status`, { active: 'no' }).expect(400);

      const managerId = await addPerson(client, shop, { email: 'manager@platform.test', group: 'admin', all: true });
      const manager = await addLogin(client, app, shop, { email: 'manager@platform.test', role: 'member' });
      await manager.send('patch', `/people/${managerId}/status`, { active: false }).expect(400);
      await manager.send('patch', `/people/${staffId}/status`, { active: false }).expect(200);
      await manager.send('patch', `/people/${staffId}/status`, { active: true }).expect(200);
    });

    it('leaves a login that also works for another stock open there', async () => {
      const id = await addPerson(client, shop, { email: 'both@platform.test', group: 'cashier', all: true });
      const both = await addLogin(client, app, shop, { email: 'both@platform.test', role: 'member' });
      await addPerson(client, other, { email: 'both@platform.test', group: 'admin', all: true });
      await client.query(`insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, 'member', now())`, [
        randomUUID(),
        both.userId,
        other.id,
      ]);
      await owner.send('patch', `/people/${id}/status`, { active: false }).expect(200);
      await both.send('get', '/products').expect(401);
      await both.send('get', '/products', undefined, { 'x-tenant-slug': other.slug }).expect(200);
    });

    async function addSession(login: Login) {
      const { createHmac } = await import('node:crypto');
      const token = randomUUID();
      await client.query(`insert into "session" (token, "userId", "expiresAt") values ($1, $2, now() + interval '1 hour')`, [
        token,
        login.userId,
      ]);
      return `${token}.${createHmac('sha256', process.env.BETTER_AUTH_SECRET!).update(token).digest('base64url')}`;
    }
  });
});
