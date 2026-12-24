import { describe, expect, it } from "vitest";
import { ruleForPath, toAccess } from "./access";
import { blankPermissions } from "./preferences";

function staff(permissions: Record<string, object>) {
  return toAccess({
    owner: false,
    actorId: "person-1",
    permissions: { ...blankPermissions(false), ...permissions } as ReturnType<typeof blankPermissions>,
    allWarehouses: false,
    warehouseIds: ["north"],
  });
}

const view = { view: true, create: false, edit: false, delete: false };

describe("page access", () => {
  it("opens everything for the owner and nothing for someone without a role", () => {
    const owner = toAccess({ owner: true, actorId: "p", permissions: {}, allWarehouses: true, warehouseIds: [] });
    expect(owner.can("sales", "delete")).toBe(true);
    expect(staff({}).canOpenAny(["sales", "setting", "dashboard"])).toBe(false);
  });

  it("hides records from other people and other warehouses", () => {
    const access = staff({ sales: view });
    expect(access.canSeeRecord({ module: "sales", warehouseId: "north", createdById: "person-1" })).toBe(true);
    expect(access.canSeeRecord({ module: "sales", warehouseId: "north", createdById: "person-2" })).toBe(false);
    expect(access.canSeeRecord({ module: "sales", warehouseId: "south", createdById: "person-1" })).toBe(false);
    expect(staff({ sales: view, "view-others": view }).canSeeRecord({ module: "sales", warehouseId: "north", createdById: "person-2" })).toBe(true);
  });

  it("asks for the action a page performs, in the Telegram app too", () => {
    expect(ruleForPath("/sales/new")).toEqual({ modules: ["sales"], action: "create" });
    expect(ruleForPath("/tg/sales/new")).toEqual({ modules: ["sales"], action: "create" });
    expect(ruleForPath("/purchases/123/edit")).toEqual({ modules: ["purchases"], action: "edit" });
    expect(ruleForPath("/settings/permissions/new")).toEqual({ modules: ["user-role"], action: "create" });
    expect(ruleForPath("/login")).toBeNull();
  });
});
