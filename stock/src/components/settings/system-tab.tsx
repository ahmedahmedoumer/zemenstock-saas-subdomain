"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { CheckField, ColorField, ErrorLine, FieldGroup, primaryButton, SelectField, TextField } from "@/components/settings/fields";
import { useAccess } from "@/lib/access";
import {
  getStoreSettings,
  saveCompanySettings,
  saveStoreSaleSettings,
  type CompanySettings,
  type SaleFulfillment,
  type StoreSettingsView,
} from "@/lib/api";
import { useAppearance, useT } from "@/lib/appearance";
import { appFonts, saveSystemSettings, type SystemSettings } from "@/lib/preferences";
import { errorText, queryKeys, useCompanySettings, usePeople, useWarehouses } from "@/lib/queries";
import { storefrontEnabled } from "@/lib/storefront";

type Form = SystemSettings & CompanySettings & { saleWarehouseId: string; saleStatus: SaleFulfillment };

/** Only what the person changed. The rest keeps coming from the server and this browser. */
const useDraft = create<{ draft: Partial<Form>; saved: boolean }>()(() => ({ draft: {}, saved: false }));
const change = (part: Partial<Form>) => useDraft.setState((state) => ({ draft: { ...state.draft, ...part }, saved: false }));

function formOf(local: SystemSettings, company: CompanySettings | undefined, store: StoreSettingsView | undefined): Form {
  return {
    ...local,
    company: company?.company || local.company,
    phone: company?.phone || local.phone,
    email: company?.email || local.email,
    address: company?.address || local.address,
    taxDiscountEnabled: company?.taxDiscountEnabled ?? true,
    allowNegativeSale: company?.allowNegativeSale === true,
    assistantEnabled: company?.assistantEnabled === true,
    defaultCustomerId: company?.defaultCustomerId ?? null,
    defaultWarehouseId: company?.defaultWarehouseId ?? null,
    language: company?.language || "en",
    saleWarehouseId: store?.warehouse?.id ?? "",
    saleStatus: store?.saleStatus ?? "delivered",
  };
}

