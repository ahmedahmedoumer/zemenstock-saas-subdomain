import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { withModule } from "@/components/module-gate";
import { ActionBar, Fab } from "@/components/fab";
import { ListActions } from "@/components/filter-sheet";
import { FormSheet } from "@/components/form-sheet";
import { ImportSheet, useInfinitePage } from "@/components/list-controls";
import { PressableScale } from "@/components/motion";
import { Button, Field, Loading, Message, Notice, shadow } from "@/components/ui";
import {
  Person,
  PersonRole,
  createPerson,
  deletePerson,
  setPersonActive,
  updatePerson,
} from "@/lib/api";
import { useActor } from "@/lib/actor";
import { money } from "@/lib/format";
import { tr } from "@/lib/i18n-text";
import { roleAllows, type PermissionGroup } from "@/lib/permissions";
import { queryKeys, useAccess, usePeople, useWarehouses } from "@/lib/queries";
import { peopleImport } from "@/lib/samples";
import { readPermissionGroups } from "@/lib/roles";
import { exportPdf } from "@/lib/table-file";

const roles: { id: PersonRole; label: string }[] = [
  { id: "customer", get label() { return tr("Customers"); } },
  { id: "supplier", get label() { return tr("Suppliers"); } },
  { id: "user", get label() { return tr("Users"); } },
];

type Draft = {
  id?: string;
  name: string;
  phone: string;
  email: string;
  password: string;
  telegramUsername: string;
  allWarehouses: boolean;
  warehouseIds: string[];
  permissionGroupId: string;
};

const emptyDraft = (): Draft => ({
  name: "",
  phone: "",
  email: "",
  password: "",
  telegramUsername: "",
  allWarehouses: false,
  warehouseIds: [],
  permissionGroupId: "",
});

