import { useQuery } from "@tanstack/react-query";
import { ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { Loading, Message, shadow } from "@/components/ui";
import { getPayslips } from "@/lib/api";
import { money, prettyDay } from "@/lib/format";

function PayslipsScreen() {
  const payslips = useQuery({ queryKey: ["hrm", "payslips"], queryFn: getPayslips });
  if (payslips.isPending) return <Loading />;
  if (payslips.isError) return <Message title="Could not load payslips" detail={payslips.error.message} />;
  const rows = payslips.data ?? [];
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
      {rows.length === 0 ? <Text className="text-sm text-muted">Payslips appear after a payroll is marked paid.</Text> : null}
      {rows.map((row) => (
        <View key={row.id} style={shadow} className="rounded-2xl bg-card p-4">
          <Text className="text-base font-semibold text-ink">{row.personName}</Text>
          <Text className="mt-1 text-sm text-muted">
            {row.month}
            {row.paidAt ? ` · paid ${prettyDay(row.paidAt)}` : ""}
          </Text>
          <Text className="mt-2 text-lg font-bold text-ink">{money(row.netPay)}</Text>
          <Text className="mt-1 text-sm text-muted">
            Salary {money(row.salary)} · leave {row.leaveDays} · unpaid {row.unpaidDays} · deduction {money(row.deduction)}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

export default withModule("hrm", PayslipsScreen);