export function SystemTab() {
  const access = useAccess();
  const t = useT();
  const client = useQueryClient();
  const local = useAppearance((state) => state.settings);
  const { draft, saved } = useDraft();
  // Without the online shop the server has no shop settings at all, so they are neither read nor saved.
  const online = storefrontEnabled();
  const companyQuery = useCompanySettings();
  const storeQuery = useQuery({ queryKey: queryKeys.storeSettings, queryFn: getStoreSettings, enabled: online });
  const warehousesQuery = useWarehouses();
  const customersQuery = usePeople("customer");

  useEffect(() => () => useDraft.setState({ draft: {}, saved: false }), []);

  const form = useMemo<Form>(
    () => ({ ...formOf(local, companyQuery.data, storeQuery.data), ...draft }),
    [local, companyQuery.data, storeQuery.data, draft],
  );

  const save = useMutation({
    mutationFn: async (next: Form) => {
      const { company, phone, email, address } = next;
      const [settings, store] = await Promise.all([
        saveCompanySettings({
          company,
          phone,
          email,
          address,
          taxDiscountEnabled: next.taxDiscountEnabled,
          allowNegativeSale: next.allowNegativeSale,
          assistantEnabled: next.assistantEnabled,
          defaultCustomerId: next.defaultCustomerId || null,
          defaultWarehouseId: next.defaultWarehouseId || null,
          language: next.language,
        }),
        online ? saveStoreSaleSettings({ onlineWarehouseId: next.saleWarehouseId || null, saleStatus: next.saleStatus }) : null,
      ]);
      const { footer, logo, sidebarText, sidebarBg, theme, font } = next;
      saveSystemSettings({ company, phone, email, address, footer, logo, sidebarText, sidebarBg, theme, font });
      return { settings, store };
    },
    onSuccess: ({ settings, store }) => {
      client.setQueryData(queryKeys.companySettings, settings);
      if (store) client.setQueryData(queryKeys.storeSettings, store);
      useDraft.setState({ draft: {}, saved: true });
    },
  });

  const warehouseOptions = useMemo(
    () => (warehousesQuery.data ?? []).map((row) => ({ value: row.id, label: row.name })),
    [warehousesQuery.data],
  );
  const customerOptions = useMemo(
    () => (customersQuery.data ?? []).map((row) => ({ value: row.id, label: row.name })),
    [customersQuery.data],
  );
  const languages = useMemo(() => {
    const known = [
      { value: "en", label: "English" },
      { value: "am", label: "አማርኛ" },
    ];
    return known.some((item) => item.value === form.language) ? known : [{ value: form.language, label: form.language.toUpperCase() }, ...known];
  }, [form.language]);

  const loadError = companyQuery.error ?? storeQuery.error ?? warehousesQuery.error ?? customersQuery.error;
  const error = errorText(save.error, t("somethingWrong")) ?? errorText(loadError, t("couldNotLoadSettings"));
  // Saving before the server's values arrive would write the empty ones over them.
  const ready = companyQuery.isSuccess && (!online || storeQuery.isSuccess);

  return (
    <form
      className="space-y-8"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) save.mutate(form);
      }}
    >
      <FieldGroup title={t("company")}>
        <TextField label={t("companyName")} value={form.company} onChange={(company) => change({ company })} />
        <TextField label={t("phone")} value={form.phone} onChange={(phone) => change({ phone })} />
        <TextField label={t("email")} value={form.email} onChange={(email) => change({ email })} />
        <TextField label={t("address")} value={form.address} onChange={(address) => change({ address })} />
        <TextField label={t("footerText")} value={form.footer} onChange={(footer) => change({ footer })} />
        <SelectField label={t("companyLanguage")} hint={t("companyLanguageHint")} value={form.language} options={languages} onChange={(language) => change({ language })} />
      </FieldGroup>
      <FieldGroup title={t("appearance")}>
        <ColorField label={t("themeColor")} value={form.theme} onChange={(theme) => change({ theme })} />
        <ColorField label={t("sidebarBackground")} value={form.sidebarBg} onChange={(sidebarBg) => change({ sidebarBg })} />
        <ColorField label={t("sidebarText")} value={form.sidebarText} onChange={(sidebarText) => change({ sidebarText })} />
        <SelectField label={t("font")} value={form.font} options={appFonts.map((font) => ({ value: font.id, label: font.label }))} onChange={(font) => change({ font })} />
        <LogoField logo={form.logo} />
      </FieldGroup>
      <FieldGroup title={t("salesDefaults")} note={t("companyPrintHint")}>
        <SelectField
          label={t("defaultCustomer")}
          value={form.defaultCustomerId ?? ""}
          options={[{ value: "", label: t("firstCustomer") }, ...customerOptions]}
          onChange={(defaultCustomerId) => change({ defaultCustomerId })}
        />
        <SelectField
          label={t("defaultWarehouse")}
          value={form.defaultWarehouseId ?? ""}
          options={[{ value: "", label: t("firstWarehouse") }, ...warehouseOptions]}
          onChange={(defaultWarehouseId) => change({ defaultWarehouseId })}
        />
        <div className="space-y-3 xl:pt-6">
          <CheckField label={t("useTaxDiscount")} checked={form.taxDiscountEnabled} onChange={(taxDiscountEnabled) => change({ taxDiscountEnabled })} />
          <CheckField label={t("allowNegativeSale")} checked={form.allowNegativeSale} onChange={(allowNegativeSale) => change({ allowNegativeSale })} />
        </div>
      </FieldGroup>
      {access.inPackage("ai") ? (
        <FieldGroup title={t("aiAssistance")}>
          <div className="sm:col-span-2">
            <CheckField label={t("useAssistant")} checked={form.assistantEnabled} onChange={(assistantEnabled) => change({ assistantEnabled })} />
          </div>
        </FieldGroup>
      ) : null}
      {online ? (
        <FieldGroup title={t("onlineSale")} note={t("onlineSaleHint")}>
          <SelectField
            label={t("onlineWarehouse")}
            value={form.saleWarehouseId}
            options={[{ value: "", label: t("automaticWarehouse") }, ...warehouseOptions]}
            onChange={(saleWarehouseId) => change({ saleWarehouseId })}
          />
          <SelectField<SaleFulfillment>
            label={t("saleStatus")}
            value={form.saleStatus}
            options={[
              { value: "delivered", label: t("delivered") },
              { value: "pending", label: t("pending") },
              { value: "ordered", label: t("ordered") },
            ]}
            onChange={(saleStatus) => change({ saleStatus })}
          />
        </FieldGroup>
      ) : null}
      {access.can("setting", "edit") ? (
        <button type="submit" disabled={!ready || save.isPending} className={primaryButton}>
          {save.isPending ? t("saving") : t("save")}
        </button>
      ) : null}
      <ErrorLine>{error}</ErrorLine>
      {saved ? <p className="text-sm text-[#1f9d55]">{t("done")}</p> : null}
    </form>
  );
}

function LogoField({ logo }: { logo: string }) {
  const t = useT();
  const pick = useMutation({ mutationFn: fitLogo, onSuccess: (picture) => change({ logo: picture }) });
  return (
    <div className="space-y-2 sm:col-span-2">
      <p className="text-sm text-zinc-500">{t("logo")}</p>
      <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-20 w-48 items-center justify-center rounded-md border border-dashed border-[#e6e6e6] bg-[#fafafa] p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt={t("logo")} className="max-h-16 max-w-full object-contain" /> : <span className="text-xs text-zinc-400">{t("logo")}</span>}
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
              if (file) pick.mutate(file);
            }}
          />
        </label>
        {logo ? (
          <button type="button" className="rounded-md px-3 py-2 text-sm text-[#ef5350]" onClick={() => change({ logo: "" })}>
            {t("removeLogo")}
          </button>
        ) : null}
      </div>
      </div>
      <ErrorLine>{errorText(pick.error, t("somethingWrong"))}</ErrorLine>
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
