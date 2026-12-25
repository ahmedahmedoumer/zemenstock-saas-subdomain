import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";
import { FormSheet } from "@/components/form-sheet";
import { SelectField } from "@/components/select-field";
import { languageName } from "@/components/stock-access";
import { Button, Field, Notice, shadow } from "@/components/ui";
import {
  CompanySettings,
  Warehouse,
  createWarehouse,
  deleteWarehouse,
  getCompanySettings,
  saveCompanySettings,
  updateWarehouse,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  blankPermissions,
  permissionActions,
  permissionCatalog,
  type PermissionAction,
  type PermissionGroup,
  type PermissionMap,
} from "@/lib/permissions";
import { tr } from "@/lib/i18n-text";
import { queryKeys, usePeople, useWarehouses } from "@/lib/queries";
import {
  Currency,
  TelegramSettings,
  readCurrencies,
  readTelegramSettings,
  saveCurrencies,
  saveTelegramSettings,
} from "@/lib/settings-store";
import { createRole, deleteRole, readPermissionGroups, updateRole } from "@/lib/roles";
import { desktop } from "@/lib/desktop/bridge";
import { usePackage } from "@/lib/package";
import { useScanPref } from "@/lib/scan-pref";
import { useTheme, type ColorMode } from "@/lib/theme";

type TabId = "system" | "warehouse" | "permissions" | "currency" | "telegram";

const sections: { id: TabId; title: string; detail: string }[] = [
  { id: "system", get title() { return tr("System setting"); }, get detail() { return tr("Company profile, language, and theme"); } },
  { id: "warehouse", get title() { return tr("Warehouse"); }, get detail() { return tr("Create, edit, and assign warehouses"); } },
  { id: "permissions", get title() { return tr("Group permission"); }, get detail() { return tr("Roles used when adding users"); } },
  { id: "currency", get title() { return tr("Currency"); }, get detail() { return tr("Codes and default currency on this phone"); } },
  { id: "telegram", get title() { return tr("Telegram notification"); }, get detail() { return tr("Bot token and alert chats"); } },
];

