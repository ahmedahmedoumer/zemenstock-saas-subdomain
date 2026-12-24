import { api, API_BASE, type Category, type HomeSection, type ProductCard as ProductCardType } from '@/lib/api'
import Image from 'next/image'
import Link from 'next/link'
import ProductCard from '@/components/store/ProductCard'
import CollectionRow from '@/components/store/CollectionRow'
import { BRAND } from '@/lib/brand'
import NewsletterSection from '@/components/store/NewsletterSection'

export const revalidate = 60

/* ============================================================================
 | Page — fetches data in parallel, renders departments + featured catalog
 * ========================================================================= */
export default async function HomePage() {

  // ── Parallel fetch: home data, departments (categories), collections ──────
  const [homeResult, categoriesResult, collectionsResult] = await Promise.allSettled([
    api.home(),
    api.categories(),
    api.collections(),
  ])

  // If the store is entirely offline, show fallback
  if (homeResult.status === 'rejected') {
    return (
      <div className="flex flex-col items-center justify-center min-h-96 text-center p-8">
        <p className="text-xl font-bold" style={{ color: BRAND.textDark }}>Store is unavailable</p>
        <p className="text-sm mt-2" style={{ color: BRAND.textMuted }}>
          Cannot connect to {API_BASE}. Please try again later.
        </p>
      </div>
    )
  }

  const { settings, banners, sections } = homeResult.value
  const categories  = categoriesResult.status  === 'fulfilled' ? categoriesResult.value.data  : []
  const collections = collectionsResult.status === 'fulfilled' ? collectionsResult.value.data : []

  const currency = settings.currency_symbol ?? settings.currency_code ?? '$'
  const storeName = settings.store_name ?? 'Ade Wire'
  const tagline   = settings.tagline    ?? 'Your Trusted Partner for Technology Solutions'

  const orderedCollections = [...collections].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0) || left.title.localeCompare(right.title),
  )

  return (
    <>
      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <Hero storeName={storeName} tagline={tagline} metaDesc={settings.meta_description} />

      {/* ── Collections / Categories horizontal scroll row ───────────────── */}
      {(orderedCollections.length > 0 || categories.length > 0) && (
        <CollectionsRow categories={categories} collections={orderedCollections} />
      )}

      {/* ── Banners ─────────────────────────────────────────────────────── */}
      {banners.length > 0 && (
        <section className="max-w-[1500px] mx-auto px-4 pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {banners.slice(0, 2).map(b => (
              <Link key={b.id} href={b.link ?? '/shop'}
                className="group relative block overflow-hidden rounded-sm bg-gray-200"
                style={{ height: '220px' }}>
                {b.image && (
                  <Image src={b.image} alt={b.title ?? 'Banner'} fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                    sizes="(max-width: 768px) 100vw, 50vw" priority />
                )}
                {b.title && (
                  <div className="absolute inset-0 flex items-end p-5"
                    style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.6), transparent)' }}>
                    <span className="text-white font-bold text-lg">{b.title}</span>
                  </div>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Departments ─────────────────────────────────────────────────── */}
      {(categories.length > 0 || orderedCollections.length > 0) && (
        <DepartmentsSection categories={categories} collections={orderedCollections} />
      )}

      {sections.filter((section) => section.type !== 'collection').map((section, idx) => (
        <HomeSectionBlock key={idx} section={section} currency={currency} />
      ))}

      {/* Collections first, ordered by their number. Featured catalog follows. */}
      <CollectionShowcase collections={orderedCollections} currency={currency} />
      <FeaturedCatalog currency={currency} />

      <NewsletterSection />
    </>
  )
}

