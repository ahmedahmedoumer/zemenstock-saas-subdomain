"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { DataTable } from "@/components/data-table";
import { fieldClass } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import { useT } from "@/lib/appearance";
import { readTelegramSettings, saveTelegramSettings, type TelegramChat, type TelegramSettings } from "@/lib/preferences";

const empty: TelegramSettings = { botToken: "", chats: [] };
const useTelegram = create<{ config: TelegramSettings; name: string; chatId: string; saved: boolean }>()(() => ({
  config: empty,
  name: "",
  chatId: "",
  saved: false,
}));

function persist(config: TelegramSettings) {
  useTelegram.setState({ config });
  saveTelegramSettings(config);
}

export function TelegramTab() {
  const access = useAccess();
  const t = useT();
  const { config, name, chatId, saved } = useTelegram();

  useEffect(() => useTelegram.setState({ config: readTelegramSettings(), name: "", chatId: "", saved: false }), []);

  return (
    <div className="space-y-4">
      <form
        className="space-y-3 rounded-lg border border-[#ececec] bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault();
          persist(config);
          useTelegram.setState({ saved: true });
        }}
      >
        <h2 className="font-semibold text-zinc-800">{t("telegramBot")}</h2>
        <label className="block text-sm text-zinc-500">
          {t("telegramBot")}
          <input
            value={config.botToken}
            onChange={(event) => {
              useTelegram.setState({ saved: false, config: { ...config, botToken: event.target.value } });
            }}
            placeholder="123456:ABC..."
            className={`${fieldClass} mt-1`}
          />
        </label>
        {access.can("setting", "edit") ? (
          <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
            {t("saveToken")}
          </button>
        ) : null}
        {saved ? <p className="text-sm text-[#1f9d55]">{t("telegramBotSaved")}</p> : null}
      </form>
      <form
        className="grid gap-2 rounded-lg border border-[#ececec] bg-white p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !chatId.trim()) return;
          const next: TelegramChat = { id: `tg-${Date.now()}`, name: name.trim(), chatId: chatId.trim(), enabled: true };
          persist({ ...config, chats: [...config.chats, next] });
          useTelegram.setState({ name: "", chatId: "" });
        }}
      >
        <input value={name} onChange={(event) => useTelegram.setState({ name: event.target.value })} placeholder={t("name")} className={fieldClass} />
        <input value={chatId} onChange={(event) => useTelegram.setState({ chatId: event.target.value })} placeholder={t("chatId")} className={fieldClass} />
        {access.can("setting", "create") ? (
          <button type="submit" className="rounded-md bg-[var(--theme)] px-4 text-sm text-white">
            {t("addChat")}
          </button>
        ) : null}
      </form>
      <DataTable
        title={t("telegramNotifications")}
        rows={config.chats}
        minWidth={560}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.chatId}`}
        empty={t("noTelegramChatsYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "chat", header: t("chatId"), sortable: true, sortValue: (row) => row.chatId, cell: (row) => row.chatId },
          {
            id: "enabled",
            header: t("status"),
            cell: (row) => (
              <button
                type="button"
                disabled={!access.can("setting", "edit")}
                className={row.enabled ? "text-sm font-medium text-[#1f9d55]" : "text-sm text-[#8a8a8a]"}
                onClick={() =>
                  persist({
                    ...config,
                    chats: config.chats.map((item) => (item.id === row.id ? { ...item, enabled: !item.enabled } : item)),
                  })
                }
              >
                {row.enabled ? t("enabled") : t("disabled")}
              </button>
            ),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) =>
              access.can("setting", "delete") ? (
                <button
                  type="button"
                  className="text-sm text-[#ef5350]"
                  onClick={() => persist({ ...config, chats: config.chats.filter((item) => item.id !== row.id) })}
                >
                  {t("delete")}
                </button>
              ) : (
                "—"
              ),
          },
        ]}
      />
    </div>
  );
}
