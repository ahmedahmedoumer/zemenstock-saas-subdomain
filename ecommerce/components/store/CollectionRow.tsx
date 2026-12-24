'use client'

import { useRef } from 'react'
import Link from 'next/link'
import ProductCard from '@/components/store/ProductCard'
import type { ProductCard as ProductCardType } from '@/lib/api'
import { BRAND } from '@/lib/brand'

export default function CollectionRow({
  title, seeAllHref, products, currency,
}: {
  title: string
  seeAllHref: string
  products: ProductCardType[]
  currency: string
}) {
  const scroller = useRef<HTMLDivElement>(null)

  function showMore() {
    scroller.current?.scrollBy({ left: 520, behavior: 'smooth' })
  }

  return (
    <section className="max-w-[1500px] mx-auto px-4 py-6">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: BRAND.textMuted }}>
            Collection
          </p>
          <h2 className="mt-0.5 text-2xl font-bold" style={{ color: BRAND.textDark }}>{title}</h2>
        </div>
        <Link href={seeAllHref} className="shrink-0 text-sm font-medium" style={{ color: BRAND.green }}>
          Explore <span aria-hidden>›</span>
        </Link>
      </div>

      <div className="relative">
        <div
          ref={scroller}
          className="flex gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {products.map((product) => (
            <div key={product.id} className="w-[250px] shrink-0">
              <ProductCard product={product} currency={currency} />
            </div>
          ))}
        </div>
        {products.length > 2 && (
          <button
            type="button"
            aria-label={`Show more ${title}`}
            onClick={showMore}
            className="absolute top-24 right-1 hidden h-10 w-10 items-center justify-center rounded-full text-xl text-white shadow md:flex"
            style={{ backgroundColor: BRAND.green }}
          >
            ›
          </button>
        )}
      </div>
    </section>
  )
}
