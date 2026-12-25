import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import type { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addLogin, addPerson, addStock, startApi, temporaryDatabase } from './stock.js';

type Login = Awaited<ReturnType<typeof addLogin>>;
type Stock = { id: string; slug: string };

describe('deleting an account', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let client: Client;
  let app: INestApplication<App>;
  const files = { own: `/uploads/${randomUUID()}.png`, shared: `/uploads/${randomUUID()}.png`, payslip: `/uploads/payslips/${randomUUID()}.pdf` };
  const onDisk = (url: string) => existsSync(`.${url}`);

  const internal = (method: 'get' | 'delete', userId: string, stocks?: string[], token = process.env.INTERNAL_API_TOKEN ?? '') =>
    request(app.getHttpServer())
      [method](`/internal/accounts/${userId}`)
      .set({ 'x-internal-token': token })
      .send(stocks ? { stocks } : undefined);

  /** How many rows each table still has for a stock. */
  async function left(stock: Stock) {
    const { rows } = await client.query<{ name: string }>(
      `select table_name as name from information_schema.columns where table_schema = 'public' and column_name = 'tenantId'`,
    );
    const found: Record<string, number> = {};
    for (const { name } of rows) {
      const count = Number((await client.query(`select count(*) from "${name}" where "tenantId" = $1`, [stock.id])).rows[0].count);
      if (count) found[name] = count;
    }
    return found;
  }
  const logins = async () => (await client.query<{ email: string }>('select email from "user" order by email')).rows.map((row) => row.email);

  /** A stock that has traded: products, a purchase, a sale, a transfer, an expense and staff. */
  async function shop(slug: string) {
    const stock = await addStock(client, slug);
    await addPerson(client, stock, { email: `owner@${slug}.test`, owner: true, all: true });
    const owner = await addLogin(client, app, stock, { email: `owner@${slug}.test`, role: 'owner' });
    const place = async (name: string) =>
      (await owner.send('post', '/warehouses', { name, phone: '1', email: `${name}@${slug}.test` }).expect(201)).body.id as string;
    const [main, branch] = [await place('main'), await place('branch')];
    const person = async (role: string) =>
      (await owner.send('post', '/people', { role, name: role, phone: '0911000000' }).expect(201)).body.id as string;
    const [customer, supplier] = [await person('customer'), await person('supplier')];
    const product = (
      await owner
        .send('post', '/products', { name: 'Soap', code: 'S1', unit: 'pc', cost: '10', price: '20', openings: JSON.stringify([{ warehouseId: main, qty: '100' }]) })
        .expect(201)
    ).body.id as string;
    const trade = { paymentStatus: 'paid', paymentMethod: 'cash', lines: [{ productId: product, qty: 2, unitPrice: 20 }] };
    await owner.send('post', '/sales', { ...trade, partyId: customer, warehouseId: main }).expect(201);
    await owner.send('post', '/purchases', { ...trade, partyId: supplier, warehouseId: main }).expect(201);
    await owner.send('post', '/transfers', { fromWarehouseId: main, toWarehouseId: branch, lines: [{ productId: product, qty: 1 }] });
    return { stock, owner, product };
  }

  let mine: Awaited<ReturnType<typeof shop>>;
  let theirs: Awaited<ReturnType<typeof shop>>;
  let cashier: Login;
  let shared: Login;

  beforeAll(async () => {
    database = await temporaryDatabase();
    client = await database.connect();
    ({ app } = await startApi(database.name, client));
    mine = await shop('mine');
    theirs = await shop('theirs');
    await addPerson(client, mine.stock, { email: 'cashier@mine.test', group: 'admin', all: true });
    cashier = await addLogin(client, app, mine.stock, { email: 'cashier@mine.test', role: 'member' });
    await addPerson(client, mine.stock, { email: 'both@work.test', group: 'admin', all: true });
    shared = await addLogin(client, app, mine.stock, { email: 'both@work.test', role: 'member' });
    await addPerson(client, theirs.stock, { email: 'both@work.test', group: 'admin', all: true });
    await client.query(`insert into memberships (id, "userId", "tenantId", role) values ($1, $2, $3, 'member')`, [randomUUID(), shared.userId, theirs.stock.id]);

    mkdirSync('uploads/payslips', { recursive: true });
    for (const file of Object.values(files)) writeFileSync(`.${file}`, 'x');
    await client.query('update products set "imageUrl" = $1, "imageUrls" = $2 where id = $3', [files.own, JSON.stringify([files.own, files.shared]), mine.product]);
    await client.query('update products set "imageUrl" = $1 where id = $2', [files.shared, theirs.product]);
    await client.query('update transactions set "payslipUrl" = $1 where "tenantId" = $2', [files.payslip, mine.stock.id]);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await client?.end();
    await database?.drop();
    const { rmSync } = await import('node:fs');
    for (const file of Object.values(files)) rmSync(`.${file}`, { force: true });
  });

  it('is closed to everyone but the web app', async () => {
    await internal('get', mine.owner.userId, undefined, 'guess').expect(401);
    await internal('delete', mine.owner.userId, ['mine'], '').expect(401);
    for (const path of ['/internal/accounts', '/INTERNAL/accounts', '//internal/accounts', '/%69nternal/accounts']) {
      const { status } = await mine.owner.send('get', `${path}/${mine.owner.userId}`);
      expect(status, path).toBeGreaterThanOrEqual(400);
    }
  });

  it('says what goes with the account', async () => {
    expect((await internal('get', mine.owner.userId).expect(200)).body).toEqual({ email: 'owner@mine.test', owned: [{ slug: 'mine', name: 'mine' }], joined: [] });
    expect((await internal('get', shared.userId).expect(200)).body).toMatchObject({ owned: [], joined: [{ slug: 'mine' }, { slug: 'theirs' }] });
    await internal('get', 'nobody').expect(404);
  });

  it('deletes nothing when the list is not the one agreed to', async () => {
    await internal('delete', mine.owner.userId, []).expect(409);
    await internal('delete', mine.owner.userId, ['mine', 'theirs']).expect(409);
    await internal('delete', mine.owner.userId).expect(400);
    expect(await logins()).toContain('owner@mine.test');
  });

  it('refuses the account that runs the platform', async () => {
    const admin = await addLogin(client, app, theirs.stock, { email: 'admin@zemen.test', role: 'member' });
    await internal('delete', admin.userId, []).expect(409);
    expect(await logins()).toContain('admin@zemen.test');
  });

  it('takes a member of staff out of the stock and keeps what they recorded', async () => {
    const { rows } = await client.query(`select id from people where email = 'cashier@mine.test'`);
    await internal('delete', cashier.userId, []).expect(200);
    await cashier.send('get', '/products').expect(401);
    const person = (await client.query('select * from people where id = $1', [rows[0].id])).rows[0];
    expect(person).toMatchObject({ email: null, phone: null, name: 'cashier@mine.test' });
    expect(person.disabledAt).toBeTruthy();
    expect((await mine.owner.send('get', '/sales').expect(200)).body).toHaveLength(1);
  });

  it('empties the stock of its owner and nothing else', async () => {
    const before = await left(theirs.stock);
    expect(Object.keys(await left(mine.stock)).length).toBeGreaterThan(12);
    await internal('delete', mine.owner.userId, ['mine']).expect(200);
    expect(await left(mine.stock)).toEqual({});
    expect((await client.query('select 1 from tenants where id = $1', [mine.stock.id])).rowCount).toBe(0);
    expect(await left(theirs.stock)).toEqual(before);
    expect(await logins()).toEqual(['admin@zemen.test', 'both@work.test', 'owner@theirs.test']);
    await mine.owner.send('get', '/products').expect(404);
    await shared.send('get', '/products', undefined, { 'x-tenant-slug': 'theirs' }).expect(200);
    expect(onDisk(files.own)).toBe(false);
    expect(onDisk(files.payslip)).toBe(false);
    expect(onDisk(files.shared)).toBe(true);
  });

  it('works while a stock is not active', async () => {
    await client.query(`update tenants set status = 'suspended' where id = $1`, [theirs.stock.id]);
    await internal('delete', theirs.owner.userId, ['theirs']).expect(200);
    expect(await left(theirs.stock)).toEqual({});
  });
});
