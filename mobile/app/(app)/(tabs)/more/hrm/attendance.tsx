import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { DateField } from "@/components/date-field";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { AttendanceRecord, AttendanceStatus, getAttendanceRecords, getSalaries, saveAttendance } from "@/lib/api";
import { day, prettyDay } from "@/lib/format";

const statuses: { id: AttendanceStatus; label: string }[] = [
  { id: "present", label: "Present" },
  { id: "absent", label: "Absent" },
  { id: "leave", label: "Leave" },
  { id: "half", label: "Half" },
];

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function AttendanceScreen() {
  const client = useQueryClient();
  const records = useQuery({ queryKey: ["hrm", "attendance-records"], queryFn: getAttendanceRecords });
  const staff = useQuery({ queryKey: ["hrm", "salaries"], queryFn: getSalaries });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [selected, setSelected] = useState(day(new Date()));
  const [personId, setPersonId] = useState<string | null>(null);
  const [status, setStatus] = useState<AttendanceStatus>("present");
  const [clockIn, setClockIn] = useState(nowTime());
  const [clockOut, setClockOut] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    await client.invalidateQueries({ queryKey: ["hrm", "attendance-records"] });
    await client.invalidateQueries({ queryKey: ["hrm", "attendance-days"] });
  }

  const save = useMutation({
    mutationFn: () =>
      saveAttendance({
        day: selected,
        lines: [{ personId: personId!, status, clockIn: clockIn || null, clockOut: clockOut || null }],
      }),
    onSuccess: async () => {
      setOpen(false);
      setEditing(null);
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function openCreate() {
    setEditing(null);
    setSelected(day(new Date()));
    setPersonId(null);
    setStatus("present");
    setClockIn(nowTime());
    setClockOut("");
    setError(null);
    setOpen(true);
  }

  function openEdit(row: AttendanceRecord) {
    setEditing(row);
    setSelected(row.day);
    setPersonId(row.personId);
    setStatus(row.status);
    setClockIn(row.clockIn ?? "");
    setClockOut(row.clockOut ?? "");
    setError(null);
    setOpen(true);
  }

  function submit() {
    if (!personId) {
      setError("Search and choose a user.");
      return;
    }
    save.mutate();
  }

  if (records.isPending) return <Loading />;
  if (records.isError) return <Message title="Could not load attendance" detail={records.error.message} />;

  const rows = records.data ?? [];
  return (
    <View className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-28">
        {error && !open ? <Notice text={error} /> : null}
        {rows.length === 0 ? <Text className="text-sm text-muted">No attendance saved yet.</Text> : null}
        {rows.map((row) => (
          <View key={row.id} style={shadow} className="rounded-2xl bg-card p-4">
            <Text className="text-base font-semibold text-ink">{row.personName}</Text>
            <Text className="mt-1 text-sm text-muted">
              {prettyDay(row.day)} · {row.status}
            </Text>
            <Text className="mt-1 text-sm text-ink">
              Clock in {row.clockIn || "—"} · Clock out {row.clockOut || "—"}
            </Text>
            <Pressable className="mt-3" onPress={() => openEdit(row)}>
              <Text className="font-semibold text-brand">Edit</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <ActionBar>
        <Fab onPress={openCreate} />
      </ActionBar>
      <FormSheet visible={open} title={editing ? "Edit attendance" : "Create attendance"} onClose={() => setOpen(false)}>
        {editing ? <Text className="text-base text-ink">{prettyDay(selected)}</Text> : <DateField label="Day" value={selected} onChange={setSelected} />}
        {editing ? (
          <Text className="text-base font-semibold text-ink">{editing.personName}</Text>
        ) : (
          <SelectField
            label="User"
            value={personId}
            placeholder="Search a user"
            requireQuery
            options={(staff.data ?? []).map((person) => ({ id: person.personId, title: person.personName }))}
            onChange={setPersonId}
          />
        )}
        <View className="flex-row flex-wrap gap-2">
          {statuses.map((item) => {
            const on = status === item.id;
            return (
              <Pressable key={item.id} onPress={() => setStatus(item.id)} className={`rounded-full px-3 py-1.5 ${on ? "bg-brand" : "bg-canvas"}`}>
                <Text className={`text-sm font-semibold ${on ? "text-white" : "text-ink"}`}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field label="Clock in" value={clockIn} onChangeText={setClockIn} placeholder="08:00" />
        <Field label="Clock out" value={clockOut} onChangeText={setClockOut} placeholder="17:00" />
        {error ? <Notice text={error} /> : null}
        <Button label={save.isPending ? "Saving…" : "Save attendance"} disabled={save.isPending} onPress={submit} />
      </FormSheet>
    </View>
  );
}

export default withModule("hrm", AttendanceScreen);
