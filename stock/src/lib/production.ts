const WEAK = new Set(["ZemenAdmin123", "StrongPassword123", "changeme", "secret"]);

function envValue(name: string) {
  let value = process.env[name]?.trim() ?? "";
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function isLocalHost(value: string) {
  const host = value.trim().toLowerCase().replace(/^\./, "");
  return !host || host === "localhost" || host.endsWith(".localhost") || host.includes("127.0.0.1");
}

export function stripEnvQuotes(value: string | undefined) {
  return envValueFrom(value);
}

function envValueFrom(value: string | undefined) {
  let next = value?.trim() ?? "";
  if ((next.startsWith("'") && next.endsWith("'")) || (next.startsWith('"') && next.endsWith('"'))) {
    next = next.slice(1, -1).trim();
  }
  return next;
}

export function assertStockProductionConfig() {
  if (process.env.NODE_ENV !== "production") return;
  // `next build` also sets NODE_ENV=production. Only the running server must refuse bad env.
  if (process.env.NEXT_PHASE?.includes("build") || process.env.npm_lifecycle_event === "build") return;

  const problems: string[] = [];
  const required = [
    "DATABASE_URL",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "INTERNAL_API_TOKEN",
    "NEXT_PUBLIC_API_URL",
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_ROOT_DOMAIN",
    "ADMIN_EMAIL",
    "ADMIN_PASSWORD",
  ];
  for (const name of required) {
    if (!envValue(name)) problems.push(`${name} is required`);
  }

  const storefrontOn = ["true", "1"].includes(envValue("NEXT_PUBLIC_STOREFRONT_ENABLED").toLowerCase() || envValue("STOREFRONT_ENABLED").toLowerCase());
  if (storefrontOn && !envValue("STOREFRONT_ADMIN_KEY")) problems.push("STOREFRONT_ADMIN_KEY is required");

  const secret = envValue("BETTER_AUTH_SECRET");
  const internal = envValue("INTERNAL_API_TOKEN");
  const storeKey = envValue("STOREFRONT_ADMIN_KEY");
  const password = envValue("ADMIN_PASSWORD");
  const root = envValue("NEXT_PUBLIC_ROOT_DOMAIN");
  const authUrl = envValue("BETTER_AUTH_URL");
  const appUrl = envValue("NEXT_PUBLIC_APP_URL");
  const apiUrl = envValue("API_URL") || envValue("NEXT_PUBLIC_API_URL");
  const publicApi = envValue("NEXT_PUBLIC_API_URL");

  if (secret && (secret.length < 32 || WEAK.has(secret))) problems.push("BETTER_AUTH_SECRET must be at least 32 characters");
  if (internal && (internal.length < 24 || WEAK.has(internal))) problems.push("INTERNAL_API_TOKEN must be a long random value");
  if (storefrontOn && storeKey && (storeKey.length < 24 || WEAK.has(storeKey))) problems.push("STOREFRONT_ADMIN_KEY must be a long random value");
  if (password && (password.length < 8 || WEAK.has(password))) problems.push("ADMIN_PASSWORD must not be the development default");
  if (root && isLocalHost(root)) problems.push("NEXT_PUBLIC_ROOT_DOMAIN must be the public stock domain");
  if (authUrl && !authUrl.startsWith("https://")) problems.push("BETTER_AUTH_URL must use https in production");
  if (appUrl && !appUrl.startsWith("https://")) problems.push("NEXT_PUBLIC_APP_URL must use https in production");
  if (publicApi && !publicApi.startsWith("https://")) problems.push("NEXT_PUBLIC_API_URL must use https in production");
  if (apiUrl && !/^https?:\/\//.test(apiUrl)) problems.push("API_URL or NEXT_PUBLIC_API_URL must be an absolute URL");
  if (envValue("NEXT_PUBLIC_ADMIN_PASSWORD") || envValue("NEXT_PUBLIC_ADMIN_EMAIL")) {
    problems.push("Remove NEXT_PUBLIC_ADMIN_EMAIL and NEXT_PUBLIC_ADMIN_PASSWORD in production");
  }

  if (problems.length) {
    throw new Error(`Production stock app refused to start:\n- ${problems.join("\n- ")}`);
  }
}

export function backendBaseUrl() {
  return (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
}
