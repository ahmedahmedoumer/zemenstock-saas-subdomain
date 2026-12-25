"use client";

import { ChevronDown, ChevronUp, GripVertical, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import {
  Product,
  Warehouse,
  createProduct,
    getProducts,
  getUnits,
  imageSrc,
  productImages,
  updateProduct,
} from "@/lib/api";
import { cachedCompanySettings } from "@/lib/queries";
import { useAppearance } from "@/lib/appearance";
import { matchUnit, readUnits, type StockUnit } from "@/lib/preferences";

type ImageSlot =
  | { key: string; kind: "existing"; url: string }
  | { key: string; kind: "new"; file: File; preview: string };

const imageLimit = 3;

/** What the API uses for a product that names none. */
const generalCategory = "General Category";
const generalBrand = "General Brand";

const fieldClass =
  "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-800 outline-none focus:border-[var(--theme)]";

const barcodeOptions = [
  { value: "", labelKey: "none" as const },
  { value: "CODE128", label: "Code 128" },
  { value: "CODE39", label: "Code 39" },
  { value: "EAN13", label: "EAN-13" },
  { value: "EAN8", label: "EAN-8" },
  { value: "UPC", label: "UPC-A" },
  { value: "QR", label: "QR code" },
];

type WarehouseAmount = { warehouseId: string; qty: string };

export function ProductForm({
  warehouses,
  product,
}: {
  warehouses: Warehouse[];
  product?: Product;
}) {
  const { t } = useAppearance();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [slots, setSlots] = useState<ImageSlot[]>(() => initialSlots(product));
  const [dragKey, setDragKey] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [units, setUnits] = useState<StockUnit[]>(() => readUnits());
  const [categories, setCategories] = useState<string[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [category, setCategory] = useState(product?.category ?? generalCategory);
  const [brand, setBrand] = useState(product?.brand ?? generalBrand);
  const [unit, setUnit] = useState(product?.unit ?? "pcs");
  const [purchaseUnit, setPurchaseUnit] = useState(product?.purchaseUnit ?? product?.unit ?? "pcs");
  const [salesUnit, setSalesUnit] = useState(product?.salesUnit ?? product?.unit ?? "pcs");
  const [taxType, setTaxType] = useState<"inclusive" | "exclusive">(product?.taxType === "inclusive" ? "inclusive" : "exclusive");
  const [charges, setCharges] = useState(true);
  useEffect(() => {
    cachedCompanySettings().then((settings) => setCharges(settings.taxDiscountEnabled)).catch(() => setCharges(true));
  }, []);
  const [featured, setFeatured] = useState(product?.featured ?? false);
  const [hasCommission, setHasCommission] = useState(product?.hasCommission ?? false);
  const [commissionType, setCommissionType] = useState<"percent" | "fixed">(product?.commissionType === "fixed" ? "fixed" : "percent");
  const [openings, setOpenings] = useState<WarehouseAmount[]>([]);
  const openingsSet = useRef(false);
  const [alerts, setAlerts] = useState<WarehouseAmount[]>(() => initialAlerts(product));

  useEffect(() => {
    if (product || openingsSet.current || !warehouses.length) return;
    openingsSet.current = true;
    // The first warehouse is the main one unless the settings name another.
    setOpenings([{ warehouseId: warehouses[0].id, qty: "" }]);
    cachedCompanySettings()
      .then((settings) => {
        const wanted = settings.defaultWarehouseId;
        if (!wanted || !warehouses.some((row) => row.id === wanted)) return;
        setOpenings((rows) => (rows.length === 1 && !rows[0].qty ? [{ warehouseId: wanted, qty: "" }] : rows));
      })
      .catch(() => undefined);
  }, [product, warehouses]);

  useEffect(() => {
    const stored = readUnits();
    const apply = (source: StockUnit[]) => {
      const current = product?.unit ?? "";
      const known = current ? matchUnit(source, current) : undefined;
      setUnits(current && !known ? [{ name: current, shortName: current }, ...source] : source);
      if (known) setUnit(known.shortName);
      if (!product) {
        // Older stocks named their piece "pc", and some have neither.
        const piece = (matchUnit(source, "pcs") ?? matchUnit(source, "pc") ?? source[0])?.shortName ?? "pcs";
        const keep = (chosen: string) => (matchUnit(source, chosen) ? chosen : piece);
        setUnit(keep);
        setPurchaseUnit(keep);
        setSalesUnit(keep);
      }
    };
    apply(stored);
    getUnits()
      .then((rows) => {
        if (rows.length) apply(rows.map((row) => ({ name: row.name, shortName: row.shortName })));
      })
      .catch(() => undefined);
    getProducts()
      .then((rows) => {
        setCategories(uniqueNames([generalCategory, ...rows.map((item) => item.category)]));
        setBrands(uniqueNames([generalBrand, ...rows.map((item) => item.brand)]));
      })
      .catch(() => {
        setCategories(product?.category ? [product.category] : []);
        setBrands(product?.brand ? [product.brand] : []);
      });
  }, [product]);

  function addFiles(list: FileList | null) {
    const files = [...(list ?? [])].filter((file) => file.size > 0);
    if (fileInput.current) fileInput.current.value = "";
    if (!files.length) return;
    const room = imageLimit - slots.length;
    if (room <= 0) {
      setError(t("maxThreeImages"));
      return;
    }
    const accepted = files.slice(0, room);
    setError(accepted.length < files.length ? t("maxThreeImages") : null);
    setSlots((current) => [
      ...current,
      ...accepted.map((file) => ({
        key: `${file.name}-${file.size}-${crypto.randomUUID()}`,
        kind: "new" as const,
        file,
        preview: URL.createObjectURL(file),
      })),
    ]);
  }

  function removeSlot(key: string) {
    setSlots((current) => {
      const slot = current.find((item) => item.key === key);
      if (slot?.kind === "new") URL.revokeObjectURL(slot.preview);
      return current.filter((item) => item.key !== key);
    });
  }

  function moveSlot(key: string, direction: -1 | 1) {
    setSlots((current) => {
      const index = current.findIndex((item) => item.key === key);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return next;
    });
  }

  function dropOn(key: string) {
    if (!dragKey || dragKey === key) return;
    setSlots((current) => {
      const from = current.findIndex((item) => item.key === dragKey);
      const to = current.findIndex((item) => item.key === key);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setDragKey(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.delete("images");
    const order = slots.map((slot) => {
      if (slot.kind === "existing") return { kind: "existing", url: slot.url };
      form.append("images", slot.file);
      return { kind: "new" };
    });
    form.set("imageOrder", JSON.stringify(order));
    setPending(true);
    setError(null);
    try {
      if (product) await updateProduct(product.id, form);
      else await createProduct(form);
      router.push("/products");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("couldNotSaveProduct"));
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-[#eef0f6] bg-white p-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-6"
    >
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-zinc-800">
          {product ? t("editProduct") : t("addProductHeading")}
        </h1>
        <p className="mt-1 text-sm text-zinc-400">{t("productFormIntro")}</p>
      </div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="order-2 grid min-w-0 flex-1 gap-4 sm:grid-cols-2 lg:order-1">
        <NameChoice
          label={t("category")}
          name="category"
          value={category}
          options={categories}
          onChange={setCategory}
          onCreate={(name) => {
            setCategories((current) => (current.includes(name) ? current : [...current, name]));
            setCategory(name);
          }}
        />
        <NameChoice
          label={t("brand")}
          name="brand"
          value={brand}
          options={brands}
          onChange={setBrand}
          onCreate={(name) => {
            setBrands((current) => (current.includes(name) ? current : [...current, name]));
            setBrand(name);
          }}
        />
        <Field label={t("name")} required>
          <input name="name" required defaultValue={product?.name} className={fieldClass} />
        </Field>
        <Field label={t("genericName")}>
          <input
            name="genericName"
            placeholder={t("optional")}
            defaultValue={product?.genericName ?? ""}
            className={fieldClass}
          />
        </Field>
        <Field label={t("code")} required>
          <input name="code" required defaultValue={product?.code} className={fieldClass} />
        </Field>
        <Field label={t("cost")} required>
          <input
            name="cost"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={product?.cost}
            className={fieldClass}
          />
        </Field>
        <Field label={t("price")} required>
          <input
            name="price"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={product?.price}
            className={fieldClass}
          />
        </Field>
        <Field label={t("productUnit")} required>
          <UnitSelect name="unit" value={unit} units={units} onChange={setUnit} />
        </Field>
        <Field label={t("purchaseUnit")} required>
          <UnitSelect name="purchaseUnit" value={purchaseUnit} units={units} onChange={setPurchaseUnit} />
        </Field>
        <Field label={t("salesUnit")} required>
          <UnitSelect name="salesUnit" value={salesUnit} units={units} onChange={setSalesUnit} />
        </Field>
        {charges ? <>
        <Field label={t("discount")}>
          <span className="flex h-10 overflow-hidden rounded-md border border-zinc-200">
            <input name="discount" type="number" min="0" step="0.01" defaultValue={product?.discount ?? 0} className="min-w-0 flex-1 px-3 text-sm outline-none" />
            <span className="flex w-10 items-center justify-center border-l border-zinc-200 bg-zinc-50 text-sm text-zinc-500">%</span>
          </span>
        </Field>
        <Field label={t("orderTax")}>
          <span className="flex h-10 overflow-hidden rounded-md border border-zinc-200">
            <input name="orderTax" type="number" min="0" step="0.01" defaultValue={product?.orderTax ?? 0} className="min-w-0 flex-1 px-3 text-sm outline-none" />
            <span className="flex w-10 items-center justify-center border-l border-zinc-200 bg-zinc-50 text-sm text-zinc-500">%</span>
          </span>
        </Field>
        <Field label={t("taxType")} required>
          <select name="taxType" value={taxType} onChange={(event) => setTaxType(event.target.value as "inclusive" | "exclusive")} className={fieldClass}>
            <option value="exclusive">{t("exclusiveLabel")}</option>
            <option value="inclusive">{t("inclusiveLabel")}</option>
          </select>
        </Field>
        </> : (
          <>
            <input type="hidden" name="discount" value={product?.discount ?? 0} />
            <input type="hidden" name="orderTax" value={product?.orderTax ?? 0} />
            <input type="hidden" name="taxType" value={taxType} />
          </>
        )}
        <Field label={t("model")}>
          <input name="model" placeholder={t("optional")} defaultValue={product?.model ?? ""} className={fieldClass} />
        </Field>
        <Field label={t("barcodeSymbology")}>
          <select name="barcodeSymbology" defaultValue={product?.barcodeSymbology ?? ""} className={fieldClass}>
            {barcodeOptions.map((option) => (
              <option key={option.value || "none"} value={option.value}>
                {"labelKey" in option && option.labelKey ? t(option.labelKey) : option.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          {product ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-3">
              <p className="text-sm text-zinc-500">{t("stockByWarehouse")}</p>
              <ul className="mt-2 space-y-1 text-sm text-zinc-700">
                {product.stocks.filter((stock) => stock.tracked).length === 0 ? <li>{t("noStockRecordedYet")}</li> : null}
                {product.stocks
                  .filter((stock) => stock.tracked)
                  .map((stock) => (
                    <li key={stock.warehouseId}>
                      {stock.warehouseName}: {stock.qty.toFixed(2)}
                    </li>
                  ))}
              </ul>
              <p className="mt-2 text-xs text-zinc-400">{t("openingQtyFooter")}</p>
            </div>
          ) : (
            <InitialStock warehouses={warehouses} rows={openings} unit={unit} onChange={setOpenings} />
          )}
        </div>
        <div className="sm:col-span-2">
          <WarehouseLines
            label={t("stockAlertLabel")}
            hint={t("stockAlertHint")}
            amountLabel={t("alertQuantity")}
            warehouses={warehouses}
            rows={alerts}
            onChange={setAlerts}
            name="alerts"
          />
        </div>
        <SwitchField label={t("featuredProduct")} checked={featured} onChange={setFeatured} name="featured" />
        <SwitchField label={t("hasCommission")} checked={hasCommission} onChange={setHasCommission} name="hasCommission" />
        {hasCommission ? (
          <>
            <Field label={t("commissionType")}>
              <select
                name="commissionType"
                value={commissionType}
                onChange={(event) => setCommissionType(event.target.value as "percent" | "fixed")}
                className={fieldClass}
              >
                <option value="percent">{t("percentage")}</option>
                <option value="fixed">{t("fixedAmount")}</option>
              </select>
              <p className="mt-1 text-xs text-zinc-400">
                {commissionType === "percent" ? t("commissionPercentHint") : t("commissionFixedHint")}
              </p>
            </Field>
            <Field label={t("commissionValue")} required>
              <input
                name="commissionValue"
                type="number"
                min="0"
                max={commissionType === "percent" ? "100" : undefined}
                step="0.01"
                required
                defaultValue={product?.commissionValue ?? ""}
                className={fieldClass}
              />
            </Field>
          </>
        ) : null}
        <label className="block text-sm text-zinc-500 sm:col-span-2">
          {t("description")}
          <textarea name="note" rows={3} defaultValue={product?.note ?? ""} placeholder={t("optionalNote")} className={`${fieldClass} mt-1 h-auto py-2`} />
        </label>
      </div>
      <aside className="order-1 w-full lg:order-2 lg:w-[30%] lg:shrink-0">
        <ImagePanel
          slots={slots}
          dragKey={dragKey}
          fileInput={fileInput}
          onAdd={addFiles}
          onRemove={removeSlot}
          onMove={moveSlot}
          onDragKey={setDragKey}
          onDrop={dropOn}
        />
      </aside>
      </div>
      {error ? <p className="mt-4 text-sm text-rose-500">{error}</p> : null}
      <div className="mt-6 flex gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-[var(--theme)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? t("saving") : product ? t("saveProduct") : t("addProductHeading")}
        </button>
        <button
          type="button"
          onClick={() => router.push("/products")}
          className="rounded-full border border-zinc-200 px-5 py-2.5 text-sm text-zinc-600"
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

function initialSlots(product?: Product): ImageSlot[] {
  return productImages(product ?? { imageUrl: null }).map((url) => ({ key: url, kind: "existing", url }));
}

function ImagePanel({
  slots,
  dragKey,
  fileInput,
  onAdd,
  onRemove,
  onMove,
  onDragKey,
  onDrop,
}: {
  slots: ImageSlot[];
  dragKey: string | null;
  fileInput: React.RefObject<HTMLInputElement | null>;
  onAdd: (list: FileList | null) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, direction: -1 | 1) => void;
  onDragKey: (key: string | null) => void;
  onDrop: (key: string) => void;
}) {
  const { t } = useAppearance();
  return (
    <div className="rounded-2xl border border-[#eef0f6] bg-[#fafbff] p-4">
      <p className="text-sm text-zinc-500">{t("images")}</p>
      <p className="mt-1 text-xs text-zinc-400">{t("imagesPanelHint")}</p>
      <div className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-1">
        {slots.map((slot, index) => {
          const src = slot.kind === "existing" ? imageSrc(slot.url) : slot.preview;
          return (
            <div
              key={slot.key}
              draggable
              onDragStart={() => onDragKey(slot.key)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => onDrop(slot.key)}
              className={`flex flex-col gap-2 rounded-xl border bg-white p-2 lg:flex-row lg:items-center ${dragKey === slot.key ? "border-[var(--theme)]" : "border-zinc-200"}`}
            >
              <button
                type="button"
                className="hidden cursor-grab text-zinc-400 lg:block"
                aria-label={t("dragImageN").replace("{n}", String(index + 1))}
              >
                <GripVertical className="size-4" />
              </button>
              {src ? <img src={src} alt="" className="h-20 w-full rounded-lg object-cover lg:h-14 lg:w-14" /> : null}
              <div className="flex min-w-0 flex-1 items-center justify-between gap-1">
                <p className="text-xs font-medium text-zinc-600">
                  {index === 0 ? t("listImage") : t("imageNumber").replace("{n}", String(index + 1))}
                </p>
                <span className="inline-flex items-center">
                  <button type="button" aria-label={t("moveImageEarlier")} disabled={index === 0} className="text-zinc-400 disabled:opacity-30" onClick={() => onMove(slot.key, -1)}>
                    <ChevronUp className="size-4" />
                  </button>
                  <button type="button" aria-label={t("moveImageLater")} disabled={index === slots.length - 1} className="text-zinc-400 disabled:opacity-30" onClick={() => onMove(slot.key, 1)}>
                    <ChevronDown className="size-4" />
                  </button>
                  <button type="button" aria-label={t("removeImage")} className="text-rose-500" onClick={() => onRemove(slot.key)}>
                    <X className="size-4" />
                  </button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {slots.length < imageLimit ? (
        <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#d9d4ff] bg-white px-3 py-6 text-center text-sm text-[var(--theme)]">
          {t("addImage")}
          <span className="mt-1 text-xs text-zinc-400">{t("imagesCount").replace("{count}", String(slots.length)).replace("{limit}", String(imageLimit))}</span>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            className="sr-only"
            onChange={(event) => onAdd(event.target.files)}
          />
        </label>
      ) : (
        <p className="mt-3 text-xs text-zinc-400">{t("maxThreeImagesShort")}</p>
      )}
    </div>
  );
}

function uniqueNames(values: (string | null)[]) {
  return [...new Set(values.map((value) => value?.trim() ?? "").filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function NameChoice({
  label,
  name,
  value,
  options,
  onChange,
  onCreate,
  required = false,
}: {
  label: string;
  name: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onCreate: (value: string) => void;
  required?: boolean;
}) {
  const { t } = useAppearance();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const choices = value && !options.includes(value) ? [value, ...options] : options;

  return (
    <div>
      <span className="mb-1.5 block text-sm text-zinc-500">
        {label}
        {required ? <span className="text-[var(--theme)]"> *</span> : null}
      </span>
      <div className="flex items-end gap-2">
        <select name={name} required={required} value={value} onChange={(event) => onChange(event.target.value)} className={`${fieldClass} min-w-0 flex-1`}>
          {required ? null : <option value="">{t("optional")}</option>}
          {choices.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Add ${label.toLowerCase()}`}
          onClick={() => setOpen((current) => !current)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-[var(--theme)]"
        >
          <Plus className="size-5" />
        </button>
      </div>
      {open ? (
        <div className="mt-2 flex gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("nameForLabel").replace("{label}", label)}
            className={fieldClass}
          />
          <button
            type="button"
            className="h-11 shrink-0 rounded-xl px-3 text-sm text-[var(--theme)] hover:bg-zinc-100"
            onClick={() => {
              const next = draft.trim();
              if (!next) return;
              onCreate(next);
              setDraft("");
              setOpen(false);
            }}
          >
            {t("save")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function initialAlerts(product?: Product): WarehouseAmount[] {
  if (!product) return [];
  const rows = product.stocks
    .filter((stock) => stock.stockAlert != null)
    .map((stock) => ({ warehouseId: stock.warehouseId, qty: String(stock.stockAlert) }));
  if (rows.length) return rows;
  if (product.stockAlert != null) return [{ warehouseId: product.warehouseId, qty: String(product.stockAlert) }];
  return [];
}

/** The quantity on hand per warehouse. Every row is live, so a typed amount cannot be left out by mistake. */
function InitialStock({
  warehouses,
  rows,
  unit,
  onChange,
}: {
  warehouses: Warehouse[];
  rows: WarehouseAmount[];
  unit: string;
  onChange: (rows: WarehouseAmount[]) => void;
}) {
  const { t } = useAppearance();
  const free = warehouses.filter((warehouse) => !rows.some((row) => row.warehouseId === warehouse.id));
  const change = (index: number, next: Partial<WarehouseAmount>) => onChange(rows.map((row, at) => (at === index ? { ...row, ...next } : row)));
  return (
    <fieldset className="rounded-xl border border-zinc-200 px-3 py-3">
      <legend className="px-1 text-sm text-zinc-500">{t("initialStock")}</legend>
      <p className="text-xs text-zinc-400">{t("initialStockHint")}</p>
      <div className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-sm text-zinc-500">
              {t("warehouse")}
              <select value={row.warehouseId} onChange={(event) => change(index, { warehouseId: event.target.value })} className={`${fieldClass} mt-1`}>
                {warehouses
                  .filter((warehouse) => warehouse.id === row.warehouseId || free.includes(warehouse))
                  .map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="w-28 shrink-0 text-sm text-zinc-500 sm:w-40">
              {t("quantity")} ({unit})
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={row.qty}
                placeholder="0"
                onChange={(event) => change(index, { qty: event.target.value })}
                className={`${fieldClass} mt-1`}
              />
            </label>
            {rows.length > 1 ? (
              <button
                type="button"
                aria-label={t("remove")}
                onClick={() => onChange(rows.filter((_, at) => at !== index))}
                className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-rose-500 hover:bg-zinc-100"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {free.length ? (
        <button
          type="button"
          onClick={() => onChange([...rows, { warehouseId: free[0].id, qty: "" }])}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--theme)] hover:underline"
        >
          <Plus className="size-4" /> {t("addWarehouse")}
        </button>
      ) : null}
      <input type="hidden" name="openings" value={JSON.stringify(rows.map((row) => ({ warehouseId: row.warehouseId, qty: Number(row.qty) || 0 })))} />
    </fieldset>
  );
}

function WarehouseLines({
  label,
  hint,
  amountLabel,
  warehouses,
  rows,
  onChange,
  name,
}: {
  label: string;
  hint: string;
  amountLabel: string;
  warehouses: Warehouse[];
  rows: WarehouseAmount[];
  onChange: (rows: WarehouseAmount[]) => void;
  name: string;
}) {
  const { t } = useAppearance();
  const [warehouseId, setWarehouseId] = useState("");
  const [amount, setAmount] = useState("");
  const [lineError, setLineError] = useState<string | null>(null);
  const used = new Set(rows.map((row) => row.warehouseId));
  const remaining = warehouses.filter((warehouse) => !used.has(warehouse.id));

  function add() {
    if (!warehouseId) {
      setLineError(t("chooseWarehouseRequired"));
      return;
    }
    const qty = Number(amount);
    if (amount.trim() === "" || !Number.isFinite(qty) || qty < 0) {
      setLineError(t("enterZeroOrGreater"));
      return;
    }
    onChange([...rows, { warehouseId, qty: String(qty) }]);
    setWarehouseId("");
    setAmount("");
    setLineError(null);
  }

  return (
    <div className="rounded-xl border border-zinc-200 px-3 py-3">
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="mt-1 text-xs text-zinc-400">{hint}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm text-zinc-500">
          {t("warehouse")}
          <select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className={`${fieldClass} mt-1`}>
            <option value="">{t("chooseWarehouseShort")}</option>
            {remaining.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        <label className="w-full text-sm text-zinc-500 sm:w-36">
          {amountLabel}
          <input value={amount} onChange={(event) => setAmount(event.target.value)} type="number" min="0" step="0.01" className={`${fieldClass} mt-1`} />
        </label>
        <button type="button" aria-label={`Add ${label.toLowerCase()}`} onClick={add} className="flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-[var(--theme)]">
          <Plus className="size-5" />
        </button>
      </div>
      {lineError ? <p className="mt-2 text-xs text-rose-500">{lineError}</p> : null}
      <ul className="mt-3 space-y-2">
        {rows.length === 0 ? <li className="text-sm text-zinc-400">{t("noneAddedYet")}</li> : null}
        {rows.map((row) => (
          <li key={row.warehouseId} className="flex items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
            <span>
              {warehouses.find((warehouse) => warehouse.id === row.warehouseId)?.name ?? t("warehouse")} · {Number(row.qty).toFixed(2)}
            </span>
            <button type="button" className="text-xs font-medium text-rose-500" onClick={() => onChange(rows.filter((item) => item.warehouseId !== row.warehouseId))}>
              {t("remove")}
            </button>
          </li>
        ))}
      </ul>
      <input type="hidden" name={name} value={JSON.stringify(rows.map((row) => ({ warehouseId: row.warehouseId, qty: Number(row.qty) })))} />
    </div>
  );
}

function SwitchField({
  label,
  checked,
  onChange,
  name,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  name: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 px-3 py-2.5">
      <span className="text-sm text-zinc-600">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-[var(--theme)]" : "bg-zinc-200"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${checked ? "left-5" : "left-0.5"}`} />
      </button>
      <input type="hidden" name={name} value={checked ? "true" : "false"} />
    </div>
  );
}

function UnitSelect({
  name,
  value,
  units,
  onChange,
}: {
  name: string;
  value: string;
  units: StockUnit[];
  onChange: (value: string) => void;
}) {
  const choices = units.some((item) => item.shortName === value) ? units : [{ name: value, shortName: value }, ...units];
  return (
    <select name={name} required value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass}>
      {choices.map((item) => (
        <option key={`${name}-${item.shortName}`} value={item.shortName}>
          {item.name} ({item.shortName})
        </option>
      ))}
    </select>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-zinc-500">
        {label}
        {required ? <span className="text-[var(--theme)]"> *</span> : null}
      </span>
      {children}
    </label>
  );
}
