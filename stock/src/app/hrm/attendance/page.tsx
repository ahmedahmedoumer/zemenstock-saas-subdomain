"use client";

import { Suspense } from "react";
import { AttendanceList } from "@/components/hrm-view";

export default function AttendanceListPage() {
  return (
    <Suspense fallback={null}>
      <AttendanceList />
    </Suspense>
  );
}
