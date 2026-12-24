import { useRouter } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { shadow } from "@/components/ui";
import { tr } from "@/lib/i18n-text";

const screens = [
  { href: "/more/hrm/attendance", get title() { return tr("Attendance"); }, get detail() { return tr("Clock in, clock out, and edit saved days"); } },
  { href: "/more/hrm/leave", get title() { return tr("Leave"); }, get detail() { return tr("Request leave and approve or reject it"); } },
  { href: "/more/hrm/leave-types", get title() { return tr("Leave types"); }, get detail() { return tr("Paid, unpaid, and max days on one request"); } },
  { href: "/more/hrm/holidays", get title() { return tr("Holidays"); }, get detail() { return tr("Paid dates skipped for attendance and pay"); } },
  { href: "/more/hrm/payroll", get title() { return tr("Payroll"); }, get detail() { return tr("Salaries, generate a month, and mark it paid"); } },
  { href: "/more/hrm/payslips", get title() { return tr("Payslips"); }, get detail() { return tr("Paid payroll lines"); } },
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
