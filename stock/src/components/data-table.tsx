"use client";

import Link from "next/link";
import { useEffect, useMemo, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppearance } from "@/lib/appearance";
import { usePageStore } from "@/lib/use-page-store";

/** How a column appears in the narrow list card. Desktop tables still show every column. */
export type CardRole = "title" | "detail" | "value" | "action" | "badge" | "hide";

export type DataColumn<T> = {
  id: string;
  header: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  cell: (row: T) => ReactNode;
  /** Narrow cards show title, one detail line, one value, and an action. Other columns stay in the wide table. */
  card?: CardRole;
};

const titleIds = ["product", "name", "reference", "customer", "party", "title", "code"];
const detailIds = ["party", "customer", "phone", "warehouse", "description", "email", "sales", "code", "city"];
const valueIds = ["total", "amount", "quantity", "qty", "price", "balance", "due", "paid", "symbol"];
const actionIds = ["action", "actions", "reorder"];

function cardRoles<T>(columns: DataColumn<T>[]): CardRole[] {
  const roles: CardRole[] = columns.map(() => "hide");
  const free = (index: number) => !columns[index]?.card && roles[index] === "hide";
  const pick = (ids: string[]) => ids.map((id) => columns.findIndex((column) => column.id === id)).find((index) => index >= 0 && free(index)) ?? -1;

  const action = pick(actionIds);
  if (action >= 0) roles[action] = "action";
  const title = pick(titleIds);
  const titleIndex = title >= 0 ? title : columns.findIndex((_, index) => free(index));
  if (titleIndex >= 0) roles[titleIndex] = "title";
  const detail = pick(detailIds);
  if (detail >= 0) roles[detail] = "detail";
  const value = pick(valueIds);
  if (value >= 0) roles[value] = "value";
  else {
    for (let index = columns.length - 1; index >= 0; index -= 1) {
      if (free(index)) {
        roles[index] = "value";
        break;
      }
    }
  }
  columns.forEach((column, index) => {
    if (column.card) roles[index] = column.card;
  });
  return roles;
}

export type ServerPagination = {
  /** 0-based page index */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
};

