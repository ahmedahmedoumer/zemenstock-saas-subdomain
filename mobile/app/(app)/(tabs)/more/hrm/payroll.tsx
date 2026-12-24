import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { PayRunDetail, deletePayroll, generatePayroll, getPayroll, getPayrollRuns, getSalaries, payPayroll, saveSalaries } from "@/lib/api";
import { day, money } from "@/lib/format";
import { tr } from "@/lib/i18n-text";

function PayrollScreen() {
  const client = useQueryClient();
  const salaries = useQuery({ queryKey: ["hrm", "salaries"], queryFn: getSalaries });
  const runs = useQuery({ queryKey: ["hrm", "payroll"], queryFn: getPayrollRuns });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [month, setMonth] = useState(day(new Date()).slice(0, 7));
  const [detail, setDetail] = useState<PayRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!salaries.data) return;
    setAmounts(Object.fromEntries(salaries.data.map((row) => [row.personId, String(row.monthlySalary)])));
  }, [salaries.data]);

  async function refresh() {
    await client.invalidateQueries({ queryKey: ["hrm", "payroll"] });
    await client.invalidateQueries({ queryKey: ["hrm", "payslips"] });
  }

  const save = useMutation({
    mutationFn: () =>
      saveSalaries(
        (salaries.data ?? []).map((row) => ({
          personId: row.personId,
          monthlySalary: Number(amounts[row.personId] ?? 0),
        })),
      ),
    onSuccess: async () => {
      setError(null);
      await client.invalidateQueries({ queryKey: ["hrm", "salaries"] });
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const generate = useMutation({
    mutationFn: () => generatePayroll(month),
    onSuccess: async (run) => {
      setDetail(run);
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const pay = useMutation({
    mutationFn: payPayroll,
    onSuccess: async (run) => {
      setDetail(run);
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: deletePayroll,
    onSuccess: async () => {
      setDetail(null);
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  async function openRun(id: string) {
    try {
      setDetail(await getPayroll(id));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load that payroll.");
    }
  }

  if (salaries.isPending || runs.isPending) return <Loading />;
  if (salaries.isError) return <Message title={tr("Could not load salaries")} detail={salaries.error.message} />;
  if (runs.isError) return <Message title={tr("Could not load payroll")} detail={runs.error.message} />;

  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-3 p-4 pb-10">
      {error ? <Notice text={error} /> : null}
      <Text className="text-base font-semibold text-ink">{tr("Monthly salary")}</Text>
      {(salaries.data ?? []).map((row) => (
        <Field
          key={row.personId}
          label={row.personName}
          value={amounts[row.personId] ?? ""}
          onChangeText={(value) => setAmounts((current) => ({ ...current, [row.personId]: value }))}
          keyboard="decimal-pad"
        />
      ))}
      <Button label={save.isPending ? tr("Saving…") : tr("Save salaries")} disabled={save.isPending} onPress={() => save.mutate()} />
      <Field label={tr("Pay month")} value={month} onChangeText={setMonth} placeholder="2026-12" />
      <Button label={generate.isPending ? tr("Generating…") : tr("Generate payroll")} disabled={generate.isPending} onPress={() => generate.mutate()} />
      <Text className="mt-2 text-base font-semibold text-ink">{tr("Pay runs")}</Text>
      {(runs.data ?? []).length === 0 ? <Text className="text-sm text-muted">{tr("No payroll yet.")}</Text> : null}
      {(runs.data ?? []).map((run) => (
        <Pressable key={run.id} onPress={() => void openRun(run.id)} style={shadow} className="rounded-2xl bg-card px-4 py-3">
          <Text className="font-semibold text-ink">{run.month}</Text>
          <Text className="mt-1 text-sm text-muted">
            {tr("{status} · {staffCount} staff · {totalNet}", { status: tr(run.status), staffCount: run.staffCount, totalNet: money(run.totalNet) })}
          </Text>
        </Pressable>
      ))}
      {detail ? (
        <View style={shadow} className="gap-2 rounded-2xl bg-card p-4">
          <Text className="text-base font-semibold text-ink">
            {detail.month} · {detail.status}
          </Text>
          <Text className="text-sm text-muted">{tr("Net {totalNet}", { totalNet: money(detail.totalNet) })}</Text>
          {detail.lines.map((line) => (
            <View key={line.id} className="border-t border-line pt-2">
              <Text className="font-semibold text-ink">{line.personName}</Text>
              <Text className="text-sm text-muted">{tr("Salary {salary} · unpaid {unpaidDays} · net {netPay}", { salary: money(line.salary), unpaidDays: line.unpaidDays, netPay: money(line.netPay) })}
              </Text>
            </View>
          ))}
          {detail.status === "draft" ? (
            <View className="mt-2 gap-2">
              <Button label={pay.isPending ? tr("Saving…") : tr("Mark paid")} disabled={pay.isPending} onPress={() => pay.mutate(detail.id)} />
              <Button label={tr("Delete draft")} tone="plain" disabled={remove.isPending} onPress={() => remove.mutate(detail.id)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

export default withModule("hrm", PayrollScreen);