export default function SettingsScreen() {
  const [tab, setTab] = useState<TabId | null>(null);
  const colors = useTheme((state) => state.colors);
  const active = sections.find((item) => item.id === tab);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingBottom: 40, paddingTop: 12 }}>
        {tab ? (
          <>
            <Pressable onPress={() => setTab(null)} className="flex-row items-center gap-2 self-start rounded-full bg-card px-3 py-2 active:opacity-70">
              <Text style={{ color: colors.brand }} className="text-sm font-semibold">{`← ${tr("Settings")}`}</Text>
            </Pressable>
            <Text style={{ color: colors.ink }} className="text-xl font-bold">
              {active?.title}
            </Text>
            {tab === "system" ? <SystemPanel /> : null}
            {tab === "warehouse" ? <WarehousePanel /> : null}
            {tab === "permissions" ? <PermissionsPanel /> : null}
            {tab === "currency" ? <CurrencyPanel /> : null}
            {tab === "telegram" ? <TelegramPanel /> : null}
          </>
        ) : (
          <>
            <Text style={{ color: colors.muted }} className="text-sm">{tr("Choose a settings area")}</Text>
            <View style={[shadow, { backgroundColor: colors.card }]} className="overflow-hidden rounded-2xl">
              {sections.map((item, index) => (
                <View key={item.id}>
                  {index > 0 ? <View style={{ backgroundColor: colors.line }} className="mx-4 h-px" /> : null}
                  <Pressable onPress={() => setTab(item.id)} className="flex-row items-center gap-3 px-4 py-4 active:bg-canvas">
                    <View className="flex-1">
                      <Text style={{ color: colors.ink }} className="text-base font-semibold">
                        {item.title}
                      </Text>
                      <Text style={{ color: colors.muted }} className="mt-0.5 text-[13px]">
                        {item.detail}
                      </Text>
                    </View>
                    <Text style={{ color: colors.muted }} className="text-lg">
                      ›
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function SystemPanel() {
  const pack = usePackage();
  const warehouses = useWarehouses();
  const customers = usePeople("customer");
  const company = useQuery({ queryKey: ["company-settings"], queryFn: getCompanySettings });
  const client = useQueryClient();
  const { language, locales, setLanguage, refreshLocales, t } = useI18n();
  const colorMode = useTheme((state) => state.colorMode);
  const setColorMode = useTheme((state) => state.setColorMode);
  const colors = useTheme((state) => state.colors);
  const hideScanQr = useScanPref((state) => state.hidden);
  const setHideScanQr = useScanPref((state) => state.setHidden);
  const [profile, setProfile] = useState<CompanySettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refreshLocales();
  }, [refreshLocales]);
  useEffect(() => {
    if (company.data) setProfile(company.data);
  }, [company.data]);

  const saveProfile = useMutation({
    mutationFn: saveCompanySettings,
    onSuccess: async (saved) => {
      setProfile(saved);
      await client.invalidateQueries({ queryKey: ["company-settings"] });
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  return (
    <>
      <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">
          {t("language")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {locales.map((code) => (
            <Pressable
              key={code}
              onPress={() => void setLanguage(code)}
              style={{
                backgroundColor: language === code ? colors.brand : "transparent",
                borderColor: colors.line,
                borderWidth: 1,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: language === code ? "#fff" : colors.ink, fontWeight: "600" }}>
                {languageName(code)}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={{ color: colors.ink }} className="text-base font-semibold">
          {t("theme")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {(["light", "dark", "system"] as ColorMode[]).map((mode) => (
            <Pressable
              key={mode}
              onPress={() => void setColorMode(mode)}
              style={{
                backgroundColor: colorMode === mode ? colors.brand : "transparent",
                borderColor: colors.line,
                borderWidth: 1,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: colorMode === mode ? "#fff" : colors.ink, fontWeight: "600" }}>{t(mode)}</Text>
            </Pressable>
          ))}
        </View>
        {desktop() ? null : (
          <View className="flex-row items-center justify-between gap-3 rounded-xl border px-3 py-3" style={{ borderColor: colors.line }}>
            <View className="min-w-0 flex-1">
              <Text style={{ color: colors.ink }} className="text-sm font-semibold">
                {t("hideScanQr")}
              </Text>
              <Text style={{ color: colors.muted }} className="mt-1 text-xs">
                {hideScanQr ? t("scanQrHidden") : t("scanQrShown")} · {t("hideScanQrHint")}
              </Text>
            </View>
            <Switch
              value={hideScanQr}
              onValueChange={(hidden) => void setHideScanQr(hidden)}
              trackColor={{ false: colors.line, true: colors.brand }}
              thumbColor="#ffffff"
            />
          </View>
        )}
      </View>
      {profile ? (
        <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
          <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Company")}</Text>
          <Field label={tr("Company name")} value={profile.company} onChangeText={(companyName) => setProfile({ ...profile, company: companyName })} />
          <Field label={tr("Phone")} value={profile.phone} onChangeText={(value) => setProfile({ ...profile, phone: value })} keyboard="phone-pad" />
          <Field label={tr("Email")} value={profile.email} onChangeText={(value) => setProfile({ ...profile, email: value })} keyboard="email-address" />
          <Field label={tr("Address")} value={profile.address} onChangeText={(value) => setProfile({ ...profile, address: value })} />
          <Pressable onPress={() => setProfile({ ...profile, taxDiscountEnabled: !profile.taxDiscountEnabled })} className="rounded-xl border border-line px-3 py-3">
            <Text className="text-sm font-semibold text-ink">{profile.taxDiscountEnabled ? tr("Tax and discount on") : tr("Tax and discount off")}</Text>
          </Pressable>
          <View className="flex-row items-center justify-between gap-3 rounded-xl border border-line px-3 py-3">
            <View className="min-w-0 flex-1">
              <Text className="text-sm font-semibold text-ink">{t("allowNegativeSale")}</Text>
              <Text className="mt-1 text-xs text-muted">{profile.allowNegativeSale ? t("negativeStockOn") : t("negativeStockOff")}</Text>
            </View>
            <Switch
              value={profile.allowNegativeSale === true}
              onValueChange={(allowNegativeSale) => setProfile({ ...profile, allowNegativeSale })}
              trackColor={{ false: colors.line, true: colors.brand }}
              thumbColor="#ffffff"
            />
          </View>
          {pack.included("ai") ? (
            <View className="flex-row items-center justify-between gap-3 rounded-xl border border-line px-3 py-3">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-semibold text-ink">{tr("AI assistant")}</Text>
                <Text className="mt-1 text-xs text-muted">{profile.assistantEnabled ? tr("Shown to everyone in this stock") : tr("Turned off")}</Text>
              </View>
              <Switch
                accessibilityLabel={tr("AI assistant")}
                value={profile.assistantEnabled === true}
                onValueChange={(assistantEnabled) => setProfile({ ...profile, assistantEnabled })}
                trackColor={{ false: colors.line, true: colors.brand }}
                thumbColor="#ffffff"
              />
            </View>
          ) : null}
          <SelectField
            label={tr("Default customer")}
            value={profile.defaultCustomerId}
            placeholder={tr("First customer")}
            options={(customers.data ?? []).map((person) => ({ id: person.id, title: person.name }))}
            onChange={(id) => setProfile({ ...profile, defaultCustomerId: id })}
          />
          <SelectField
            label={tr("Default warehouse")}
            value={profile.defaultWarehouseId}
            placeholder={tr("First warehouse")}
            options={(warehouses.data ?? []).map((warehouse) => ({ id: warehouse.id, title: warehouse.name }))}
            onChange={(id) => setProfile({ ...profile, defaultWarehouseId: id })}
          />
          {error ? <Notice text={error} /> : null}
          <Button label={saveProfile.isPending ? tr("Saving...") : tr("Save company")} disabled={saveProfile.isPending} onPress={() => saveProfile.mutate(profile)} />
        </View>
      ) : null}
    </>
  );
}

function emptyWarehouse() {
  return { name: "", phone: "", email: "", country: "", city: "", zipCode: "" };
}

function WarehousePanel() {
  const warehouses = useWarehouses();
  const users = usePeople("user");
  const client = useQueryClient();
  const colors = useTheme((state) => state.colors);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Warehouse | null>(null);
  const [draft, setDraft] = useState(emptyWarehouse());
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (!draft.name.trim()) throw new Error("Enter a warehouse name.");
      const body = {
        name: draft.name.trim(),
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        country: draft.country.trim() || null,
        city: draft.city.trim() || null,
        zipCode: draft.zipCode.trim() || null,
      };
      if (editing) return updateWarehouse(editing.id, body);
      return createWarehouse(body);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.warehouses });
      setOpen(false);
      setEditing(null);
      setDraft(emptyWarehouse());
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  const remove = useMutation({
    mutationFn: deleteWarehouse,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queryKeys.warehouses });
      setOpen(false);
      setEditing(null);
      setDraft(emptyWarehouse());
      setError(null);
    },
    onError: (cause: Error) => setError(cause.message),
  });

  function assignedNames(warehouseId: string) {
    return (users.data ?? [])
      .filter((user) => user.allWarehouses || user.warehouseIds?.includes(warehouseId) || user.warehouseId === warehouseId)
      .map((user) => user.name)
      .join(", ");
  }

  function openCreate() {
    setEditing(null);
    setDraft(emptyWarehouse());
    setError(null);
    setOpen(true);
  }

  function openEdit(warehouse: Warehouse) {
    setEditing(warehouse);
    setDraft({
      name: warehouse.name,
      phone: warehouse.phone ?? "",
      email: warehouse.email ?? "",
      country: warehouse.country ?? "",
      city: warehouse.city ?? "",
      zipCode: warehouse.zipCode ?? "",
    });
    setError(null);
    setOpen(true);
  }

  return (
    <>
      <View className="flex-row items-center justify-between">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Warehouses")}</Text>
        <Pressable onPress={openCreate} className="rounded-full bg-brand px-3 py-2 active:opacity-80">
          <Text className="text-xs font-semibold text-white">{tr("Create")}</Text>
        </Pressable>
      </View>
      {(warehouses.data ?? []).map((warehouse) => (
        <Pressable key={warehouse.id} onPress={() => openEdit(warehouse)} style={[shadow, { backgroundColor: colors.card }]} className="rounded-2xl px-4 py-3 active:opacity-80">
          <Text style={{ color: colors.ink }} className="text-base font-semibold">
            {warehouse.name}
          </Text>
          <Text style={{ color: colors.muted }} className="text-sm">
            {[warehouse.phone, warehouse.city, warehouse.country].filter(Boolean).join(" · ") || tr("No contact details")}
          </Text>
          <Text style={{ color: colors.muted }} className="mt-1 text-xs">{tr("Users: {names}", { names: assignedNames(warehouse.id) || "—" })}
          </Text>
        </Pressable>
      ))}
      {!warehouses.data?.length ? (
        <View style={[shadow, { backgroundColor: colors.card }]} className="rounded-2xl px-4 py-6">
          <Text style={{ color: colors.muted }} className="text-center text-sm">{tr("No warehouses yet. Create the first one.")}</Text>
        </View>
      ) : null}
      <FormSheet visible={open} title={editing ? tr("Edit warehouse") : tr("Create warehouse")} onClose={() => setOpen(false)}>
        <Field label={tr("Name")} value={draft.name} onChangeText={(name) => setDraft((current) => ({ ...current, name }))} />
        <Field label={tr("Phone")} value={draft.phone} onChangeText={(phone) => setDraft((current) => ({ ...current, phone }))} keyboard="phone-pad" />
        <Field label={tr("Email")} value={draft.email} onChangeText={(email) => setDraft((current) => ({ ...current, email }))} keyboard="email-address" />
        <Field label={tr("City")} value={draft.city} onChangeText={(city) => setDraft((current) => ({ ...current, city }))} />
        <Field label={tr("Country")} value={draft.country} onChangeText={(country) => setDraft((current) => ({ ...current, country }))} />
        <Field label={tr("Zip code")} value={draft.zipCode} onChangeText={(zipCode) => setDraft((current) => ({ ...current, zipCode }))} />
        {error ? <Notice text={error} /> : null}
        <Button label={save.isPending ? tr("Saving...") : tr("Save warehouse")} disabled={save.isPending || remove.isPending} onPress={() => save.mutate()} />
        {editing ? (
          <Button
            label={remove.isPending ? tr("Deleting...") : tr("Delete")}
            tone="plain"
            disabled={save.isPending || remove.isPending}
            onPress={() => remove.mutate(editing.id)}
          />
        ) : null}
      </FormSheet>
    </>
  );
}

function PermissionsPanel() {
  const colors = useTheme((state) => state.colors);
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [editing, setEditing] = useState<PermissionGroup | "new" | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [permissions, setPermissions] = useState<PermissionMap>(blankPermissions(false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setGroups(await readPermissionGroups());
  }

  useEffect(() => {
    void load();
  }, []);

  function openCreate() {
    setEditing("new");
    setName("");
    setDescription("");
    setPermissions(blankPermissions(false));
    setError(null);
  }

  function openEdit(group: PermissionGroup) {
    if (group.id === "admin") return;
    setEditing(group);
    setName(group.name);
    setDescription(group.description);
    setPermissions(group.permissions);
    setError(null);
  }

  function toggle(moduleId: string, action: PermissionAction) {
    setPermissions((current) => ({
      ...current,
      [moduleId]: { ...current[moduleId], [action]: !current[moduleId][action] },
    }));
  }

  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
      setEditing(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the role.");
    } finally {
      setBusy(false);
    }
  }

  function saveGroup() {
    if (!name.trim()) {
      setError("Enter a role name.");
      return;
    }
    const body = { name: name.trim(), description: description.trim(), permissions };
    void run(() => (editing && editing !== "new" ? updateRole(editing.id, body) : createRole(body)));
  }

  function enabledCount(group: PermissionGroup) {
    return permissionCatalog.reduce((sum, item) => {
      const flags = group.permissions[item.id];
      if (!flags) return sum;
      return sum + item.actions.filter((action) => flags[action]).length;
    }, 0);
  }

  if (editing) {
    return (
      <>
        <Pressable onPress={() => setEditing(null)} className="mb-1 self-start rounded-full bg-card px-3 py-2 active:opacity-70">
          <Text style={{ color: colors.brand }} className="text-sm font-semibold">{`← ${tr("Roles")}`}</Text>
        </Pressable>
        <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
          <Text style={{ color: colors.ink }} className="text-base font-semibold">
            {editing === "new" ? tr("Create role") : tr("Edit role")}
          </Text>
          <Field label={tr("Role name")} value={name} onChangeText={setName} placeholder={tr("Manager")} />
          <Field label={tr("Description")} value={description} onChangeText={setDescription} placeholder={tr("What this role can do")} />
        </View>
        <View style={[shadow, { backgroundColor: colors.card }]} className="overflow-hidden rounded-2xl">
          <View className="border-b border-line px-4 py-3">
            <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Permissions")}</Text>
            <Text style={{ color: colors.muted }} className="text-[13px]">{tr("Turn on view, create, edit, and delete for each module")}</Text>
          </View>
          {permissionCatalog.map((item, index) => (
            <View key={item.id} className={index > 0 ? "border-t border-line px-4 py-3" : "px-4 py-3"}>
              <Text style={{ color: colors.ink }} className="mb-2 text-sm font-semibold">
                {item.label}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {permissionActions.map((action) => {
                  const allowed = item.actions.includes(action);
                  const on = Boolean(permissions[item.id]?.[action]);
                  if (!allowed) {
                    return (
                      <View key={action} className="rounded-full bg-canvas px-3 py-1.5 opacity-40">
                        <Text className="text-xs font-semibold text-muted">{tr(action)}</Text>
                      </View>
                    );
                  }
                  return (
                    <Pressable
                      key={action}
                      onPress={() => toggle(item.id, action)}
                      className={`rounded-full px-3 py-1.5 ${on ? "bg-brand" : "bg-canvas"}`}
                    >
                      <Text className={`text-xs font-semibold ${on ? "text-white" : "text-ink"}`}>{tr(action)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
        {error ? <Notice text={error} /> : null}
        <Button label={busy ? tr("Saving…") : tr("Save role")} disabled={busy} onPress={saveGroup} />
        {editing !== "new" && !editing.builtIn ? (
          <Button label={tr("Delete role")} tone="plain" disabled={busy} onPress={() => void run(() => deleteRole(editing.id))} />
        ) : null}
      </>
    );
  }

  return (
    <>
      <View className="flex-row items-center justify-between">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Roles")}</Text>
        <Pressable onPress={openCreate} className="rounded-full bg-brand px-3 py-2 active:opacity-80">
          <Text className="text-xs font-semibold text-white">{tr("Create")}</Text>
        </Pressable>
      </View>
      <Text style={{ color: colors.muted }} className="text-sm">{tr("A role is a group of permissions. Assign it to a user under People → Users.")}</Text>
      {groups.map((group) => (
        <Pressable
          key={group.id}
          onPress={() => openEdit(group)}
          disabled={group.id === "admin"}
          style={[shadow, { backgroundColor: colors.card }]}
          className="rounded-2xl px-4 py-3 active:opacity-80"
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text style={{ color: colors.ink }} className="flex-1 text-base font-semibold">
              {group.name}
            </Text>
            {group.id === "admin" ? (
              <Text style={{ color: colors.muted }} className="text-xs font-semibold">{tr("Owner")}</Text>
            ) : (
              <Text style={{ color: colors.brand }} className="text-sm font-semibold">{tr("Edit")}</Text>
            )}
          </View>
          <Text style={{ color: colors.muted }} className="text-sm">
            {group.description}
          </Text>
          <Text style={{ color: colors.muted }} className="mt-1 text-xs">
            {tr("{count} permissions on", { count: enabledCount(group) })}</Text>
        </Pressable>
      ))}
    </>
  );
}

function CurrencyPanel() {
  const colors = useTheme((state) => state.colors);
  const [rows, setRows] = useState<Currency[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void readCurrencies().then(setRows);
  }, []);

  async function persist(next: Currency[]) {
    setRows(next);
    await saveCurrencies(next);
  }

  async function add() {
    if (!code.trim() || !name.trim() || !symbol.trim()) {
      setError("Fill code, name, and symbol.");
      return;
    }
    await persist([
      ...rows,
      {
        id: code.trim().toLowerCase(),
        code: code.trim().toUpperCase(),
        name: name.trim(),
        symbol: symbol.trim(),
        isDefault: rows.length === 0,
      },
    ]);
    setCode("");
    setName("");
    setSymbol("");
    setError(null);
  }

  return (
    <>
      <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Add currency")}</Text>
        <Field label={tr("Code")} value={code} onChangeText={setCode} placeholder={tr("ETB")} />
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Ethiopian Birr")} />
        <Field label={tr("Symbol")} value={symbol} onChangeText={setSymbol} placeholder={tr("Br")} />
        {error ? <Notice text={error} /> : null}
        <Button label={tr("Add currency")} onPress={() => void add()} />
      </View>
      {rows.map((row) => (
        <View key={row.id} style={[shadow, { backgroundColor: colors.card }]} className="rounded-2xl px-4 py-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: colors.ink }} className="text-base font-semibold">
              {row.code} · {row.symbol}
            </Text>
            <Pressable onPress={() => void persist(rows.map((item) => ({ ...item, isDefault: item.id === row.id })))}>
              <Text className={`text-sm font-semibold ${row.isDefault ? "text-brand" : "text-muted"}`}>{row.isDefault ? tr("Default") : tr("Make default")}</Text>
            </Pressable>
          </View>
          <Text style={{ color: colors.muted }} className="text-sm">
            {row.name}
          </Text>
        </View>
      ))}
    </>
  );
}

function TelegramPanel() {
  const colors = useTheme((state) => state.colors);
  const [config, setConfig] = useState<TelegramSettings>({ botToken: "", chats: [] });
  const [name, setName] = useState("");
  const [chatId, setChatId] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void readTelegramSettings().then(setConfig);
  }, []);

  async function persist(next: TelegramSettings) {
    setConfig(next);
    await saveTelegramSettings(next);
  }

  return (
    <>
      <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Telegram bot")}</Text>
        <Field label={tr("Bot token")} value={config.botToken} onChangeText={(botToken) => { setSaved(false); setConfig({ ...config, botToken }); }} placeholder={tr("123456:ABC...")} />
        <Button
          label={tr("Save token")}
          onPress={() => {
            void persist(config).then(() => setSaved(true));
          }}
        />
        {saved ? <Text className="text-sm text-good">{tr("Token saved on this device.")}</Text> : null}
      </View>
      <View style={[shadow, { backgroundColor: colors.card }]} className="gap-3 rounded-2xl p-4">
        <Text style={{ color: colors.ink }} className="text-base font-semibold">{tr("Add chat")}</Text>
        <Field label={tr("Name")} value={name} onChangeText={setName} placeholder={tr("Ops channel")} />
        <Field label={tr("Chat ID")} value={chatId} onChangeText={setChatId} placeholder="-100..." />
        {error ? <Notice text={error} /> : null}
        <Button
          label={tr("Add chat")}
          onPress={() => {
            if (!name.trim() || !chatId.trim()) {
              setError("Enter a name and chat id.");
              return;
            }
            void persist({
              ...config,
              chats: [...config.chats, { id: `tg-${Date.now()}`, name: name.trim(), chatId: chatId.trim(), enabled: true }],
            }).then(() => {
              setName("");
              setChatId("");
              setError(null);
            });
          }}
        />
      </View>
      {config.chats.map((chat) => (
        <View key={chat.id} style={[shadow, { backgroundColor: colors.card }]} className="rounded-2xl px-4 py-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1">
              <Text style={{ color: colors.ink }} className="text-base font-semibold">
                {chat.name}
              </Text>
              <Text style={{ color: colors.muted }} className="text-sm">
                {chat.chatId}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                void persist({
                  ...config,
                  chats: config.chats.map((item) => (item.id === chat.id ? { ...item, enabled: !item.enabled } : item)),
                })
              }
            >
              <Text className={`text-sm font-semibold ${chat.enabled ? "text-good" : "text-muted"}`}>{chat.enabled ? tr("Enabled") : tr("Disabled")}</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </>
  );
}