export function DataTable<T>({
  title,
  rows,
  columns,
  getRowId,
  searchText,
  searchPlaceholder,
  toolbar,
  selectable = false,
  empty,
  minWidth = 720,
  searchable = true,
  paginated = true,
  total,
  serverPagination,
}: {
  title?: string;
  rows: T[];
  columns: DataColumn<T>[];
  getRowId: (row: T) => string;
  searchText: (row: T) => string;
  searchPlaceholder?: string;
  /** Gets every row that matches the search. A table paged by the server only has the current page. */
  toolbar?: (rows: T[]) => ReactNode;
  selectable?: boolean;
  empty?: string;
  minWidth?: number;
  searchable?: boolean;
  paginated?: boolean;
  total?: (rows: T[]) => string;
  serverPagination?: ServerPagination;
}) {
  const { t } = useAppearance();
  const [{ query, sort, pageSize, page, selected }, set] = usePageStore(() => ({
    query: "",
    sort: null as { id: string; direction: "asc" | "desc" } | null,
    pageSize: 10,
    page: 0,
    selected: [] as string[],
  }));
  const server = Boolean(serverPagination);
  const activePageSize = serverPagination?.pageSize ?? pageSize;
  const resolvedSearchPlaceholder = searchPlaceholder ?? t("searchThisTable");
  const resolvedEmpty = empty ?? t("noRecords");

  const filtered = useMemo(() => {
    const needle = searchable && !server ? query.trim().toLowerCase() : "";
    const matched = needle
      ? rows.filter((row) => searchText(row).toLowerCase().includes(needle))
      : rows;
    if (!sort) return matched;
    const column = columns.find((item) => item.id === sort.id);
    if (!column?.sortValue) return matched;
    const direction = sort.direction === "asc" ? 1 : -1;
    return [...matched].sort((left, right) => {
      const a = column.sortValue?.(left) ?? "";
      const b = column.sortValue?.(right) ?? "";
      if (typeof a === "number" && typeof b === "number") return (a - b) * direction;
      return String(a).localeCompare(String(b)) * direction;
    });
  }, [columns, query, rows, searchText, searchable, sort, server]);

  useEffect(() => {
    if (!server) set({ page: 0 });
  }, [query, pageSize, rows, server, set]);

  const rowTotal = serverPagination?.total ?? filtered.length;
  const pageCount = Math.max(1, Math.ceil(rowTotal / activePageSize));
  const currentPage = server
    ? Math.min(serverPagination!.page, pageCount - 1)
    : Math.min(page, pageCount - 1);
  const start = paginated ? currentPage * activePageSize : 0;
  const visible = server || !paginated ? filtered : filtered.slice(start, start + activePageSize);
  const from = rowTotal === 0 ? 0 : start + 1;
  const to = Math.min(start + activePageSize, rowTotal);
  const visibleIds = visible.map(getRowId);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id));
  const cards = cardRoles(columns);

  function goPage(next: number) {
    if (serverPagination) serverPagination.onPageChange(next);
    else set({ page: next });
  }

  function changePageSize(next: number) {
    if (serverPagination) serverPagination.onPageSizeChange(next);
    else set({ pageSize: next });
  }

  function toggleSort(id: string) {
    set(({ sort: current }) => {
      if (current?.id !== id) return { sort: { id, direction: "asc" } };
      return { sort: { id, direction: current.direction === "asc" ? "desc" : "asc" } };
    });
  }

  function toggleAll() {
    set(({ selected: current }) => ({ selected: allSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : [...new Set([...current, ...visibleIds])] }));
  }

  function toggleOne(id: string) {
    set(({ selected: current }) => ({ selected: current.includes(id) ? current.filter((item) => item !== id) : [...current, id] }));
  }

  return (
    <section className="surface overflow-hidden">
      <div className="flex flex-col gap-3 px-3 py-3 sm:px-4 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {title ? <h2 className="text-base font-semibold text-zinc-800 sm:text-lg">{title}</h2> : null}
          {searchable && !server ? (
            <label className="relative block w-full max-w-md">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#b5b5b5]">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="11" cy="11" r="6" />
                  <path d="M16 16l4 4" />
                </svg>
              </span>
              <Input
                value={query}
                onChange={(event) => set({ query: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
                placeholder={resolvedSearchPlaceholder}
                className="h-10 w-full pl-9 text-sm"
              />
            </label>
          ) : null}
        </div>
        {toolbar ? (
          <div className="tg-toolbar grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end [&>*:only-child]:col-span-2 [&>*]:w-full sm:[&>*]:w-auto">
            {toolbar(server ? visible : filtered)}
          </div>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="record-table w-full border-collapse text-left text-sm text-foreground/80" style={{ minWidth }}>
          <thead>
            <tr className="border-y border-border bg-muted/50 text-[12px] text-muted-foreground">
              {selectable ? (
                <th className="w-10 px-3 py-3 font-medium">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label={t("all")} />
                </th>
              ) : null}
              {columns.map((column) => (
                <th key={column.id} className="px-3 py-3 font-medium whitespace-nowrap">
                  {column.sortable ? (
                    <button type="button" onClick={() => toggleSort(column.id)} className="inline-flex items-center gap-1 transition-colors hover:text-foreground">
                      {column.header}
                      <SortMark active={sort?.id === column.id ? sort.direction : null} />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              resolvedEmpty ? (
                <tr>
                  <td colSpan={columns.length + (selectable ? 1 : 0)} className="px-3 py-8 text-center text-[#b0b0b0]">
                    {resolvedEmpty}
                  </td>
                </tr>
              ) : null
            ) : (
              visible.map((row) => {
                const id = getRowId(row);
                return (
                  <tr key={id} className="border-b border-border/60 transition-colors last:border-b-0 hover:bg-muted/40">
                    {selectable ? (
                      <td data-card="check" data-label="Select" className="px-3 py-3">
                        <input type="checkbox" checked={selected.includes(id)} onChange={() => toggleOne(id)} aria-label={t("selectRow")} />
                      </td>
                    ) : null}
                    {columns.map((column, index) => (
                      <td key={column.id} data-card={cards[index]} data-label={column.header} className="px-3 py-3 align-middle whitespace-nowrap">
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
          {total && filtered.length > 0 ? (
            <tfoot>
              <tr className="border-t border-[#e6e6e6] text-sm font-semibold text-zinc-800">
                <td data-card="detail" colSpan={columns.length - 1 + (selectable ? 1 : 0)} className="px-3 py-3 text-right">
                  {t("total")}
                </td>
                <td data-card="value" className="px-3 py-3 text-right">{total(filtered)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {paginated ? (
        <div className="flex flex-col gap-3 px-3 py-3 text-xs text-[#8a8a8a] sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:text-sm">
          <label className="flex items-center gap-2">
            {t("rows")}
            <Select
              value={String(activePageSize)}
              onValueChange={(value) => {
                const next = Number(value);
                if (next > 0) changePageSize(next);
              }}
            >
              <SelectTrigger size="sm" className="w-20" aria-label={t("rows")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[5, 10, 25, 50].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {from}–{to} {t("of")} {rowTotal}
            </span>
            <Button type="button" variant="outline" size="sm" aria-label={t("prev")} disabled={currentPage === 0} onClick={() => goPage(currentPage - 1)}>
              {t("prev")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={t("next")}
              disabled={currentPage >= pageCount - 1}
              onClick={() => goPage(currentPage + 1)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function SortMark({ active }: { active: "asc" | "desc" | null }) {
  return (
    <svg viewBox="0 0 12 14" className="h-3.5 w-3" aria-hidden="true">
      <path d="M6 1.5 9 5H3L6 1.5Z" fill={active === "asc" ? "#8a8a8a" : "#d0d0d0"} />
      <path d="M6 12.5 3 9h6L6 12.5Z" fill={active === "desc" ? "#8a8a8a" : "#d0d0d0"} />
    </svg>
  );
}

const controlClass =
  "h-auto min-h-9 justify-center gap-1.5 px-2.5 py-1.5 text-xs whitespace-normal sm:h-9 sm:px-3 sm:py-0 sm:text-sm";

const tones = {
  blue: "border-[#6ea8fe] text-[#3b82f6] hover:bg-[color-mix(in_srgb,var(--blue)_8%,var(--card))]",
  green: "border-[#69d391] text-[#22a35a] hover:bg-[color-mix(in_srgb,var(--green)_8%,var(--card))]",
  red: "border-[#f3a3a3] text-[#ef5350] hover:bg-[color-mix(in_srgb,var(--red)_8%,var(--card))]",
  blueSolid: "border-[#3b82f6] bg-[#3b82f6] dark:bg-[#3b82f6] text-white hover:bg-[#3474db]",
  purpleSolid: "border-[var(--theme)] bg-[var(--theme)] dark:bg-[var(--theme)] text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)]",
};

export function ToolbarButton({
  tone,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone: keyof typeof tones;
}) {
  return (
    <Button type="button" variant="outline" {...props} className={`${controlClass} ${tones[tone]} ${className}`}>
      {children}
    </Button>
  );
}

export function ToolbarLink({
  tone,
  href,
  children,
}: {
  tone: keyof typeof tones;
  href: string;
  children: ReactNode;
}) {
  return (
    <Button variant="outline" nativeButton={false} render={<Link href={href} />} className={`${controlClass} ${tones[tone]}`}>
      {children}
    </Button>
  );
}

export function RowAction({
  tone,
  label,
  href,
  onClick,
  children,
}: {
  tone: "blue" | "green" | "red";
  label: string;
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = `inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-card transition-colors ${tones[tone]}`;
  if (href) {
    return (
      <Link href={href} aria-label={label} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

export function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 20h4l10-10-4-4L4 16v4Z" />
      <path d="M12.5 7.5l4 4" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 7l10 10M17 7 7 17" />
    </svg>
  );
}

export function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />
    </svg>
  );
}

export function FileIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" />
      <path d="M14 3.5V9h5" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function RowMenu({ items }: { items: { label: string; href?: string; onClick?: () => void; danger?: boolean; disabled?: boolean }[] }) {
  const { t } = useAppearance();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("actions")}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[#8a8a8a] hover:bg-[#f4f4f4]"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="12" cy="19" r="1.6" />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(70vh,24rem)] min-w-44 overflow-y-auto">
        {items.map((item) =>
          item.href ? (
            <DropdownMenuItem key={item.label} disabled={item.disabled} render={<Link href={item.href} />}>
              {item.label}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              key={item.label}
              disabled={item.disabled}
              variant={item.danger ? "destructive" : "default"}
              onClick={() => item.onClick?.()}
            >
              {item.label}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
