"use client";

import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { confirmAction } from "@/components/confirm-dialog";
import {
  createStoreCollection,
  deleteStoreCollection,
  getStoreCollections,
  imageSrc,
  money,
  productImages,
  updateStoreCollection,
  type Product,
} from "@/lib/api";
import { useAccess } from "@/lib/access";
import { useAppearance } from "@/lib/appearance";
import { useProducts } from "@/lib/queries";
import { usePageStore } from "@/lib/use-page-store";

const fieldClass =
  "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-800 outline-none focus:border-[var(--theme)]";

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function ProductFace({ product }: { product?: Product }) {
  const { t } = useAppearance();
  const src = product ? imageSrc(productImages(product)[0] ?? null) : null;
  return src ? (
    <img src={src} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-[10px] text-zinc-400">
      {t("noImage")}
    </span>
  );
}

export function CollectionEditor({ collectionId }: { collectionId?: string }) {
  const router = useRouter();
  const access = useAccess();
  const { t } = useAppearance();
  const productsQuery = useProducts();
  const [
    { title, slug, slugTouched, description, order, limit, selected, search, dragId, error, notice, loading, saving },
    set,
  ] = usePageStore(() => ({
    title: "",
    slug: "",
    slugTouched: false,
    description: "",
    order: "0",
    limit: "10",
    selected: [] as string[],
    search: "",
    dragId: null as string | null,
    error: null as string | null,
    notice: null as string | null,
    loading: Boolean(collectionId),
    saving: false,
  }));

  useEffect(() => {
    if (!collectionId) return;
    let active = true;
    getStoreCollections()
      .then((rows) => {
        if (!active) return;
        const row = rows.find((item) => item.id === collectionId);
        if (!row) {
          set({ error: t("collectionNotFound"), loading: false });
          return;
        }
        set({
          title: row.name,
          slug: row.slug,
          slugTouched: true,
          description: row.description ?? "",
          order: String(row.sortOrder ?? 0),
          limit: String(row.displayLimit ?? 10),
        });
        const products = row.products?.length
          ? [...row.products].sort((left, right) => left.sortOrder - right.sortOrder)
          : row.productIds.map((productId, index) => ({ productId, sortOrder: index + 1 }));
        set({ selected: products.map((item) => item.productId), loading: false });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        set({ error: cause instanceof Error ? cause.message : t("couldNotLoadCollection"), loading: false });
      });
    return () => {
      active = false;
    };
  }, [collectionId, set]);

  const catalog = productsQuery.data ?? [];
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return [];
    return catalog
      .filter((product) => `${product.name} ${product.code} ${product.genericName ?? ""}`.toLowerCase().includes(needle))
      .slice(0, 12);
  }, [catalog, search]);

  const canSave = collectionId ? access.can("store", "edit") : access.can("store", "create");
  const canDelete = Boolean(collectionId) && access.can("store", "delete");

  function onTitle(value: string) {
    set({ title: value });
    if (!slugTouched) set({ slug: slugify(value) });
  }

  function addProduct(productId: string) {
    set(({ selected: current }) => ({ selected: current.includes(productId) ? current : [...current, productId] }));
  }

  function removeProduct(productId: string) {
    set(({ selected: current }) => ({ selected: current.filter((id) => id !== productId) }));
  }

  function moveProduct(productId: string, direction: -1 | 1) {
    set(({ selected: current }) => {
      const index = current.indexOf(productId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return { selected: current };
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return { selected: next };
    });
  }

  function dropOn(productId: string) {
    if (!dragId || dragId === productId) return;
    set(({ selected: current }) => {
      const from = current.indexOf(dragId);
      const to = current.indexOf(productId);
      if (from < 0 || to < 0) return { selected: current };
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { selected: next };
    });
    set({ dragId: null });
  }

  function clearForm() {
    set({ title: "", slug: "", slugTouched: false, description: "", order: "0", limit: "10", selected: [], search: "" });
  }

  async function save(another: boolean) {
    set({ notice: null });
    const name = title.trim();
    if (!name) {
      set({ error: t("titleRequired") });
      return;
    }
    const sortOrder = Number(order);
    const displayLimit = Number(limit);
    if (!Number.isInteger(sortOrder)) {
      set({ error: t("orderWholeNumber") });
      return;
    }
    if (!Number.isInteger(displayLimit) || displayLimit < 1 || displayLimit > 48) {
      set({ error: t("limitRange") });
      return;
    }
    set({ saving: true });
    try {
      const body = {
        name,
        slug: slug.trim() || undefined,
        description: description.trim() || null,
        sortOrder,
        displayLimit,
        published: true,
        products: selected.map((productId, index) => ({ productId, sortOrder: index + 1 })),
      };
      const saved = collectionId ? await updateStoreCollection(collectionId, body) : await createStoreCollection(body);
      set({ error: null });
      if (another) {
        if (collectionId) {
          router.push("/store/collections/new");
          return;
        }
        clearForm();
        set({ notice: t("savedCreateAnother") });
        return;
      }
      if (!collectionId) {
        router.replace(`/store/collections/${saved.id}`);
        return;
      }
      set({ slug: saved.slug, notice: t("savedNotice") });
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotSaveCollection") });
    } finally {
      set({ saving: false });
    }
  }

  async function remove() {
    if (!collectionId) return;
    const name = title.trim() || "this collection";
    if (!(await confirmAction(t("deleteCollectionConfirm").replace("{name}", name), { title: t("deleteCollection"), confirmLabel: t("delete") }))) return;
    set({ saving: true, error: null });
    try {
      await deleteStoreCollection(collectionId);
      router.push("/store/collections");
    } catch (cause) {
      set({ error: cause instanceof Error ? cause.message : t("couldNotDeleteCollection"), saving: false });
    }
  }

  const busy = !canSave || saving || loading;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eef0f6] bg-white px-5 py-4 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
        <div>
          <h1 className="text-xl font-semibold text-zinc-800">{collectionId ? t("editCollection") : t("newCollection")}</h1>
          <p className="mt-1 text-sm text-zinc-400">{t("collectionStoreHint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(false)}
            className="rounded-full bg-[var(--theme)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {saving ? t("saving") : t("save")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(true)}
            className="rounded-full border border-zinc-200 px-5 py-2.5 text-sm text-zinc-600 disabled:opacity-60"
          >
            {t("createAnother")}
          </button>
          <Link href="/store/collections" className="rounded-full border border-zinc-200 px-5 py-2.5 text-sm text-zinc-600">
            {t("cancel")}
          </Link>
          {canDelete ? (
            <button
              type="button"
              disabled={saving || loading}
              onClick={() => void remove()}
              className="rounded-full border border-rose-200 px-5 py-2.5 text-sm text-rose-500 disabled:opacity-60"
            >
              {t("delete")}
            </button>
          ) : null}
        </div>
      </div>

      <section className="rounded-2xl border border-[#eef0f6] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
        {loading ? <p className="mb-4 text-sm text-zinc-500">{t("loadingCollection")}</p> : null}
        {error ? <p className="mb-4 text-sm text-rose-500">{error}</p> : null}
        {notice ? <p className="mb-4 text-sm text-emerald-600">{notice}</p> : null}
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
            <Field label={t("title")} required>
              <input value={title} onChange={(event) => onTitle(event.target.value)} required className={fieldClass} />
            </Field>
            <Field label={t("orderColumn")} required>
              <input value={order} onChange={(event) => set({ order: event.target.value })} inputMode="numeric" className={fieldClass} />
            </Field>
          </div>
          <p className="-mt-2 text-xs text-zinc-400">{t("collectionOrderHint")}</p>
          <Field label={t("slug")}>
            <div className="flex overflow-hidden rounded-xl border border-zinc-200 focus-within:border-[var(--theme)]">
              <span className="flex items-center bg-zinc-50 px-3 text-sm text-zinc-400">/shop/collection/</span>
              <input
                value={slug}
                onChange={(event) => {
                  set({ slugTouched: true, slug: slugify(event.target.value) });
                }}
                className="min-w-0 flex-1 bg-white px-3 py-2.5 text-sm text-zinc-800 outline-none"
              />
            </div>
          </Field>
          <Field label={t("description")}>
            <textarea
              value={description}
              onChange={(event) => set({ description: event.target.value })}
              rows={3}
              placeholder={t("optional")}
              className={`${fieldClass} h-auto py-2`}
            />
          </Field>
          <div className="max-w-[160px]">
            <Field label={t("homepageLimit")}>
              <input value={limit} onChange={(event) => set({ limit: event.target.value })} inputMode="numeric" className={fieldClass} />
            </Field>
            <p className="mt-1 text-xs text-zinc-400">{t("homepageLimitHint")}</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-[#eef0f6] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-zinc-800">{t("productsSection")}</h2>
          <span className="text-sm text-zinc-400">{t("selectedCount").replace("{count}", String(selected.length))}</span>
        </div>
        <div className="relative">
          <Field label={t("search")}>
            <input
              value={search}
              onChange={(event) => set({ search: event.target.value })}
              placeholder={t("searchByNameOrCode")}
              className={fieldClass}
            />
          </Field>
          {search.trim() ? (
            <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-zinc-200 bg-white shadow-lg">
              {productsQuery.isPending ? <li className="px-3 py-2 text-sm text-zinc-500">{t("loadingProducts")}</li> : null}
              {productsQuery.isError ? <li className="px-3 py-2 text-sm text-rose-500">{t("couldNotLoadRecords")}</li> : null}
              {matches.map((product) => {
                const added = selectedIds.has(product.id);
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => addProduct(product.id)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[color-mix(in_srgb,var(--theme)_8%,white)] disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <ProductFace product={product} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-zinc-800">{product.name}</span>
                        <span className="block text-xs text-zinc-400">
                          {product.code} · {money(Number(product.price))}
                        </span>
                      </span>
                      <span className={`text-xs font-medium ${added ? "text-zinc-400" : "text-[var(--theme)]"}`}>
                        {added ? t("added") : t("select")}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!productsQuery.isPending && matches.length === 0 ? (
                <li className="px-3 py-2 text-sm text-zinc-500">{t("noProductsMatch")}</li>
              ) : null}
            </ul>
          ) : null}
        </div>

        <div className="mt-5 space-y-2">
          {selected.length === 0 ? <p className="text-sm text-zinc-500">{t("noProductsInCollection")}</p> : null}
          {selected.map((productId, index) => {
            const product = catalog.find((row) => row.id === productId);
            return (
              <div
                key={productId}
                draggable
                onDragStart={() => set({ dragId: productId })}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => dropOn(productId)}
                className={`flex items-center gap-3 rounded-xl border bg-white px-3 py-2 ${dragId === productId ? "border-[var(--theme)]" : "border-zinc-200"}`}
              >
                <button
                  type="button"
                  className="cursor-grab text-zinc-400"
                  aria-label={t("dragProduct").replace("{name}", product?.name ?? t("product"))}
                >
                  <GripVertical className="size-4" />
                </button>
                <span className="w-5 shrink-0 text-sm text-zinc-400">{index + 1}</span>
                <ProductFace product={product} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-800">{product?.name ?? productId}</p>
                  {product ? (
                    <p className="text-xs text-zinc-400">
                      {product.code} · {money(Number(product.price))}
                    </p>
                  ) : null}
                </div>
                <span className="inline-flex items-center">
                  <button
                    type="button"
                    aria-label={t("moveEarlier")}
                    disabled={index === 0}
                    className="text-zinc-400 disabled:opacity-30"
                    onClick={() => moveProduct(productId, -1)}
                  >
                    <ChevronUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("moveLater")}
                    disabled={index === selected.length - 1}
                    className="text-zinc-400 disabled:opacity-30"
                    onClick={() => moveProduct(productId, 1)}
                  >
                    <ChevronDown className="size-4" />
                  </button>
                  <button type="button" aria-label={t("remove")} className="text-rose-500" onClick={() => removeProduct(productId)}>
                    <X className="size-4" />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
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
