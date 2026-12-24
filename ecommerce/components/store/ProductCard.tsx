'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import type { ProductCard as ProductCardType } from '@/lib/api'
import { useCart } from '@/context/CartContext'
import { BRAND } from '@/lib/brand'
import { useState } from 'react'

interface Props {
  product: ProductCardType
  currency?: string
  variant?: 'default' | 'showcase'
}

export default function ProductCard({ product, currency = '$', variant = 'default' }: Props) {
  const { add, openCart } = useCart()
  const router                                   = useRouter()
  const [selected, setSelected]                  = useState(false)

  const showcase = variant === 'showcase'
  const featured = product.badges?.some((badge) => badge.toLowerCase() === 'featured') ?? false

  const hasDiscount = !!product.original_price && product.original_price > product.price
  const discountPct = hasDiscount
    ? Math.round((1 - product.price / product.original_price!) * 100)
    : 0

  /* ── Navigate to product detail ───────────────────────────────────────── */
  function handleCardClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement
    if (target.closest('[data-cart-zone]')) return   // ignore cart btn clicks
    setSelected(true)
    setTimeout(() => router.push(`/product/${product.slug}`), 150)
  }

  /* ── Add to cart ──────────────────────────────────────────────────────── */
  function handleAdd(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    add({
      product_id:         product.id,
      name:               product.name,
      slug:               product.slug,
      price:              product.price,
      qty:                1,
      image:              product.image,
      product_variant_id: null,
    })
    openCart()
  }

  return (
    <div
      onClick={handleCardClick}
      className={`group flex flex-col bg-white overflow-hidden cursor-pointer ${
        showcase
          ? 'rounded-2xl shadow-[0_8px_24px_rgba(20,92,56,0.08)] hover:-translate-y-1 hover:shadow-[0_16px_32px_rgba(20,92,56,0.16)]'
          : 'rounded-sm'
      }`}
      style={{
        border:     selected ? `2px solid ${BRAND.green}` : `1px solid ${showcase ? '#e7efe9' : BRAND.border}`,
        boxShadow:  selected ? `0 0 0 3px ${BRAND.green}25` : undefined,
        transform:  selected ? 'scale(0.97)' : undefined,
        transition: 'transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease',
      }}>

      {/* ── Image ─────────────────────────────────────────────────────── */}
      <div
        className={`relative flex items-center justify-center ${showcase ? 'bg-[#fbfefb]' : 'bg-gray-50'}`}
        style={{ height: showcase ? '200px' : '180px' }}
      >
        {product.image ? (
          <Image src={product.image} alt={product.name} fill
            className="object-contain p-3 group-hover:scale-105 transition-transform duration-300"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw" />
        ) : (
          <div className="flex items-center justify-center text-gray-300">
            <svg className="w-14 h-14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1}>
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <path d="M21 15l-5-5L5 21"/>
            </svg>
          </div>
        )}

        {hasDiscount && (
          <span className="absolute top-2 left-2 text-xs font-bold text-white px-1.5 py-0.5 rounded-full"
            style={{ backgroundColor: BRAND.danger }}>
            -{discountPct}%
          </span>
        )}
        {showcase && featured && (
          <span className="absolute top-2 right-2 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
            style={{ backgroundColor: BRAND.gold, color: '#3f2d00' }}>
            Featured
          </span>
        )}
      </div>

      {/* ── Info ──────────────────────────────────────────────────────── */}
      <div className={`flex flex-col flex-1 ${showcase ? 'gap-2 p-3.5' : 'gap-1.5 p-3'}`}>
        <p className={`${showcase ? 'text-[15px] font-semibold' : 'text-sm font-medium'} line-clamp-2 leading-snug`} style={{ color: BRAND.textDark }}>
          {product.name}
        </p>

        <div className="flex items-baseline gap-2">
          <span className={showcase ? 'text-xl font-extrabold' : 'text-base font-bold'} style={{ color: showcase ? BRAND.green : BRAND.textDark }}>
            {currency}{product.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          {hasDiscount && (
            <span className="text-xs line-through" style={{ color: BRAND.textMuted }}>
              {currency}{product.original_price!.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          )}
        </div>

        {showcase ? (
          <span
            className="w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: product.in_stock ? '#e8f8ee' : '#fdecec',
              color: product.in_stock ? BRAND.success : BRAND.danger,
            }}
          >
            {product.in_stock ? 'In stock' : 'Out of stock'}
          </span>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full shrink-0 ${product.in_stock ? 'bg-green-500' : 'bg-red-400'}`} />
            <span className="text-xs font-medium"
              style={{ color: product.in_stock ? BRAND.success : BRAND.danger }}>
              {product.in_stock ? 'Available' : 'Out of stock'}
            </span>
          </div>
        )}

        {/* ── Cart controls ───────────────────────────────────────────── */}
        <div className="mt-auto pt-1" data-cart-zone>
          <button
            onClick={handleAdd}
            disabled={!product.in_stock}
            className={`w-full flex items-center justify-center gap-1.5 px-3
              text-sm font-semibold transition-colors
              disabled:opacity-40 disabled:cursor-not-allowed ${showcase ? 'rounded-full py-2.5' : 'rounded-sm py-1.5 font-medium'}`}
            style={{
              backgroundColor: product.in_stock ? BRAND.green : '#e5e7eb',
              color: product.in_stock ? '#fff' : BRAND.textMuted,
            }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
            </svg>
            {product.in_stock ? 'Add to cart' : 'Out of stock'}
          </button>
        </div>
      </div>
    </div>
  )
}
