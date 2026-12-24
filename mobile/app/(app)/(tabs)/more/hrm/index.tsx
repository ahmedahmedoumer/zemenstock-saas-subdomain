import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { shadow } from "@/components/ui";

const screens = [
  { href: "/more/hrm/attendance", title: "Attendance", detail: "Clock in, clock out, and edit saved days" },
  { href: "/more/hrm/leave", title: "Leave", detail: "Request leave and approve or reject it" },
  { href: "/more/hrm/leave-types", title: "Leave types", detail: "Paid, unpaid, and max days on one request" },
  { href: "/more/hrm/holidays", title: "Holidays", detail: "Paid dates skipped for attendance and pay" },
  { href: "/more/hrm/payroll", title: "Payroll", detail: "Salaries, generate a month, and mark it paid" },
  { href: "/more/hrm/payslips", title: "Payslips", detail: "Paid payroll lines" },
] as const;

function HrmHome() {
  const router = useRouter();
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
      {screens.map((item) => (
        <Pressable key={item.href} onPress={() => router.push(item.href)} style={shadow} className="rounded-2xl bg-card px-4 py-4">
          <Text className="text-base font-semibold text-ink">{item.title}</Text>
          <Text className="mt-1 text-sm text-muted">{item.detail}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default withModule("hrm", HrmHome);
