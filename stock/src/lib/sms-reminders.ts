import { randomUUID } from "node:crypto";
import { pool } from "@/lib/auth";

export type SmsReminder = {
  id: string;
  batchId: string;
  tenantId: string;
  name: string;
  phone: string;
  message: string;
  createdAt: string;
};

let ready: Promise<void> | null = null;

export function ensureReminderTable() {
  if (!ready) {
    ready = pool
      .query(`
        create table if not exists client_sms_reminders (
          id varchar primary key,
          "batchId" varchar not null,
          "tenantId" varchar not null,
          name varchar not null,
          phone varchar not null,
          message text not null,
          "createdAt" timestamptz not null default now()
        )
      `)
      .then(() => undefined)
      .catch((error: unknown) => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

function mapRow(row: {
  id: string;
  batchId: string;
  tenantId: string;
  name: string;
  phone: string;
  message: string;
  createdAt: Date | string;
}): SmsReminder {
  return {
    id: String(row.id),
    batchId: String(row.batchId),
    tenantId: String(row.tenantId),
    name: String(row.name),
    phone: String(row.phone),
    message: String(row.message),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export async function listReminders(limit = 80) {
  await ensureReminderTable();
  const result = await pool.query(
    `select id, "batchId", "tenantId", name, phone, message, "createdAt"
     from client_sms_reminders
     order by "createdAt" desc
     limit $1`,
    [limit],
  );
  return result.rows.map((row) => mapRow(row));
}

export async function createReminders(rows: { tenantId: string; name: string; phone: string; message: string }[]) {
  await ensureReminderTable();
  if (rows.length === 0) return [];
  const batchId = randomUUID();
  const params: string[] = [];
  const values = rows.map((row, index) => {
    const base = index * 6;
    params.push(randomUUID(), batchId, row.tenantId, row.name, row.phone, row.message);
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`;
  });
  const result = await pool.query(
    `insert into client_sms_reminders (id, "batchId", "tenantId", name, phone, message)
     values ${values.join(", ")}
     returning id, "batchId", "tenantId", name, phone, message, "createdAt"`,
    params,
  );
  return result.rows.map((row) => mapRow(row));
}
