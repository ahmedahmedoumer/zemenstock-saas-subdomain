import { pool } from "@/lib/auth";
import { staffOfMembership } from "@/lib/membership-rules";

/** What a login is in one stock, or undefined when it does not belong there. */
export async function membershipOf(userId: string, tenantId: string) {
  const found = await pool.query<{ role: string; disabled: boolean }>(
    `select m.role, (p."disabledAt" is not null and m.role <> 'owner') as disabled
     from memberships m join "user" u on u.id = m."userId" ${staffOfMembership}
     where m."userId" = $1 and m."tenantId" = $2
     order by p.owner desc nulls last, p."createdAt" asc limit 1`,
    [userId, tenantId],
  );
  return found.rows[0];
}