function Hero({ storeName, tagline, metaDesc }: {
  storeName: string; tagline: string; metaDesc?: string
}) {
  return (
    <section className="relative overflow-hidden" style={{ backgroundColor: BRAND.green }}>
      {/* Stripe texture — translucent so the green background shows through */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          opacity: 0.55,
          backgroundImage: [
            'repeating-linear-gradient(90deg, transparent 0 22px, rgba(255,255,255,0.16) 22px 23px, transparent 23px 46px)',
            'repeating-linear-gradient(0deg, transparent 0 22px, rgba(255,255,255,0.10) 22px 23px, transparent 23px 46px)',
          ].join(', '),
          maskImage: 'radial-gradient(ellipse at center, #000 28%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, #000 28%, transparent 78%)',
        }}
      />

      <div className="max-w-[1500px] mx-auto px-4 py-14 text-center relative">
        <p className="text-xs font-semibold tracking-[0.3em] uppercase mb-4" style={{ color: BRAND.gold }}>
          ◆ {storeName.toUpperCase()}&apos;S OFFICIAL HARDWARE HUB
        </p>
        <h1 className="text-5xl sm:text-6xl font-extrabold text-white mb-3 tracking-tight">
          {storeName}
        </h1>
        <p className="text-xl sm:text-2xl font-semibold italic mb-5" style={{ color: BRAND.gold }}>
          {tagline}
        </p>
        {metaDesc && (
          <p className="text-sm max-w-xl mx-auto mb-8 leading-relaxed" style={{ color: 'rgba(255,255,255,0.75)' }}>
            {metaDesc}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/shop"
            className="px-8 py-3 rounded-sm text-sm font-bold transition-colors"
            style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
            Shop Now
          </Link>
          <Link href="/contact"
            className="px-8 py-3 rounded-sm text-sm font-bold border border-white text-white hover:bg-white/10 transition-colors">
            Contact Us
          </Link>
        </div>
      </div>

      {/* Feature strip */}
      <div className="border-t" style={{ borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(0,0,0,0.18)' }}>
        <div className="max-w-[1500px] mx-auto px-4 py-5">
          <div className="grid grid-cols-3 gap-4 text-center">
            {/* Same-day Delivery */}
            <div className="flex flex-col items-center gap-1.5">
              <svg className="w-8 h-8 text-white/90" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12"/>
              </svg>
              <span className="text-xs font-medium text-white">Same-day Delivery</span>
            </div>
            {/* Genuine Guaranteed */}
            <div className="flex flex-col items-center gap-1.5">
              <svg className="w-8 h-8 text-white/90" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"/>
              </svg>
              <span className="text-xs font-medium text-white">Genuine Guaranteed</span>
            </div>
            {/* 24/7 Tech Desk */}
            <div className="flex flex-col items-center gap-1.5">
              <svg className="w-8 h-8 text-white/90" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round"
                  d="M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 01-.825-.242m9.345-8.334a2.126 2.126 0 00-.476-.095 48.64 48.64 0 00-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0011.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155"/>
              </svg>
              <span className="text-xs font-medium text-white">24/7 Tech Desk</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
 | Collections / Categories horizontal scroll row  (right below hero)
 * ========================================================================= */
function CollectionsRow({
  categories, collections,
}: {
  categories:  Category[]
  collections: { id: number; title: string; slug: string; products_count: number }[]
}) {
  // Build items — prefer collections (branded bundles), fallback to categories
  const items = collections.length > 0
    ? collections.map(c => ({ label: c.title, href: `/shop/collection/${c.slug}`, count: c.products_count }))
    : categories.map(c => ({ label: c.name,  href: `/shop?category=${c.slug}`,   count: c.products_count }))

  if (items.length === 0) return null

  return (
    <section style={{ backgroundColor: BRAND.green }}>
      <div className="max-w-[1500px] mx-auto px-4">
        {/* Scrollable row of pill chips */}
        <div className="flex gap-2 overflow-x-auto scrollbar-none py-3">
          {/* "All" pill */}
          <Link href="/shop"
            className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold
              transition-colors whitespace-nowrap"
            style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
            </svg>
            All Products
          </Link>

          {items.map(item => (
            <Link key={item.label} href={item.href}
              className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium
                whitespace-nowrap border transition-colors hover:bg-white/20"
              style={{ borderColor: 'rgba(255,255,255,0.3)', color: 'white' }}>
              {item.label}
              {item.count > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full font-bold"
                  style={{ backgroundColor: 'rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.9)' }}>
                  {item.count}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
 | Departments section
 * ========================================================================= */
function DepartmentsSection({
  categories, collections
}: {
  categories:  Category[]
  collections: { id: number; title: string; slug: string; products_count: number }[]
}) {
  // Prefer categories (product categories with counts) over collections for dept chips
  // Fall back to collections if categories is empty
  const depts = categories.length > 0
    ? categories.map(c => ({ label: c.name,  slug: c.slug,  count: c.products_count, isCategory: true  }))
    : collections.map(c => ({ label: c.title, slug: c.slug, count: c.products_count, isCategory: false }))

  if (depts.length === 0) return null

  return (
    <section className="max-w-[1500px] mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <p className="text-xs font-bold tracking-widest uppercase mb-0.5" style={{ color: BRAND.green }}>
            Browse by
          </p>
          <h2 className="text-xl font-bold" style={{ color: BRAND.textDark }}>Departments</h2>
        </div>
        <Link href="/shop"
          className="text-sm font-medium hover:underline flex items-center gap-1"
          style={{ color: BRAND.green }}>
          All products <span className="text-base">→</span>
        </Link>
      </div>

      {/* Department cards */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
        {depts.slice(0, 16).map(dept => (
          <Link
            key={dept.slug}
            href={dept.isCategory
              ? `/shop?category=${encodeURIComponent(dept.slug)}`
              : `/shop/collection/${encodeURIComponent(dept.slug)}`}
            className="group flex flex-col items-center gap-2 p-3 rounded-sm text-center
              bg-white hover:shadow-md transition-shadow"
            style={{ border: `1px solid ${BRAND.border}` }}>
            {/* Icon circle */}
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-xl"
              style={{ backgroundColor: `${BRAND.green}15` }}>
              <span style={{ color: BRAND.green }}>🏷️</span>
            </div>
            <span className="text-xs font-semibold leading-tight line-clamp-2"
              style={{ color: BRAND.textDark }}>
              {dept.label}
            </span>
            {dept.count > 0 && (
              <span className="text-xs" style={{ color: BRAND.textMuted }}>
                {dept.count} item{dept.count !== 1 ? 's' : ''}
              </span>
            )}
          </Link>
        ))}

        {/* "See all departments" card */}
        {depts.length > 16 && (
          <Link href="/shop"
            className="flex flex-col items-center justify-center gap-2 p-3 rounded-sm text-center
              border-dashed hover:shadow-md transition-shadow"
            style={{ border: `2px dashed ${BRAND.border}` }}>
            <span className="text-2xl" style={{ color: BRAND.textMuted }}>+</span>
            <span className="text-xs font-medium" style={{ color: BRAND.textMuted }}>
              {depts.length - 16} more
            </span>
          </Link>
        )}
      </div>
    </section>
  )
}

/* ============================================================================
 | Home section block (from homepage_lineup config)
 * ========================================================================= */
function HomeSectionBlock({ section, currency }: { section: HomeSection; currency: string }) {
  if (section.type === 'newsletter') return <NewsletterSection />

  if (section.type === 'banner' && section.image) {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-4">
        <Link href={section.link ?? '/shop'}
          className="relative block overflow-hidden rounded-sm bg-gray-100"
          style={{ height: '160px' }}>
          <Image src={section.image} alt={section.title ?? 'Banner'} fill className="object-cover" />
        </Link>
      </div>
    )
  }

  if (section.type === 'collection' && section.products && section.products.length > 0) {
    return (
      <ProductSection
        title={section.title ?? 'Featured Products'}
        label="Featured Catalog"
        seeAllHref={section.slug ? `/shop/collection/${section.slug}` : '/shop'}
        products={section.products}
        currency={currency}
      />
    )
  }

  return null
}

/* ============================================================================
 | One horizontal block per published collection, then the featured catalog
 * ========================================================================= */
async function CollectionShowcase({
  collections, currency,
}: {
  collections: { title: string; slug: string; products_count: number; limit?: number }[]
  currency: string
}) {
  const visible = collections.filter((collection) => collection.products_count > 0)
  if (!visible.length) return null

  const results = await Promise.allSettled(
    visible.map((collection) => api.collection(collection.slug, {
      per_page: Math.min(24, Math.max(1, collection.limit ?? 10)),
    })),
  )

  return (
    <>
      {results.map((result, index) => {
        if (result.status !== 'fulfilled' || result.value.data.length === 0) return null
        const collection = visible[index]
        return (
          <CollectionRow
            key={collection.slug}
            title={result.value.collection.title || collection.title}
            seeAllHref={`/shop/collection/${collection.slug}`}
            products={result.value.data}
            currency={currency}
          />
        )
      })}
    </>
  )
}

async function FeaturedCatalog({ currency }: { currency: string }) {
  let products: ProductCardType[] = []
  try {
    products = (await api.shop({ per_page: 8, sort: 'latest' })).data
  } catch {
    return null
  }
  if (!products.length) return null
  return (
    <section className="max-w-[1500px] mx-auto px-4 py-8">
      <div
        className="rounded-3xl px-3 py-5 sm:px-6 sm:py-7"
        style={{
          background: 'linear-gradient(180deg, #fff8dc 0%, #ffffff 28%, #f3faf5 100%)',
          border: '1px solid #f3e4a8',
        }}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide"
              style={{ backgroundColor: BRAND.gold, color: '#3f2d00' }}
            >
              Just in
            </span>
            <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl" style={{ color: BRAND.textDark }}>
              Latest arrivals
            </h2>
          </div>
          <Link
            href="/shop"
            className="shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: BRAND.green }}
          >
            See all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {products.slice(0, 8).map((product) => (
            <ProductCard key={product.id} product={product} currency={currency} variant="showcase" />
          ))}
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
 | Reusable product section block
 * ========================================================================= */
function ProductSection({
  title, label, seeAllHref, products, currency
}: {
  title:       string
  label:       string
  seeAllHref:  string
  products:    ProductCardType[]
  currency:    string
}) {
  return (
    <section className="max-w-[1500px] mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <p className="text-xs font-bold tracking-widest uppercase mb-0.5" style={{ color: BRAND.green }}>
            {label}
          </p>
          <h2 className="text-xl font-bold" style={{ color: BRAND.textDark }}>{title}</h2>
        </div>
        <Link href={seeAllHref}
          className="inline-flex items-center gap-1 text-sm font-medium px-4 py-2 rounded-sm
            border transition-colors hover:text-white hover:bg-green-700"
          style={{ borderColor: BRAND.green, color: BRAND.green }}>
          See all <span className="text-base">→</span>
        </Link>
      </div>

      {/* Grid — 6 columns on desktop like the screenshot */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {products.slice(0, 12).map(p => (
          <ProductCard key={p.id} product={p} currency={currency} />
        ))}
      </div>
    </section>
  )
}
