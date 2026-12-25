"use client";

import { useMutation } from "@tanstack/react-query";
import { confirmAction } from "@/components/confirm-dialog";
import { DataTable, ToolbarLink } from "@/components/data-table";
import { ErrorLine, RowButton } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import { deletePermissionGroup } from "@/lib/api";
import { useT } from "@/lib/appearance";
import type { PermissionGroup } from "@/lib/preferences";
import { errorText, queryKeys, useInvalidate, usePermissionGroups } from "@/lib/queries";

export function PermissionTab() {
  const access = useAccess();
  const t = useT();
  const groupsQuery = usePermissionGroups();
  const refresh = useInvalidate(queryKeys.permissionGroups);
  const { mutate: remove, error: removeError } = useMutation({ mutationFn: deletePermissionGroup, onSuccess: refresh });
  const error = errorText(removeError, t("somethingWrong")) ?? errorText(groupsQuery.error, t("couldNotLoadSettings"));

  async function onDelete(group: PermissionGroup) {
    if (!(await confirmAction(`${t("delete")} ${group.name}?`, { title: t("roles"), confirmLabel: t("delete") }))) return;
    remove(group.id);
  }

  return (
    <div className="space-y-4">
      <ErrorLine>{error}</ErrorLine>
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
                    <RowButton danger onClick={() => void onDelete(group)}>
                      {t("delete")}
                    </RowButton>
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
