import { dayOf } from "@/lib/offline/context";

export type ReportFilters = { from: string; to: string; warehouseId: string };
export type RangePreset = "today" | "week" | "month" | "lastMonth" | "year" | "all";

const FIRST_DAY = "1970-01-01";

/** The same choices as the website's reports, counted in the shop's days. */
export function presetRange(preset: RangePreset, now = new Date()): { from: string; to: string } {
  const today = dayOf(now.toISOString());
  const [year, month] = today.split("-").map(Number);
  if (preset === "today") return { from: today, to: today };
  if (preset === "week") return { from: dayOf(new Date(now.getTime() - 6 * 86_400_000).toISOString()), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === "lastMonth") {
    return {
      from: new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10),
      to: new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10),
    };
  }
  if (preset === "year") return { from: `${year}-01-01`, to: today };
  return { from: FIRST_DAY, to: today };
}
