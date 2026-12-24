import { api } from '@/lib/api'
import ProductCard from '@/components/store/ProductCard'
import Link from 'next/link'
import type { Metadata } from 'next'
import { BRAND } from '@/lib/brand'

export const revalidate = 60

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ page?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { slug } = await params
    const result = await api.collection(slug, { per_page: 1 })
    return {
      title: `${result.collection.title} | Ade Wire`,
      description: result.collection.description || result.collection.title,
    }
  } catch {
    return { title: 'Collection | Ade Wire' }
  }
}

export default async function ShopCollectionPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { page } = await searchParams

  let result = null
  try {
    result = await api.collection(slug, { page: page ? Number(page) : 1, per_page: 24 })
  } catch {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-24 text-center">
        <p className="text-lg font-semibold" style={{ color: BRAND.textDark }}>Collection not found</p>
        <Link href="/shop" className="mt-4 inline-block text-sm font-medium" style={{ color: BRAND.green }}>
          Back to shop
        </Link>
      </div>
    )
  }

  const { collection, data: products, meta } = result
  const currency = products[0]?.currency ?? 'ETB'
  const current = meta.page

  return (
    <div className="max-w-[1500px] mx-auto px-4 py-8 sm:px-6">
      <nav className="mb-5 flex items-center gap-1.5 text-sm" style={{ color: BRAND.textMuted }}>
        <Link href="/" className="hover:underline" style={{ color: BRAND.green }}>Ade Wire</Link>
        <span>/</span>
        <Link href="/shop" className="hover:underline" style={{ color: BRAND.green }}>Shop</Link>
        <span>/</span>
        <span style={{ color: BRAND.textDark }}>{collection.title}</span>
      </nav>

      <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: BRAND.textMuted }}>
        Collection
      </p>
      <h1 className="mt-1 text-2xl font-bold" style={{ color: BRAND.textDark }}>{collection.title}</h1>
      {collection.description ? (
        <p className="mt-2 max-w-3xl text-sm" style={{ color: BRAND.textMuted }}>{collection.description}</p>
      ) : null}

      <p className="mt-6 mb-5 text-sm" style={{ color: BRAND.textMuted }}>
        <strong style={{ color: BRAND.textDark }}>{meta.total}</strong> product{meta.total === 1 ? '' : 's'}
      </p>

      {products.length === 0 ? (
        <p className="py-16 text-sm" style={{ color: BRAND.textMuted }}>This collection has no products yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} currency={currency} />
          ))}
        </div>
      )}

      {meta.pages > 1 && (
        <nav className="mt-10 flex items-center justify-center gap-3 text-sm">
          {current > 1 && (
            <Link href={`/shop/collection/${collection.slug}?page=${current - 1}`} style={{ color: BRAND.green }}>
              ← Prev
            </Link>
          )}
          <span style={{ color: BRAND.textMuted }}>{current} / {meta.pages}</span>
          {current < meta.pages && (
            <Link href={`/shop/collection/${collection.slug}?page=${current + 1}`} style={{ color: BRAND.green }}>
              Next →
            </Link>
          )}
        </nav>
      )}
    </div>
  )
}
