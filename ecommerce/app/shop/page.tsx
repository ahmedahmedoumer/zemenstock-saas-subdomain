import { api } from '@/lib/api'
import ProductCard from '@/components/store/ProductCard'
import ShopFilters from './ShopFilters'
import SortSelect from './SortSelect'
import Link from 'next/link'
import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'
import { Suspense } from 'react'

export const metadata: Metadata = { title: 'Shop | Ade Wire' }
export const revalidate = 30

interface SearchParams {
  q?: string
  collection?: string
  category?: string
  sort?: string
  min?: string
  max?: string
  page?: string
  [key: string]: string | undefined
}

// Next.js 16: searchParams is a Promise
export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const sp = await searchParams

  const params = {
    q:          sp.q,
    collection: sp.collection,
    category:   sp.category,
    sort:       sp.sort ?? 'latest',
    min:        sp.min  ? Number(sp.min)  : undefined,
    max:        sp.max  ? Number(sp.max)  : undefined,
    page:       sp.page ? Number(sp.page) : 1,
    per_page:   24,
  }

  let result = null
  try {
    result = await api.shop(params)
  } catch {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-24 text-center">
        <p className="text-5xl mb-4">🔌</p>
        <p className="text-lg font-semibold mb-2" style={{ color: BRAND.textDark }}>
          Could not load products
        </p>
        <p className="text-sm mb-6" style={{ color: BRAND.textMuted }}>
          Please check your connection and try again.
        </p>
        <Link href="/" className="text-sm font-medium hover:underline" style={{ color: BRAND.green }}>
          ← Back to home
        </Link>
      </div>
    )
  }

  const { data: products, meta, filters } = result
  const currency = filters.price.currency

  // Page title based on active filter
  const pageTitle = sp.q
    ? `Results for "${sp.q}"`
    : sp.collection
      ? sp.collection.replace(/-/g, ' ')
      : sp.category
        ? sp.category.replace(/-/g, ' ')
        : 'All Products'

  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 py-8">

      {/* ── Breadcrumb ──────────────────────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-sm mb-5" style={{ color: BRAND.textMuted }}>
        <Link href="/" className="hover:underline" style={{ color: BRAND.green }}>Ade Wire</Link>
        <span>/</span>
        <span style={{ color: BRAND.textDark, textTransform: 'capitalize' }}>{pageTitle}</span>
      </nav>

      {/* ── Title ───────────────────────────────────────────────────────── */}
      <h1 className="text-2xl font-bold mb-6 capitalize" style={{ color: BRAND.textDark }}>
        {pageTitle}
      </h1>

      <div className="flex flex-col lg:flex-row gap-6">

        {/* ── Filters sidebar ─────────────────────────────────────────── */}
        <aside className="w-full lg:w-60 shrink-0">
          <ShopFilters filters={filters} currentParams={sp} />
        </aside>

        {/* ── Products area ───────────────────────────────────────────── */}
        <div className="flex-1 min-w-0">

          {/* Sort + count bar */}
          <div className="flex items-center justify-between mb-5 pb-3 border-b"
            style={{ borderColor: BRAND.border }}>
            <span className="text-sm" style={{ color: BRAND.textMuted }}>
              <strong style={{ color: BRAND.textDark }}>{meta.total}</strong> product{meta.total !== 1 ? 's' : ''}
            </span>
            {/* SortSelect uses useSearchParams → must be inside Suspense */}
            <Suspense fallback={
              <select className="text-sm border rounded-sm px-3 py-2 opacity-50"
                style={{ borderColor: BRAND.border }} disabled>
                <option>Newest first</option>
              </select>
            }>
              <SortSelect current={sp.sort ?? 'latest'} />
            </Suspense>
          </div>

          {products.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-5xl mb-4">🔍</p>
              <p className="text-lg font-semibold mb-2" style={{ color: BRAND.textDark }}>
                No products found
              </p>
              <p className="text-sm mb-6" style={{ color: BRAND.textMuted }}>
                Try adjusting your filters or search term.
              </p>
              <Link href="/shop"
                className="text-sm font-medium hover:underline"
                style={{ color: BRAND.green }}>
                Clear filters
              </Link>
            </div>
          ) : (
            <>
              {/* Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {products.map(p => (
                  <ProductCard key={p.id} product={p} currency={currency} />
                ))}
              </div>

              {/* Pagination */}
              {meta.pages > 1 && (
                <Pagination current={meta.page} total={meta.pages} params={sp} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Pagination ──────────────────────────────────────────────────────────── */
function Pagination({
  current, total, params,
}: {
  current: number
  total:   number
  params:  SearchParams
}) {
  function buildHref(page: number) {
    const p = new URLSearchParams(
      Object.fromEntries(
        Object.entries(params).filter(([, v]) => v !== undefined)
      ) as Record<string, string>
    )
    p.set('page', String(page))
    return `/shop?${p.toString()}`
  }

  // Show at most 7 page buttons around current
  const pages: (number | '…')[] = []
  if (total <= 7) {
    for (let i = 1; i <= total; i++) pages.push(i)
  } else {
    pages.push(1)
    if (current > 3) pages.push('…')
    for (let i = Math.max(2, current - 1); i <= Math.min(total - 1, current + 1); i++) pages.push(i)
    if (current < total - 2) pages.push('…')
    pages.push(total)
  }

  return (
    <nav className="flex justify-center items-center gap-1 mt-10">
      {current > 1 && (
        <Link href={buildHref(current - 1)}
          className="px-3 py-2 text-sm rounded-sm border hover:bg-gray-50 transition-colors"
          style={{ borderColor: BRAND.border, color: BRAND.textMuted }}>
          ← Prev
        </Link>
      )}
      {pages.map((p, i) => p === '…' ? (
        <span key={`ellipsis-${i}`} className="px-2 py-2 text-sm" style={{ color: BRAND.textMuted }}>…</span>
      ) : (
        <Link key={p} href={buildHref(p as number)}
          className="w-9 h-9 flex items-center justify-center rounded-sm text-sm font-medium transition-colors"
          style={p === current
            ? { backgroundColor: BRAND.green, color: '#fff' }
            : { border: `1px solid ${BRAND.border}`, color: BRAND.textDark }}>
          {p}
        </Link>
      ))}
      {current < total && (
        <Link href={buildHref(current + 1)}
          className="px-3 py-2 text-sm rounded-sm border hover:bg-gray-50 transition-colors"
          style={{ borderColor: BRAND.border, color: BRAND.textMuted }}>
          Next →
        </Link>
      )}
    </nav>
  )
}
