"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { DataTable, ToolbarButton, ToolbarLink } from "@/components/data-table";
import { errorText, queryKeys, useInvalidate, usePermissionGroups } from "@/lib/queries";
import { confirmAction } from "@/components/confirm-dialog";
import {
  CompanySettings,
  Person,
  SaleFulfillment,
  Warehouse,
  createWarehouse,
  deleteWarehouse,
  getCompanySettings,
  getPeople,
  getStoreSettings,
  deletePermissionGroup,
  getWarehouses,
  saveCompanySettings,
  saveStoreSaleSettings,
  updateWarehouse,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance, type ColorMode } from "@/lib/appearance";
import { i18nService } from "@/lib/i18n-service";
import {
  Currency,
  PermissionGroup,
  SystemSettings,
  appFonts,
  TelegramChat,
  TelegramSettings,
  readCurrencies,
  readSystemSettings,
  readTelegramSettings,
  saveCurrencies,
  saveSystemSettings,
  saveTelegramSettings,
} from "@/lib/preferences";
import { isTelegramPath } from "@/lib/telegram";

const tabs = [
  { id: "system", key: "systemSetting" },
  { id: "permissions", key: "groupPermission" },
  { id: "warehouse", key: "warehouse" },
  { id: "currency", key: "currency" },
  { id: "language", key: "language" },
  { id: "telegram", key: "telegramNotification" },
] as const;

type TabId = (typeof tabs)[number]["id"];

const fieldClass = "h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm text-[#222] outline-none focus:border-[#b9cdfb]";

export function SettingsView() {
  const access = useAccess();
  const { t } = useAppearance();
  const telegram = isTelegramPath(usePathname());
  const params = useSearchParams();
  const requested = params.get("tab");
  const openWarehouse = params.get("action") === "create" && requested === "warehouse";
  const [tab, setTab] = useState<TabId>("system");
  const visibleTabs = tabs.filter((item) => {
    if (item.id === "permissions") return access.canOpen("user-role");
    if (item.id === "currency") return access.canOpen("currency");
    return access.canOpen("setting");
  });

  useEffect(() => {
    if (tabs.some((item) => item.id === requested)) setTab(requested as TabId);
  }, [requested]);

  useEffect(() => {
    if (!access.ready || visibleTabs.some((item) => item.id === tab)) return;
    if (visibleTabs[0]) setTab(visibleTabs[0].id);
  }, [access.ready, tab, visibleTabs]);

  return (
    <div className="flex flex-col gap-4">
      <nav className={telegram ? "-mx-3 flex gap-2 overflow-x-auto px-3 pb-1" : "w-full shrink-0 overflow-hidden rounded-lg border border-[#ececec] bg-white md:hidden"}>
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={
              telegram
                ? `shrink-0 rounded-full px-3 py-2 text-sm whitespace-nowrap ${
                    tab === item.id ? "bg-[var(--theme)] font-medium text-white" : "border border-[#ececec] bg-white text-[#4a4a4a]"
                  }`
                : `block w-full border-l-4 px-4 py-3 text-left text-sm ${
                    tab === item.id
                      ? "border-l-[var(--theme)] bg-[color-mix(in_srgb,var(--theme)_12%,white)] font-medium text-[var(--theme)]"
                      : "border-l-transparent text-[#4a4a4a] hover:bg-[#fafafa]"
                  }`
            }
          >
            {t(item.key)}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        {tab === "warehouse" ? <WarehouseTab startOpen={openWarehouse} /> : null}
        {tab === "system" ? <SystemTab /> : null}
        {tab === "permissions" ? <PermissionTab /> : null}
        {tab === "currency" ? <CurrencyTab /> : null}
        {tab === "language" ? <LanguageTab /> : null}
        {tab === "telegram" ? <TelegramTab /> : null}
      </div>
    </div>
  );
}

