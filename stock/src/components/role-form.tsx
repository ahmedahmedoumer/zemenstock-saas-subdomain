"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { useAppearance } from "@/lib/appearance";
import {
  PermissionMap,
  blankPermissions,
  permissionCatalog,
  readPermissionGroups,
  savePermissionGroups,
} from "@/lib/preferences";

const fieldClass = "mt-1 h-10 w-full rounded-md border border-[#e6e6e6] bg-white px-3 text-sm outline-none focus:border-[#b9cdfb]";

const moduleKey: Record<string, string> = {
  dashboard: "dashboard",
  profit: "perm.profit",
  "view-others": "perm.viewOthers",
  products: "products",
  adjustment: "adjustment",
  quotations: "quotations",
  purchases: "purchases",
  "purchase-return": "purchasesReturn",
  sales: "sales",
  "sales-return": "salesReturn",
  transfer: "transfer",
  expenses: "expenses",
  accounting: "accounting",
  people: "people",
  hrm: "hrm",
  "user-role": "perm.userRole",
  unit: "perm.unit",
  currency: "currency",
  setting: "perm.setting",
  store: "store",
  sms: "sms",
  reports: "reports",
};

export function RoleForm({ roleId }: { roleId?: string }) {
  const router = useRouter();
  const { t } = useAppearance();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [permissions, setPermissions] = useState<PermissionMap>(blankPermissions(false));
  const [missing, setMissing] = useState(false);
  const [ready, setReady] = useState(!roleId);

  useEffect(() => {
    if (!roleId) return;
    const group = readPermissionGroups().find((item) => item.id === roleId);
    if (!group) {
      setMissing(true);
      setReady(true);
      return;
    }
    setName(group.name);
    setDescription(group.description);
    setPermissions(group.permissions);
    setReady(true);
  }, [roleId]);

  function toggle(moduleId: string, action: keyof PermissionMap[string]) {
    setPermissions((current) => ({
      ...current,
      [moduleId]: { ...current[moduleId], [action]: !current[moduleId][action] },
    }));
  }

  function moduleLabel(id: string, fallback: string) {
    const key = moduleKey[id];
    return key ? t(key) : fallback;
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const groups = readPermissionGroups();
    const next = { id: roleId ?? `role-${Date.now()}`, name: trimmed, description: description.trim(), permissions };
    savePermissionGroups(roleId ? groups.map((group) => (group.id === roleId ? next : group)) : [...groups, next]);
    router.push("/settings?tab=permissions");
    router.refresh();
  }

  if (!ready) return <p className="text-sm text-zinc-400">{t("loadingRole")}</p>;
  if (roleId === "admin") {
    return (
      <section className="rounded-2xl border border-[#ececec] bg-white px-6 py-10">
        <h1 className="text-lg font-semibold text-zinc-800">{t("ownerRole")}</h1>
        <p className="mt-2 text-sm text-zinc-500">{t("ownerRoleHint")}</p>
        <Link href="/settings?tab=permissions" className="mt-4 inline-block text-sm text-[var(--theme)]">
          {t("backToRoles")}
        </Link>
      </section>
    );
  }
  if (missing) return <p className="text-sm text-rose-500">{t("roleNotFound")}</p>;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <section className="rounded-2xl border border-[#ececec] bg-white p-5">
        <h1 className="text-xl font-semibold text-zinc-800">{roleId ? t("editRole") : t("createRole")}</h1>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-zinc-500">
            {t("roleName")}
            <input value={name} onChange={(event) => setName(event.target.value)} required className={fieldClass} />
          </label>
          <label className="block text-sm text-zinc-500">
            {t("description")}
            <input value={description} onChange={(event) => setDescription(event.target.value)} className={fieldClass} />
          </label>
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-[#ececec] bg-white">
        <h2 className="px-4 py-4 text-base font-semibold text-zinc-800 sm:px-5 sm:text-lg">{t("permissions")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-y border-[#efefef] text-xs text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">{t("module")}</th>
                <th className="px-4 py-3 font-medium">{t("view")}</th>
                <th className="px-4 py-3 font-medium">{t("create")}</th>
                <th className="px-4 py-3 font-medium">{t("edit")}</th>
                <th className="px-4 py-3 font-medium">{t("delete")}</th>
              </tr>
            </thead>
            <tbody>
              {permissionCatalog.map((item) => {
                const label = moduleLabel(item.id, item.label);
                return (
                  <tr key={item.id} className="border-b border-[#f4f4f4]">
                    <td className="px-4 py-3 text-zinc-700">{label}</td>
                    {(["view", "create", "edit", "delete"] as const).map((action) => (
                      <td key={action} className="px-4 py-3">
                        {item.actions.includes(action) ? (
                          <input
                            type="checkbox"
                            checked={permissions[item.id]?.[action] ?? false}
                            onChange={() => toggle(item.id, action)}
                            aria-label={`${label} ${t(action)}`}
                          />
                        ) : (
                          <span className="text-zinc-300">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" className="w-full rounded-md bg-[var(--theme)] px-4 py-2 text-sm text-white sm:w-auto">
          {t("save")}
        </button>
        <Link href="/settings?tab=permissions" className="w-full rounded-md border border-[#e6e6e6] px-4 py-2 text-center text-sm text-zinc-600 sm:w-auto">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
