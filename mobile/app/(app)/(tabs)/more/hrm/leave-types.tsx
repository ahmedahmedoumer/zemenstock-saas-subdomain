import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { LeaveType, createLeaveType, deleteLeaveType, getLeaveTypes, updateLeaveType } from "@/lib/api";
import { tr } from "@/lib/i18n-text";

function LeaveTypesScreen() {
  const client = useQueryClient();
  const types = useQuery({ queryKey: ["hrm", "leave-types"], queryFn: getLeaveTypes });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveType | null>(null);
  const [name, setName] = useState("");
  const [paid, setPaid] = useState(true);
  const [maxDays, setMaxDays] = useState("30");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), paid, maxDays: Number(maxDays) };
      return editing ? updateLeaveType(editing.id, body) : createLeaveType(body);
    },
    onSuccess: async () => {
      setOpen(false);
      setEditing(null);
      setName("");
      setPaid(true);
      setMaxDays("30");
      setError(null);
      await client.invalidateQueries({ queryKey: ["hrm", "leave-types"] });
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: deleteLeaveType,
    onSuccess: () => client.invalidateQueries({ queryKey: ["hrm", "leave-types"] }),
    onError: (cause: Error) => setError(cause.message),
  });

  function openCreate() {
    setEditing(null);
    setName("");
    setPaid(true);
    setMaxDays("30");
    setError(null);
    setOpen(true);
  }

  function openEdit(item: LeaveType) {
    setEditing(item);
    setName(item.name);
    setPaid(item.paid);
    setMaxDays(String(item.maxDays || 30));
    setError(null);
    setOpen(true);
  }

  if (types.isPending) return <Loading />;
  if (types.isError) return <Message title={tr("Could not load leave types")} detail={types.error.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-28">
        <Text className="text-sm text-muted">{tr("Paid leave does not reduce salary. Unpaid leave does. Max days is the longest request allowed at once.")}</Text>
        {error ? <Notice text={error} /> : null}
        {(types.data ?? []).map((item) => (
          <View key={item.id} style={shadow} className="flex-row items-center justify-between rounded-2xl bg-card px-4 py-3">
            <View>
              <Text className="text-base font-semibold text-ink">{item.name}</Text>
              <Text className="text-sm text-muted">
                {tr("{kind} · max {maxDays} days", { kind: item.paid ? tr("Paid") : tr("Unpaid"), maxDays: item.maxDays })}</Text>
            </View>
            <View className="flex-row gap-3">
              <Pressable onPress={() => openEdit(item)}>
                <Text className="font-semibold text-brand">{tr("Edit")}</Text>
              </Pressable>
              <Pressable disabled={remove.isPending} onPress={() => remove.mutate(item.id)}>
                <Text className="font-semibold text-bad">{tr("Delete")}</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
      <ActionBar>
        <Fab onPress={openCreate} />
      </ActionBar>
      <FormSheet visible={open} title={editing ? tr("Edit leave type") : tr("Create leave type")} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Annual leave")} />
        <Field label={tr("Max days")} value={maxDays} onChangeText={setMaxDays} placeholder="30" keyboard="number-pad" />
        <Pressable onPress={() => setPaid((value) => !value)} className="flex-row items-center justify-between rounded-xl bg-canvas px-3 py-3">
          <Text className="text-base text-ink">{tr("Paid leave")}</Text>
          <Text className="font-semibold text-brand">{paid ? tr("Yes") : tr("No")}</Text>
        </Pressable>
        {error ? <Notice text={error} /> : null}
        <Button
          label={save.isPending ? tr("Saving…") : tr("Save leave type")}
          disabled={save.isPending || name.trim().length < 2}
          onPress={() => save.mutate()}
        />
      </FormSheet>
    </View>
  );
}

export default withModule("hrm", LeaveTypesScreen);
