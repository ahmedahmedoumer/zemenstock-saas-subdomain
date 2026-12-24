import { downloadExport } from "@/lib/api";

export function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function printTable(title: string, headers: string[], rows: string[][]) {
  const filename = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "report"}.pdf`;
  void downloadExport({ format: "pdf", title, filename, headers, rows }).catch((error: unknown) => {
    window.alert(error instanceof Error ? error.message : "Could not download the PDF");
  });
}

export function downloadExcel(filename: string, headers: string[], rows: string[][]) {
  const title = filename.replace(/\.[^.]+$/, "").replace(/(\D)-(\D)/g, "$1 $2");
  void downloadExport({ format: "excel", title, filename, headers, rows }).catch((error: unknown) => {
    window.alert(error instanceof Error ? error.message : "Could not download the Excel file");
  });
}
