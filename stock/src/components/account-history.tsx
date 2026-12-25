"use client";

import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppearance } from "@/lib/appearance";
import { errorText, useAuditLogs } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const actions: Record<string, string> = {
  "user.created": "auditCreated",
  "user.updated": "auditUpdated",
  "user.deleted": "auditDeleted",
  "user.disabled": "auditDisabled",
  "user.enabled": "auditEnabled",
};

const pageSize = 10;

/** Who changed which account, and when. Read only when it is opened. */
export function AccountHistory() {
  const { t, language } = useAppearance();
  const [{ open, page }, set] = usePageStore(() => ({
    open: false,
    page: 1,
  }));
  const query = useAuditLogs(open, { page, limit: pageSize });
  const rows = query.data?.items ?? [];
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / pageSize));
  const time = new Intl.DateTimeFormat(language === "am" ? "am-ET" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Addis_Ababa" });
  const error = errorText(query.error, t("somethingWrong"));
  return (
    <section className="surface overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => set({ open: !open })}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
      >
        <History className="size-4 text-[var(--theme)]" /> {t("accountHistory")}
      </button>
      {open ? (
        <div className="border-t border-border">
          {error ? <p className="p-4 text-sm text-rose-500">{error}</p> : null}
          {query.isPending ? <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p> : null}
          {!query.isPending && !error && rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{t("noAuditYet")}</p> : null}
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    {["auditWhen", "auditUser", "auditAction", "auditWho"].map((key) => (
                      <th key={key} className="px-4 py-2 font-medium">
                        {t(key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-t border-border">
                      <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{time.format(new Date(row.createdAt))}</td>
                      <td className="px-4 py-2 font-medium">{row.entityName ?? "—"}</td>
                      <td className="px-4 py-2">{actions[row.action] ? t(actions[row.action]) : row.action}</td>
                      <td className="px-4 py-2">{row.actorName ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2 border-t border-border p-3 text-sm text-muted-foreground">
              <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>
                {t("prev")}
              </Button>
              {page} / {pages}
              <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => set({ page: page + 1 })}>
                {t("next")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
