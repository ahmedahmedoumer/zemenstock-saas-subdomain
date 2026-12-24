"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, ToolbarButton } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import {
  AttendanceRecord,
  AttendanceStatus,
  LeaveRequest,
  LeaveType,
  PayRunDetail,
  Payslip,
  createHoliday,
  createLeave,
  createLeaveType,
  decideLeave,
  deleteHoliday,
  deleteLeave,
  deleteLeaveType,
  deletePayroll,
  generatePayroll,
  money,
  payPayroll,
  saveAttendance,
  saveSalaries,
  updateHoliday,
  updateLeave,
  updateLeaveType,
} from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { useAttendanceRecords, useHolidays, useLeave, useLeaveTypes, usePayroll, usePayrollRuns, usePayslips, useSalaries } from "@/lib/hrm-queries";
import { errorText, queryKeys, useInvalidate } from "@/lib/queries";

const fieldClass = "h-10 w-full rounded-md border border-[#e4e6ee] bg-white px-3 text-sm text-[#222] outline-none focus:border-[var(--theme)]";
const primaryClass = "h-10 rounded-md bg-[var(--theme)] px-4 text-sm font-medium text-white disabled:opacity-60";

const statuses: AttendanceStatus[] = ["present", "absent", "leave", "half"];

function todayInput() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function thisMonth() {
  return todayInput().slice(0, 7);
}

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function HrmModal({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-zinc-900/30 p-4 sm:py-10"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section role="dialog" aria-modal="true" className="my-auto w-full max-w-lg rounded-lg bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-[#eee] px-5 py-3">
          <h2 className="text-base font-semibold text-zinc-800">{title}</h2>
          <button className="text-2xl leading-none text-zinc-400" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-[#eee] px-5 py-3">{footer}</div> : null}
      </section>
    </div>
  );
}

function StaffSearch({
  people,
  personId,
  personName,
  exclude,
  onPick,
}: {
  people: { personId: string; personName: string }[];
  personId: string;
  personName: string;
  exclude?: Set<string>;
  onPick: (person: { personId: string; personName: string } | null) => void;
}) {
  const { t } = useAppearance();
  const [query, setQuery] = useState("");
  const matches = people.filter((person) => {
    if (exclude?.has(person.personId) && person.personId !== personId) return false;
    const needle = query.trim().toLowerCase();
    return Boolean(needle) && person.personName.toLowerCase().includes(needle);
  });
  return (
    <div className="space-y-2">
      <label className="block text-sm text-zinc-600">
        {t("searchPerson")}
        <input
          className={`${fieldClass} mt-1`}
          value={query}
          placeholder={t("name")}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {personId ? <p className="text-sm font-medium text-[#222]">{personName}</p> : null}
      {query.trim() ? (
        <div className="max-h-36 overflow-y-auto rounded-md border border-[#ececec]">
          {matches.length === 0 ? <p className="px-3 py-2 text-sm text-zinc-500">{t("searchPerson")}</p> : null}
          {matches.slice(0, 8).map((person) => (
            <button
              key={person.personId}
              className="block w-full px-3 py-2 text-left text-sm text-[#222] hover:bg-[#f7f7f7]"
              type="button"
              onClick={() => {
                onPick(person);
                setQuery("");
              }}
            >
              {person.personName}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function statusLabel(status: string, t: (key: string) => string) {
  if (status === "present") return t("present");
  if (status === "absent") return t("absent");
  if (status === "leave") return t("leave");
  if (status === "half") return t("halfDay");
  if (status === "pending") return t("pending");
  if (status === "approved") return t("approved");
  if (status === "rejected") return t("rejected");
  if (status === "paid") return t("paid");
  if (status === "draft") return t("draft");
  return status;
}

type AttendanceSlot = {
  key: string;
  personId: string;
  personName: string;
  status: AttendanceStatus;
  clockIn: string;
  clockOut: string;
};

const emptyAttendanceFilter = { from: "", to: "", name: "", status: "" };

function newAttendanceSlot(): AttendanceSlot {
  return { key: `${Date.now()}-${Math.random().toString(16).slice(2)}`, personId: "", personName: "", status: "present", clockIn: nowTime(), clockOut: "" };
}

function attendanceCells(row: AttendanceRecord, t: (key: string) => string) {
  return [row.day, row.personName, statusLabel(row.status, t), row.clockIn ?? "", row.clockOut ?? ""];
}

function AttendanceCreateModal({
  open,
  day,
  editing,
  onClose,
}: {
  open: boolean;
  day: string;
  editing: AttendanceRecord | null;
  onClose: () => void;
}) {
  const access = useAccess();
  const { t } = useAppearance();
  const salaries = useSalaries(open && (access.can("hrm", "create") || access.can("hrm", "edit") || access.canOpen("hrm")));
  const refresh = useInvalidate(queryKeys.attendanceRecords, queryKeys.attendanceDays, ["hrm", "attendance"]);
  const [date, setDate] = useState(day);
  const [slots, setSlots] = useState<AttendanceSlot[]>([newAttendanceSlot()]);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(editing?.day || day || todayInput());
    setSlots(
      editing
        ? [{
            key: editing.id,
            personId: editing.personId,
            personName: editing.personName,
            status: editing.status,
            clockIn: editing.clockIn ?? "",
            clockOut: editing.clockOut ?? "",
          }]
        : [newAttendanceSlot()],
    );
    setActionError(null);
  }, [open, day, editing]);

  const people = salaries.data ?? [];
  const chosen = new Set(slots.map((slot) => slot.personId).filter(Boolean));

  async function onSave() {
    const lines = slots.filter((slot) => slot.personId);
    if (!lines.length) {
      setActionError(t("searchPerson"));
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      await saveAttendance({
        day: date,
        lines: lines.map((slot) => ({
          personId: slot.personId,
          status: slot.status,
          clockIn: slot.clockIn || null,
          clockOut: slot.clockOut || null,
        })),
      });
      await refresh();
      onClose();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <HrmModal
      open={open}
      title={editing ? t("edit") : t("createAttendance")}
      onClose={onClose}
      footer={
        <button className={primaryClass} type="button" disabled={saving} onClick={() => void onSave()}>
          {t("save")}
        </button>
      }
    >
      <p className="text-sm text-zinc-500">{t("attendanceHint")}</p>
      {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
      <label className="block text-sm text-zinc-600">
        {t("date")}
        <input className={`${fieldClass} mt-1`} type="date" value={date} disabled={Boolean(editing)} onChange={(event) => setDate(event.target.value)} />
      </label>
      {slots.map((slot) => (
        <div key={slot.key} className="space-y-2 rounded-md border border-[#ececec] p-3">
          {editing ? (
            <p className="text-sm font-medium text-[#222]">{slot.personName}</p>
          ) : (
            <StaffSearch
              people={people}
              personId={slot.personId}
              personName={slot.personName}
              exclude={chosen}
              onPick={(person) =>
                setSlots((current) =>
                  current.map((item) =>
                    item.key === slot.key
                      ? { ...item, personId: person?.personId ?? "", personName: person?.personName ?? "" }
                      : item,
                  ),
                )
              }
            />
          )}
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-sm text-zinc-600">
              {t("status")}
              <select
                className={`${fieldClass} mt-1`}
                value={slot.status}
                onChange={(event) =>
                  setSlots((current) => current.map((item) => (item.key === slot.key ? { ...item, status: event.target.value as AttendanceStatus } : item)))
                }
              >
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {statusLabel(status, t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-zinc-600">
              {t("clockIn")}
              <input
                className={`${fieldClass} mt-1`}
                type="time"
                value={slot.clockIn}
                onChange={(event) => setSlots((current) => current.map((item) => (item.key === slot.key ? { ...item, clockIn: event.target.value } : item)))}
              />
            </label>
            <label className="block text-sm text-zinc-600">
              {t("clockOut")}
              <input
                className={`${fieldClass} mt-1`}
                type="time"
                value={slot.clockOut}
                onChange={(event) => setSlots((current) => current.map((item) => (item.key === slot.key ? { ...item, clockOut: event.target.value } : item)))}
              />
            </label>
          </div>
          {!editing && slots.length > 1 ? (
            <button className="text-sm text-red-600" type="button" onClick={() => setSlots((current) => current.filter((item) => item.key !== slot.key))}>
              {t("delete")}
            </button>
          ) : null}
        </div>
      ))}
      {salaries.isSuccess && people.length === 0 ? <p className="text-sm text-zinc-500">{t("noUsersForAttendance")}</p> : null}
      {!editing ? (
        <button className="text-sm text-[var(--theme)]" type="button" onClick={() => setSlots((current) => [...current, newAttendanceSlot()])}>
          {t("addPerson")}
        </button>
      ) : null}
    </HrmModal>
  );
}

export function AttendanceList({ startCreate = false }: { startCreate?: boolean }) {
  const access = useAccess();
  const { t } = useAppearance();
  const requested = useSearchParams().get("day") ?? "";
  const records = useAttendanceRecords(access.canOpen("hrm"));
  const [createOpen, setCreateOpen] = useState(startCreate);
  const [createDay, setCreateDay] = useState("");
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(emptyAttendanceFilter);
  const [applied, setApplied] = useState(emptyAttendanceFilter);

  useEffect(() => {
    if (startCreate) setCreateOpen(true);
  }, [startCreate]);

  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(requested)) {
      setCreateDay(requested);
      setCreateOpen(true);
    }
  }, [requested]);

  const visible = useMemo(() => {
    return (records.data ?? []).filter((row) => {
      if (applied.from && row.day < applied.from) return false;
      if (applied.to && row.day > applied.to) return false;
      if (applied.name && !row.personName.toLowerCase().includes(applied.name.toLowerCase())) return false;
      if (applied.status && row.status !== applied.status) return false;
      return true;
    });
  }, [applied, records.data]);

  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;

  const headers = [t("date"), t("name"), t("status"), t("clockIn"), t("clockOut")];

  return (
    <div className="space-y-3">
      {records.error ? <p className="text-sm text-red-600">{errorText(records.error, t("couldNotLoadHrm"))}</p> : null}
      <DataTable
        rows={visible}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.day} ${row.personName} ${row.status} ${row.clockIn ?? ""} ${row.clockOut ?? ""}`}
        empty={t("listAttendance")}
        toolbar={(list) => (
          <>
            {access.can("hrm", "create") ? (
              <ToolbarButton
                tone="purpleSolid"
                onClick={() => {
                  setEditing(null);
                  setCreateDay(todayInput());
                  setCreateOpen(true);
                }}
              >
                {t("createAttendance")}
              </ToolbarButton>
            ) : null}
            <ToolbarButton tone="blue" onClick={() => { setDraft(applied); setFilterOpen(true); }}>
              {t("filter")}
            </ToolbarButton>
            <ToolbarButton tone="green" onClick={() => printTable(t("listAttendance"), headers, list.map((row) => attendanceCells(row, t)))}>
              {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("attendance.xls", headers, list.map((row) => attendanceCells(row, t)))}>
              {t("excel")}
            </ToolbarButton>
          </>
        )}
        columns={[
          {
            id: "date",
            header: t("date"),
            sortable: true,
            sortValue: (row) => row.day,
            cell: (row) => row.day,
          },
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
          { id: "status", header: t("status"), cell: (row) => statusLabel(row.status, t), card: "badge" },
          { id: "clockIn", header: t("clockIn"), cell: (row) => row.clockIn || "—", card: "value" },
          { id: "clockOut", header: t("clockOut"), cell: (row) => row.clockOut || "—" },
          {
            id: "action",
            header: t("action"),
            card: "action",
            cell: (row) =>
              access.can("hrm", "edit") ? (
                <button
                  className="text-sm text-[var(--theme)]"
                  type="button"
                  onClick={() => {
                    setEditing(row);
                    setCreateDay(row.day);
                    setCreateOpen(true);
                  }}
                >
                  {t("edit")}
                </button>
              ) : null,
          },
        ]}
      />
      <FilterDrawer
        open={filterOpen}
        title={t("filter")}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyAttendanceFilter);
          setApplied(emptyAttendanceFilter);
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("from")}
          <input className={drawerFieldClass} type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("to")}
          <input className={drawerFieldClass} type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("name")}
          <input className={drawerFieldClass} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("status")}
          <select className={drawerFieldClass} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
            <option value="">{t("status")}</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabel(status, t)}
              </option>
            ))}
          </select>
        </label>
      </FilterDrawer>
      <AttendanceCreateModal
        open={createOpen}
        day={createDay}
        editing={editing}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
      />
    </div>
  );
}

export function AttendanceBoard() {
  return <AttendanceList startCreate />;
}

export function LeaveForm({ onSaved, initial }: { onSaved?: () => void; initial?: LeaveRequest | null }) {
  const access = useAccess();
  const { t } = useAppearance();
  const refresh = useInvalidate(queryKeys.leave);
  const [personId, setPersonId] = useState(initial?.personId ?? "");
  const [personName, setPersonName] = useState(initial?.personName ?? "");
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [leaveTypeId, setLeaveTypeId] = useState(initial?.leaveTypeId ?? "");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const salaries = useSalaries(access.can("hrm", "create") || access.can("hrm", "edit") || access.canOpen("hrm"));
  const leaveTypes = useLeaveTypes(access.can("hrm", "create") || access.can("hrm", "edit") || access.canOpen("hrm"));
  const selectedType = (leaveTypes.data ?? []).find((item) => item.id === leaveTypeId);

  useEffect(() => {
    const today = todayInput();
    setPersonId(initial?.personId ?? "");
    setPersonName(initial?.personName ?? "");
    setFrom(initial?.from || today);
    setTo(initial?.to || today);
    setReason(initial?.reason ?? "");
    setLeaveTypeId(initial?.leaveTypeId ?? "");
    setActionError(null);
  }, [initial]);

  async function onCreate() {
    if (!personId) {
      setActionError(t("searchPerson"));
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      const body = { personId, from, to, reason, leaveTypeId: leaveTypeId || undefined };
      if (initial) await updateLeave(initial.id, body);
      else await createLeave(body);
      await refresh();
      onSaved?.();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  if (access.ready && !(initial ? access.can("hrm", "edit") : access.can("hrm", "create"))) return <NotAuthorized />;

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-500">{t("leaveHint")}</p>
      {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
      <StaffSearch
        people={salaries.data ?? []}
        personId={personId}
        personName={personName}
        onPick={(person) => {
          setPersonId(person?.personId ?? "");
          setPersonName(person?.personName ?? "");
        }}
      />
      <label className="block text-sm text-zinc-600">
        {t("leaveType")}
        <select className={`${fieldClass} mt-1`} value={leaveTypeId} onChange={(event) => setLeaveTypeId(event.target.value)}>
          <option value="">{t("leaveType")}</option>
          {(leaveTypes.data ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.paid ? t("paidLeave") : t("unpaidLeave")} · {t("maxDays")} {item.maxDays}
            </option>
          ))}
        </select>
      </label>
      {selectedType ? (
        <p className="text-sm text-zinc-500">
          {t("maxDays")}: {selectedType.maxDays}
        </p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm text-zinc-600">
          {t("from")}
          <input className={`${fieldClass} mt-1`} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="block text-sm text-zinc-600">
          {t("to")}
          <input className={`${fieldClass} mt-1`} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <label className="block text-sm text-zinc-600 md:col-span-2">
          {t("leaveReason")}
          <input className={`${fieldClass} mt-1`} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
      </div>
      <button className={primaryClass} type="button" disabled={saving || !personId} onClick={() => void onCreate()}>
        {t("save")}
      </button>
    </div>
  );
}

export function LeaveList({ startCreate = false }: { startCreate?: boolean }) {
  const access = useAccess();
  const { t } = useAppearance();
  const leave = useLeave(access.canOpen("hrm"));
  const refresh = useInvalidate(queryKeys.leave, queryKeys.attendanceDays, queryKeys.attendanceRecords);
  const [tab, setTab] = useState<"leave" | "types" | "holiday">("leave");
  const [createOpen, setCreateOpen] = useState(startCreate);
  const [editing, setEditing] = useState<LeaveRequest | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (startCreate) setCreateOpen(true);
  }, [startCreate]);

  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;

  async function onDecide(row: LeaveRequest, status: "approved" | "rejected") {
    setActionError(null);
    try {
      await decideLeave(row.id, status);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    }
  }

  async function onDelete(row: LeaveRequest) {
    if (!(await confirmAction(row.reason, { title: t("delete"), confirmLabel: t("delete") }))) return;
    setActionError(null);
    try {
      await deleteLeave(row.id);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    }
  }

  const error = actionError ?? errorText(leave.error, t("couldNotLoadHrm"));
  const rows = leave.data ?? [];
  const tabs = [
    { id: "leave" as const, label: t("leave") },
    { id: "types" as const, label: t("leaveTypes") },
    { id: "holiday" as const, label: t("holiday") },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-3 py-1.5 text-sm ${tab === item.id ? "bg-[var(--theme)] font-medium text-white" : "border border-[#ececec] bg-white text-[#4a4a4a]"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === "holiday" ? <HolidayList /> : null}
      {tab === "types" ? <LeaveTypeList /> : null}
      {tab !== "leave" ? null : (
        <>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.personName} ${row.leaveTypeName ?? ""} ${row.reason} ${row.status}`}
        empty={t("listLeave")}
        toolbar={() =>
          access.can("hrm", "create") ? (
            <ToolbarButton
              tone="purpleSolid"
              onClick={() => {
                setEditing(null);
                setCreateOpen(true);
              }}
            >
              {t("createLeave")}
            </ToolbarButton>
          ) : null
        }
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
          { id: "type", header: t("leaveType"), cell: (row) => row.leaveTypeName ?? "—" },
          { id: "from", header: t("from"), cell: (row) => row.from },
          { id: "to", header: t("to"), cell: (row) => row.to },
          { id: "reason", header: t("leaveReason"), cell: (row) => row.reason },
          { id: "status", header: t("status"), cell: (row) => statusLabel(row.status, t), card: "badge" },
          {
            id: "action",
            header: t("action"),
            card: "action",
            cell: (row) =>
              row.status === "pending" ? (
                <span className="flex flex-wrap gap-2">
                  {access.can("hrm", "edit") ? (
                    <>
                      <button
                        className="text-sm text-[var(--theme)]"
                        type="button"
                        onClick={() => {
                          setEditing(row);
                          setCreateOpen(true);
                        }}
                      >
                        {t("edit")}
                      </button>
                      <button className="text-sm text-[var(--theme)]" type="button" onClick={() => void onDecide(row, "approved")}>
                        {t("approve")}
                      </button>
                      <button className="text-sm text-zinc-500" type="button" onClick={() => void onDecide(row, "rejected")}>
                        {t("reject")}
                      </button>
                    </>
                  ) : null}
                  {access.can("hrm", "delete") ? (
                    <button className="text-sm text-red-600" type="button" onClick={() => void onDelete(row)}>
                      {t("delete")}
                    </button>
                  ) : null}
                </span>
              ) : null,
          },
        ]}
      />
      <HrmModal
        open={createOpen}
        title={editing ? t("edit") : t("createLeave")}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
      >
        <LeaveForm
          initial={editing}
          onSaved={() => {
            setCreateOpen(false);
            setEditing(null);
          }}
        />
      </HrmModal>
        </>
      )}
    </div>
  );
}

function LeaveTypeList() {
  const access = useAccess();
  const { t } = useAppearance();
  const types = useLeaveTypes(access.canOpen("hrm"));
  const refresh = useInvalidate(queryKeys.leaveTypes);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<LeaveType | null>(null);
  const [name, setName] = useState("");
  const [paid, setPaid] = useState(true);
  const [maxDays, setMaxDays] = useState("30");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setName("");
    setPaid(true);
    setMaxDays("30");
    setActionError(null);
    setCreating(true);
  }

  function openEdit(row: LeaveType) {
    setEditing(row);
    setName(row.name);
    setPaid(row.paid);
    setMaxDays(String(row.maxDays || 30));
    setActionError(null);
    setCreating(true);
  }

  async function onSave() {
    setSaving(true);
    setActionError(null);
    try {
      const body = { name, paid, maxDays: Number(maxDays) };
      if (editing) await updateLeaveType(editing.id, body);
      else await createLeaveType(body);
      setCreating(false);
      setEditing(null);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row: { id: string; name: string }) {
    if (!(await confirmAction(row.name, { title: t("delete"), confirmLabel: t("delete") }))) return;
    setActionError(null);
    try {
      await deleteLeaveType(row.id);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    }
  }

  const error = actionError ?? errorText(types.error, t("couldNotLoadHrm"));
  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <DataTable
        rows={types.data ?? []}
        getRowId={(row) => row.id}
        searchText={(row) => row.name}
        empty={t("leaveTypes")}
        toolbar={() =>
          access.can("hrm", "create") ? (
            <ToolbarButton tone="purpleSolid" onClick={openCreate}>
              {t("createLeaveType")}
            </ToolbarButton>
          ) : null
        }
        columns={[
          { id: "name", header: t("name"), cell: (row) => row.name },
          { id: "paid", header: t("paidLeave"), cell: (row) => (row.paid ? t("paidLeave") : t("unpaidLeave")) },
          { id: "maxDays", header: t("maxDays"), cell: (row) => row.maxDays },
          {
            id: "action",
            header: t("action"),
            card: "action",
            cell: (row) => (
              <span className="flex flex-wrap gap-2">
                {access.can("hrm", "edit") ? (
                  <button className="text-sm text-[var(--theme)]" type="button" onClick={() => openEdit(row)}>
                    {t("edit")}
                  </button>
                ) : null}
                {access.can("hrm", "delete") ? (
                  <button className="text-sm text-red-600" type="button" onClick={() => void onDelete(row)}>
                    {t("delete")}
                  </button>
                ) : null}
              </span>
            ),
          },
        ]}
      />
      <HrmModal
        open={creating}
        title={editing ? t("edit") : t("createLeaveType")}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        footer={
          <button className={primaryClass} type="button" disabled={saving || name.trim().length < 2} onClick={() => void onSave()}>
            {t("save")}
          </button>
        }
      >
        <p className="text-sm text-zinc-500">{t("leaveTypeHint")}</p>
        {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
        <label className="block text-sm text-zinc-600">
          {t("leaveType")}
          <input className={`${fieldClass} mt-1`} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="block text-sm text-zinc-600">
          {t("maxDays")}
          <input className={`${fieldClass} mt-1`} type="number" min={1} max={62} value={maxDays} onChange={(event) => setMaxDays(event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          <input type="checkbox" checked={paid} onChange={(event) => setPaid(event.target.checked)} />
          {t("paidLeave")}
        </label>
      </HrmModal>
    </div>
  );
}

function HolidayForm({ onSaved, initial }: { onSaved: () => void; initial?: { id: string; name: string; day: string } | null }) {
  const access = useAccess();
  const { t } = useAppearance();
  const refresh = useInvalidate(queryKeys.holidays, queryKeys.attendanceDays, ["hrm", "attendance"]);
  const [name, setName] = useState(initial?.name ?? "");
  const [from, setFrom] = useState(initial?.day ?? "");
  const [to, setTo] = useState(initial?.day ?? "");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const today = todayInput();
    setName(initial?.name ?? "");
    setFrom(initial?.day || today);
    setTo(initial?.day || today);
    setActionError(null);
  }, [initial]);

  async function onCreate() {
    setSaving(true);
    setActionError(null);
    try {
      if (initial) await updateHoliday(initial.id, { name, from });
      else await createHoliday({ name, from, to });
      await refresh();
      onSaved();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  if (access.ready && !(initial ? access.can("hrm", "edit") : access.can("hrm", "create"))) return <NotAuthorized />;

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-500">{t("holidayHint")}</p>
      {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
      <label className="block text-sm text-zinc-600">
        {t("holidayName")}
        <input className={`${fieldClass} mt-1`} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm text-zinc-600">
          {initial ? t("date") : t("from")}
          <input className={`${fieldClass} mt-1`} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        {initial ? null : (
          <label className="block text-sm text-zinc-600">
            {t("to")}
            <input className={`${fieldClass} mt-1`} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        )}
      </div>
      <button className={primaryClass} type="button" disabled={saving || !name.trim()} onClick={() => void onCreate()}>
        {t("save")}
      </button>
    </div>
  );
}

function HolidayList() {
  const access = useAccess();
  const { t } = useAppearance();
  const holidays = useHolidays(access.canOpen("hrm"));
  const refresh = useInvalidate(queryKeys.holidays, queryKeys.attendanceDays, ["hrm", "attendance"]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string; day: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function onDelete(row: { id: string; name: string }) {
    if (!(await confirmAction(row.name, { title: t("delete"), confirmLabel: t("delete") }))) return;
    setActionError(null);
    try {
      await deleteHoliday(row.id);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    }
  }

  const error = actionError ?? errorText(holidays.error, t("couldNotLoadHrm"));
  return (
    <div className="space-y-3">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <DataTable
        rows={holidays.data ?? []}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.day}`}
        empty={t("holidayList")}
        toolbar={() =>
          access.can("hrm", "create") ? (
            <ToolbarButton
              tone="purpleSolid"
              onClick={() => {
                setEditing(null);
                setCreating(true);
              }}
            >
              {t("createHoliday")}
            </ToolbarButton>
          ) : null
        }
        columns={[
          { id: "day", header: t("date"), sortable: true, sortValue: (row) => row.day, cell: (row) => row.day },
          { id: "name", header: t("holidayName"), cell: (row) => row.name },
          {
            id: "action",
            header: t("action"),
            card: "action",
            cell: (row) => (
              <span className="flex flex-wrap gap-2">
                {access.can("hrm", "edit") ? (
                  <button
                    className="text-sm text-[var(--theme)]"
                    type="button"
                    onClick={() => {
                      setEditing(row);
                      setCreating(true);
                    }}
                  >
                    {t("edit")}
                  </button>
                ) : null}
                {access.can("hrm", "delete") ? (
                  <button className="text-sm text-red-600" type="button" onClick={() => void onDelete(row)}>
                    {t("delete")}
                  </button>
                ) : null}
              </span>
            ),
          },
        ]}
      />
      <HrmModal
        open={creating}
        title={editing ? t("edit") : t("createHoliday")}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      >
        <HolidayForm
          initial={editing}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      </HrmModal>
    </div>
  );
}

function payLines(detail: PayRunDetail | undefined, t: (key: string) => string) {
  return (detail?.lines ?? []).map((line) => [
    line.personName,
    money(line.salary),
    String(line.days),
    String(line.absentDays),
    String(line.halfDays),
    String(line.leaveDays),
    line.unpaidDays.toFixed(2),
    money(line.deduction),
    money(line.netPay),
  ]);
}

const payHeaders = (t: (key: string) => string) => [
  t("name"),
  t("monthlySalary"),
  t("daysInMonth"),
  t("absent"),
  t("halfDay"),
  t("leave"),
  t("unpaidDays"),
  t("deduction"),
  t("netPay"),
];

export function PayrollForm({ onSaved }: { onSaved?: () => void }) {
  const access = useAccess();
  const { t } = useAppearance();
  const salariesQuery = useSalaries(access.canOpen("hrm"));
  const refresh = useInvalidate(queryKeys.salaries, queryKeys.payroll, queryKeys.payslips);
  const [month, setMonth] = useState("");
  const [amounts, setAmounts] = useState<{ personId: string; personName: string; monthlySalary: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setMonth((current) => current || thisMonth());
  }, []);

  useEffect(() => {
    const incoming = salariesQuery.data ?? [];
    setAmounts((current) => {
      if (current.length === incoming.length && current.every((row, index) => row.personId === incoming[index]?.personId)) return current;
      return incoming.map((row) => ({ personId: row.personId, personName: row.personName, monthlySalary: String(row.monthlySalary) }));
    });
  }, [salariesQuery.data]);

  if (access.ready && !access.can("hrm", "create")) return <NotAuthorized />;

  async function onSaveSalaries() {
    setSaving(true);
    setActionError(null);
    try {
      const saved = await saveSalaries(amounts.map((row) => ({ personId: row.personId, monthlySalary: Number(row.monthlySalary) })));
      setAmounts(saved.map((row) => ({ personId: row.personId, personName: row.personName, monthlySalary: String(row.monthlySalary) })));
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  async function onGenerate() {
    setSaving(true);
    setActionError(null);
    try {
      await generatePayroll(month);
      await refresh();
      onSaved?.();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  const error = actionError ?? errorText(salariesQuery.error, t("couldNotLoadHrm"));

  return (
    <section className="rounded-lg border border-[#ececec] bg-white p-4">
      <p className="text-sm text-zinc-500">{t("setSalaryHint")}</p>
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      {amounts.length === 0 && salariesQuery.isSuccess ? <p className="mt-3 text-sm text-zinc-500">{t("noUsersForAttendance")}</p> : null}
      {amounts.length > 0 ? (
        <div className="mt-3">
          <DataTable
            rows={amounts}
            getRowId={(row) => row.personId}
            searchText={(row) => row.personName}
            empty={t("staff")}
            minWidth={360}
            columns={[
              { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
              {
                id: "salary",
                header: t("monthlySalary"),
                cell: (row) => (
                  <input
                    className={`${fieldClass} max-w-xs`}
                    inputMode="decimal"
                    value={row.monthlySalary}
                    onChange={(event) =>
                      setAmounts((current) =>
                        current.map((item) => (item.personId === row.personId ? { ...item, monthlySalary: event.target.value } : item)),
                      )
                    }
                  />
                ),
              },
            ]}
          />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <button className={primaryClass} type="button" disabled={saving || amounts.length === 0} onClick={() => void onSaveSalaries()}>
          {t("save")}
        </button>
        <label className="block text-sm text-zinc-600">
          {t("payMonth")}
          <input className={`${fieldClass} mt-1 w-44`} type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <button className={primaryClass} type="button" disabled={saving} onClick={() => void onGenerate()}>
          {t("generatePayroll")}
        </button>
      </div>
    </section>
  );
}

export function PayrollList({ startCreate = false }: { startCreate?: boolean }) {
  const access = useAccess();
  const { t } = useAppearance();
  const runs = usePayrollRuns(access.canOpen("hrm"));
  const refresh = useInvalidate(queryKeys.payroll, queryKeys.payslips);
  const [selected, setSelected] = useState("");
  const [createOpen, setCreateOpen] = useState(startCreate);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const detail = usePayroll(selected, access.canOpen("hrm"));

  useEffect(() => {
    if (startCreate) setCreateOpen(true);
  }, [startCreate]);

  useEffect(() => {
    if (!selected && runs.data?.[0]) setSelected(runs.data[0].id);
  }, [runs.data, selected]);

  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;

  async function onPay() {
    if (!selected) return;
    setSaving(true);
    setActionError(null);
    try {
      await payPayroll(selected);
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!selected || detail.data?.status !== "draft") return;
    if (!(await confirmAction(detail.data.month, { title: t("delete"), confirmLabel: t("delete") }))) return;
    setSaving(true);
    setActionError(null);
    try {
      await deletePayroll(selected);
      setSelected("");
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("couldNotSaveHrm"));
    } finally {
      setSaving(false);
    }
  }

  const error = actionError ?? errorText(runs.error ?? detail.error, t("couldNotLoadHrm"));

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <DataTable
        rows={runs.data ?? []}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.month} ${row.status}`}
        empty={t("listPayroll")}
        toolbar={() =>
          access.can("hrm", "create") ? (
            <ToolbarButton tone="purpleSolid" onClick={() => setCreateOpen(true)}>
              {t("createPayroll")}
            </ToolbarButton>
          ) : null
        }
        columns={[
          { id: "name", header: t("payMonth"), sortable: true, sortValue: (row) => row.month, cell: (row) => row.month },
          { id: "staff", header: t("staff"), cell: (row) => row.staffCount },
          { id: "total", header: t("netPay"), cell: (row) => money(row.totalNet), card: "value" },
          { id: "status", header: t("status"), cell: (row) => statusLabel(row.status, t), card: "badge" },
          {
            id: "action",
            header: t("action"),
            card: "action",
            cell: (row) => (
              <button className="text-sm text-[var(--theme)]" type="button" onClick={() => setSelected(row.id)}>
                {t("payslips")}
              </button>
            ),
          },
        ]}
      />
      {detail.data ? (
        <section className="rounded-lg border border-[#ececec] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-800">
                {detail.data.month} · {statusLabel(detail.data.status, t)}
              </h2>
              <p className="text-sm text-zinc-500">
                {t("netPay")} {money(detail.data.totalNet)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ToolbarButton tone="green" onClick={() => printTable(`${t("payslips")} ${detail.data?.month ?? ""}`, payHeaders(t), payLines(detail.data, t))}>
                {t("pdf")}
              </ToolbarButton>
              {detail.data.status === "draft" && access.can("hrm", "edit") ? (
                <button className={primaryClass} type="button" disabled={saving} onClick={() => void onPay()}>
                  {t("markPaid")}
                </button>
              ) : null}
              {detail.data.status === "draft" && access.can("hrm", "delete") ? (
                <button className="h-10 rounded-md border border-red-200 px-4 text-sm text-red-600" type="button" disabled={saving} onClick={() => void onDelete()}>
                  {t("delete")}
                </button>
              ) : null}
            </div>
          </div>
          <div className="mt-4">
            <DataTable
              rows={detail.data.lines}
              getRowId={(row) => row.id}
              searchText={(row) => row.personName}
              empty={t("payslips")}
              minWidth={760}
              columns={[
                { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
                { id: "salary", header: t("monthlySalary"), cell: (row) => money(row.salary) },
                { id: "days", header: t("daysInMonth"), cell: (row) => row.days },
                { id: "absent", header: t("absent"), cell: (row) => row.absentDays },
                { id: "half", header: t("halfDay"), cell: (row) => row.halfDays },
                { id: "leave", header: t("leave"), cell: (row) => row.leaveDays },
                { id: "unpaid", header: t("unpaidDays"), cell: (row) => row.unpaidDays.toFixed(2) },
                { id: "deduction", header: t("deduction"), cell: (row) => money(row.deduction) },
                { id: "total", header: t("netPay"), cell: (row) => money(row.netPay), card: "value" },
              ]}
            />
          </div>
        </section>
      ) : null}
      <HrmModal open={createOpen} title={t("createPayroll")} onClose={() => setCreateOpen(false)}>
        <PayrollForm
          onSaved={() => {
            setCreateOpen(false);
            void refresh();
          }}
        />
      </HrmModal>
    </div>
  );
}

export function PayslipBoard() {
  const access = useAccess();
  const { t } = useAppearance();
  const slips = usePayslips(access.canOpen("hrm"));
  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;
  const rows = slips.data ?? [];
  const headers = [t("payMonth"), t("name"), t("monthlySalary"), t("deduction"), t("netPay")];
  const printable = (list: Payslip[]) => list.map((row) => [row.month, row.personName, money(row.salary), money(row.deduction), money(row.netPay)]);
  return (
    <div className="space-y-3">
      {slips.error ? <p className="text-sm text-red-600">{errorText(slips.error, t("couldNotLoadHrm"))}</p> : null}
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.month} ${row.personName}`}
        empty={t("payslips")}
        toolbar={(list) => (
          <>
            <ToolbarButton tone="green" onClick={() => printTable(t("payslips"), headers, printable(list))}>{t("pdf")}</ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel("payslips.xls", headers, printable(list))}>{t("excel")}</ToolbarButton>
          </>
        )}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
          { id: "month", header: t("payMonth"), sortable: true, sortValue: (row) => row.month, cell: (row) => row.month },
          { id: "salary", header: t("monthlySalary"), cell: (row) => money(row.salary) },
          { id: "deduction", header: t("deduction"), cell: (row) => money(row.deduction) },
          { id: "total", header: t("netPay"), cell: (row) => money(row.netPay), card: "value" },
        ]}
      />
    </div>
  );
}
