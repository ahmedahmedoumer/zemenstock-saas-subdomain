import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { auth, pool } from "@/lib/auth";
import { platformAdminEmail } from "@/lib/platform-admin";

const minPasswordLength = 8;

type Login = { id: string; email: string; name: string };

async function findLogin(email: string): Promise<Login | undefined> {
  const found = await pool.query<Login>(`select id, email, name from "user" where lower(email) = $1 limit 1`, [email]);
  return found.rows[0];
}

/**
 * Whether this stock may change a login's email, name or password. A login that owns a stock, works
 * for another one, or runs the platform is not this stock's to change, whoever types its email here.
 */
async function managedHere(login: Login, tenantId: string) {
  if (login.email.trim().toLowerCase() === platformAdminEmail()) return false;
  const members = await pool.query<{ tenantId: string; role: string }>(`select "tenantId", role from memberships where "userId" = $1`, [login.id]);
  return members.rows.every((member) => member.tenantId === tenantId && member.role !== "owner");
}

async function isMember(userId: string, tenantId: string) {
  const member = await pool.query(`select id from memberships where "userId" = $1 and "tenantId" = $2 limit 1`, [userId, tenantId]);
  return Boolean(member.rowCount);
}

const elsewhere = "That email belongs to an account this stock does not manage. Use a different email.";

/** Creates or updates the login behind a staff record. The API must have accepted the record first. */
export async function ensureStaffLogin(input: {
  email: string;
  previousEmail?: string | null;
  name: string;
  password?: string | null;
  tenantId: string;
  requirePassword: boolean;
}): Promise<{ error?: string }> {
  const email = input.email.trim().toLowerCase();
  const previousEmail = input.previousEmail?.trim().toLowerCase() || null;
  const name = input.name.trim() || email;
  const password = input.password?.trim() ? input.password : null;

  if (!email) return { error: "Email is required for login users." };
  if (input.requirePassword && !password) return { error: "Password is required when creating a user." };
  if (password && password.length < minPasswordLength) {
    return { error: `Password must be at least ${minPasswordLength} characters.` };
  }

  const previous = previousEmail && previousEmail !== email ? await findLogin(previousEmail) : undefined;
  const taken = await findLogin(email);
  if (previous && taken) return { error: "That email already has a login account." };
  const login = previous ?? taken;
  let userId = login?.id;

  if (login && !(await managedHere(login, input.tenantId))) {
    // Someone who also works at another stock can still have their role here changed, just not their login.
    if (!previous && !password && (await isMember(login.id, input.tenantId))) return {};
    return { error: elsewhere };
  }
  if (previous) {
    await pool.query(`update "user" set email = $1, "updatedAt" = now() where id = $2`, [email, previous.id]);
  }

  if (!userId) {
    if (!password) return { error: "Password is required to create a login for this email." };
    try {
      const created = await auth.api.signUpEmail({
        body: { email, password, name },
      });
      userId = created.user.id;
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : "Could not create login account." };
    }
  } else {
    await pool.query(`update "user" set name = $1, "updatedAt" = now() where id = $2`, [name, userId]);
    if (password) {
      const hashed = await hashPassword(password);
      const account = await pool.query<{ id: string }>(
        `select id from account where "userId" = $1 and "providerId" = 'credential' limit 1`,
        [userId],
      );
      if (account.rowCount) {
        await pool.query(`update account set password = $1, "updatedAt" = now() where id = $2`, [
          hashed,
          account.rows[0].id,
        ]);
      } else {
        await pool.query(
          `insert into account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
           values ($1, $2, 'credential', $3, $4, now(), now())`,
          [randomUUID(), userId, userId, hashed],
        );
      }
    }
  }

  if (!userId) return { error: "Could not create login account." };

  if (!(await isMember(userId, input.tenantId))) {
    await pool.query(
      `insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, 'member', now())`,
      [randomUUID(), userId, input.tenantId],
    );
  }

  return {};
}
