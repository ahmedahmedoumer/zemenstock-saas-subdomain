import { type INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { createHmac, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';

const secret = 'e2e-secret-that-is-long-enough-to-sign';
const internalToken = 'e2e-internal-token';

function connection(database: string) {
  return new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME ?? 'myuser',
    password: process.env.DB_PASSWORD ?? 'StrongPassword123',
    database,
  });
}

/** An empty database of its own, so a run never touches the one you develop against. */
export async function temporaryDatabase() {
  const name = `zemen_e2e_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const admin = connection(process.env.DB_DATABASE ?? 'postgres');
  await admin.connect();
  await admin.query(`create database ${name}`);
  return {
    name,
    connect: async () => {
      const client = connection(name);
      await client.connect();
      return client;
    },
    drop: async () => {
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

/** Better Auth creates these from the web app. The API only reads them. */
async function createAuthTables(client: Client) {
  await client.query(`create table "user" (id text primary key, name text, email text not null unique)`);
  await client.query(`create table "session" (token text primary key, "userId" text not null, "expiresAt" timestamptz not null)`);
}

/** The whole API over HTTP, set up the way main.ts does it. */
export async function startApi(database: string, client: Client) {
  Object.assign(process.env, {
    DB_DATABASE: database,
    BETTER_AUTH_SECRET: secret,
    INTERNAL_API_TOKEN: internalToken,
    ADMIN_EMAIL: 'admin@zemen.test',
    SEED_DEMO_DATA: 'false',
  });
  delete process.env.TYPEORM_SYNC;
  await createAuthTables(client);
  const [{ Test }, { AppModule }, { bindActor }, { prepareTenants }, { installTenantScope }, { BodyPipe }] = await Promise.all([
    import('@nestjs/testing'),
    import('../src/app.module.js'),
    import('../src/auth/actor-context.js'),
    import('../src/tenancy/prepare.js'),
    import('../src/tenancy/scope.js'),
    import('../src/common/body.pipe.js'),
  ]);
  installTenantScope();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app: INestApplication<App> = module.createNestApplication({ logger: ['error', 'warn'] });
  const dataSource = app.get(DataSource);
  app.use((req: Request, res: Response, next: NextFunction) => void bindActor(dataSource, req, res, next));
  app.useGlobalPipes(new BodyPipe());
  await app.init();
  await prepareTenants(dataSource);
  return { app, dataSource, prepare: () => prepareTenants(dataSource) };
}

export async function addStock(client: Client, slug: string) {
  const id = randomUUID();
  await client.query(
    `insert into tenants (id, name, slug, phone, email, "ownerEmail", status, "createdAt") values ($1, $2, $2, '', '', '', 'active', now())`,
    [id, slug],
  );
  return { id, slug };
}

type Stock = { id: string; slug: string };

/** A login with a live session. The returned function sends requests as that login. */
export async function addLogin(
  client: Client,
  app: INestApplication<App>,
  stock: Stock,
  input: { email: string; role: 'owner' | 'member' },
) {
  const userId = randomUUID();
  const token = randomUUID();
  await client.query(`insert into "user" (id, name, email) values ($1, $2, $2)`, [userId, input.email]);
  await client.query(`insert into "session" (token, "userId", "expiresAt") values ($1, $2, now() + interval '1 hour')`, [token, userId]);
  await client.query(`insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, $4, now())`, [
    randomUUID(),
    userId,
    stock.id,
    input.role,
  ]);
  const signed = `${token}.${createHmac('sha256', secret).update(token).digest('base64url')}`;
  const send = (method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, body?: object, headers: Record<string, string> = {}) =>
    request(app.getHttpServer())
      [method](path)
      .set({ 'x-tenant-slug': stock.slug, authorization: `Bearer ${signed}`, ...headers })
      .send(body);
  return { userId, send };
}

export async function addPerson(
  client: Client,
  stock: Stock,
  input: { email: string; owner?: boolean; group?: string; warehouses?: string[]; all?: boolean },
) {
  const id = randomUUID();
  await client.query(
    `insert into people (id, role, name, email, "warehouseIds", "allWarehouses", "permissionGroupId", owner, "tenantId", "createdAt")
     values ($1, 'user', $2, $2, $3, $4, $5, $6, $7, now())`,
    [id, input.email, input.warehouses?.join(',') ?? null, input.all ?? false, input.group ?? null, input.owner ?? false, stock.id],
  );
  return id;
}
