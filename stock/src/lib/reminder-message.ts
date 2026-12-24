export type ReminderKind = "expired" | "due" | "trial" | "ending" | "steady";

export type ReminderClient = {
  name: string;
  phone: string;
  packageName: string | null;
  amount: number | null;
  trialEndsAt: string | null;
  expiresAt: string | null;
  billingStatus: "trial" | "due" | "paid" | null;
};

export const reminderTemplate =
  "Zemen Stock: Hi {name}, your {package} plan ({amount}) is {status}. It expires {expires}.";

const kindLabel: Record<ReminderKind, string> = {
  expired: "expired",
  due: "due",
  trial: "on trial",
  ending: "ending soon",
  steady: "active",
};

function daysUntil(value: string | null) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  return Math.ceil((time - Date.now()) / 86_400_000);
}

export function reminderKind(client: ReminderClient): ReminderKind {
  const expiryDays = daysUntil(client.expiresAt);
  const trialDays = daysUntil(client.trialEndsAt);
  if (expiryDays != null && expiryDays <= 0) return "expired";
  if (client.billingStatus === "trial" && trialDays != null && trialDays <= 0) return "expired";
  if (client.billingStatus === "due") return "due";
  if (client.billingStatus === "trial") return "trial";
  if (expiryDays != null && expiryDays <= 7) return "ending";
  return "steady";
}

export function needsReminder(client: ReminderClient) {
  return reminderKind(client) !== "steady";
}

function formatDay(value: string | null) {
  if (!value) return "no date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "no date";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function formatAmount(value: number | null) {
  if (value == null || Number.isNaN(value)) return "no charge";
  return `$ ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fillReminder(template: string, client: ReminderClient) {
  const values: Record<string, string> = {
    name: client.name.trim() || "there",
    phone: client.phone.trim() || "no phone",
    package: client.packageName?.trim() || "current",
    amount: formatAmount(client.amount),
    expires: formatDay(client.expiresAt ?? client.trialEndsAt),
    status: kindLabel[reminderKind(client)],
  };
  return template.replace(/\{(name|phone|package|amount|expires|status)\}/g, (token, key: string) => values[key] ?? token);
}

export function smsParts(text: string) {
  const length = [...text].length;
  const unicode = [...text].some((char) => char.charCodeAt(0) > 127);
  const size = unicode ? 70 : 160;
  return { length, parts: length === 0 ? 0 : Math.ceil(length / size), unicode };
}
