import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH, POST } from "./route";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), query: vi.fn(), ensureStaffLogin: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } }, pool: { query: mocks.query } }));
vi.mock("@/lib/internal-token", () => ({ internalApiToken: () => "internal" }));
vi.mock("@/lib/staff-accounts", () => ({ ensureStaffLogin: mocks.ensureStaffLogin }));

function call(method: string, path: string, body?: object) {
  const request = new NextRequest(`http://localhost/api/backend/${path}`, {
    method,
    headers: { "x-tenant-slug": "abebe-shop", "x-actor-id": "forged", "x-auth-user-id": "forged", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const context = { params: Promise.resolve({ path: path.split("/") }) };
  return { GET, POST, PATCH }[method]!(request, context);
}

const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("the browser's way to the API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.query.mockImplementation(async (sql: string) =>
      sql.includes("from tenants") ? { rows: [{ id: "tenant-1", status: "active" }], rowCount: 1 } : { rows: [{ role: "member" }], rowCount: 1 },
    );
    mocks.ensureStaffLogin.mockResolvedValue({});
    mocks.fetch.mockImplementation(async () => reply([]));
  });

  it("sends the session's own user, never an id from the browser", async () => {
    await call("GET", "sales");
    const headers = mocks.fetch.mock.calls[0][1].headers as Headers;
    expect(headers.get("x-auth-user-id")).toBe("user-1");
    expect(headers.get("x-internal-token")).toBe("internal");
    expect(headers.has("x-actor-id")).toBe(false);
  });

  it("stops without a session", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await call("GET", "sales")).status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("leaves the login alone when the API refuses the staff record", async () => {
    mocks.fetch.mockResolvedValueOnce(reply({ message: "Your role does not allow this." }, 403));
    const response = await call("PATCH", "people/p1", { name: "Sara", email: "sara@shop.test", password: "taken-over" });
    expect(response.status).toBe(403);
    expect(mocks.ensureStaffLogin).not.toHaveBeenCalled();
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });

  it("creates the login after the check, and never forwards the password to the API", async () => {
    mocks.fetch.mockResolvedValueOnce(reply({ role: "user", name: "Sara", email: "sara@shop.test", previousEmail: null }));
    await call("POST", "people", { role: "user", name: "Sara", email: "sara@shop.test", password: "first-password" });
    expect(mocks.ensureStaffLogin).toHaveBeenCalledWith(expect.objectContaining({ password: "first-password", tenantId: "tenant-1", requirePassword: true }));
    const saved = new TextDecoder().decode(mocks.fetch.mock.calls[1][1].body as Uint8Array);
    expect(saved).toContain("Sara");
    expect(saved).not.toContain("first-password");
  });

  it("turns away a switched-off account before anything reaches the API", async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      sql.includes("from tenants")
        ? { rows: [{ id: "tenant-1", status: "active" }], rowCount: 1 }
        : { rows: [{ role: "member", disabled: true }], rowCount: 1 },
    );
    const response = await call("GET", "products");
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "account_disabled" });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
