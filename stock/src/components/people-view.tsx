"use client";

import { FormEvent, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { BankPaymentFields } from "@/components/bank-payment-fields";
import { CloseIcon, DataTable, FileIcon, FilterIcon, RowAction, ToolbarButton } from "@/components/data-table";
import { FilterDrawer, drawerFieldClass } from "@/components/filter-drawer";
import { ImportModal } from "@/components/import-modal";
import {
  Bank,
  ImportResult,
  PaymentMethod,
  Person,
  PersonRole,
  createPerson,
  deletePerson,
  importPeople,
  money,
  payDue,
  payReturnDue,
  setPersonActive,
  updatePerson,
  withPayslip,
} from "@/lib/api";
import { downloadExcel, printTable } from "@/lib/export";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { Switch } from "@/components/ui/switch";
import { AccountHistory } from "@/components/account-history";
import { confirmAction } from "@/components/confirm-dialog";
import { errorText, queryKeys, useBanks, useInvalidate, usePeople, usePermissionGroups, useWarehouses } from "@/lib/queries";

function roleFromParams(value: string | null): PersonRole {
  if (value === "customer" || value === "user" || value === "supplier") return value;
  return "supplier";
}

/** A staff record carries a login and a role, so changing one takes the user-role permission as well. */
function mayManagePeople(access: ReturnType<typeof useAccess>, role: PersonRole, action: "create" | "edit" | "delete") {
  return access.can("people", action) && (role !== "user" || access.can("user-role", action));
}

export function PeopleView() {
  const access = useAccess();
  const client = useQueryClient();
  const { t } = useAppearance();
  const router = useRouter();
  const params = useSearchParams();
  const roleParam = params.get("role");
  const actionParam = params.get("action");
  const role = roleFromParams(roleParam);
  const can = (action: "create" | "edit" | "delete") => mayManagePeople(access, role, action);
  const peopleQuery = usePeople(role);
  // Roles and warehouses belong to staff, and bank accounts to the payments of the others.
  const staff = role === "user";
  const groupsQuery = usePermissionGroups(staff);
  const warehousesQuery = useWarehouses(staff);
  const banksQuery = useBanks(!staff);
  const refresh = useInvalidate(queryKeys.people(role));
  const groups = groupsQuery.data ?? [];
  const people = peopleQuery.data ?? [];
  const warehouses = warehousesQuery.data ?? [];
  const banks = banksQuery.data ?? [];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [telegramUsername, setTelegramUsername] = useState("");
  const [password, setPassword] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const emptyFilter = { name: "", phone: "", email: "" };
  const [draft, setDraft] = useState(emptyFilter);
  const [applied, setApplied] = useState(emptyFilter);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [payer, setPayer] = useState<{ person: Person; mode: "due" | "return" } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? errorText(peopleQuery.error, t("couldNotLoadPeople"));

  useEffect(() => {
    if (roleParam === "supplier" || roleParam === "customer" || roleParam === "user") return;
    router.replace(`/people?role=supplier`);
  }, [roleParam, router]);

  useEffect(() => {
    setEditing(null);
    setTelegramUsername("");
    setPassword("");
    setActionError(null);
    setOpen(actionParam === "create" && mayManagePeople(access, role, "create"));
  }, [roleParam, actionParam]);

  function load() {
    setActionError(null);
    void refresh();
  }

  function openCreate() {
    setEditing(null);
    setTelegramUsername("");
    setPassword("");
    setActionError(null);
    setOpen(true);
  }

  function openEdit(person: Person) {
    if (person.owner) return;
    setEditing(person);
    setTelegramUsername(person.telegramUsername ?? "");
    setPassword("");
    setActionError(null);
    setOpen(true);
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const allWarehouses = role === "user" && form.get("allWarehouses") === "on";
    const warehouseIds = role === "user" ? form.getAll("warehouseIds").map(String) : [];
    const email = String(form.get("email") ?? "").trim();
    const permissionGroupId = String(form.get("permissionGroupId") ?? "").trim();
    const nextPassword = password.trim();
    const nextTelegram = telegramUsername.trim() || null;
    if (!name) {
      setActionError(t("nameRequired"));
      return;
    }
    if (role === "user") {
      if (!email) {
        setActionError(t("emailRequiredForUser"));
        return;
      }
      if (!permissionGroupId) {
        setActionError(t("choosePermissionGroupError"));
        return;
      }
      if (!editing && !nextPassword) {
        setActionError(t("passwordRequiredError"));
        return;
      }
      if (nextPassword && nextPassword.length < 8) {
        setActionError(t("passwordMinLength"));
        return;
      }
      if (!allWarehouses && warehouseIds.length === 0) {
        setActionError(t("assignAtLeastOneWarehouse"));
        return;
      }
    }
    try {
      const body = {
        name,
        phone: String(form.get("phone") ?? "") || null,
        email: email || null,
        telegramUsername: role === "user" ? nextTelegram : null,
        password: role === "user" && nextPassword ? nextPassword : null,
        allWarehouses,
        warehouseIds,
        warehouseId: warehouseIds[0] ?? null,
        permissionGroupId: role === "user" ? permissionGroupId || null : null,
      };
      if (editing) await updatePerson(editing.id, body);
      else await createPerson({ role, ...body });
      event.currentTarget.reset();
      setEditing(null);
      setTelegramUsername("");
      setPassword("");
      setOpen(false);
      load();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("somethingWrong"));
    }
  }

  async function onDelete(person: Person) {
    if (!(await confirmAction(`${t("delete")} ${person.name}?`, { title: t("deletePersonTitle"), confirmLabel: t("delete") }))) return;
    try {
      await deletePerson(person.id);
      await refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("somethingWrong"));
    }
  }

  const [switching, setSwitching] = useState<string | null>(null);

  async function onToggle(person: Person) {
    const active = person.active === false;
    const sure = await confirmAction(t(active ? "enableAccountBody" : "disableAccountBody").replace("{name}", person.name), {
      title: t(active ? "enableAccountTitle" : "disableAccountTitle"),
      confirmLabel: t(active ? "enableAccountConfirm" : "disableAccountConfirm"),
    });
    if (!sure) return;
    setSwitching(person.id);
    setActionError(null);
    try {
      await setPersonActive(person.id, active);
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["audit-logs"] })]);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t("somethingWrong"));
    } finally {
      setSwitching(null);
    }
  }

  const label =
    role === "supplier" ? t("suppliers") : role === "customer" ? t("customers") : role === "user" ? t("users") : t("people");
  const visible = people.filter((person) => {
    if (applied.name && !person.name.toLowerCase().includes(applied.name.toLowerCase())) return false;
    if (applied.phone && !(person.phone ?? "").toLowerCase().includes(applied.phone.toLowerCase())) return false;
    if (applied.email && !(person.email ?? "").toLowerCase().includes(applied.email.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-zinc-800">{label}</h1>
        {can("create") ? (
          <ToolbarButton
            tone="purpleSolid"
            onClick={() => {
              if (open && !editing) {
                setOpen(false);
                return;
              }
              openCreate();
            }}
          >
            {t("create")}
          </ToolbarButton>
        ) : null}
      </div>
      {error ? <p className="text-sm text-rose-500">{error}</p> : null}
      <FilterDrawer
        open={filterOpen}
        title={t("filterTopic").replace("{topic}", label.toLowerCase())}
        onClose={() => setFilterOpen(false)}
        onFilter={() => {
          setApplied(draft);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraft(emptyFilter);
          setApplied(emptyFilter);
        }}
      >
        <label className="block text-sm text-zinc-500">
          {t("name")}
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={drawerFieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("phone")}
          <input value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} className={drawerFieldClass} />
        </label>
        <label className="block text-sm text-zinc-500">
          {t("email")}
          <input value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} className={drawerFieldClass} />
        </label>
      </FilterDrawer>
      {open ? (
        <form key={editing?.id ?? "create"} onSubmit={onSave} className="grid gap-3 rounded-2xl bg-white p-4 sm:grid-cols-2">
          {editing ? (
            <p className="col-span-full text-sm font-medium text-zinc-700">
              {role === "user" ? t("editUser") : t("edit")} · {editing.name}
            </p>
          ) : null}
          <label className="block text-sm text-zinc-500">
            {t("name")} *
            <input name="name" required defaultValue={editing?.name ?? ""} placeholder={t("name")} className={`${fieldClass} mt-1 w-full`} />
          </label>
          <label className="block text-sm text-zinc-500">
            {t("phone")}
            <input name="phone" defaultValue={editing?.phone ?? ""} placeholder={t("phone")} className={`${fieldClass} mt-1 w-full`} />
          </label>
          <label className="block text-sm text-zinc-500">
            {t("email")}
            {role === "user" ? " *" : ""}
            <input
              name="email"
              type="email"
              required={role === "user"}
              defaultValue={editing?.email ?? ""}
              placeholder={t("email")}
              className={`${fieldClass} mt-1 w-full`}
            />
          </label>
          {role === "user" ? (
            <>
              <label className="block text-sm text-zinc-500">
                {t("password")}
                {!editing ? " *" : ""}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required={!editing}
                  minLength={editing ? undefined : 8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={editing ? t("passwordOptionalHint") : t("passwordRequiredHint")}
                  className={`${fieldClass} mt-1 w-full`}
                />
              </label>
              <label className="block text-sm text-zinc-500">
                {t("telegramUsername")}
                <input
                  name="telegramUsername"
                  value={telegramUsername}
                  onChange={(event) => setTelegramUsername(event.target.value)}
                  placeholder="@username"
                  className={`${fieldClass} mt-1 w-full`}
                />
                <span className="mt-1 block text-xs text-zinc-400">{t("telegramUsernameHint")}</span>
              </label>
              <label className="block text-sm text-zinc-500 sm:col-span-2">
                {t("permissionGroup")} *
                <select
                  name="permissionGroupId"
                  required
                  key={groupsQuery.isPending ? "loading" : "ready"}
                  defaultValue={editing?.permissionGroupId ?? ""}
                  className={`${fieldClass} mt-1`}
                >
                  <option value="">{t("choosePermissionGroup")}</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="space-y-2 rounded-md border border-[#e6e6e6] p-3 text-sm sm:col-span-2">
                <legend className="px-1 text-zinc-500">{t("warehouses")} *</legend>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="allWarehouses" defaultChecked={Boolean(editing?.allWarehouses)} />
                  {t("allWarehouses")}
                </label>
                {warehouses.map((warehouse) => (
                  <label key={warehouse.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="warehouseIds"
                      value={warehouse.id}
                      defaultChecked={!editing?.allWarehouses && (editing?.warehouseIds ?? []).includes(warehouse.id)}
                    />
                    {warehouse.name}
                  </label>
                ))}
                <p className="text-xs text-zinc-400">{t("assignWarehouseHint")}</p>
              </fieldset>
            </>
          ) : null}
          <div className="col-span-full flex flex-wrap gap-2">
            <button type="submit" className="h-10 rounded-md bg-[var(--theme)] px-4 text-sm text-white">
              {t("saveRole").replace("{role}", label.slice(0, -1).toLowerCase())}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setEditing(null);
              }}
              className="h-10 px-3 text-sm text-zinc-500"
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      ) : null}
      <DataTable
        rows={visible}
        getRowId={(person) => person.id}
        searchText={(person) =>
          `${person.name} ${person.phone ?? ""} ${person.email ?? ""} ${person.telegramUsername ?? ""} ${person.warehouseName ?? ""}`
        }
        empty={t("noRoleYet").replace("{role}", label.toLowerCase())}
        columns={[
          {
            id: "name",
            header: t("name"),
            sortable: true,
            sortValue: (person) => person.name,
            cell: (person) => (
              <span className="inline-flex items-center gap-2">
                {person.name}
                {person.owner ? (
                  <span className="rounded bg-[color-mix(in_srgb,var(--theme)_14%,white)] px-1.5 py-0.5 text-xs font-medium text-[var(--theme)]">
                    {t("owner")}
                  </span>
                ) : null}
              </span>
            ),
          },
          { id: "phone", header: t("phone"), sortable: true, sortValue: (person) => person.phone ?? "", cell: (person) => person.phone ?? "—" },
          { id: "email", header: t("email"), sortable: true, sortValue: (person) => person.email ?? "", cell: (person) => person.email ?? "—" },
          ...(role === "user"
            ? [
                {
                  id: "telegram",
                  header: t("telegramUsername"),
                  sortable: true,
                  sortValue: (person: Person) => person.telegramUsername ?? "",
                  cell: (person: Person) => (person.telegramUsername ? `@${person.telegramUsername}` : "—"),
                },
                {
                  id: "warehouse",
                  header: t("warehouse"),
                  sortable: true,
                  sortValue: (person: Person) => person.warehouseName ?? "",
                  cell: (person: Person) => person.warehouseName ?? "—",
                },
                {
                  id: "group",
                  header: t("permissionGroup"),
                  sortable: true,
                  sortValue: (person: Person) => groups.find((group) => group.id === person.permissionGroupId)?.name ?? "",
                  cell: (person: Person) => groups.find((group) => group.id === person.permissionGroupId)?.name ?? "—",
                },
                {
                  id: "account",
                  header: t("accountStatus"),
                  sortable: true,
                  sortValue: (person: Person) => (person.active === false ? 0 : 1),
                  cell: (person: Person) => (
                    <span className="inline-flex items-center gap-2">
                      {person.owner || person.id === access.actorId || !access.can("user-role", "edit") ? null : (
                        <Switch
                          checked={person.active !== false}
                          disabled={switching === person.id}
                          onCheckedChange={() => void onToggle(person)}
                          aria-label={t("toggleAccount").replace("{name}", person.name)}
                        />
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${person.active === false ? "bg-rose-500/10 text-rose-600" : "bg-emerald-500/10 text-emerald-600"}`}>
                        {t(person.active === false ? "accountDisabled" : "accountActive")}
                      </span>
                    </span>
                  ),
                },
              ]
            : [
                {
                  id: "due",
                  header: t("paymentDue"),
                  sortable: true,
                  sortValue: (person: Person) => person.due,
                  cell: (person: Person) => money(person.due),
                },
                {
                  id: "returnDue",
                  header: role === "supplier" ? t("purchaseReturnDue") : t("salesReturnDue"),
                  sortable: true,
                  sortValue: (person: Person) => person.returnDue ?? 0,
                  cell: (person: Person) => money(person.returnDue ?? 0),
                },
              ]),
          {
            id: "action",
            header: t("action"),
            cell: (person) => (
              <span className="inline-flex items-center gap-2">
                {role !== "user" && person.due > 0 && access.can("people", "edit") ? (
                  <ToolbarButton tone="blue" onClick={() => setPayer({ person, mode: "due" })}>
                    {t("payAllDue")}
                  </ToolbarButton>
                ) : null}
                {role !== "user" && (person.returnDue ?? 0) > 0 && access.can("people", "edit") ? (
                  <ToolbarButton tone="green" onClick={() => setPayer({ person, mode: "return" })}>
                    {t("payAllReturnDue")}
                  </ToolbarButton>
                ) : null}
                {can("edit") && !person.owner ? (
                  <ToolbarButton tone="blue" onClick={() => openEdit(person)}>
                    {t("edit")}
                  </ToolbarButton>
                ) : null}
                {can("delete") && !person.owner ? (
                  <RowAction tone="red" label={t("delete")} onClick={() => onDelete(person)}>
                    <CloseIcon />
                  </RowAction>
                ) : null}
              </span>
            ),
          },
        ]}
        toolbar={(filtered) => (
          <>
            <ToolbarButton tone="blue" onClick={() => setFilterOpen(true)}>
              <FilterIcon /> {t("filter")}
            </ToolbarButton>
            {role !== "user" && access.can("people", "create") ? (
              <>
                <ToolbarButton
                  tone="green"
                  onClick={() =>
                    printTable(
                      label,
                      [
                        t("name"),
                        t("phone"),
                        t("email"),
                        t("paymentDue"),
                        role === "supplier" ? t("purchaseReturnDue") : t("salesReturnDue"),
                      ],
                      filtered.map((person) => [person.name, person.phone ?? "", person.email ?? "", person.due.toFixed(2), (person.returnDue ?? 0).toFixed(2)]),
                    )
                  }
                >
                  <FileIcon /> {t("pdf")}
                </ToolbarButton>
                <ToolbarButton
                  tone="red"
                  onClick={() =>
                    downloadExcel(
                      `${role}s.xls`,
                      [
                        t("name"),
                        t("phone"),
                        t("email"),
                        t("paymentDue"),
                        role === "supplier" ? t("purchaseReturnDue") : t("salesReturnDue"),
                      ],
                      filtered.map((person) => [person.name, person.phone ?? "", person.email ?? "", person.due.toFixed(2), (person.returnDue ?? 0).toFixed(2)]),
                    )
                  }
                >
                  <FileIcon /> {t("excel")}
                </ToolbarButton>
                <ToolbarButton
                  tone="blueSolid"
                  onClick={() => {
                    setImportResult(null);
                    setImportOpen(true);
                  }}
                >
                  {t("importRole").replace("{role}", label.toLowerCase())}
                </ToolbarButton>
              </>
            ) : null}
          </>
        )}
      />
      {role === "user" && access.can("user-role", "view") ? <AccountHistory /> : null}
      {role !== "user" ? (
        <ImportModal
          open={importOpen}
          title={t("importRole").replace("{role}", label.toLowerCase())}
          fields={[
            { name: "name", required: true, hint: "must not exist already" },
            { name: "phone", required: false },
            { name: "email", required: false },
          ]}
          sampleName={`${role}s-sample.csv`}
          sampleCsv={"name,phone,email\nSample person,0911000000,sample@example.com\n"}
          pending={importing}
          result={importResult}
          onClose={() => setImportOpen(false)}
          onImport={(file) => {
            setImporting(true);
            setActionError(null);
            importPeople(role, file)
              .then((result) => {
                setImportResult(result);
                setImporting(false);
                load();
              })
              .catch((cause: unknown) => {
                setActionError(cause instanceof Error ? cause.message : t("couldNotImport"));
                setImporting(false);
              });
          }}
        />
      ) : null}
      {payer ? (
        <PayDueDialog
          person={payer.person}
          mode={payer.mode}
          banks={banks}
          onClose={() => setPayer(null)}
          onPaid={() => {
            setPayer(null);
            load();
          }}
        />
      ) : null}
    </div>
  );
}

function PayDueDialog({
  person,
  mode,
  banks,
  onClose,
  onPaid,
}: {
  person: Person;
  mode: "due" | "return";
  banks: Bank[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const { t } = useAppearance();
  const due = mode === "return" ? person.returnDue ?? 0 : person.due;
  const [amount, setAmount] = useState(due);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [bankId, setBankId] = useState(banks[0]?.id ?? "");
  const [payslip, setPayslip] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const remaining = Math.max(0, Math.round((due - (Number.isFinite(amount) ? amount : 0)) * 100) / 100);
  const title = mode === "return" ? t("payAllReturnDueTitle") : t("payAllDue");

  async function save() {
    if (!Number.isFinite(amount) || amount <= 0 || amount - due > 0.001) {
      setError(t("invalidPaymentAmount"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const body = await withPayslip(method, payslip, { amount, paymentMethod: method, bankId: method === "bank" ? bankId : null });
      if (mode === "return") await payReturnDue(person.id, body);
      else await payDue(person.id, body);
      onPaid();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotRecordPayment"));
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4">
      <section className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
        <h2 className="font-semibold text-[#222]">{title} · {person.name}</h2>
        <p className="mt-1 text-[#222]">{t("payDueHint").replace("{amount}", money(due))}</p>
        {error ? <p className="mt-3 text-rose-500">{error}</p> : null}
        <div className="mt-4 grid gap-3">
          <label className="block text-[#222]">
            {t("amount")}
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={due}
              value={amount}
              onChange={(event) => setAmount(Number(event.target.value))}
              className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] px-3 text-[#222]"
            />
          </label>
          <p className="text-[#222]">
            {t("remaining")} {money(remaining)}
          </p>
          <label className="block text-[#222]">
            {t("method")}
            <select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)} className="mt-1 h-10 w-full rounded-md border border-[#e6e6e6] px-3">
              <option value="cash">{t("cash")}</option>
              <option value="bank">{t("bank")}</option>
            </select>
          </label>
          {method === "bank" ? <BankPaymentFields banks={banks} bankId={bankId} onBankId={setBankId} onFile={setPayslip} /> : null}
          <div className="flex gap-2">
            <ToolbarButton tone="purpleSolid" disabled={pending} onClick={save}>
              {pending ? t("saving") : title}
            </ToolbarButton>
            <button type="button" onClick={onClose} className="text-sm text-[#8a8a8a]">
              {t("cancel")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

const fieldClass = "h-10 rounded-md border border-zinc-200 px-3 text-sm";
