import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { auth, pool } from "@/lib/auth";

const minPasswordLength = 8;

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

  let userId: string | undefined;
  if (previousEmail && previousEmail !== email) {
    const previous = await pool.query<{ id: string }>(`select id from "user" where email = $1 limit 1`, [previousEmail]);
    userId = previous.rows[0]?.id;
    if (userId) {
      const clash = await pool.query(`select id from "user" where email = $1 and id <> $2 limit 1`, [email, userId]);
      if (clash.rowCount) return { error: "That email already has a login account." };
      await pool.query(`update "user" set email = $1, name = $2, "updatedAt" = now() where id = $3`, [
        email,
        name,
        userId,
      ]);
    }
  }

  if (!userId) {
    const existing = await pool.query<{ id: string }>(`select id from "user" where email = $1 limit 1`, [email]);
    userId = existing.rows[0]?.id;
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

  const member = await pool.query(
    `select id from memberships where "userId" = $1 and "tenantId" = $2 limit 1`,
    [userId, input.tenantId],
  );
  if (!member.rowCount) {
    await pool.query(
      `insert into memberships (id, "userId", "tenantId", role, "createdAt") values ($1, $2, $3, 'member', now())`,
      [randomUUID(), userId, input.tenantId],
    );
  }

  return {};
}
