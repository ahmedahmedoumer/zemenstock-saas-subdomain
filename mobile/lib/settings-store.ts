import { readStored, writeStored } from "@/lib/device-store";
import {
  defaultPermissionGroups,
  normalizePermissions,
  type PermissionGroup,
} from "@/lib/permissions";

const currencyKey = "zemen-currencies";
const telegramKey = "zemen-telegram";
const groupsKey = "zemen-permission-groups";

export type Currency = {
  id: string;
  code: string;
  name: string;
  symbol: string;
  isDefault: boolean;
};

export type TelegramChat = {
  id: string;
  name: string;
  chatId: string;
  enabled: boolean;
};

export type TelegramSettings = {
  botToken: string;
  chats: TelegramChat[];
};

const defaultCurrencies: Currency[] = [{ id: "usd", code: "USD", name: "US Dollar", symbol: "$", isDefault: true }];

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await readStored(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown) {
  await writeStored(key, JSON.stringify(value));
}

export async function readCurrencies() {
  const rows = await readJson<Currency[]>(currencyKey, defaultCurrencies);
  return rows.length ? rows : defaultCurrencies;
}

export async function saveCurrencies(value: Currency[]) {
  await writeJson(currencyKey, value);
}

export async function readTelegramSettings(): Promise<TelegramSettings> {
  const stored = await readJson<Partial<TelegramSettings>>(telegramKey, {});
  return {
    botToken: stored.botToken ?? "",
    chats: Array.isArray(stored.chats) ? stored.chats : [],
  };
}

export async function saveTelegramSettings(value: TelegramSettings) {
  await writeJson(telegramKey, value);
}

export async function readPermissionGroups(): Promise<PermissionGroup[]> {
  const fallback = defaultPermissionGroups();
  const stored = await readJson<Array<PermissionGroup & { permissions?: PermissionGroup["permissions"] }>>(groupsKey, fallback);
  const groups = (stored.length ? stored : fallback).map((group) => {
    if (group.id === "admin") return fallback[0];
    const base = group.id === "cashier" ? fallback.find((item) => item.id === "cashier")! : fallback[0];
    return {
      id: group.id,
      name: group.name || base.name,
      description: group.description || "No description",
      permissions: normalizePermissions(group.permissions ?? (group.id === "cashier" ? base.permissions : undefined)),
    };
  });
  if (!groups.some((group) => group.id === "admin")) groups.unshift(fallback[0]);
  return groups;
}

export async function savePermissionGroups(value: PermissionGroup[]) {
  const admin = (await readPermissionGroups()).find((group) => group.id === "admin");
  const next = value.some((group) => group.id === "admin") ? value : admin ? [admin, ...value] : value;
  await writeJson(
    groupsKey,
    next.map((group) => (group.id === "admin" && admin ? admin : { ...group, permissions: normalizePermissions(group.permissions) })),
  );
}
