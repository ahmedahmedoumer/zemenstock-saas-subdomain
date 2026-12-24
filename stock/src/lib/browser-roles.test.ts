import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserRolesKey, parseBrowserRoles, uploadBrowserRoles } from "./browser-roles";

const api = vi.hoisted(() => ({ getPermissionGroups: vi.fn(), createPermissionGroup: vi.fn(), updatePermissionGroup: vi.fn() }));
vi.mock("@/lib/api", () => api);

const sales = { sales: { view: true, create: true } };
const storage = new Map<string, string>();

describe("roles saved in the browser before they moved to the stock", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.clear();
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, removeItem: (key: string) => storage.delete(key) },
    });
    api.getPermissionGroups.mockResolvedValue([
      { id: "admin", saved: false },
      { id: "cashier", saved: false },
      { id: "role-2", saved: true },
    ]);
  });

  it("ignores damaged data", () => {
    expect(parseBrowserRoles("{oops")).toEqual([]);
    expect(parseBrowserRoles('{"id":"x"}')).toEqual([]);
    expect(parseBrowserRoles('[null, {"id":"role-1","name":" "}]')).toEqual([]);
  });

  it("uploads roles the stock lacks under the same id, keeps the stock's own, and does it once", async () => {
    storage.set(
      browserRolesKey,
      JSON.stringify([
        { id: "admin", name: "Admin", permissions: {} },
        { id: "cashier", name: "Cashier", permissions: sales },
        { id: "role-1", name: "Manager", description: "", permissions: sales },
        { id: "role-2", name: "Old copy", permissions: {} },
      ]),
    );
    expect(await uploadBrowserRoles()).toBe(true);
    expect(api.updatePermissionGroup.mock.calls.map(([id]) => id)).toEqual(["cashier"]);
    expect(api.createPermissionGroup).toHaveBeenCalledOnce();
    expect(api.createPermissionGroup.mock.calls[0][0]).toMatchObject({ id: "role-1", name: "Manager" });
    expect(api.createPermissionGroup.mock.calls[0][0].permissions.sales).toEqual({ view: true, create: true, edit: false, delete: false });
    expect(await uploadBrowserRoles()).toBe(false);
  });

  it("keeps the roles for next time when the upload fails", async () => {
    storage.set(browserRolesKey, JSON.stringify([{ id: "role-1", name: "Manager", permissions: sales }]));
    api.createPermissionGroup.mockRejectedValueOnce(new Error("offline"));
    await expect(uploadBrowserRoles()).rejects.toThrow("offline");
    expect(storage.has(browserRolesKey)).toBe(true);
  });
});
