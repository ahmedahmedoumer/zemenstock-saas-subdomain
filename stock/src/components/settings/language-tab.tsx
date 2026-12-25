"use client";

import { queryOptions, useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { DataTable } from "@/components/data-table";
import { fieldClass } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import type { LocaleCatalog } from "@/lib/api";
import { useAppearance, useT, type ColorMode } from "@/lib/appearance";
import { i18nService } from "@/lib/i18n-service";
import { queryKeys } from "@/lib/queries";

type Editor = { mode: "create" | "update"; code: string; name: string; drafts: Record<string, string> };

const useEditor = create<{
  /** The language whose texts are listed. Null follows the language in use. */
  viewed: string | null;
  editor: Editor | null;
  busy: boolean;
  message: string | null;
  error: string | null;
}>()(() => ({ viewed: null, editor: null, busy: false, message: null, error: null }));

const patch = (part: Partial<Editor>) => useEditor.setState((state) => (state.editor ? { editor: { ...state.editor, ...part } } : state));

const builtIn = ["en", "am"];
const noKeys: string[] = [];
const noDefaults: { en: Record<string, string>; am: Record<string, string> } = { en: {}, am: {} };

const catalogQuery = (code: string) =>
  queryOptions({ queryKey: queryKeys.localeCatalog(code), queryFn: () => i18nService.catalog(code), staleTime: 5 * 60_000 });

function byCode(results: UseQueryResult<LocaleCatalog>[]) {
  return Object.fromEntries(results.flatMap(({ data }) => (data ? [[data.locale, data.strings]] : []))) as Record<string, Record<string, string>>;
}

type LocaleRow = { id: string; code: string; name: string; isDefault: boolean };
type TranslationRow = { id: string; key: string; value: string };

export function LanguageTab() {
  const access = useAccess();
  const t = useT();
  const language = useAppearance((state) => state.language);
  const setLanguage = useAppearance((state) => state.setLanguage);
  const colorMode = useAppearance((state) => state.colorMode);
  const setColorMode = useAppearance((state) => state.setColorMode);
  const client = useQueryClient();
  const { viewed, editor, busy, message, error } = useEditor();
  const locale = viewed ?? (language || "en");
  const canEdit = access.can("setting", "edit");

  const codes = useQuery({ queryKey: queryKeys.locales, queryFn: i18nService.listLocales }).data ?? builtIn;
  const keyData = useQuery({ queryKey: queryKeys.localeKeys, queryFn: i18nService.keys, staleTime: 5 * 60_000 }).data;
  const keys = keyData?.keys ?? noKeys;
  const defaults = keyData?.defaults ?? noDefaults;
  // The names come from the same texts the table below shows, so each language is read once.
  const catalogs = useQueries({ queries: codes.map(catalogQuery), combine: byCode });

  useEffect(() => () => useEditor.setState(useEditor.getInitialState(), true), []);

  const localeRows = useMemo<LocaleRow[]>(
    () => codes.map((code) => ({ id: code, code, name: catalogs[code]?.["__meta.name"] || code, isDefault: code === language })),
    [codes, catalogs, language],
  );
  const entries = useMemo<TranslationRow[]>(
    () => keys.filter((key) => key !== "__meta.name").map((key) => ({ id: key, key, value: catalogs[locale]?.[key] ?? "" })),
    [keys, catalogs, locale],
  );

  async function run(work: () => Promise<string | null>, fallback: string) {
    useEditor.setState({ busy: true, error: null, message: null });
    try {
      useEditor.setState({ message: await work() });
    } catch (cause) {
      useEditor.setState({ error: cause instanceof Error ? cause.message : fallback });
    } finally {
      useEditor.setState({ busy: false });
    }
  }

  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.locales });

  function onImport(file: File | undefined) {
    if (!file) return;
    void run(async () => {
      const result = await i18nService.importFile(file, locale);
      await refresh();
      return `Imported ${result.imported} strings for ${result.locales.join(", ")}.`;
    }, "Could not import language file");
  }

  function openNew() {
    const drafts = Object.fromEntries(keys.map((key) => [key, defaults.en[key] ?? ""]));
    useEditor.setState({ error: null, message: null, editor: { mode: "create", code: "", name: "", drafts } });
  }

  function openExisting(code: string) {
    void run(async () => {
      const { strings } = await client.fetchQuery(catalogQuery(code));
      const drafts = Object.fromEntries(keys.map((key) => [key, strings[key] ?? defaults.en[key] ?? ""]));
      useEditor.setState({ viewed: code, editor: { mode: "update", code, name: strings["__meta.name"] ?? "", drafts } });
      return null;
    }, "Could not load translation keys");
  }

  function saveEditor() {
    if (!editor) return;
    const code = editor.code.trim().toLowerCase();
    if (!/^[a-z]{2,8}$/.test(code)) {
      useEditor.setState({ error: "Use a short language code like en, am, or om." });
      return;
    }
    const missing = keys.filter((key) => !String(editor.drafts[key] ?? "").trim());
    if (missing.length) {
      useEditor.setState({
        error: `Fill every key. Missing ${missing.length}: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}`,
      });
      return;
    }
    void run(async () => {
      const body = { strings: editor.drafts, name: editor.name.trim() || undefined };
      if (editor.mode === "create") await i18nService.createLocale({ locale: code, ...body });
      else await i18nService.upsertLocale(code, body);
      await refresh();
      useEditor.setState({ viewed: code, editor: null });
      return editor.mode === "create" ? `Created language ${code}.` : `Updated language ${code}.`;
    }, "Could not save language");
  }

  const fail = (cause: unknown) => useEditor.setState({ error: cause instanceof Error ? cause.message : "Download failed" });

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-[#ececec] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
        <h2 className="text-sm font-semibold text-[#222] dark:text-zinc-100">{t("theme")}</h2>
        <p className="mt-1 text-sm text-[#6b7280]">{t("switchTheme")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["light", "dark", "system"] as ColorMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setColorMode(mode)}
              className={`rounded-md px-3 py-2 text-sm ${colorMode === mode ? "bg-[var(--theme)] text-white" : "border border-[#e6e6e6] text-[#4a4a4a] dark:border-white/15 dark:text-zinc-200"}`}
            >
              {t(mode)}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {canEdit ? (
          <button type="button" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white" disabled={busy || !keys.length} onClick={openNew}>
            {t("createLanguage")}
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15"
          onClick={() => void i18nService.downloadKeysExcel().catch(fail)}
        >
          {t("downloadKeys")}
        </button>
        <button
          type="button"
          className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15"
          onClick={() => void i18nService.downloadTemplate().catch(fail)}
        >
          {t("downloadTemplate")}
        </button>
        {canEdit ? (
          <label className="cursor-pointer rounded-md border border-dashed border-[#d7dbe7] px-4 py-2 text-sm text-[#4a4a4a] dark:border-white/20 dark:text-zinc-200">
            <span>{busy ? t("importing") : t("import")}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                onImport(file);
              }}
            />
          </label>
        ) : null}
      </div>

      {message ? <p className="text-sm text-[#1f9d55]">{message}</p> : null}
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}

      <DataTable
        title={t("language")}
        rows={localeRows}
        minWidth={480}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.code} ${row.name}`}
        empty={busy ? t("loading") : t("noRecords")}
        columns={[
          { id: "code", header: t("code"), cell: (row) => row.code },
          { id: "name", header: t("name"), cell: (row) => row.name },
          {
            id: "default",
            header: t("activeLanguage"),
            cell: (row) => (
              <button
                type="button"
                className={row.isDefault ? "text-sm font-medium text-[var(--theme)]" : "text-sm text-[#3b82f6]"}
                onClick={() => {
                  setLanguage(row.code);
                  useEditor.setState({ viewed: row.code, message: `Active language set to ${row.code}.` });
                }}
              >
                {row.isDefault ? t("activeLanguage") : t("useLanguage")}
              </button>
            ),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="text-sm text-[#3b82f6]" onClick={() => useEditor.setState({ viewed: row.code })}>
                  {t("view")}
                </button>
                {canEdit ? (
                  <button type="button" className="text-sm text-[#3b82f6]" disabled={busy} onClick={() => openExisting(row.code)}>
                    {t("edit")}
                  </button>
                ) : null}
              </div>
            ),
          },
        ]}
      />

      <DataTable
        title={`${t("translationKeys")} (${locale})`}
        rows={entries}
        minWidth={560}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.key} ${row.value}`}
        empty={busy ? t("loading") : t("noRecords")}
        columns={[
          {
            id: "key",
            header: t("key"),
            sortable: true,
            sortValue: (row) => row.key,
            cell: (row) => <span className="font-mono text-xs text-[#3b82f6]">{row.key}</span>,
          },
          {
            id: "value",
            header: t("value"),
            sortable: true,
            sortValue: (row) => row.value,
            cell: (row) => row.value || "—",
          },
        ]}
      />

      {editor ? (
        <section className="rounded-lg border border-[#ececec] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#222] dark:text-zinc-100">{editor.mode === "create" ? t("createLanguage") : t("updateLanguage")}</h2>
              <p className="mt-1 text-sm text-[#6b7280]">{t("fillEveryKey")}</p>
            </div>
            <button type="button" className="rounded-md border border-[#e6e6e6] px-3 py-1.5 text-sm dark:border-white/15" onClick={() => useEditor.setState({ editor: null })}>
              {t("close")}
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {editor.mode === "create" ? (
              <label className="block text-sm text-zinc-500">
                {t("languageCode")}
                <input value={editor.code} onChange={(event) => patch({ code: event.target.value })} placeholder="om" className={`${fieldClass} mt-1`} />
              </label>
            ) : (
              <label className="block text-sm text-zinc-500">
                {t("languageCode")}
                <input value={editor.code} disabled className={`${fieldClass} mt-1 opacity-70`} />
              </label>
            )}
            <label className="block text-sm text-zinc-500">
              {t("languageName")}
              <input value={editor.name} onChange={(event) => patch({ name: event.target.value })} placeholder="Afaan Oromo" className={`${fieldClass} mt-1`} />
            </label>
          </div>
          <div className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto rounded-md border border-[#ececec] p-3 dark:border-white/10">
            <p className="text-xs font-medium tracking-wide text-[#8a8a8a] uppercase">
              {t("translationKeys")} ({keys.length})
            </p>
            {keys.map((key) => (
              <label key={key} className="block text-sm text-zinc-500">
                <span className="font-mono text-xs text-[#3b82f6]">{key}</span>
                <span className="mt-0.5 block text-[11px] text-[#9a9a9a]">
                  en: {defaults.en[key] ?? "—"} · am: {defaults.am[key] ?? "—"}
                </span>
                <input
                  value={editor.drafts[key] ?? ""}
                  onChange={(event) => patch({ drafts: { ...editor.drafts, [key]: event.target.value } })}
                  className={`${fieldClass} mt-1`}
                />
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white" disabled={busy} onClick={saveEditor}>
              {busy ? t("saving") : t("save")}
            </button>
            <button type="button" className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15" onClick={() => useEditor.setState({ editor: null })}>
              {t("cancel")}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

