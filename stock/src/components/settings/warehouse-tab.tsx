"use client";

import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, type FormEvent } from "react";
import { create } from "zustand";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, PlusIcon, ToolbarButton, type DataColumn } from "@/components/data-table";
import { ErrorLine, Field, fieldClass, primaryButton, RowButton } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import { createWarehouse, deleteWarehouse, updateWarehouse, type Person, type Warehouse } from "@/lib/api";
import { useT } from "@/lib/appearance";
import { errorText, queryKeys, useInvalidate, usePeople, useWarehouses } from "@/lib/queries";
import { ModalLayer } from "@/components/modal-layer";

/** The warehouse in the form, "new" for an empty form, or null while it is closed. */
const useEditor = create<{ editing: Warehouse | "new" | null }>()(() => ({ editing: null }));
const edit = (editing: Warehouse | "new" | null) => useEditor.setState({ editing });
const addNew = () => edit("new");
const close = () => edit(null);

const rowId = (warehouse: Warehouse) => warehouse.id;
const noUsers: Person[] = [];
const noWarehouses: Warehouse[] = [];

const worksIn = (user: Person, warehouse: Warehouse) =>
  user.allWarehouses || user.warehouseIds?.includes(warehouse.id) || user.warehouseId === warehouse.id;

export function WarehouseTab() {
  const access = useAccess();
  const t = useT();
  const warehousesQuery = useWarehouses();
  const usersQuery = usePeople("user");
  const refresh = useInvalidate(queryKeys.warehouses);
  const openForm = useSearchParams().get("action") === "create";
  const canCreate = access.can("setting", "create");
  const canEdit = access.can("setting", "edit");
  const canDelete = access.can("setting", "delete");
  const warehouses = warehousesQuery.data ?? noWarehouses;
  const users = usersQuery.data ?? noUsers;

  const { mutate: remove, error: removeError } = useMutation({ mutationFn: deleteWarehouse, onSuccess: refresh });
  const error = errorText(removeError, t("somethingWrong")) ?? errorText(warehousesQuery.error ?? usersQuery.error, t("couldNotLoadSettings"));

  // Older links open the form straight away.
  useEffect(() => {
    if (openForm && canCreate) addNew();
    return close;
  }, [openForm, canCreate]);

  const staff = useMemo(
    () =>
      new Map(
        warehouses.map((warehouse) => [
          warehouse.id,
          users
            .filter((user) => worksIn(user, warehouse))
            .map((user) => user.name)
            .join(", "),
        ]),
      ),
    [warehouses, users],
  );

  const onDelete = useCallback(
    async (warehouse: Warehouse) => {
      const sure = await confirmAction(`${t("delete")} ${warehouse.name}?`, { title: t("warehouses"), confirmLabel: t("delete") });
      if (sure) remove(warehouse.id);
    },
    [remove, t],
  );

  const columns = useMemo<DataColumn<Warehouse>[]>(
    () => [
      { id: "name", header: t("name"), sortable: true, sortValue: (row) => row.name, cell: (row) => row.name },
      { id: "phone", header: t("phone"), cell: (row) => row.phone ?? "—" },
      { id: "email", header: t("email"), cell: (row) => row.email ?? "—" },
      { id: "city", header: t("city"), cell: (row) => row.city ?? "—" },
      { id: "country", header: t("country"), cell: (row) => row.country ?? "—" },
      { id: "zip", header: t("zipCode"), cell: (row) => row.zipCode ?? "—" },
      {
        id: "users",
        header: t("assignedUsers"),
        sortable: true,
        sortValue: (row) => staff.get(row.id) ?? "",
        cell: (row) => staff.get(row.id) || "—",
      },
      {
        id: "action",
        header: t("action"),
        cell: (row) => (
          <span className="inline-flex items-center gap-3">
            {canEdit ? <RowButton onClick={() => edit(row)}>{t("edit")}</RowButton> : null}
            {canDelete ? (
              <RowButton danger onClick={() => void onDelete(row)}>
                {t("delete")}
              </RowButton>
            ) : null}
          </span>
        ),
      },
    ],
    [canDelete, canEdit, onDelete, staff, t],
  );

  const searchText = useCallback(
    (row: Warehouse) => [row.name, row.phone, row.email, row.city, row.country, staff.get(row.id)].join(" "),
    [staff],
  );

  return (
    <div className="space-y-4">
      <ErrorLine>{error}</ErrorLine>
      <WarehouseForm onSaved={refresh} />
      <DataTable
        rows={warehouses}
        minWidth={860}
        getRowId={rowId}
        searchText={searchText}
        empty={warehousesQuery.isPending ? t("loading") : t("noWarehousesYet")}
        columns={columns}
        toolbar={() =>
          canCreate ? (
            <ToolbarButton tone="purpleSolid" onClick={addNew}>
              <PlusIcon /> {t("createWarehouse")}
            </ToolbarButton>
          ) : null
        }
      />
    </div>
  );
}

const WarehouseForm = memo(function WarehouseForm({ onSaved }: { onSaved: () => Promise<unknown> }) {
  const t = useT();
  const editing = useEditor((state) => state.editing);
  if (!editing) return null;
  const draft = editing === "new" ? null : editing;
  return (
    <ModalLayer>
      <section role="dialog" aria-modal="true" aria-label={draft ? t("edit") : t("createWarehouse")} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-zinc-800">{draft ? t("edit") : t("createWarehouse")}</h2>
          <button type="button" className="text-sm text-zinc-400" onClick={close}>
            {t("close")}
          </button>
        </div>
        <WarehouseFields key={draft?.id ?? "new"} draft={draft} onSaved={onSaved} />
      </section>
    </ModalLayer>
  );
});

function WarehouseFields({ draft, onSaved }: { draft: Warehouse | null; onSaved: () => Promise<unknown> }) {
  const t = useT();
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const text = (name: string) => String(form.get(name) ?? "").trim() || null;
      const body = {
        name: text("name") ?? "",
        phone: text("phone"),
        email: text("email"),
        country: text("country"),
        city: text("city"),
        zipCode: text("zipCode"),
      };
      return draft ? updateWarehouse(draft.id, body) : createWarehouse(body);
    },
    onSuccess: async () => {
      await onSaved();
      close();
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <ErrorLine>{errorText(save.error, t("couldNotCreateWarehouse"))}</ErrorLine>
      <Field label={t("name")}>
        <input name="name" required autoFocus defaultValue={draft?.name ?? ""} className={fieldClass} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("phone")}>
        <input name="phone" defaultValue={draft?.phone ?? ""} className={fieldClass} />
      </Field>
        <Field label={t("email")}>
        <input name="email" type="email" defaultValue={draft?.email ?? ""} className={fieldClass} />
      </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("country")}>
          <input name="country" defaultValue={draft?.country ?? ""} className={fieldClass} />
        </Field>
        <Field label={t("city")}>
          <input name="city" defaultValue={draft?.city ?? ""} className={fieldClass} />
        </Field>
        <Field label={t("zipCode")}>
        <input name="zipCode" defaultValue={draft?.zipCode ?? ""} className={fieldClass} />
      </Field>
      </div>
      <button type="submit" disabled={save.isPending} className={primaryButton}>
        {save.isPending ? t("saving") : t("saveWarehouse")}
      </button>
    </form>
  );
}
