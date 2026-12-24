'use client'

import { useState } from 'react'
import { useCart } from '@/context/CartContext'
import type { ProductDetail } from '@/lib/api'
import { BRAND } from '@/lib/brand'
import ProformaButton from '@/components/store/ProformaButton'

export default function AddToCartButton({ product }: { product: ProductDetail }) {
  const { add, openCart } = useCart()
  const [qty,             setQty]             = useState(1)
  const [selectedVariant, setSelectedVariant] = useState<number | null>(
    product.variants.length === 1 ? product.variants[0].id : null
  )
  const [added, setAdded] = useState(false)

  const variant = product.variants.find(v => v.id === selectedVariant)
  const price   = variant?.price ?? product.price

  function handleAdd() {
    add({
      product_id:         product.id,
      product_variant_id: selectedVariant,
      name:               product.name,
      variant:            variant?.name ?? null,
      price,
      qty,
      image:              product.image,
      slug:               product.slug,
    })
    setAdded(true)
    setTimeout(() => setAdded(false), 2500)
    // Open cart drawer after short delay so the add animation is visible
    setTimeout(() => openCart(), 400)
  }

  const needsVariant = product.variants.length > 1 && !selectedVariant

  return (
    <div className="space-y-4">

      {/* ── Variant selector ────────────────────────────────────────────── */}
      {product.variants.length > 1 && (
        <div>
          <label className="text-sm font-semibold block mb-2" style={{ color: BRAND.textDark }}>
            Select Variant
          </label>
          <div className="flex flex-wrap gap-2">
            {product.variants.map(v => (
              <button key={v.id}
                onClick={() => setSelectedVariant(v.id)}
                disabled={v.stock <= 0}
                className="px-4 py-2 text-sm rounded-sm border font-medium transition-all"
                style={
                  selectedVariant === v.id
                    ? { borderColor: BRAND.green, backgroundColor: `${BRAND.green}15`, color: BRAND.green }
                    : v.stock > 0
                      ? { borderColor: BRAND.border, color: BRAND.textDark }
                      : { borderColor: '#e5e7eb', color: '#d1d5db', cursor: 'not-allowed', textDecoration: 'line-through' }
                }>
                {v.name}
                {v.stock <= 0 && <span className="ml-1 text-xs">(out)</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Qty + Add button ────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        {/* Qty stepper */}
        <div className="flex items-center rounded-sm overflow-hidden border"
          style={{ borderColor: BRAND.border }}>
          <button onClick={() => setQty(q => Math.max(1, q - 1))}
            className="px-3 py-2.5 text-lg font-bold hover:bg-gray-100 transition-colors"
            style={{ color: BRAND.textMuted }}>
            −
          </button>
          <span className="px-4 py-2.5 text-sm font-semibold w-14 text-center border-x"
            style={{ borderColor: BRAND.border }}>
            {qty}
          </span>
          <button onClick={() => setQty(q => q + 1)}
            className="px-3 py-2.5 text-lg font-bold hover:bg-gray-100 transition-colors"
            style={{ color: BRAND.textMuted }}>
            +
          </button>
        </div>

        {/* Add to cart */}
        <button
          onClick={handleAdd}
          disabled={needsVariant}
          className="flex-1 flex items-center justify-center gap-2 py-3 px-6 rounded-sm
            font-semibold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            backgroundColor: added ? '#16a34a' : BRAND.green,
            color: '#fff',
            transform: added ? 'scale(0.98)' : undefined,
          }}>
          {added ? (
            <>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7"/>
              </svg>
              Added to Cart!
            </>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
              </svg>
              Add to Cart · {product.currency}{(price * qty).toFixed(2)}
            </>
          )}
        </button>
      </div>

      <ProformaButton
        items={needsVariant ? [] : [{
          product_id: product.id,
          product_variant_id: selectedVariant,
          qty,
        }]}
        label="Get proforma"
        className="w-full py-2.5 rounded-sm text-sm font-semibold border disabled:opacity-50"
        style={{ borderColor: BRAND.green, color: BRAND.green }}
      />

      {needsVariant && (
        <p className="text-xs" style={{ color: BRAND.danger }}>
          Please select a variant above.
        </p>
      )}
    </div>
  )
}
