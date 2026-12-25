"use client";

import { useEffect } from "react";
import { DateRange } from "@/components/date-range";
import { DataTable, FileIcon, ToolbarButton } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/api";
import { NotAuthorized, useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { downloadExcel, printTable } from "@/lib/export";
import { useAttendanceDays, useLeave, usePayrollReport } from "@/lib/hrm-queries";
import { errorText } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";
import { PageHeading } from "@/components/page-heading";

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function useReportRange() {
  const [{ from, to }, set] = usePageStore(() => ({
    from: "",
    to: "",
  }));
  useEffect(() => {
    const today = new Date();
    set({ from: `${today.getFullYear()}-01-01`, to: isoDate(today) });
  }, [set]);
  return { from, to, setFrom: (from: string) => set({ from }), setTo: (to: string) => set({ to }) };
}

function ReportShell({
  title,
  from,
  to,
  setFrom,
  setTo,
  error,
  children,
}: {
  title: string;
  from: string;
  to: string;
  setFrom: (value: string) => void;
  setTo: (value: string) => void;
  error: string | null;
  children: React.ReactNode;
}) {
  const { t } = useAppearance();
  return (
    <div className="space-y-4">
      <PageHeading title={title} crumb={t("reports")} crumbHref="/reports/pay-purchase" />
      <div className="flex flex-col gap-3 panel sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-10 w-full sm:w-auto"
          onClick={() => {
            const today = new Date();
            setFrom(`${today.getFullYear()}-01-01`);
            setTo(isoDate(today));
          }}
        >
          {t("resetDates")}
        </Button>
      </div>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {children}
    </div>
  );
}

function inRange(day: string, from: string, to: string) {
  return Boolean(from && to && from <= to && day >= from && day <= to);
}

export function AttendanceReport() {
  const access = useAccess();
  const { t } = useAppearance();
  const range = useReportRange();
  const period = t("exportPeriod").replace("{from}", range.from).replace("{to}", range.to);
  const days = useAttendanceDays(access.canOpen("hrm"));
  const rows = (days.data ?? []).filter((row) => inRange(row.day, range.from, range.to));
  const headers = [t("date"), t("present"), t("absent"), t("leave"), t("halfDay")];
  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;
  const error = range.from > range.to ? t("dateRangeFromInvalid") : errorText(days.error, t("couldNotLoadHrm"));
  return (
    <ReportShell title={t("attendanceReport")} {...range} error={error}>
      <DataTable
        rows={rows}
        getRowId={(row) => row.day}
        searchText={(row) => row.day}
        empty={t("attendanceReport")}
        columns={[
          { id: "day", header: t("date"), sortable: true, sortValue: (row) => row.day, cell: (row) => row.day },
          { id: "present", header: t("present"), sortable: true, sortValue: (row) => row.present, cell: (row) => row.present },
          { id: "absent", header: t("absent"), sortable: true, sortValue: (row) => row.absent, cell: (row) => row.absent },
          { id: "leave", header: t("leave"), sortable: true, sortValue: (row) => row.leave, cell: (row) => row.leave },
          { id: "half", header: t("halfDay"), sortable: true, sortValue: (row) => row.half, cell: (row) => row.half },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton tone="green" onClick={() => printTable(`${t("attendanceReport")} - ${period}`, headers, filtered.map(attendanceCells))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel(`attendance-report - ${period}.xls`, headers, filtered.map(attendanceCells))}>
              {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </ReportShell>
  );
}

function attendanceCells(row: { day: string; present: number; absent: number; leave: number; half: number }) {
  return [row.day, String(row.present), String(row.absent), String(row.leave), String(row.half)];
}

export function LeaveReport() {
  const access = useAccess();
  const { t } = useAppearance();
  const range = useReportRange();
  const period = t("exportPeriod").replace("{from}", range.from).replace("{to}", range.to);
  const leave = useLeave(access.canOpen("hrm"));
  const rows = (leave.data ?? []).filter((row) => row.to >= range.from && row.from <= range.to && range.from <= range.to);
  const headers = [t("name"), t("from"), t("to"), t("leaveReason"), t("status")];
  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;
  const error = range.from > range.to ? t("dateRangeFromInvalid") : errorText(leave.error, t("couldNotLoadHrm"));
  return (
    <ReportShell title={t("leaveReport")} {...range} error={error}>
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.personName} ${row.reason} ${row.status}`}
        empty={t("leaveReport")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
          { id: "from", header: t("from"), sortable: true, sortValue: (row) => row.from, cell: (row) => row.from },
          { id: "to", header: t("to"), sortable: true, sortValue: (row) => row.to, cell: (row) => row.to },
          { id: "reason", header: t("leaveReason"), cell: (row) => row.reason },
          { id: "status", header: t("status"), cell: (row) => t(row.status) },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton
              tone="green"
              onClick={() => printTable(`${t("leaveReport")} - ${period}`, headers, filtered.map((row) => [row.personName, row.from, row.to, row.reason, t(row.status)]))}
            >
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton
              tone="red"
              onClick={() => downloadExcel(`leave-report - ${period}.xls`, headers, filtered.map((row) => [row.personName, row.from, row.to, row.reason, t(row.status)]))}
            >
              {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </ReportShell>
  );
}

export function PayrollReport() {
  const access = useAccess();
  const { t } = useAppearance();
  const range = useReportRange();
  const period = t("exportPeriod").replace("{from}", range.from).replace("{to}", range.to);
  const report = usePayrollReport(range.from, range.to, access.canOpen("hrm"));
  const rows = report.data ?? [];
  const headers = [t("payMonth"), t("name"), t("monthlySalary"), t("absent"), t("halfDay"), t("leave"), t("unpaidDays"), t("deduction"), t("netPay"), t("status")];
  if (access.ready && !access.canOpen("hrm")) return <NotAuthorized />;
  const error = range.from > range.to ? t("dateRangeFromInvalid") : errorText(report.error, t("couldNotLoadHrm"));
  return (
    <ReportShell title={t("payrollReport")} {...range} error={error}>
      <DataTable
        rows={rows}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.personName} ${row.month} ${row.status}`}
        empty={t("payrollReport")}
        columns={[
          { id: "month", header: t("payMonth"), sortable: true, sortValue: (row) => row.month, cell: (row) => row.month },
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.personName, cell: (row) => row.personName },
          { id: "salary", header: t("monthlySalary"), sortable: true, sortValue: (row) => row.salary, cell: (row) => money(row.salary) },
          { id: "absent", header: t("absent"), sortable: true, sortValue: (row) => row.absentDays, cell: (row) => row.absentDays },
          { id: "half", header: t("halfDay"), sortable: true, sortValue: (row) => row.halfDays, cell: (row) => row.halfDays },
          { id: "leave", header: t("leave"), sortable: true, sortValue: (row) => row.leaveDays, cell: (row) => row.leaveDays },
          { id: "unpaid", header: t("unpaidDays"), sortable: true, sortValue: (row) => row.unpaidDays, cell: (row) => row.unpaidDays },
          { id: "deduction", header: t("deduction"), sortable: true, sortValue: (row) => row.deduction, cell: (row) => money(row.deduction) },
          { id: "net", header: t("netPay"), sortable: true, sortValue: (row) => row.netPay, cell: (row) => money(row.netPay) },
          { id: "status", header: t("status"), cell: (row) => t(row.status) },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton tone="green" onClick={() => printTable(`${t("payrollReport")} - ${period}`, headers, filtered.map((row) => payrollCells(row, t)))}>
              <FileIcon /> {t("pdf")}
            </ToolbarButton>
            <ToolbarButton tone="red" onClick={() => downloadExcel(`payroll-report - ${period}.xls`, headers, filtered.map((row) => payrollCells(row, t)))}>
              {t("excel")}
            </ToolbarButton>
          </>
        )}
      />
    </ReportShell>
  );
}

function payrollCells(
  row: { month: string; personName: string; salary: number; absentDays: number; halfDays: number; leaveDays: number; unpaidDays: number; deduction: number; netPay: number; status: string },
  t: (key: string) => string,
) {
  return [row.month, row.personName, money(row.salary), String(row.absentDays), String(row.halfDays), String(row.leaveDays), String(row.unpaidDays), money(row.deduction), money(row.netPay), t(row.status)];
}
