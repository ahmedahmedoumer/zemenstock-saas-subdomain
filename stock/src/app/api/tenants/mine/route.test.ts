import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), query: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } }, pool: { query: mocks.query } }));

import { GET } from "./route";

const ask = () => GET(new Request("http://localhost/api/tenants/mine", { headers: { Authorization: "Bearer token" } }));

beforeEach(() => vi.resetAllMocks());

describe("the signed-in person's stocks", () => {
  it("tells nothing to someone who is not signed in", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await ask()).status).toBe(401);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("looks only at that person's memberships", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.query.mockResolvedValue({ rows: [{ slug: "shop", stockName: "Shop", role: "owner" }] });
    const response = await ask();
    expect(await response.json()).toEqual([{ slug: "shop", stockName: "Shop", role: "owner" }]);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.query.mock.calls[0][1]).toEqual(["user-1"]);
  });
});
