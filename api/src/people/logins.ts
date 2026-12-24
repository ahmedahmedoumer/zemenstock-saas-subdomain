import type { EntityManager } from 'typeorm';

/**
 * Ends the sessions of a login that can no longer open any stock. A login that still works somewhere
 * else keeps its sessions: every request checks the account again, so this stock is closed to it anyway.
 */
export async function endSessions(manager: EntityManager, email: string | null) {
  if (!email?.trim()) return;
  await manager.query(
    `delete from "session" s
     using "user" u
     where s."userId" = u.id and lower(trim(u.email)) = lower(trim($1))
       and not exists (
         select 1 from memberships m
         left join people p on p."tenantId" = m."tenantId" and p.role = 'user' and lower(trim(p.email)) = lower(trim(u.email))
         where m."userId" = u.id and (m.role = 'owner' or p.id is null or p."disabledAt" is null)
       )`,
    [email],
  );
}
