"use client";

import { useEffect } from "react";
import { useAppearance } from "@/lib/appearance";
import { usePageStore } from "@/lib/use-page-store";

export type ImportField = {
  name: string;
  required: boolean;
  hint?: string;
};

export function ImportModal({
  open,
  title,
  fields,
  sampleName,
  sampleCsv,
  pending,
  result,
  onClose,
  onImport,
}: {
  open: boolean;
  title: string;
  fields: ImportField[];
  sampleName: string;
  sampleCsv: string;
  pending: boolean;
  result: { created: number; errors: string[] } | null;
  onClose: () => void;
  onImport: (file: File) => void;
}) {
  const { t } = useAppearance();
  const [{ file, formatError }, set] = usePageStore(() => ({
    file: null as File | null,
    formatError: false,
  }));

  useEffect(() => {
    if (!open) {
      set({ file: null, formatError: false });
    }
  }, [open, set]);

  if (!open) return null;

  function downloadSample() {
    const blob = new Blob([sampleCsv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = sampleName;
    link.click();
    URL.revokeObjectURL(url);
  }

  function submit() {
    if (!file || pending) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      set({ formatError: true });
      return;
    }
    set({ formatError: false });
    onImport(file);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4">
      <section className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-md bg-white shadow-xl">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-lg font-medium text-zinc-800">{title}</h2>
          <button type="button" className="text-2xl leading-none text-zinc-400" onClick={onClose} aria-label={t("close")}>
            ×
          </button>
        </div>
        <div className="px-5 pb-5 pt-4">
          <label className="block text-sm text-zinc-700">
            <input
              type="file"
              accept=".csv,text/csv"
              className="text-sm text-zinc-700"
              onChange={(event) => {
                const next = event.target.files?.[0] ?? null;
                set({ file: next, formatError: Boolean(next && !next.name.toLowerCase().endsWith(".csv")) });
              }}
            />
          </label>
          <p className={`mt-2 text-sm ${formatError ? "font-medium text-red-500" : "text-red-500"}`}>{t("csvFormatRequired")}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!file || pending}
              className="rounded-md bg-[var(--theme)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              onClick={submit}
            >
              {pending ? t("submitting") : t("submit")}
            </button>
            <button type="button" className="rounded-md bg-[#3b82f6] px-4 py-2.5 text-sm font-medium text-white" onClick={downloadSample}>
              {t("downloadExample")}
            </button>
          </div>
          {result ? (
            <div className="mt-3 space-y-1 text-sm">
              <p className="text-[#1f9d55]">{t("importedRows").replace("{count}", String(result.created))}</p>
              {result.errors.slice(0, 6).map((error) => (
                <p key={error} className="text-rose-500">
                  {error}
                </p>
              ))}
            </div>
          ) : null}
          <table className="mt-4 w-full border-collapse text-sm">
            <tbody>
              {fields.map((field) => (
                <tr key={field.name}>
                  <td className="w-[34%] border border-[#e5e7eb] px-3 py-2.5 text-zinc-800">{field.name}</td>
                  <td className="border border-[#e5e7eb] px-3 py-2.5">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-xs ${
                        field.required ? "border-[#34d399] text-[#10b981]" : "border-[#60a5fa] text-[#3b82f6]"
                      }`}
                    >
                      {field.required ? t("fieldRequired") : t("fieldOptional")}
                    </span>
                    {field.hint ? <span className="ml-2 font-semibold text-zinc-900">{field.hint}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex justify-end">
            <button type="button" className="rounded-md bg-[var(--theme)] px-5 py-2 text-sm font-medium text-white" onClick={onClose}>
              {t("cancel")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
