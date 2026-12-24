import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { DateField } from "@/components/date-field";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { Holiday, createHoliday, deleteHoliday, getHolidays, updateHoliday } from "@/lib/api";
import { day, prettyDay } from "@/lib/format";
import { tr } from "@/lib/i18n-text";

function HolidaysScreen() {
  const client = useQueryClient();
  const holidays = useQuery({ queryKey: ["hrm", "holidays"], queryFn: getHolidays });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [name, setName] = useState("");
  const [from, setFrom] = useState(day(new Date()));
  const [to, setTo] = useState(day(new Date()));
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    await client.invalidateQueries({ queryKey: ["hrm", "holidays"] });
    await client.invalidateQueries({ queryKey: ["hrm", "attendance-days"] });
  }

  const save = useMutation({
    mutationFn: async () => {
      if (editing) {
        await updateHoliday(editing.id, { name: name.trim(), from });
        return;
      }
      await createHoliday({ name: name.trim(), from, to });
    },
    onSuccess: async () => {
      setOpen(false);
      setEditing(null);
      setName("");
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: deleteHoliday,
    onSuccess: refresh,
    onError: (cause: Error) => setError(cause.message),
  });

  function openCreate() {
    setEditing(null);
    setName("");
    setFrom(day(new Date()));
    setTo(day(new Date()));
    setError(null);
    setOpen(true);
  }

  function openEdit(item: Holiday) {
    setEditing(item);
    setName(item.name);
    setFrom(item.day);
    setTo(item.day);
    setError(null);
    setOpen(true);
  }

  if (holidays.isPending) return <Loading />;
  if (holidays.isError) return <Message title={tr("Could not load holidays")} detail={holidays.error.message} />;

  return (
    <View className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-28">
        <Text className="text-sm text-muted">{tr("A holiday is paid. If attendance is not entered on that date, the day is skipped and is not counted as absent.")}</Text>
        {error ? <Notice text={error} /> : null}
        {(holidays.data ?? []).length === 0 ? <Text className="text-sm text-muted">{tr("No holidays yet.")}</Text> : null}
        {(holidays.data ?? []).map((item) => (
          <View key={item.id} style={shadow} className="flex-row items-center justify-between rounded-2xl bg-card px-4 py-3">
            <View>
              <Text className="text-base font-semibold text-ink">{item.name}</Text>
              <Text className="text-sm text-muted">{prettyDay(item.day)}</Text>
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
      <FormSheet visible={open} title={editing ? tr("Edit holiday") : tr("Create holiday")} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Holiday name")} />
        <DateField label={editing ? tr("Date") : tr("From")} value={from} onChange={setFrom} />
        {editing ? null : <DateField label={tr("To")} value={to} onChange={setTo} />}
        {error ? <Notice text={error} /> : null}
        <Button
          label={save.isPending ? tr("Saving…") : tr("Save holiday")}
          disabled={save.isPending || name.trim().length < 2}
          onPress={() => save.mutate()}
        />
      </FormSheet>
    </View>
  );
}

export default withModule("hrm", HolidaysScreen);
