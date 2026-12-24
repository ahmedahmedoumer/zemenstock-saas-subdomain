const WEAK_SECRETS = new Set([
  'YOUR_APP_KEY',
  'YOUR_APP_SECRET',
  'zemen-dev-internal',
  'StrongPassword123',
  'ZemenAdmin123',
  'changeme',
  'secret',
]);

export function isProduction() {
  return process.env.NODE_ENV === 'production';
}

export function envValue(name: string) {
  let value = process.env[name]?.trim() ?? '';
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function isLocalHost(value: string) {
  const host = value.trim().toLowerCase().replace(/^\./, '');
  return !host || host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1';
}

/** Public shop APIs stay off unless STOREFRONT_ENABLED is true. */
export function storefrontEnabled() {
  const value = envValue('STOREFRONT_ENABLED').toLowerCase();
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return !isProduction();
}

export function isStorefrontPath(path: string) {
  const clean = path.split('?')[0] ?? path;
  return clean === '/store' || clean.startsWith('/store/') || clean === '/api/storefront' || clean.startsWith('/api/storefront/');
}

export function assertApiProductionConfig() {
  if (!isProduction()) return;

  const missing: string[] = [];
  const required = [
    'DB_HOST',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_DATABASE',
    'INTERNAL_API_TOKEN',
    'BETTER_AUTH_SECRET',
    'ROOT_DOMAIN',
    'CORS_ORIGIN',
  ];
  if (storefrontEnabled()) required.push('STOREFRONT_ADMIN_KEY');
  for (const name of required) {
    if (!envValue(name)) missing.push(name);
  }

  const problems = missing.map((name) => `${name} is required`);
  const internal = envValue('INTERNAL_API_TOKEN');
  const authSecret = envValue('BETTER_AUTH_SECRET');
  const storeKey = envValue('STOREFRONT_ADMIN_KEY');
  const dbPassword = envValue('DB_PASSWORD');
  const root = envValue('ROOT_DOMAIN');

  if (internal && (internal.length < 24 || WEAK_SECRETS.has(internal))) {
    problems.push('INTERNAL_API_TOKEN must be a long random value');
  }
  if (authSecret && (authSecret.length < 32 || WEAK_SECRETS.has(authSecret))) {
    problems.push('BETTER_AUTH_SECRET must be at least 32 characters');
  }
  if (storefrontEnabled() && storeKey && (storeKey.length < 24 || WEAK_SECRETS.has(storeKey))) {
    problems.push('STOREFRONT_ADMIN_KEY must be a long random value');
  }
  if (dbPassword && WEAK_SECRETS.has(dbPassword)) {
    problems.push('DB_PASSWORD is a development default');
  }
  if (root && isLocalHost(root)) {
    problems.push('ROOT_DOMAIN must be the public stock domain, such as zemenstocks.com');
  }

  if (problems.length) {
    throw new Error(`Production API refused to start:\n- ${problems.join('\n- ')}`);
  }
}
