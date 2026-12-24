import { api } from '@/lib/api'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import AddToCartButton from './AddToCartButton'
import ProductCard from '@/components/store/ProductCard'
import { BRAND } from '@/lib/brand'

export const revalidate = 60

interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { slug } = await params
    const p = await api.product(slug)
    return {
      title:       p.meta_title || p.name,
      description: p.meta_description || p.description?.slice(0, 160),
      openGraph:   { images: p.image ? [{ url: p.image }] : [] },
    }
  } catch {
    return { title: 'Product' }
  }
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params

  let product = null
  try {
    product = await api.product(slug)
  } catch {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-24 text-center">
        <p className="text-5xl mb-4">📦</p>
        <h1 className="text-2xl font-bold mb-3" style={{ color: BRAND.textDark }}>Product not found</h1>
        <Link href="/shop"
          className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
          style={{ color: BRAND.green }}>
          ← Back to shop
        </Link>
      </div>
    )
  }

  const allImages = [
    ...(product.image ? [{ id: 0, url: product.image }] : []),
    ...product.images.filter(i => i.url !== product.image),
  ]

  const hasDiscount = product.base_price > product.price
  const discountPct = hasDiscount
    ? Math.round((1 - product.price / product.base_price) * 100)
    : 0

  const currency    = product.currency
  const hasDesc     = product.description && product.description.trim().length > 0
  const hasNote     = product.note && product.note.trim().length > 0

  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 py-8">

      {/* ── Breadcrumb ──────────────────────────────────────────────────── */}
      <nav className="flex items-center gap-1.5 text-sm mb-6" style={{ color: BRAND.textMuted }}>
        <Link href="/" className="hover:underline" style={{ color: BRAND.green }}>Home</Link>
        <span>/</span>
        <Link href="/shop" className="hover:underline" style={{ color: BRAND.green }}>Shop</Link>
        {product.category && (
          <>
            <span>/</span>
            <Link href={`/shop?category=${product.category}`}
              className="hover:underline" style={{ color: BRAND.green }}>
              {product.category}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="truncate max-w-xs font-medium" style={{ color: BRAND.textDark }}>{product.name}</span>
      </nav>

      {/* ── Main grid: image + info ──────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 bg-white rounded-xl p-6 sm:p-8"
        style={{ border: `1px solid ${BRAND.border}`, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}>

        {/* ── Image gallery ───────────────────────────────────────────── */}
        <div>
          <div className="relative bg-gray-50 rounded-lg overflow-hidden flex items-center justify-center"
            style={{ height: '420px' }}>
            {allImages[0] ? (
              <Image
                src={allImages[0].url}
                alt={product.name}
                fill
                className="object-contain p-6"
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-gray-300">
                <svg className="w-28 h-28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={0.8}>
                  <rect x="3" y="3" width="18" height="18" rx="2"/>
                  <circle cx="8.5" cy="8.5" r="1.5"/>
                  <path d="M21 15l-5-5L5 21"/>
                </svg>
                <span className="text-sm text-gray-400">No image available</span>
              </div>
            )}

            {hasDiscount && (
              <span className="absolute top-3 left-3 text-xs font-bold px-2.5 py-1 rounded-full text-white"
                style={{ backgroundColor: BRAND.danger }}>
                -{discountPct}%
              </span>
            )}
          </div>

          {/* Thumbnails */}
          {allImages.length > 1 && (
            <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
              {allImages.map(img => (
                <div key={img.id}
                  className="relative w-16 h-16 shrink-0 rounded-lg overflow-hidden bg-gray-50 cursor-pointer
                    hover:ring-2 ring-offset-1 transition-all"
                  style={{ border: `1px solid ${BRAND.border}`, ['--tw-ring-color' as string]: BRAND.green }}>
                  <Image src={img.url} alt={product.name} fill className="object-contain p-1" sizes="64px"/>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Product info (right column) ──────────────────────────────── */}
        <div className="flex flex-col">

          {/* Category + Brand pills */}
          <div className="flex flex-wrap gap-2 mb-3">
            {product.category && (
              <Link href={`/shop?category=${product.category}`}
                className="text-xs font-semibold px-3 py-1 rounded-full"
                style={{ backgroundColor: `${BRAND.green}15`, color: BRAND.green }}>
                {product.category}
              </Link>
            )}
            {product.brand && typeof product.brand === 'object' && (product.brand as { name?: string }).name && (
              <span className="text-xs font-semibold px-3 py-1 rounded-full"
                style={{ backgroundColor: '#f3f4f6', color: BRAND.textMuted }}>
                {(product.brand as { name: string }).name}
              </span>
            )}
          </div>

          {/* Product name */}
          <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug tracking-tight"
            style={{ color: BRAND.textDark }}>
            {product.name}
          </h1>

          {/* SKU / Unit row */}
          <div className="flex flex-wrap gap-4 mt-2 text-xs" style={{ color: BRAND.textMuted }}>
            {product.sku  && <span>SKU: <strong className="text-gray-600">{product.sku}</strong></span>}
            {product.unit && <span>Unit: <strong className="text-gray-600">{product.unit}</strong></span>}
          </div>

          {/* Divider */}
          <div className="my-4 border-t" style={{ borderColor: BRAND.border }} />

          {/* Price block */}
          <div className="flex items-baseline gap-3 p-4 rounded-xl"
            style={{ backgroundColor: `${BRAND.green}08`, border: `1px solid ${BRAND.green}20` }}>
            <span className="text-3xl font-extrabold tracking-tight" style={{ color: BRAND.textDark }}>
              {currency} {product.price.toFixed(2)}
            </span>
            {hasDiscount && (
              <span className="text-lg line-through" style={{ color: BRAND.textMuted }}>
                {currency} {product.base_price.toFixed(2)}
              </span>
            )}
            {hasDiscount && (
              <span className="text-sm font-bold px-2.5 py-0.5 rounded-full text-white"
                style={{ backgroundColor: BRAND.danger }}>
                Save {discountPct}%
              </span>
            )}
          </div>

          {/* Add to cart */}
          <div className="mt-5">
            <AddToCartButton product={product} />
          </div>

          {/* Features strip */}
          <div className="mt-5 grid grid-cols-3 gap-2 text-xs">
            {[
              { svg: 'M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12', label: 'Fast Delivery' },
              { svg: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z', label: 'Genuine Product' },
              { svg: 'M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3', label: 'Easy Returns' },
            ].map(f => (
              <div key={f.label}
                className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl text-center font-medium"
                style={{ backgroundColor: '#f8faf6', color: BRAND.textMuted }}>
                <svg className="w-5 h-5" style={{ color: BRAND.green }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={f.svg}/>
                </svg>
                {f.label}
              </div>
            ))}
          </div>

          {/* Collections */}
          {product.collections.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {product.collections.map((cSlug: string) => (
                <Link key={cSlug} href={`/shop/collection/${cSlug}`}
                  className="text-xs px-3 py-1 rounded-full font-medium hover:text-white hover:bg-green-700 transition-colors"
                  style={{ backgroundColor: `${BRAND.green}12`, color: BRAND.green, border: `1px solid ${BRAND.green}25` }}>
                  {cSlug}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          DESCRIPTION / NOTES SECTION  —  full width below the main card
          ══════════════════════════════════════════════════════════════════ */}
      {(hasDesc || hasNote) && (
        <div className="mt-6 bg-white rounded-xl overflow-hidden"
          style={{ border: `1px solid ${BRAND.border}`, boxShadow: '0 1px 6px rgba(0,0,0,0.05)' }}>

          {/* Tab-style header */}
          <div className="flex border-b" style={{ borderColor: BRAND.border }}>
            <div className="px-6 py-4 text-sm font-bold border-b-2"
              style={{ borderBottomColor: BRAND.green, color: BRAND.green }}>
              About this product
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">

            {/* Description */}
            {hasDesc && (
              <div>
                <h2 className="text-base font-bold mb-3 flex items-center gap-2"
                  style={{ color: BRAND.textDark }}>
                  <svg className="w-4 h-4" style={{ color: BRAND.green }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
                  </svg>
                  Description
                </h2>
                <div
                  className="text-sm leading-7 max-w-3xl"
                  style={{ color: '#374151' }}
                  dangerouslySetInnerHTML={{ __html: product.description }}
                />
              </div>
            )}

            {/* Note — amber callout */}
            {hasNote && (
              <div className="flex gap-3 p-4 rounded-xl"
                style={{ backgroundColor: '#fffbeb', border: '1px solid #fcd34d' }}>
                <svg className="w-5 h-5 mt-0.5 shrink-0" style={{ color: '#d97706' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                </svg>
                <div>
                  <p className="text-xs font-bold mb-0.5" style={{ color: '#92400e' }}>Product Note</p>
                  <p className="text-sm leading-relaxed" style={{ color: '#78350f' }}>{product.note}</p>
                </div>
              </div>
            )}

            {/* Specs table: SKU / category / unit / brand */}
            <div>
              <h2 className="text-base font-bold mb-3 flex items-center gap-2"
                style={{ color: BRAND.textDark }}>
                <svg className="w-4 h-4" style={{ color: BRAND.green }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                </svg>
                Specifications
              </h2>
              <div className="rounded-xl overflow-hidden text-sm"
                style={{ border: `1px solid ${BRAND.border}` }}>
                {[
                  { label: 'SKU / Code',   value: product.sku },
                  { label: 'Category',     value: product.category },
                  { label: 'Unit',         value: product.unit },
                  { label: 'Brand',        value: product.brand && typeof product.brand === 'object'
                      ? (product.brand as { name?: string }).name ?? null
                      : (typeof product.brand === 'string' ? product.brand : null) },
                ].filter(r => r.value).map((row, idx, arr) => (
                  <div key={row.label}
                    className="flex"
                    style={{ borderBottom: idx < arr.length - 1 ? `1px solid ${BRAND.border}` : 'none',
                      backgroundColor: idx % 2 === 0 ? '#f9fafb' : '#ffffff' }}>
                    <div className="w-36 shrink-0 px-4 py-3 font-semibold" style={{ color: BRAND.textMuted }}>{row.label}</div>
                    <div className="flex-1 px-4 py-3" style={{ color: BRAND.textDark }}>{String(row.value)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Related products ──────────────────────────────────────────────── */}
      {product.related.length > 0 && (
        <section className="mt-10">
          <div className="flex items-center justify-between mb-5">
            <div>
              <p className="text-xs font-bold tracking-widest uppercase mb-0.5"
                style={{ color: BRAND.green }}>
                You may also like
              </p>
              <h2 className="text-xl font-extrabold tracking-tight" style={{ color: BRAND.textDark }}>Related Products</h2>
            </div>
            {product.category && (
              <Link href={`/shop?category=${product.category}`}
                className="text-sm font-semibold hover:underline flex items-center gap-1"
                style={{ color: BRAND.green }}>
                See all →
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {product.related.map((p: { id: number; name: string; slug: string; price: number; image: string | null; in_stock: boolean; currency?: string }) => (
              <ProductCard key={p.id} product={{ ...p, currency: p.currency ?? currency }} currency={currency} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
