import { describe, expect, it, vi } from "vitest";
import type { StaffAccess } from "@/lib/api";
import { accessFingerprint } from "@/lib/offline/access";
import { blankPermissions, defaultPermissionGroups, roleAllows } from "@/lib/permissions";
import { rolesToUpload } from "@/lib/roles";

vi.mock("@/lib/http", () => ({ request: vi.fn() }));
vi.mock("@/lib/device-store", () => ({ readStored: vi.fn() }));
vi.mock("@/lib/offline/context", () => ({ nowIso: () => "", requireDatabase: vi.fn() }));

const cashier = defaultPermissionGroups()[1].permissions;

function staff(rest: Partial<StaffAccess> = {}): StaffAccess {
  return { owner: false, actorId: "p1", permissions: cashier, allWarehouses: false, warehouseIds: ["a", "b"], ...rest };
}

describe("roles on the phone", () => {
  it("follows the server's answer, action by action", () => {
    expect(roleAllows(staff(), "sales", "create")).toBe(true);
    expect(roleAllows(staff(), "sales", "delete")).toBe(false);
    expect(roleAllows(staff(), "expenses", "open")).toBe(false);
    expect(roleAllows(staff({ owner: true, permissions: {} }), "sales", "delete")).toBe(true);
  });

  it("leaves the decision to the server until the phone has been able to ask", () => {
    expect(roleAllows(null, "sales", "delete")).toBe(true);
  });
});

describe("noticing that someone sees different records now", () => {
  it("ignores the order warehouses arrive in", () => {
    expect(accessFingerprint(staff({ warehouseIds: ["b", "a"] }))).toBe(accessFingerprint(staff()));
  });

  it("changes with the person, their warehouses, and the modules they can open", () => {
    const base = accessFingerprint(staff());
    expect(accessFingerprint(staff({ actorId: "p2" }))).not.toBe(base);
    expect(accessFingerprint(staff({ warehouseIds: ["a"] }))).not.toBe(base);
    expect(accessFingerprint(staff({ permissions: blankPermissions(false) }))).not.toBe(base);
    expect(accessFingerprint(staff({ owner: true }))).not.toBe(base);
  });
});

describe("handing the phone's roles to the stock", () => {
  const stored = JSON.stringify([
    { id: "admin", name: "Admin", permissions: {} },
    { id: "role-1", name: "Manager", permissions: { sales: { view: true } } },
    { id: "role-2", name: "From another stock", permissions: {} },
    { id: "role-3", name: "Already there", permissions: {} },
  ]);
  const people = [{ permissionGroupId: "role-1" }, { permissionGroupId: "role-3" }, { permissionGroupId: "admin" }];

  it("sends only the roles this stock's staff use and the stock is missing", () => {
    const roles = rolesToUpload(stored, people, [{ id: "role-3" }]);
    expect(roles.map((role) => role.id)).toEqual(["role-1"]);
    expect(roles[0].permissions.sales).toEqual({ view: true, create: false, edit: false, delete: false });
  });

  it("ignores damaged data", () => {
    expect(rolesToUpload("{oops", people, [])).toEqual([]);
    expect(rolesToUpload("[null]", people, [])).toEqual([]);
  });
});
