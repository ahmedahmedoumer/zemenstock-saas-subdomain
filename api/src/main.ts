import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { bindActor } from './auth/actor-context.js';
import { AppModule, ObserveInstrument } from './app.module.js';
import { assertApiProductionConfig, envValue, isProduction, isStorefrontPath, storefrontEnabled } from './production.js';
import { prepareTenants } from './tenancy/prepare.js';
import { installTenantScope } from './tenancy/scope.js';

function originAllowed(origin: string, configured: string[], rootDomain: string) {
  if (configured.includes(origin)) return true;
  if (!rootDomain) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === rootDomain || host.endsWith(`.${rootDomain}`);
  } catch {
    return false;
  }
}

async function bootstrap() {
  installTenantScope();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });
  app.useSecurityHeaders({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  assertApiProductionConfig();

  const logger = new Logger('Bootstrap');
  app.set('trust proxy', Number(envValue('TRUST_PROXY_HOPS') || (isProduction() ? '1' : '0')));
  app.enableShutdownHooks();
  app.useBodyParser('json', { limit: '8mb' });
  app.useBodyParser('urlencoded', { limit: '8mb', extended: true });

  const dataSource = app.get(DataSource);
  await prepareTenants(dataSource);
  const configuredOrigins = envValue('CORS_ORIGIN')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const rootDomain = envValue('ROOT_DOMAIN').toLowerCase();
  // CORS has to run before the tenant check. A browser preflight has no stock
  // address, and a refused session still needs the allow-origin header.
  app.enableCors({
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'Authorization',
      'x-tenant-slug',
      'x-store-key',
      // Older phone builds still send this. It is accepted from the browser check and then ignored.
      'x-actor-id',
      'x-internal-token',
    ],
    exposedHeaders: ['x-tenant-slug', 'x-tenant-id'],
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (configuredOrigins.length === 0 && !rootDomain) {
        callback(null, !isProduction());
        return;
      }
      callback(null, originAllowed(origin, configuredOrigins, rootDomain));
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!storefrontEnabled() && isStorefrontPath(req.path || req.url || '/')) {
      res.status(404).json({ message: 'Not found' });
      return;
    }
    next();
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    void bindActor(dataSource, req, res, next);
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  mkdirSync(join(process.cwd(), 'uploads'), { recursive: true });
  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });

  const port = Number(envValue('PORT') || (isProduction() ? '4000' : '3001'));
  const host = envValue('HOST') || (isProduction() ? '127.0.0.1' : '0.0.0.0');
  await app.listen(port, host);
  logger.log(`API listening on http://${host}:${port}`);
}
await bootstrap();