function PeopleScreen() {
  const client = useQueryClient();
  const warehouses = useWarehouses();
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [role, setRole] = useState<PersonRole>("customer");
  useEffect(() => {
    void readPermissionGroups().then(setGroups);
  }, [role]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const people = usePeople(role);
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = people.data ?? [];
    if (!needle) return list;
    return list.filter((person) =>
      `${person.name} ${person.phone ?? ""} ${person.email ?? ""} ${person.telegramUsername ?? ""} ${person.warehouseName ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [people.data, query]);
  const pages = useInfinitePage(rows, `${role}|${query}`);
  const sample = peopleImport(role === "supplier" ? "supplier" : "customer");
  const editing = Boolean(draft.id);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!draft.name.trim()) {
        throw new Error("Name is required.");
      }
      if (role === "user" && draft.password.trim() && draft.password.trim().length < 8) {
        throw new Error("Password must be at least 8 characters.");
      }
      const body = {
        role,
        name: draft.name.trim(),
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        telegramUsername: role === "user" ? draft.telegramUsername.trim() || null : null,
        password: role === "user" && draft.password.trim() ? draft.password : null,
        allWarehouses: role === "user" ? draft.allWarehouses : false,
        warehouseIds: role === "user" && !draft.allWarehouses ? draft.warehouseIds : [],
        warehouseId: role === "user" && !draft.allWarehouses ? draft.warehouseIds[0] ?? null : null,
        permissionGroupId: role === "user" ? draft.permissionGroupId || null : null,
      };
      if (draft.id) return updatePerson(draft.id, body);
      return createPerson(body);
    },
    onSuccess: async (saved) => {
      client.setQueryData<Person[]>(queryKeys.people(role), (current) => {
        const list = current ?? [];
        const index = list.findIndex((person) => person.id === saved.id);
        if (index >= 0) {
          const next = [...list];
          next[index] = saved;
          return next;
        }
        return [...list, saved];
      });
      await client.invalidateQueries({ queryKey: queryKeys.people(role) });
      setOpen(false);
      setDraft(emptyDraft());
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const removeMutation = useMutation({
    mutationFn: deletePerson,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.people(role) });
      setOpen(false);
      setDraft(emptyDraft());
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const access = useAccess().data;
  const actorId = useActor((state) => state.actorId);
  const chosen = people.data?.find((person) => person.id === draft.id);
  const maySwitch = role === "user" && Boolean(chosen) && !chosen?.owner && chosen?.id !== (access?.actorId ?? actorId) && roleAllows(access, "user-role", "edit");
  const switchMutation = useMutation({
    mutationFn: (active: boolean) => setPersonActive(draft.id ?? "", active),
    onSuccess: async () => {
      setError(null);
      await client.invalidateQueries({ queryKey: queryKeys.people(role) });
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function openCreate() {
    setDraft(emptyDraft());
    setError(null);
    setOpen(true);
  }

  function openEdit(person: Person) {
    setDraft({
      id: person.id,
      name: person.name,
      phone: person.phone ?? "",
      email: person.email ?? "",
      password: "",
      telegramUsername: person.telegramUsername ?? "",
      allWarehouses: Boolean(person.allWarehouses),
      warehouseIds: person.warehouseIds ?? [],
      permissionGroupId: person.permissionGroupId ?? "",
    });
    setError(null);
    setOpen(true);
  }

  function toggleWarehouse(id: string) {
    setDraft((current) => {
      const has = current.warehouseIds.includes(id);
      return {
        ...current,
        allWarehouses: false,
        warehouseIds: has ? current.warehouseIds.filter((item) => item !== id) : [...current.warehouseIds, id],
      };
    });
  }

  function save() {
    if (!draft.name.trim()) {
      setError("Enter a name.");
      return;
    }
    saveMutation.mutate();
  }

  const formTitle =
    role === "user"
      ? editing
        ? tr("Edit user")
        : tr("New user")
      : role === "customer"
        ? editing
          ? tr("Edit customer")
          : tr("New customer")
        : editing
          ? tr("Edit supplier")
          : tr("New supplier");

  return (
    <View className="flex-1 bg-canvas">
      <View className="flex-row gap-2 px-4 pt-3">
        {roles.map((item) => (
          <Pressable key={item.id} onPress={() => setRole(item.id)} className={`rounded-full px-4 py-2 ${role === item.id ? "bg-brand" : "bg-card"}`}>
            <Text className={`text-sm font-semibold ${role === item.id ? "text-white" : "text-ink"}`}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={tr("Search")}
        placeholderTextColor="#9aa3b5"
        className="mx-4 mt-3 rounded-xl border border-line bg-card px-3 py-3 text-base text-ink"
      />
      {role !== "user" ? (
        <View className="px-4 pt-3">
          <ListActions
            onImport={() => setImporting(true)}
            onExport={() =>
              void exportPdf(
                role === "customer" ? "Customers" : "Suppliers",
                ["Name", "Phone", "Email", "Due"],
                rows.map((person) => [person.name, person.phone ?? "", person.email ?? "", person.due.toFixed(2)]),
              )
            }
          />
        </View>
      ) : null}
      {people.isPending ? <Loading /> : null}
      {people.isError ? <Message title={tr("Could not load people")} detail={people.error.message} /> : null}
      {people.isSuccess ? (
        <FlashList
          style={{ flex: 1 }}
          data={pages.visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 88 }}
          refreshing={people.isRefetching}
          onRefresh={() => void people.refetch()}
          onEndReached={() => {
            if (pages.hasMore) pages.loadMore();
          }}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={<Message title={role === "user" ? tr("No users yet") : tr("No one in this list")} fill={false} />}
          renderItem={({ item }) => (
            <PersonRow
              person={item}
              role={role}
              groupName={groups.find((group) => group.id === item.permissionGroupId)?.name}
              onPress={() => openEdit(item)}
            />
          )}
        />
      ) : null}
      <ActionBar bottom={18}>
        <Fab onPress={openCreate} />
      </ActionBar>
      <FormSheet visible={open} title={formTitle} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={draft.name} onChangeText={(name) => setDraft((current) => ({ ...current, name }))} placeholder={tr("Name")} />
        <Field label={tr("Phone")} value={draft.phone} onChangeText={(phone) => setDraft((current) => ({ ...current, phone }))} placeholder={tr("Optional")} />
        <Field
          label={tr("Email")}
          value={draft.email}
          onChangeText={(email) => setDraft((current) => ({ ...current, email }))}
          keyboard="email-address"
          placeholder={tr("Optional")}
        />
        {role === "user" ? (
          <>
            <Field
              label={tr("Password (optional)")}
              value={draft.password}
              onChangeText={(password) => setDraft((current) => ({ ...current, password }))}
              secure
              placeholder={editing ? tr("Leave blank to keep current") : tr("Optional · min 8 if set")}
            />
            <Field
              label={tr("Telegram username")}
              value={draft.telegramUsername}
              onChangeText={(telegramUsername) => setDraft((current) => ({ ...current, telegramUsername }))}
              placeholder={tr("@username")}
            />
            <Text className="text-xs text-muted">{tr("Used to match this user in the Telegram mini app.")}</Text>
            <Text className="text-sm font-medium text-muted">{tr("Role (permission group) · optional")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {groups.map((group) => {
                const selected = draft.permissionGroupId === group.id;
                return (
                  <Pressable
                    key={group.id}
                    onPress={() => setDraft((current) => ({ ...current, permissionGroupId: group.id }))}
                    className={`rounded-full px-3 py-2 ${selected ? "bg-brand" : "bg-canvas"}`}
                  >
                    <Text className={`text-sm font-semibold ${selected ? "text-white" : "text-ink"}`}>{group.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text className="text-xs text-muted">{tr("Each role is a set of permissions (view, create, edit, delete).")}</Text>
            <Text className="text-sm font-medium text-muted">{tr("Warehouses · optional")}</Text>
            <Pressable
              onPress={() =>
                setDraft((current) => ({
                  ...current,
                  allWarehouses: !current.allWarehouses,
                  warehouseIds: !current.allWarehouses ? [] : current.warehouseIds,
                }))
              }
              className={`rounded-xl border px-3 py-3 ${draft.allWarehouses ? "border-brand bg-tint" : "border-line bg-card"}`}
            >
              <Text className="text-base font-semibold text-ink">{tr("All warehouses")}</Text>
              <Text className="text-xs text-muted">{tr("Assign every warehouse, including ones added later.")}</Text>
            </Pressable>
            {!draft.allWarehouses
              ? (warehouses.data ?? []).map((warehouse) => {
                  const selected = draft.warehouseIds.includes(warehouse.id);
                  return (
                    <Pressable
                      key={warehouse.id}
                      onPress={() => toggleWarehouse(warehouse.id)}
                      className={`rounded-xl border px-3 py-3 ${selected ? "border-brand bg-tint" : "border-line bg-card"}`}
                    >
                      <Text className="text-base font-semibold text-ink">{warehouse.name}</Text>
                      <Text className="text-xs text-muted">{selected ? tr("Assigned") : tr("Tap to assign")}</Text>
                    </Pressable>
                  );
                })
              : null}
            <Text className="text-xs text-muted">{tr("Optional on mobile. Use the web app to require warehouse assignment.")}</Text>
          </>
        ) : null}
        {maySwitch ? (
          <View className="flex-row items-center justify-between gap-3 rounded-xl border border-line px-3 py-3">
            <View className="min-w-0 flex-1">
              <Text className="text-base font-semibold text-ink">{tr("Account is on")}</Text>
              <Text className="text-xs text-muted">{tr("Off signs this person out on every device and stops them signing in.")}</Text>
            </View>
            <Switch
              accessibilityLabel={tr("Account is on")}
              value={switchMutation.isPending ? switchMutation.variables : chosen?.active !== false}
              disabled={switchMutation.isPending}
              onValueChange={(active) => switchMutation.mutate(active)}
            />
          </View>
        ) : null}
        {error ? <Notice text={error} /> : null}
        <Button label={saveMutation.isPending ? tr("Saving...") : tr("Save")} disabled={saveMutation.isPending || removeMutation.isPending} onPress={save} />
        {editing && !people.data?.find((person) => person.id === draft.id)?.owner ? (
          <Button
            label={removeMutation.isPending ? tr("Deleting...") : tr("Delete")}
            tone="plain"
            disabled={saveMutation.isPending || removeMutation.isPending}
            onPress={() => {
              if (!draft.id) return;
              removeMutation.mutate(draft.id);
            }}
          />
        ) : null}
      </FormSheet>
      {role !== "user" ? (
        <ImportSheet
          visible={importing}
          title={role === "customer" ? tr("Import customers") : tr("Import suppliers")}
          columns={sample.columns}
          sampleName={sample.name}
          sampleCsv={sample.csv}
          path={sample.path}
          onClose={() => setImporting(false)}
          onImported={() => void client.invalidateQueries({ queryKey: queryKeys.people(role) })}
        />
      ) : null}
    </View>
  );
}

function PersonRow({
  person,
  role,
  groupName,
  onPress,
}: {
  person: Person;
  role: PersonRole;
  groupName?: string;
  onPress: () => void;
}) {
  const initial = person.name.trim().charAt(0).toUpperCase() || "?";
  const telegram = person.telegramUsername ? `@${person.telegramUsername}` : null;

  if (role === "user") {
    return (
      <View style={{ marginBottom: 12 }}>
        <PressableScale onPress={onPress} scaleTo={0.98} contentStyle={shadow} className="overflow-hidden rounded-2xl bg-card">
          <View className="flex-row items-stretch">
            <View className="w-1.5 bg-brand" />
            <View className="flex-1 px-4 py-3.5">
              <View className="flex-row items-start gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-[#eef2ff]">
                  <Text className="text-base font-bold text-brand">{initial}</Text>
                </View>
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text className="flex-1 text-base font-bold text-ink" numberOfLines={1}>
                      {person.name}
                    </Text>
                    {person.owner ? (
                      <View className="rounded-full bg-[#eef2ff] px-2 py-0.5">
                        <Text className="text-[10px] font-bold uppercase tracking-wide text-brand">{tr("Owner")}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="mt-0.5 text-sm text-muted" numberOfLines={1}>
                    {person.email || person.phone || tr("No contact")}
                  </Text>
                </View>
              </View>

              <View className="mt-3 flex-row flex-wrap gap-2">
                <View className={`flex-row items-center gap-1.5 rounded-full px-2.5 py-1 ${telegram ? "bg-[#e8f5e9]" : "bg-[#f3f4f6]"}`}>
                  <SymbolView
                    name={{ ios: "paperplane.fill", android: "send", web: "send" }}
                    tintColor={telegram ? "#2e7d32" : "#9aa3b5"}
                    size={12}
                  />
                  <Text className={`text-[12px] font-semibold ${telegram ? "text-[#1b5e20]" : "text-muted"}`}>
                    {telegram ?? tr("No Telegram")}
                  </Text>
                </View>
                <View className="rounded-full bg-[#f3f4f6] px-2.5 py-1">
                  <Text className="text-[12px] font-semibold text-ink">{groupName || tr("No role")}</Text>
                </View>
                {person.active === false ? (
                  <View className="rounded-full bg-bad/15 px-2.5 py-1">
                    <Text className="text-[12px] font-semibold text-bad">{tr("Switched off")}</Text>
                  </View>
                ) : null}
              </View>

              <Text className="mt-2 text-[12px] text-muted" numberOfLines={1}>
                {person.warehouseName || (person.allWarehouses ? tr("All warehouses") : tr("No warehouse"))}
              </Text>
            </View>
          </View>
        </PressableScale>
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 12 }}>
      <PressableScale onPress={onPress} scaleTo={0.98} contentStyle={shadow} className="rounded-2xl bg-card px-4 py-3.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="flex-1 text-base font-bold text-ink">{person.name}</Text>
        </View>
        <Text className="mt-0.5 text-sm text-muted">{person.phone || person.email || tr("No contact")}</Text>
        <Text className="mt-2 text-sm font-semibold text-ink">{tr("Due {due}", { due: money(person.due) })}</Text>
      </PressableScale>
    </View>
  );
}

export default withModule("people", PeopleScreen);
