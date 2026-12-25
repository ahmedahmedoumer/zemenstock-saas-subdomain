import { afterEach, describe, expect, it } from 'vitest';
import { assertApiProductionConfig, isStorefrontPath, storefrontEnabled } from './production.js';

const keys = [
  'NODE_ENV',
  'DB_HOST',
  'DB_USERNAME',
  'DB_PASSWORD',
  'DB_DATABASE',
  'INTERNAL_API_TOKEN',
  'BETTER_AUTH_SECRET',
  'STOREFRONT_ADMIN_KEY',
  'ROOT_DOMAIN',
  'CORS_ORIGIN',
  'STOREFRONT_ENABLED',
] as const;

const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    const value = original[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('assertApiProductionConfig', () => {
  it('does nothing outside production', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.INTERNAL_API_TOKEN;
    expect(() => assertApiProductionConfig()).not.toThrow();
  });

  it('refuses production without the shared secrets', () => {
    process.env.NODE_ENV = 'production';
    process.env.DB_HOST = '127.0.0.1';
    process.env.DB_USERNAME = 'adewire';
    process.env.DB_PASSWORD = 'a-strong-db-password';
    process.env.DB_DATABASE = 'adewire';
    process.env.ROOT_DOMAIN = 'zemenstocks.com';
    process.env.CORS_ORIGIN = 'https://zemenstocks.com';
    process.env.STOREFRONT_ENABLED = 'false';
    delete process.env.INTERNAL_API_TOKEN;
    process.env.BETTER_AUTH_SECRET = 'x'.repeat(32);
    expect(() => assertApiProductionConfig()).toThrow(/INTERNAL_API_TOKEN/);
  });

  it('accepts a complete production environment with the shop turned off', () => {
    process.env.NODE_ENV = 'production';
    process.env.DB_HOST = '127.0.0.1';
    process.env.DB_USERNAME = 'zemen';
    process.env.DB_PASSWORD = 'a-strong-db-password';
    process.env.DB_DATABASE = 'zemenstock';
    process.env.INTERNAL_API_TOKEN = 'internal-token-value-32chars!!';
    process.env.BETTER_AUTH_SECRET = 'better-auth-secret-value-32chars!!';
    process.env.ROOT_DOMAIN = 'zemenstocks.com';
    process.env.CORS_ORIGIN = 'https://zemenstocks.com,https://www.zemenstocks.com';
    process.env.STOREFRONT_ENABLED = 'false';
    delete process.env.STOREFRONT_ADMIN_KEY;
    expect(() => assertApiProductionConfig()).not.toThrow();
  });
});

describe('storefrontEnabled', () => {
  it('stays off in production unless it is turned on', () => {
    process.env.NODE_ENV = 'production';
    process.env.STOREFRONT_ENABLED = 'false';
    expect(storefrontEnabled()).toBe(false);
    expect(isStorefrontPath('/api/storefront/home')).toBe(true);
    expect(isStorefrontPath('/products')).toBe(false);
    expect(isStorefrontPath('/product-options/categories')).toBe(false);
  });
});
