import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureStaffLogin } from "./staff-accounts";

const db = vi.hoisted(() => ({ query: vi.fn(), signUp: vi.fn() }));
vi.mock("@/lib/auth", () => ({ pool: { query: db.query }, auth: { api: { signUpEmail: db.signUp } } }));
vi.mock("better-auth/crypto", () => ({ hashPassword: async () => "hashed" }));

type Member = { userId: string; tenantId: string; role: string };
let users: Array<{ id: string; email: string; name: string }>;
let members: Member[];
const writes = () => db.query.mock.calls.map(([sql]) => String(sql).trim()).filter((sql) => /^(update|insert)/.test(sql));

const input = { email: "sara@shop.test", name: "Sara", password: "new-password", tenantId: "shop", requirePassword: true };

describe("logins created from the People page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_EMAIL = "admin@zemen.test";
    users = [];
    members = [];
    db.signUp.mockResolvedValue({ user: { id: "new" } });
    db.query.mockImplementation(async (sql: string, values: string[]) => {
      const rows = sql.includes('from "user"')
        ? users.filter((user) => user.email === values[0])
        : sql.includes("from memberships")
          ? members.filter((member) => member.userId === values[0] && (values.length < 2 || member.tenantId === values[1]))
          : sql.includes("from account")
            ? [{ id: "account-1" }]
            : [];
      return { rows, rowCount: rows.length };
    });
  });

  it("creates a login and joins it to this stock", async () => {
    expect(await ensureStaffLogin(input)).toEqual({});
    expect(db.signUp).toHaveBeenCalledOnce();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toContain("insert into memberships");
  });

  it("resets the password of this stock's own staff", async () => {
    users = [{ id: "u1", email: "sara@shop.test", name: "Sara" }];
    members = [{ userId: "u1", tenantId: "shop", role: "member" }];
    expect(await ensureStaffLogin(input)).toEqual({});
    expect(writes().some((sql) => sql.startsWith("update account set password"))).toBe(true);
  });

  it.each([
    ["another stock's staff", [{ userId: "u1", tenantId: "rival", role: "member" }]],
    ["another stock's owner", [{ userId: "u1", tenantId: "rival", role: "owner" }]],
    ["this stock's owner", [{ userId: "u1", tenantId: "shop", role: "owner" }]],
  ])("never touches the login of %s", async (_who, memberships) => {
    users = [{ id: "u1", email: "sara@shop.test", name: "Sara" }];
    members = memberships;
    expect((await ensureStaffLogin(input)).error).toContain("does not manage");
    expect(writes()).toEqual([]);
  });

  it("never touches the platform admin, even through an email change", async () => {
    users = [{ id: "root", email: "admin@zemen.test", name: "Admin" }];
    expect((await ensureStaffLogin({ ...input, email: "admin@zemen.test" })).error).toBeDefined();
    expect((await ensureStaffLogin({ ...input, previousEmail: "admin@zemen.test" })).error).toBeDefined();
    expect(writes()).toEqual([]);
  });

  it("still lets a shared employee's role be edited here, without changing their login", async () => {
    users = [{ id: "u1", email: "sara@shop.test", name: "Sara" }];
    members = [
      { userId: "u1", tenantId: "shop", role: "member" },
      { userId: "u1", tenantId: "rival", role: "member" },
    ];
    expect(await ensureStaffLogin({ ...input, password: null, requirePassword: false })).toEqual({});
    expect(writes()).toEqual([]);
  });
});
