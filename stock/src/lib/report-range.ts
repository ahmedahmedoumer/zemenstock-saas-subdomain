"use client";

import { useSyncExternalStore } from "react";

/** The shops are in Ethiopia, three hours ahead of UTC all year. The API counts days the same way. */
const SHOP_OFFSET_MS = 3 * 3_600_000;

/** The shop's calendar day of a moment. A value that is already a day stays as it is. */
export function dayOf(value: string | Date) {
  if (typeof value === "string" && value.length <= 10) return value;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? String(value).slice(0, 10) : new Date(time + SHOP_OFFSET_MS).toISOString().slice(0, 10);
}

/** The day a sale or purchase belongs to, which is not always the day it was typed in. */
export function documentDay(document: { date?: string | null; createdAt: string }) {
  return document.date || dayOf(document.createdAt);
}

export type ReportFilters = { from: string; to: string; warehouseId: string };

export type RangePreset = "today" | "week" | "month" | "lastMonth" | "year" | "all";

const FIRST_DAY = "1970-01-01";

export function presetRange(preset: RangePreset, now = new Date()): { from: string; to: string } {
  const today = dayOf(now);
  const [year, month] = today.split("-").map(Number);
  if (preset === "today") return { from: today, to: today };
  if (preset === "week") return { from: dayOf(new Date(now.getTime() - 6 * 86_400_000)), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === "lastMonth") {
    const first = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
    const last = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
    return { from: first, to: last };
  }
  if (preset === "year") return { from: `${year}-01-01`, to: today };
  return { from: FIRST_DAY, to: today };
}

export function rangeProblem({ from, to }: { from: string; to: string }) {
  return Boolean(from && to && from > to);
}

const storageKey = "zemen-report-filters";
/** What the server renders. The browser's own choice takes over right after. */
const blank: ReportFilters = { from: "", to: "", warehouseId: "" };
const listeners = new Set<() => void>();
let current: ReportFilters | null = null;

function read(): ReportFilters {
  if (current) return current;
  const start = { ...presetRange("year"), warehouseId: "" };
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Partial<ReportFilters> | null;
    current = saved?.from && saved.to ? { from: saved.from, to: saved.to, warehouseId: saved.warehouseId ?? "" } : start;
  } catch {
    current = start;
  }
  return current;
}

function write(next: Partial<ReportFilters>) {
  current = { ...read(), ...next };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // Private browsing can refuse storage. The choice then lasts until the page is reloaded.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** One set of dates and one warehouse for all reports, so moving between reports compares the same thing. */
export function useReportFilters() {
  const filters = useSyncExternalStore(subscribe, read, () => blank);
  return { ...filters, set: write, ready: Boolean(filters.from && filters.to) && !rangeProblem(filters) };
}
