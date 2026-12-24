"use client";

import { CircleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { setRequestActor } from "@/lib/api";
import { toAppPath } from "@/lib/telegram";
import { authClient } from "@/lib/auth-client";
import { usePackage } from "@/lib/package";
import { packageModules } from "@/lib/package-modules";
import { usePeople } from "@/lib/queries";
import {
  PermissionAction,
  PermissionMap,
  blankPermissions,
  permissionCatalog,
  permissionsEvent,
  readPermissionGroups,
} from "@/lib/preferences";

export type RecordScope = {
  module: string;
  warehouseId?: string | null;
  warehouseIds?: Array<string | null | undefined>;
  createdById?: string | null;
  shared?: boolean;
};

type PageRule = {
  modules: string[];
  action: PermissionAction | null;
};

type AccessValue = {
  ready: boolean;
  unrestricted: boolean;
  actorId: string | null;
  allWarehouses: boolean;
  warehouseIds: string[];
  can: (moduleId: string, action: PermissionAction) => boolean;
  canOpen: (moduleId: string) => boolean;
  canOpenAny: (moduleIds: string[]) => boolean;
  /** False when the stock's package leaves the module off, whatever the role allows. */
  inPackage: (moduleId: string) => boolean;
  allowsWarehouse: (warehouseId: string) => boolean;
  canSeeRecord: (record: RecordScope) => boolean;
  dashboardScope: () => { actorId?: string; warehouseIds?: string; includeProfit: boolean };
  owner: boolean;
};

const openAccess: AccessValue = {
  ready: true,
  unrestricted: true,
  actorId: null,
  allWarehouses: true,
  warehouseIds: [],
  can: () => true,
  canOpen: () => true,
  canOpenAny: () => true,
  inPackage: () => true,
  allowsWarehouse: () => true,
  canSeeRecord: () => true,
  dashboardScope: () => ({ includeProfit: true }),
  owner: false,
};

const closedAccess: AccessValue = {
  ...openAccess,
  ready: false,
  unrestricted: false,
  can: () => false,
  canOpen: () => false,
  canOpenAny: () => false,
  allowsWarehouse: () => false,
  canSeeRecord: () => false,
  dashboardScope: () => ({ includeProfit: false }),
};

const AccessContext = createContext<AccessValue>(closedAccess);

/** A role can only use what the stock's package includes. */
function withinPackage(access: AccessValue, inPackage: (moduleId: string) => boolean): AccessValue {
  const can: AccessValue["can"] = (moduleId, action) => inPackage(moduleId) && access.can(moduleId, action);
  const canOpen: AccessValue["canOpen"] = (moduleId) => inPackage(moduleId) && access.canOpen(moduleId);
  return {
    ...access,
    inPackage,
    can,
    canOpen,
    canOpenAny: (moduleIds) => moduleIds.some((moduleId) => canOpen(moduleId)),
    canSeeRecord: (record) => inPackage(record.module) && access.canSeeRecord(record),
  };
}

const listPaths = new Set([
  "/",
  "/products",
  "/products/options",
  "/store",
  "/store/collections",
  "/store/orders",
  "/sms",
  "/adjustment",
  "/production",
  "/production/recipes",
  "/production/report",
  "/quotations",
  "/purchases",
  "/sales",
  "/sales-return",
  "/purchases-return",
  "/transfer",
  "/expenses",
  "/expenses/categories",
  "/accounting",
  "/people",
  "/hrm",
  "/hrm/attendance",
  "/hrm/attendance/report",
  "/hrm/leave",
  "/hrm/leave/report",
  "/hrm/payroll",
  "/hrm/payroll/report",
  "/hrm/payroll/payslips",
  "/settings",
  "/reports",
  "/pos",
  "/sales-payments",
  "/purchase-payments",
]);

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = authClient.useSession();
  const peopleQuery = usePeople("user");
  const pack = usePackage();
  const [groupsReady, setGroupsReady] = useState(false);
  const [groups, setGroups] = useState(readPermissionGroups);

  useEffect(() => {
    function load() {
      setGroups(readPermissionGroups());
      setGroupsReady(true);
    }
    load();
    window.addEventListener(permissionsEvent, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(permissionsEvent, load);
      window.removeEventListener("storage", load);
    };
  }, []);

  const roleAccess = useMemo<AccessValue>(() => {
    const ready = !isPending && groupsReady && !peopleQuery.isPending;
    if (!ready) {
      return { ...openAccess, ready: false, can: () => false, canOpen: () => false, canOpenAny: () => false, allowsWarehouse: () => false, canSeeRecord: () => false };
    }
    const email = session?.user.email?.trim().toLowerCase() ?? "";
    const person = (peopleQuery.data ?? []).find((item) => (item.email ?? "").trim().toLowerCase() === email);
    if (!person || person.owner) {
      const actorId = person?.id ?? session?.user.id ?? null;
      return { ...openAccess, actorId, owner: Boolean(person?.owner) };
    }
    const group = groups.find((item) => item.id === person.permissionGroupId);
    const permissions: PermissionMap = group?.permissions ?? blankPermissions(false);
    const allWarehouses = person.allWarehouses;
    const warehouseIds = person.warehouseIds ?? [];
    const actorId = person.id;
    const allowsWarehouse = (warehouseId: string) => allWarehouses || warehouseIds.includes(warehouseId);
    const can = (moduleId: string, action: PermissionAction) => Boolean(permissions[moduleId]?.[action]);
    const canOpen = (moduleId: string) => {
      const item = permissionCatalog.find((entry) => entry.id === moduleId);
      return Boolean(item?.actions.some((action) => can(moduleId, action)));
    };
    const canSeeRecord = (record: RecordScope) => {
      if (!canOpen(record.module)) return false;
      const ids = [record.warehouseId, ...(record.warehouseIds ?? [])].filter((id): id is string => Boolean(id));
      if (ids.length && !allWarehouses && !ids.some((id) => warehouseIds.includes(id))) return false;
      if (record.shared) return true;
      if (can("view-others", "view")) return true;
      return Boolean(record.createdById) && record.createdById === actorId;
    };
    return {
      ready: true,
      unrestricted: false,
      actorId,
      allWarehouses,
      warehouseIds,
      can,
      canOpen,
      canOpenAny: (moduleIds) => moduleIds.some((moduleId) => canOpen(moduleId)),
      inPackage: () => true,
      allowsWarehouse,
      canSeeRecord,
      dashboardScope: () => ({
        actorId: can("view-others", "view") ? undefined : actorId,
        warehouseIds: allWarehouses ? undefined : warehouseIds.join(","),
        includeProfit: can("profit", "view"),
      }),
      owner: false,
    };
  }, [groups, groupsReady, isPending, peopleQuery.data, peopleQuery.isPending, session?.user.email, session?.user.id]);

  const value = useMemo<AccessValue>(() => {
    if (!pack.ready) return { ...closedAccess, inPackage: () => false };
    if (!roleAccess.ready || !pack.restricted) return roleAccess;
    return withinPackage(roleAccess, pack.has);
  }, [pack.ready, pack.restricted, pack.has, roleAccess]);

  useEffect(() => {
    setRequestActor(value.ready ? value.actorId : null);
  }, [value.actorId, value.ready]);

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess() {
  return useContext(AccessContext);
}

export function NotAuthorized() {
  return (
    <Alert variant="destructive" className="bg-white px-4 py-4">
      <CircleAlert />
      <AlertTitle>Not authorized</AlertTitle>
      <AlertDescription>Your role does not include this page.</AlertDescription>
    </Alert>
  );
}

export function NotInPackage({ modules }: { modules: string[] }) {
  const label = packageModules.find((item) => modules.includes(item.id))?.label ?? "This page";
  return (
    <Alert className="bg-white px-4 py-4">
      <CircleAlert />
      <AlertTitle>Not in your package</AlertTitle>
      <AlertDescription>{label} is not included in the package for this stock. Contact Zemen Stock to add it.</AlertDescription>
    </Alert>
  );
}

export function ruleForPath(pathname: string): PageRule | null {
  pathname = toAppPath(pathname);
  if (pathname === "/login") return null;
  if (pathname === "/settings/permissions/new") return { modules: ["user-role"], action: "create" };
  if (/^\/settings\/permissions\/[^/]+$/.test(pathname)) return { modules: ["user-role"], action: "edit" };
  const modules = modulesFor(pathname);
  if (!modules) return null;
  if (pathname.endsWith("/new")) return { modules, action: "create" };
  if (pathname.endsWith("/edit")) return { modules, action: "edit" };
  if (/^\/store\/collections\/[^/]+$/.test(pathname)) return { modules, action: "edit" };
  if (!listPaths.has(pathname) && !pathname.startsWith("/reports/")) return { modules, action: "view" };
  return { modules, action: null };
}

export function modulesFor(pathname: string) {
  pathname = toAppPath(pathname);
  if (pathname === "/") return ["dashboard"];
  if (pathname.startsWith("/products")) return ["products"];
  if (pathname.startsWith("/adjustment")) return ["adjustment"];
  if (pathname.startsWith("/production")) return ["production"];
  if (pathname.startsWith("/quotations")) return ["quotations"];
  if (pathname.startsWith("/purchases-return")) return ["purchase-return"];
  if (pathname.startsWith("/purchase-payments")) return ["purchases"];
  if (pathname.startsWith("/purchases")) return ["purchases"];
  if (pathname.startsWith("/sales-return")) return ["sales-return"];
  if (pathname.startsWith("/sales-payments")) return ["sales"];
  if (pathname.startsWith("/sales")) return ["sales"];
  if (pathname.startsWith("/pos")) return ["sales"];
  if (pathname.startsWith("/transfer")) return ["transfer"];
  if (pathname.startsWith("/expenses")) return ["expenses"];
  if (pathname.startsWith("/accounting")) return ["accounting"];
  if (pathname.startsWith("/people")) return ["people"];
  if (pathname.startsWith("/hrm")) return ["hrm"];
  if (pathname.startsWith("/store")) return ["store"];
  if (pathname.startsWith("/sms")) return ["sms"];
  if (pathname.startsWith("/reports")) return ["reports"];
  if (pathname.startsWith("/settings")) return ["setting", "user-role", "currency"];
  return null;
}

export function PageGuard({ children }: { children: React.ReactNode }) {
  const access = useAccess();
  const pathname = usePathname();
  const rule = access.ready ? ruleForPath(pathname) : null;
  const blocked = Boolean(
    rule &&
      (!access.canOpenAny(rule.modules) ||
        (rule.action && !rule.modules.some((moduleId) => access.can(moduleId, rule.action!)))),
  );
  const outside = Boolean(rule && !rule.modules.some((moduleId) => access.inPackage(moduleId)));
  const hold = !access.ready || blocked;
  return (
    <>
      {!access.ready ? <p className="text-sm text-zinc-400" suppressHydrationWarning>Loading...</p> : null}
      {blocked ? outside && rule ? <NotInPackage modules={rule.modules} /> : <NotAuthorized /> : null}
      <div hidden={hold}>{children}</div>
    </>
  );
}
