import { readStored, writeStored } from "@/lib/device-store";

const currencyKey = "zemen-currencies";
const telegramKey = "zemen-telegram";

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