function WarehouseTab({ startOpen = false }: { startOpen?: boolean }) {
  const access = useAccess();
  const { t } = useAppearance();
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [assigned, setAssigned] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Warehouse | null | "new">(startOpen ? "new" : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (startOpen) setEditing("new");
  }, [startOpen]);

  function load() {
    Promise.all([getWarehouses(), getPeople("user")])
      .then(([warehouseRows, users]) => {
        setWarehouses(warehouseRows);
        const names: Record<string, string> = {};
        for (const warehouse of warehouseRows) {
          const people = users.filter(
            (user) => user.allWarehouses || user.warehouseIds?.includes(warehouse.id) || user.warehouseId === warehouse.id,
          );
          names[warehouse.id] = people.map((user) => user.name).join(", ");
        }
        setAssigned(names);
        setError(null);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : t("couldNotLoadSettings")));
  }

  useEffect(() => {
    load();
  }, []);

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? "") || null,
      email: String(form.get("email") ?? "") || null,
      country: String(form.get("country") ?? "") || null,
      city: String(form.get("city") ?? "") || null,
      zipCode: String(form.get("zipCode") ?? "") || null,
    };
    try {
      if (editing && editing !== "new") await updateWarehouse(editing.id, body);
      else await createWarehouse(body);
      setEditing(null);
      load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotCreateWarehouse"));
    }
  }

  async function onDelete(warehouse: Warehouse) {
    if (!(await confirmAction(`${t("delete")} ${warehouse.name}?`, { title: t("warehouses"), confirmLabel: t("delete") }))) return;
    try {
      await deleteWarehouse(warehouse.id);
      load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("somethingWrong"));
    }
  }

  const draft = editing && editing !== "new" ? editing : null;

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
          <form onSubmit={onSave} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-zinc-800">{draft ? t("edit") : t("createWarehouse")}</h2>
              <button type="button" className="text-sm text-zinc-400" onClick={() => setEditing(null)}>
                {t("close")}
              </button>
            </div>
            <label className="block text-sm text-zinc-500">
              {t("name")}
              <input name="name" required defaultValue={draft?.name ?? ""} className={`${fieldClass} mt-1`} />
            </label>
            <label className="block text-sm text-zinc-500">
              {t("phone")}
              <input name="phone" defaultValue={draft?.phone ?? ""} className={`${fieldClass} mt-1`} />
            </label>
            <label className="block text-sm text-zinc-500">
              {t("email")}
              <input name="email" type="email" defaultValue={draft?.email ?? ""} className={`${fieldClass} mt-1`} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm text-zinc-500">
                {t("country")}
                <input name="country" defaultValue={draft?.country ?? ""} className={`${fieldClass} mt-1`} />
              </label>
              <label className="block text-sm text-zinc-500">
                {t("city")}
                <input name="city" defaultValue={draft?.city ?? ""} className={`${fieldClass} mt-1`} />
              </label>
            </div>
            <label className="block text-sm text-zinc-500">
              {t("zipCode")}
              <input name="zipCode" defaultValue={draft?.zipCode ?? ""} className={`${fieldClass} mt-1`} />
            </label>
            <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
              {t("saveWarehouse")}
            </button>
          </form>
        </div>
      ) : null}
      <DataTable
        title={t("warehouses")}
        rows={warehouses}
        minWidth={860}
        getRowId={(warehouse) => warehouse.id}
        searchText={(warehouse) =>
          `${warehouse.name} ${warehouse.phone ?? ""} ${warehouse.email ?? ""} ${warehouse.city ?? ""} ${warehouse.country ?? ""} ${assigned[warehouse.id] ?? ""}`
        }
        empty={t("noWarehousesYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (warehouse) => warehouse.name, cell: (warehouse) => warehouse.name },
          { id: "phone", header: t("phone"), cell: (warehouse) => warehouse.phone ?? "—" },
          { id: "email", header: t("email"), cell: (warehouse) => warehouse.email ?? "—" },
          { id: "city", header: t("city"), cell: (warehouse) => warehouse.city ?? "—" },
          { id: "country", header: t("country"), cell: (warehouse) => warehouse.country ?? "—" },
          { id: "zip", header: t("zipCode"), cell: (warehouse) => warehouse.zipCode ?? "—" },
          {
            id: "users",
            header: t("assignedUsers"),
            sortable: true,
            sortValue: (warehouse) => assigned[warehouse.id] ?? "",
            cell: (warehouse) => assigned[warehouse.id] || "—",
          },
          {
            id: "action",
            header: t("action"),
            cell: (warehouse) => (
              <span className="inline-flex items-center gap-3">
                {access.can("setting", "edit") ? (
                  <button type="button" className="text-sm text-[#3b82f6]" onClick={() => setEditing(warehouse)}>
                    {t("edit")}
                  </button>
                ) : null}
                {access.can("setting", "delete") ? (
                  <button type="button" className="text-sm text-[#ef5350]" onClick={() => void onDelete(warehouse)}>
                    {t("delete")}
                  </button>
                ) : null}
              </span>
            ),
          },
        ]}
        toolbar={() =>
          access.can("setting", "create") ? (
            <ToolbarButton tone="purpleSolid" onClick={() => setEditing("new")}>
              {t("create")}
            </ToolbarButton>
          ) : null
        }
      />
    </div>
  );
}

