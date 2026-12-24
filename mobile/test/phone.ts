import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";
import { sqliteIn } from "./sqlite";

const API = process.env.PHONE_API_URL ?? "http://localhost:3001";
const WEB = process.env.PHONE_AUTH_URL ?? "http://localhost:3000";

export type Login = { slug: string; email: string; password: string; userId: string; token: string };

/** How a phone's connection behaves. `deaf` sends requests but loses every answer. */
type Connection = "up" | "down" | "deaf";
const phones = new Map<string, { connection: Connection; requests: string[] }>();
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const phone = phones.get(url.host);
  if (!phone) return realFetch(input, init);
  if (phone.connection === "down") throw new TypeError("Network request failed");
  phone.requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
  const response = await realFetch(`${API}${url.pathname}${url.search}`, init);
  if (phone.connection === "deaf") throw new TypeError("Network request failed");
  return response;
};

/** Registers a new stock the way the app does and signs its owner in. */
export async function registerStock(name: string): Promise<Login> {
  const email = `${name}@phone.test`;
  const password = "a-long-password";
  const created = await realFetch(`${WEB}/api/tenants/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stockName: name, phone: "0911223344", email, ownerEmail: email, password }),
  });
  if (!created.ok) throw new Error(`Could not register: ${await created.text()}`);
  const { slug } = (await created.json()) as { slug: string };
  return signIn(slug, email, password);
}

export async function signIn(slug: string, email: string, password: string): Promise<Login> {
  const response = await realFetch(`${WEB}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: WEB },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`Could not sign in: ${await response.text()}`);
  const token = /session_token=([^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
  if (!token) throw new Error("The sign-in gave no session");
  const { user } = (await response.json()) as { user: { id: string } };
  return { slug, email, password, userId: user.id, token: decodeURIComponent(token) };
}

/** The website's side: a request straight to the API as this login. */
export async function onWeb<T = Record<string, never>>(login: Login, method: string, route: string, body?: unknown): Promise<T> {
  const response = await realFetch(`${API}${route}`, {
    method,
    headers: { "Content-Type": "application/json", "x-tenant-slug": login.slug, Authorization: `Bearer ${login.token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

/** Adds a user with a login the way the website's People page does. */
export async function addStaff(owner: Login, name: string, permissionGroupId = "admin"): Promise<Login & { personId: string }> {
  const email = `${name}@phone.test`;
  const response = await realFetch(`${WEB}/api/backend/people`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-slug": owner.slug, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ role: "user", name, email, password: owner.password, allWarehouses: true, permissionGroupId }),
  });
  if (!response.ok) throw new Error(`Could not add staff: ${response.status} ${await response.text()}`);
  const { id } = (await response.json()) as { id: string };
  return { ...(await signIn(owner.slug, email, owner.password)), personId: id };
}

let count = 0;

/** A phone with its own storage and its own copy of the app's code. Pass `folder` to restart one. */
export async function startPhone(login: Login, options: { connection?: Connection; folder?: string } = {}) {
  count += 1;
  const host = `phone-${count}.test`;
  const state = { connection: options.connection ?? "up", requests: [] as string[] };
  phones.set(host, state);
  const folder = options.folder ?? mkdtempSync(path.join(tmpdir(), "zemen-phone-"));
  const stored = new Map<string, string>();
  let token: string | null = login.token;

  vi.resetModules();
  vi.doMock("expo-sqlite", () => sqliteIn(folder));
  vi.doMock("@/lib/config", () => ({ apiUrl: () => `http://${host}`, authUrl: () => `http://${host}` }));
  vi.doMock("@/lib/auth-client", () => ({ sessionToken: async () => token }));
  vi.doMock("@/lib/tenant", () => ({ readTenantSlug: async () => login.slug }));
  vi.doMock("@/lib/device-store", () => ({
    readStored: async (key: string) => stored.get(key) ?? null,
    writeStored: async (key: string, value: string) => void stored.set(key, value),
    deleteStored: async (key: string) => void stored.delete(key),
  }));
  vi.doMock("@/lib/offline/connectivity", () => ({ isOnline: () => state.connection !== "down", onConnectivity: () => () => undefined }));

  const [api, engine, session, conflicts, unsynced, context, reports, account] = await Promise.all([
    import("@/lib/api"),
    import("@/lib/offline/engine"),
    import("@/lib/offline/session"),
    import("@/lib/offline/conflicts"),
    import("@/lib/offline/unsynced"),
    import("@/lib/offline/context"),
    import("@/lib/reports"),
    import("@/lib/account-status"),
  ]);
  // Loaded while this phone's stand-ins are in place, since the app loads it on first use.
  await import("@/lib/offline/gateway");
  await session.persistOfflineSession({ userId: login.userId, email: login.email, name: null, tenantSlug: login.slug });
  await api.getUnits();
  return {
    api,
    report: reports.buildReport,
    switchedOff: () => account.useAccountStatus.getState().off,
    conflicts,
    folder,
    requests: state.requests,
    connect: (connection: Connection) => {
      state.connection = connection;
    },
    expireLogin: () => {
      token = "expired";
    },
    sync: async () => {
      await engine.synchronize();
      return engine.readSyncSnapshot(state.connection !== "down");
    },
    status: () => engine.readSyncSnapshot(state.connection !== "down"),
    waiting: () => unsynced.listUnsyncedRecords(),
    signOut: () => session.clearOfflineSession(),
    signInAs: (next: Login) => {
      token = next.token;
      return session.persistOfflineSession({ userId: next.userId, email: next.email, name: null, tenantSlug: next.slug });
    },
    database: async () => (await context.requireDatabase()).db,
  };
}

export type Phone = Awaited<ReturnType<typeof startPhone>>;
