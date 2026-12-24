import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { withModule } from "@/components/module-gate";
import { DateField } from "@/components/date-field";
import { ActionBar, Fab } from "@/components/fab";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import { LeaveRequest, createLeave, decideLeave, deleteLeave, getLeave, getLeaveTypes, getSalaries, updateLeave } from "@/lib/api";
import { day, prettyDay } from "@/lib/format";

function LeaveScreen() {
  const client = useQueryClient();
  const leave = useQuery({ queryKey: ["hrm", "leave"], queryFn: getLeave });
  const types = useQuery({ queryKey: ["hrm", "leave-types"], queryFn: getLeaveTypes });
  const staff = useQuery({ queryKey: ["hrm", "salaries"], queryFn: getSalaries });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveRequest | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState(day(new Date()));
  const [to, setTo] = useState(day(new Date()));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const selectedType = (types.data ?? []).find((item) => item.id === leaveTypeId);

  async function refresh() {
    await client.invalidateQueries({ queryKey: ["hrm", "leave"] });
    await client.invalidateQueries({ queryKey: ["hrm", "attendance-days"] });
  }

  const save = useMutation({
    mutationFn: () => {
      const body = { personId: personId!, leaveTypeId: leaveTypeId!, from, to, reason: reason.trim() };
      return editing ? updateLeave(editing.id, body) : createLeave(body);
    },
    onSuccess: async () => {
      setOpen(false);
      setEditing(null);
      setReason("");
      setError(null);
      await refresh();
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => decideLeave(id, status),
    onSuccess: refresh,
    onError: (cause: Error) => setError(cause.message),
  });
  const remove = useMutation({
    mutationFn: deleteLeave,
    onSuccess: refresh,
    onError: (cause: Error) => setError(cause.message),
  });

  function openCreate() {
    setEditing(null);
    setPersonId(null);
    setLeaveTypeId(null);
    setFrom(day(new Date()));
    setTo(day(new Date()));
    setReason("");
    setError(null);
    setOpen(true);
  }

  function openEdit(row: LeaveRequest) {
    setEditing(row);
    setPersonId(row.personId);
    setLeaveTypeId(row.leaveTypeId);
    setFrom(row.from);
    setTo(row.to);
    setReason(row.reason);
    setError(null);
    setOpen(true);
  }

  function submit() {
    if (!personId || !leaveTypeId || reason.trim().length < 2) {
      setError("Search a user, choose a leave type, and enter a reason.");
      return;
    }
    save.mutate();
  }

  if (leave.isPending) return <Loading />;
  if (leave.isError) return <Message title="Could not load leave" detail={leave.error.message} />;

  const rows = leave.data ?? [];
  return (
    <View className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-3 p-4 pb-28">
        {error && !open ? <Notice text={error} /> : null}
        {rows.length === 0 ? <Text className="text-sm text-muted">No leave requests yet.</Text> : null}
        {rows.map((row) => (
          <LeaveCard
            key={row.id}
            row={row}
            busy={decide.isPending || remove.isPending}
            onEdit={() => openEdit(row)}
            onApprove={() => decide.mutate({ id: row.id, status: "approved" })}
            onReject={() => decide.mutate({ id: row.id, status: "rejected" })}
            onDelete={() => remove.mutate(row.id)}
          />
        ))}
      </ScrollView>
      <ActionBar>
        <Fab onPress={openCreate} />
      </ActionBar>
      <FormSheet visible={open} title={editing ? "Edit leave" : "Request leave"} onClose={() => setOpen(false)}>
        <SelectField
          label="User"
          value={personId}
          placeholder="Search a user"
          requireQuery
          options={(staff.data ?? []).map((person) => ({ id: person.personId, title: person.personName }))}
          onChange={setPersonId}
        />
        <SelectField
          label="Leave type"
          value={leaveTypeId}
          placeholder="Choose a leave type"
          options={(types.data ?? []).map((item) => ({
            id: item.id,
            title: item.name,
            subtitle: `${item.paid ? "Paid" : "Unpaid"} · max ${item.maxDays} days`,
          }))}
          onChange={setLeaveTypeId}
        />
        {selectedType ? <Text className="text-sm text-muted">This leave type allows up to {selectedType.maxDays} days.</Text> : null}
        <DateField label="From" value={from} onChange={setFrom} />
        <DateField label="To" value={to} onChange={setTo} />
        <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Why this leave" />
        {error ? <Notice text={error} /> : null}
        <Button label={save.isPending ? "Saving…" : "Save leave"} disabled={save.isPending} onPress={submit} />
      </FormSheet>
    </View>
  );
}

function LeaveCard({
  row,
  busy,
  onEdit,
  onApprove,
  onReject,
  onDelete,
}: {
  row: LeaveRequest;
  busy: boolean;
  onEdit: () => void;
  onApprove: () => void;
  onReject: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={shadow} className="rounded-2xl bg-card p-4">
      <Text className="text-base font-semibold text-ink">{row.personName}</Text>
      <Text className="mt-1 text-sm text-muted">
        {row.leaveTypeName ?? "Leave"} · {prettyDay(row.from)} – {prettyDay(row.to)}
      </Text>
      <Text className="mt-1 text-sm text-ink">{row.reason}</Text>
      <Text className="mt-2 text-sm font-semibold capitalize text-brand">{row.status}</Text>
      {row.status === "pending" ? (
        <View className="mt-3 flex-row flex-wrap gap-3">
          <Pressable disabled={busy} onPress={onEdit}>
            <Text className="font-semibold text-brand">Edit</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={onApprove}>
            <Text className="font-semibold text-brand">Approve</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={onReject}>
            <Text className="font-semibold text-muted">Reject</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={onDelete}>
            <Text className="font-semibold text-bad">Delete</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export default withModule("hrm", LeaveScreen);