function SystemTab() {
  const access = useAccess();
  const { t } = useAppearance();
  const [form, setForm] = useState<SystemSettings | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [customers, setCustomers] = useState<Person[]>([]);
  const [saleWarehouseId, setSaleWarehouseId] = useState("");
  const [saleStatus, setSaleStatus] = useState<SaleFulfillment>("delivered");
  const [taxDiscountEnabled, setTaxDiscountEnabled] = useState(true);
  const [allowNegativeSale, setAllowNegativeSale] = useState(false);
  const [defaultCustomerId, setDefaultCustomerId] = useState("");
  const [defaultWarehouseId, setDefaultWarehouseId] = useState("");
  const [companyLanguage, setCompanyLanguage] = useState("en");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const local = readSystemSettings();
    setForm(local);
    Promise.all([getWarehouses(), getStoreSettings(), getPeople("customer"), getCompanySettings()])
      .then(([rows, settings, people, company]) => {
        setWarehouses(rows);
        setCustomers(people);
        setSaleWarehouseId(settings.warehouse?.id ?? "");
        setSaleStatus(settings.saleStatus ?? "delivered");
        setTaxDiscountEnabled(company.taxDiscountEnabled);
        setAllowNegativeSale(company.allowNegativeSale === true);
        setDefaultCustomerId(company.defaultCustomerId ?? "");
        setDefaultWarehouseId(company.defaultWarehouseId ?? "");
        setCompanyLanguage(company.language || "en");
        setForm({
          ...local,
          company: company.company || local.company,
          phone: company.phone || local.phone,
          email: company.email || local.email,
          address: company.address || local.address,
        });
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load sale settings"));
  }, []);

  if (!form) return null;

  return (
    <form
      className="space-y-4 rounded-lg border border-[#ececec] bg-white p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        setError(null);
        saveSystemSettings(form);
        const company: CompanySettings = {
          company: form.company,
          phone: form.phone,
          email: form.email,
          address: form.address,
          taxDiscountEnabled,
          allowNegativeSale,
          defaultCustomerId: defaultCustomerId || null,
          defaultWarehouseId: defaultWarehouseId || null,
          language: companyLanguage,
        };
        Promise.all([
          saveStoreSaleSettings({ onlineWarehouseId: saleWarehouseId || null, saleStatus }),
          saveCompanySettings(company),
        ])
          .then(() => setSaved(true))
          .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save sale settings"));
      }}
    >
      <h2 className="font-semibold text-zinc-800">{t("systemSetting")}</h2>
      <label className="block text-sm text-zinc-500">
        {t("companyName")}
        <input value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} className={`${fieldClass} mt-1`} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("phone")}
        <input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className={`${fieldClass} mt-1`} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("email")}
        <input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={`${fieldClass} mt-1`} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("address")}
        <input value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} className={`${fieldClass} mt-1`} />
      </label>
      <label className="block text-sm text-zinc-500">
        {t("companyLanguage")}
        <select value={companyLanguage} onChange={(event) => setCompanyLanguage(event.target.value)} className={`${fieldClass} mt-1`}>
          {companyLanguage !== "en" && companyLanguage !== "am" ? <option value={companyLanguage}>{companyLanguage.toUpperCase()}</option> : null}
          <option value="en">English</option>
          <option value="am">አማርኛ</option>
        </select>
        <span className="mt-1 block text-xs text-zinc-400">{t("companyLanguageHint")}</span>
      </label>
      <label className="block text-sm text-zinc-500">
        {t("footerText")}
        <input value={form.footer} onChange={(event) => setForm({ ...form, footer: event.target.value })} className={`${fieldClass} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm text-zinc-500">
          {t("themeColor")}
          <input type="color" value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white p-1" />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("sidebarBackground")}
          <input type="color" value={form.sidebarBg} onChange={(event) => setForm({ ...form, sidebarBg: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white p-1" />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("sidebarText")}
          <input type="color" value={form.sidebarText} onChange={(event) => setForm({ ...form, sidebarText: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white p-1" />
        </label>
      </div>
      <label className="block text-sm text-zinc-500">
        {t("font")}
        <select
          value={form.font}
          onChange={(event) => setForm({ ...form, font: event.target.value as SystemSettings["font"] })}
          className={`${fieldClass} mt-1`}
        >
          {appFonts.map((font) => (
            <option key={font.id} value={font.id}>
              {font.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-600">
        <input type="checkbox" checked={taxDiscountEnabled} onChange={(event) => setTaxDiscountEnabled(event.target.checked)} />
        {t("useTaxDiscount")}
      </label>
      <label className="flex items-center gap-2 text-sm text-zinc-600">
        <input type="checkbox" checked={allowNegativeSale} onChange={(event) => setAllowNegativeSale(event.target.checked)} />
        {t("allowNegativeSale")}
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-zinc-500">
          {t("defaultCustomer")}
          <select value={defaultCustomerId} onChange={(event) => setDefaultCustomerId(event.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">{t("firstCustomer")}</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("defaultWarehouse")}
          <select value={defaultWarehouseId} onChange={(event) => setDefaultWarehouseId(event.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">{t("firstWarehouse")}</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-zinc-400">{t("companyPrintHint")}</p>
      <div className="space-y-3 border-t border-[#f0f0f0] pt-4">
        <h3 className="font-semibold text-zinc-800">{t("onlineSale")}</h3>
        <label className="block text-sm text-zinc-500">
          {t("onlineWarehouse")}
          <select value={saleWarehouseId} onChange={(event) => setSaleWarehouseId(event.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">{t("automaticWarehouse")}</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-zinc-500">
          {t("saleStatus")}
          <select value={saleStatus} onChange={(event) => setSaleStatus(event.target.value as SaleFulfillment)} className={`${fieldClass} mt-1`}>
            <option value="delivered">{t("delivered")}</option>
            <option value="pending">{t("pending")}</option>
            <option value="ordered">{t("ordered")}</option>
          </select>
        </label>
        <p className="text-xs text-zinc-400">{t("onlineSaleHint")}</p>
      </div>
      <div className="space-y-2">
        <p className="text-sm text-zinc-500">{t("logo")}</p>
        <div className="flex h-20 w-48 items-center justify-center rounded-md border border-dashed border-[#e6e6e6] bg-[#fafafa] p-2">
          {form.logo ? <img src={form.logo} alt={t("logo")} className="max-h-16 max-w-full object-contain" /> : <span className="text-xs text-zinc-400">{t("logo")}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer rounded-md border border-[#e6e6e6] px-3 py-2 text-sm text-zinc-600">
            {t("chooseLogo")}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                fitLogo(file).then((logo) => setForm({ ...form, logo }));
              }}
            />
          </label>
          {form.logo ? (
            <button type="button" className="rounded-md px-3 py-2 text-sm text-[#ef5350]" onClick={() => setForm({ ...form, logo: "" })}>
              {t("removeLogo")}
            </button>
          ) : null}
        </div>
      </div>
      {access.can("setting", "edit") ? (
        <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
          {t("save")}
        </button>
      ) : null}
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      {saved ? <p className="text-sm text-[#1f9d55]">{t("done")}</p> : null}
    </form>
  );
}

function PermissionTab() {
  const access = useAccess();
  const { t } = useAppearance();
  const groupsQuery = usePermissionGroups();
  const refresh = useInvalidate(queryKeys.permissionGroups);
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(groupsQuery.error, t("couldNotLoadSettings"));

  async function onDelete(group: PermissionGroup) {
    if (!(await confirmAction(`${t("delete")} ${group.name}?`, { title: t("roles"), confirmLabel: t("delete") }))) return;
    setActionError(null);
    try {
      await deletePermissionGroup(group.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("somethingWrong"));
    }
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <DataTable
        title={t("roles")}
        rows={groupsQuery.data ?? []}
        minWidth={640}
        getRowId={(group) => group.id}
        searchText={(group) => `${group.name} ${group.description}`}
        empty={t("noRolesYet")}
        columns={[
          { id: "name", header: t("role"), sortable: true, sortValue: (group) => group.name, cell: (group) => group.name },
          { id: "description", header: t("description"), cell: (group) => group.description },
          {
            id: "action",
            header: t("action"),
            cell: (group) =>
              group.id === "admin" ? (
                <span className="text-xs font-medium text-zinc-400">{t("ownerRole")}</span>
              ) : (
                <span className="inline-flex items-center gap-3">
                  {access.can("user-role", "edit") ? (
                    <ToolbarLink tone="blue" href={`/settings/permissions/${group.id}`}>
                      {t("edit")}
                    </ToolbarLink>
                  ) : null}
                  {access.can("user-role", "delete") && !group.builtIn ? (
                    <button type="button" className="text-sm text-[#ef5350]" onClick={() => void onDelete(group)}>
                      {t("delete")}
                    </button>
                  ) : null}
                </span>
              ),
          },
        ]}
        toolbar={() =>
          access.can("user-role", "create") ? (
            <ToolbarLink tone="purpleSolid" href="/settings/permissions/new">
              {t("create")}
            </ToolbarLink>
          ) : null
        }
      />
    </div>
  );
}

function fitLogo(file: File) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const scale = Math.min(1, 280 / image.width, 96 / image.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the logo"));
    };
    image.src = url;
  });
}

function CurrencyTab() {
  const access = useAccess();
  const { t } = useAppearance();
  const [rows, setRows] = useState<Currency[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");

  useEffect(() => {
    setRows(readCurrencies());
  }, []);

  function persist(next: Currency[]) {
    setRows(next);
    saveCurrencies(next);
  }

  return (
    <div className="space-y-4">
      <form
        className="grid gap-2 rounded-lg border border-[#ececec] bg-white p-4 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!code.trim() || !name.trim() || !symbol.trim()) return;
          persist([
            ...rows,
            { id: code.trim().toLowerCase(), code: code.trim().toUpperCase(), name: name.trim(), symbol: symbol.trim(), isDefault: rows.length === 0 },
          ]);
          setCode("");
          setName("");
          setSymbol("");
        }}
      >
        <input value={code} onChange={(event) => setCode(event.target.value)} placeholder={t("code")} className={fieldClass} />
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("name")} className={fieldClass} />
        <input value={symbol} onChange={(event) => setSymbol(event.target.value)} placeholder={t("symbol")} className={fieldClass} />
        {access.can("currency", "create") ? (
          <button type="submit" className="rounded-md bg-[var(--theme)] text-sm text-white">
            {t("addCurrency")}
          </button>
        ) : null}
      </form>
      <DataTable
        title={t("currencies")}
        rows={rows}
        minWidth={480}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.code} ${row.name} ${row.symbol}`}
        empty={t("noCurrenciesYet")}
        columns={[
          { id: "code", header: t("code"), cell: (row) => row.code },
          { id: "name", header: t("name"), cell: (row) => row.name },
          { id: "symbol", header: t("symbol"), cell: (row) => row.symbol },
          {
            id: "default",
            header: t("default"),
            cell: (row) => (
              <button
                type="button"
                disabled={!access.can("currency", "edit")}
                className={row.isDefault ? "text-sm font-medium text-[var(--theme)]" : "text-sm text-[#3b82f6] disabled:text-zinc-400"}
                onClick={() => persist(rows.map((item) => ({ ...item, isDefault: item.id === row.id })))}
              >
                {row.isDefault ? t("default") : t("makeDefault")}
              </button>
            ),
          },
        ]}
      />
    </div>
  );
}

