"use client";

import { Suspense } from "react";
import { AttendanceList } from "@/components/hrm-view";

export default function NewAttendancePage() {
  return (
    <Suspense fallback={null}>
      <AttendanceList startCreate />
    </Suspense>
  );
}
