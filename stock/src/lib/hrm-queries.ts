"use client";

import { useQuery } from "@tanstack/react-query";
import { getAttendance, getAttendanceDays, getAttendanceRecords, getHolidays, getLeave, getLeaveTypes, getPayroll, getPayrollReport, getPayrollRuns, getPayslips, getSalaries } from "@/lib/api";
import { queryKeys } from "@/lib/queries";

const LIST_STALE = 45_000;

export function useAttendanceDays(enabled = true) {
  return useQuery({ queryKey: queryKeys.attendanceDays, queryFn: getAttendanceDays, enabled, staleTime: LIST_STALE });
}

export function useAttendanceRecords(enabled = true) {
  return useQuery({ queryKey: queryKeys.attendanceRecords, queryFn: getAttendanceRecords, enabled, staleTime: LIST_STALE });
}

export function useAttendance(day: string, enabled = true) {
  return useQuery({ queryKey: queryKeys.attendance(day), queryFn: () => getAttendance(day), enabled: enabled && Boolean(day), staleTime: LIST_STALE });
}

export function useLeave(enabled = true) {
  return useQuery({ queryKey: queryKeys.leave, queryFn: getLeave, enabled, staleTime: LIST_STALE });
}

export function useLeaveTypes(enabled = true) {
  return useQuery({ queryKey: queryKeys.leaveTypes, queryFn: getLeaveTypes, enabled, staleTime: LIST_STALE });
}

export function useHolidays(enabled = true) {
  return useQuery({ queryKey: queryKeys.holidays, queryFn: getHolidays, enabled, staleTime: LIST_STALE });
}

export function useSalaries(enabled = true) {
  return useQuery({ queryKey: queryKeys.salaries, queryFn: getSalaries, enabled, staleTime: LIST_STALE });
}

export function usePayrollReport(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.payrollReport(from, to),
    queryFn: () => getPayrollReport(from, to),
    enabled: enabled && Boolean(from && to && from <= to),
    staleTime: LIST_STALE,
  });
}

export function usePayrollRuns(enabled = true) {
  return useQuery({ queryKey: queryKeys.payroll, queryFn: getPayrollRuns, enabled, staleTime: LIST_STALE });
}

export function usePayroll(id: string, enabled = true) {
  return useQuery({ queryKey: queryKeys.payrollRun(id), queryFn: () => getPayroll(id), enabled: enabled && Boolean(id), staleTime: LIST_STALE });
}

export function usePayslips(enabled = true) {
  return useQuery({ queryKey: queryKeys.payslips, queryFn: getPayslips, enabled, staleTime: LIST_STALE });
}