function TelegramTab() {
  const access = useAccess();
  const { t } = useAppearance();
  const [config, setConfig] = useState<TelegramSettings>({ botToken: "", chats: [] });
  const [name, setName] = useState("");
  const [chatId, setChatId] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setConfig(readTelegramSettings());
  }, []);

  function persist(next: TelegramSettings) {
    setConfig(next);
    saveTelegramSettings(next);
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-3 rounded-lg border border-[#ececec] bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault();
          persist(config);
          setSaved(true);
        }}
      >
        <h2 className="font-semibold text-zinc-800">{t("telegramBot")}</h2>
        <label className="block text-sm text-zinc-500">
          {t("telegramBot")}
          <input
            value={config.botToken}
            onChange={(event) => {
              setSaved(false);
              setConfig({ ...config, botToken: event.target.value });
            }}
            placeholder="123456:ABC..."
            className={`${fieldClass} mt-1`}
          />
        </label>
        {access.can("setting", "edit") ? (
          <button type="submit" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white">
            {t("saveToken")}
          </button>
        ) : null}
        {saved ? <p className="text-sm text-[#1f9d55]">{t("telegramBotSaved")}</p> : null}
      </form>
      <form
        className="grid gap-2 rounded-lg border border-[#ececec] bg-white p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !chatId.trim()) return;
          const next: TelegramChat = { id: `tg-${Date.now()}`, name: name.trim(), chatId: chatId.trim(), enabled: true };
          persist({ ...config, chats: [...config.chats, next] });
          setName("");
          setChatId("");
        }}
      >
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("name")} className={fieldClass} />
        <input value={chatId} onChange={(event) => setChatId(event.target.value)} placeholder={t("chatId")} className={fieldClass} />
        {access.can("setting", "create") ? (
          <button type="submit" className="rounded-md bg-[var(--theme)] px-4 text-sm text-white">
            {t("addChat")}
          </button>
        ) : null}
      </form>
      <DataTable
        title={t("telegramNotifications")}
        rows={config.chats}
        minWidth={560}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.name} ${row.chatId}`}
        empty={t("noTelegramChatsYet")}
        columns={[
          { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
          { id: "chat", header: t("chatId"), sortable: true, sortValue: (row) => row.chatId, cell: (row) => row.chatId },
          {
            id: "enabled",
            header: t("status"),
            cell: (row) => (
              <button
                type="button"
                disabled={!access.can("setting", "edit")}
                className={row.enabled ? "text-sm font-medium text-[#1f9d55]" : "text-sm text-[#8a8a8a]"}
                onClick={() =>
                  persist({
                    ...config,
                    chats: config.chats.map((item) => (item.id === row.id ? { ...item, enabled: !item.enabled } : item)),
                  })
                }
              >
                {row.enabled ? t("enabled") : t("disabled")}
              </button>
            ),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) =>
              access.can("setting", "delete") ? (
                <button
                  type="button"
                  className="text-sm text-[#ef5350]"
                  onClick={() => persist({ ...config, chats: config.chats.filter((item) => item.id !== row.id) })}
                >
                  {t("delete")}
                </button>
              ) : (
                "—"
              ),
          },
        ]}
      />
    </div>
  );
}

type LocaleRow = { id: string; code: string; name: string; isDefault: boolean };
type TranslationRow = { id: string; key: string; value: string };

function LanguageTab() {
  const access = useAccess();
  const { language, setLanguage, colorMode, setColorMode, t } = useAppearance();
  const [locales, setLocales] = useState<string[]>(["en", "am"]);
  const [locale, setLocale] = useState(language || "en");
  const [localeRows, setLocaleRows] = useState<LocaleRow[]>([]);
  const [keys, setKeys] = useState<string[]>([]);
  const [defaults, setDefaults] = useState<{ en: Record<string, string>; am: Record<string, string> }>({ en: {}, am: {} });
  const [entries, setEntries] = useState<TranslationRow[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"create" | "update">("update");
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit = access.can("setting", "edit");

  async function loadLocaleRows(codes: string[], active: string) {
    const rows = await Promise.all(
      codes.map(async (code) => {
        try {
          const catalog = await i18nService.catalog(code);
          return {
            id: code,
            code,
            name: catalog.strings["__meta.name"] || code,
            isDefault: code === active,
          } satisfies LocaleRow;
        } catch {
          return { id: code, code, name: code, isDefault: code === active } satisfies LocaleRow;
        }
      }),
    );
    setLocaleRows(rows);
  }

  async function loadEntries(code: string, keyList: string[]) {
    try {
      const catalog = await i18nService.catalog(code);
      const rows = keyList
        .filter((key) => key !== "__meta.name")
        .map((key) => ({
          id: key,
          key,
          value: catalog.strings[key] ?? "",
        }));
      setEntries(rows);
    } catch {
      setEntries(keyList.map((key) => ({ id: key, key, value: "" })));
    }
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([i18nService.listLocales(), i18nService.keys()])
      .then(async ([nextLocales, payload]) => {
        if (cancelled) return;
        setLocales(nextLocales);
        setKeys(payload.keys);
        setDefaults(payload.defaults);
        await loadLocaleRows(nextLocales, language || "en");
      })
      .catch(() => {
        if (!cancelled) setLocales(["en", "am"]);
      });
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    if (!keys.length) return;
    void loadEntries(locale, keys);
  }, [locale, keys]);

  async function refreshLocales() {
    const next = await i18nService.listLocales();
    setLocales(next);
    await loadLocaleRows(next, language);
    await loadEntries(locale, keys);
  }

  async function onImport(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await i18nService.importFile(file, locale);
      setMessage(`Imported ${result.imported} strings for ${result.locales.join(", ")}.`);
      await refreshLocales();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import language file");
    } finally {
      setBusy(false);
    }
  }

  async function openEditor(mode: "create" | "update", code = locale) {
    setError(null);
    setMessage(null);
    setEditorMode(mode);
    setBusy(true);
    try {
      if (mode === "create") {
        setEditCode("");
        setEditName("");
        setDrafts(Object.fromEntries(keys.map((key) => [key, defaults.en[key] ?? ""])));
      } else {
        setEditCode(code);
        setLocale(code);
        const catalog = await i18nService.catalog(code);
        setEditName(catalog.strings["__meta.name"] ?? "");
        setDrafts(Object.fromEntries(keys.map((key) => [key, catalog.strings[key] ?? defaults.en[key] ?? ""])));
      }
      setEditorOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load translation keys");
    } finally {
      setBusy(false);
    }
  }

  async function saveEditor() {
    const code = (editorMode === "create" ? editCode : editCode || locale).trim().toLowerCase();
    if (!/^[a-z]{2,8}$/.test(code)) {
      setError("Use a short language code like en, am, or om.");
      return;
    }
    const missing = keys.filter((key) => !String(drafts[key] ?? "").trim());
    if (missing.length) {
      setError(`Fill every key. Missing ${missing.length}: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}`);
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const body = { strings: drafts, name: editName.trim() || undefined };
      if (editorMode === "create") await i18nService.createLocale({ locale: code, ...body });
      else await i18nService.upsertLocale(code, body);
      setLocale(code);
      setEditorOpen(false);
      setMessage(editorMode === "create" ? `Created language ${code}.` : `Updated language ${code}.`);
      if (language === code) setLanguage(code);
      await refreshLocales();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save language");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-[#ececec] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
        <h2 className="text-sm font-semibold text-[#222] dark:text-zinc-100">{t("theme")}</h2>
        <p className="mt-1 text-sm text-[#6b7280]">{t("switchTheme")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(["light", "dark", "system"] as ColorMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setColorMode(mode)}
              className={`rounded-md px-3 py-2 text-sm ${colorMode === mode ? "bg-[var(--theme)] text-white" : "border border-[#e6e6e6] text-[#4a4a4a] dark:border-white/15 dark:text-zinc-200"}`}
            >
              {t(mode)}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {canEdit ? (
          <button type="button" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white" disabled={busy || !keys.length} onClick={() => void openEditor("create")}>
            {t("createLanguage")}
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15"
          onClick={() => void i18nService.downloadKeysExcel().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Download failed"))}
        >
          {t("downloadKeys")}
        </button>
        <button
          type="button"
          className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15"
          onClick={() => void i18nService.downloadTemplate().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Download failed"))}
        >
          {t("downloadTemplate")}
        </button>
        {canEdit ? (
          <label className="cursor-pointer rounded-md border border-dashed border-[#d7dbe7] px-4 py-2 text-sm text-[#4a4a4a] dark:border-white/20 dark:text-zinc-200">
            <span>{busy ? t("importing") : t("import")}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void onImport(file);
              }}
            />
          </label>
        ) : null}
      </div>

      {message ? <p className="text-sm text-[#1f9d55]">{message}</p> : null}
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}

      <DataTable
        title={t("language")}
        rows={localeRows}
        minWidth={480}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.code} ${row.name}`}
        empty={busy ? t("loading") : t("noRecords")}
        columns={[
          { id: "code", header: t("code"), cell: (row) => row.code },
          { id: "name", header: t("name"), cell: (row) => row.name },
          {
            id: "default",
            header: t("activeLanguage"),
            cell: (row) => (
              <button
                type="button"
                className={row.isDefault ? "text-sm font-medium text-[var(--theme)]" : "text-sm text-[#3b82f6]"}
                onClick={() => {
                  setLanguage(row.code);
                  setLocale(row.code);
                  setLocaleRows((current) => current.map((item) => ({ ...item, isDefault: item.code === row.code })));
                  setMessage(`Active language set to ${row.code}.`);
                }}
              >
                {row.isDefault ? t("activeLanguage") : t("useLanguage")}
              </button>
            ),
          },
          {
            id: "action",
            header: t("action"),
            cell: (row) => (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="text-sm text-[#3b82f6]" onClick={() => setLocale(row.code)}>
                  {t("view")}
                </button>
                {canEdit ? (
                  <button type="button" className="text-sm text-[#3b82f6]" disabled={busy} onClick={() => void openEditor("update", row.code)}>
                    {t("edit")}
                  </button>
                ) : null}
              </div>
            ),
          },
        ]}
      />

      <DataTable
        title={`${t("translationKeys")} (${locale})`}
        rows={entries}
        minWidth={560}
        getRowId={(row) => row.id}
        searchText={(row) => `${row.key} ${row.value}`}
        empty={busy ? t("loading") : t("noRecords")}
        columns={[
          {
            id: "key",
            header: t("key"),
            sortable: true,
            sortValue: (row) => row.key,
            cell: (row) => <span className="font-mono text-xs text-[#3b82f6]">{row.key}</span>,
          },
          {
            id: "value",
            header: t("value"),
            sortable: true,
            sortValue: (row) => row.value,
            cell: (row) => row.value || "—",
          },
        ]}
      />

      {editorOpen ? (
        <section className="rounded-lg border border-[#ececec] bg-white p-4 dark:border-white/10 dark:bg-[#171a22]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#222] dark:text-zinc-100">{editorMode === "create" ? t("createLanguage") : t("updateLanguage")}</h2>
              <p className="mt-1 text-sm text-[#6b7280]">{t("fillEveryKey")}</p>
            </div>
            <button type="button" className="rounded-md border border-[#e6e6e6] px-3 py-1.5 text-sm dark:border-white/15" onClick={() => setEditorOpen(false)}>
              {t("close")}
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {editorMode === "create" ? (
              <label className="block text-sm text-zinc-500">
                {t("languageCode")}
                <input value={editCode} onChange={(event) => setEditCode(event.target.value)} placeholder="om" className={`${fieldClass} mt-1`} />
              </label>
            ) : (
              <label className="block text-sm text-zinc-500">
                {t("languageCode")}
                <input value={editCode} disabled className={`${fieldClass} mt-1 opacity-70`} />
              </label>
            )}
            <label className="block text-sm text-zinc-500">
              {t("languageName")}
              <input value={editName} onChange={(event) => setEditName(event.target.value)} placeholder="Afaan Oromo" className={`${fieldClass} mt-1`} />
            </label>
          </div>
          <div className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto rounded-md border border-[#ececec] p-3 dark:border-white/10">
            <p className="text-xs font-medium tracking-wide text-[#8a8a8a] uppercase">
              {t("translationKeys")} ({keys.length})
            </p>
            {keys.map((key) => (
              <label key={key} className="block text-sm text-zinc-500">
                <span className="font-mono text-xs text-[#3b82f6]">{key}</span>
                <span className="mt-0.5 block text-[11px] text-[#9a9a9a]">
                  en: {defaults.en[key] ?? "—"} · am: {defaults.am[key] ?? "—"}
                </span>
                <input
                  value={drafts[key] ?? ""}
                  onChange={(event) => setDrafts((current) => ({ ...current, [key]: event.target.value }))}
                  className={`${fieldClass} mt-1`}
                />
              </label>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white" disabled={busy} onClick={() => void saveEditor()}>
              {busy ? t("saving") : t("save")}
            </button>
            <button type="button" className="rounded-md border border-[#e6e6e6] px-4 py-2 text-sm dark:border-white/15" onClick={() => setEditorOpen(false)}>
              {t("cancel")}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

