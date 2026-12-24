'use client'

import { useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useCart } from '@/context/CartContext'
import { BRAND } from '@/lib/brand'
import ProformaButton from './ProformaButton'

export default function CartDrawer() {
  const { items, total, count, isOpen, closeCart, remove, setQty, clear } = useCart()
  const drawerRef = useRef<HTMLDivElement>(null)

  // ── Close on Escape ────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeCart()
    }
    if (isOpen) document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isOpen, closeCart])

  // ── Lock body scroll when open ─────────────────────────────────────────
  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [isOpen])

  if (!isOpen && typeof document !== 'undefined') {
    // Still render (for animation), just hidden via transform
  }

  return (
    <>
      {/* ── Backdrop ──────────────────────────────────────────────────── */}
      <div
        onClick={closeCart}
        className="fixed inset-0 z-[300] transition-opacity duration-300"
        style={{
          backgroundColor: 'rgba(0,0,0,0.5)',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
        }}
        aria-hidden="true"
      />

      {/* ── Drawer panel ──────────────────────────────────────────────── */}
      <div
        ref={drawerRef}
        className="fixed top-0 right-0 h-full z-[301] flex flex-col bg-white shadow-2xl
          transition-transform duration-300 ease-in-out"
        style={{
          width: 'min(420px, 100vw)',
          transform: isOpen ? 'translateX(0)' : 'translateX(100%)',
        }}
        aria-label="Shopping cart">

        {/* ── Header ──────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-4 border-b"
          style={{ backgroundColor: BRAND.green, borderColor: 'rgba(255,255,255,0.15)' }}>
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
            </svg>
            <h2 className="text-white font-bold text-lg">My Cart</h2>
            {count > 0 && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
                {count}
              </span>
            )}
          </div>
          <button onClick={closeCart}
            className="text-white/80 hover:text-white hover:bg-white/10 p-1.5 rounded-full transition-colors">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* ── Empty state ───────────────────────────────────────────────── */}
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center flex-1 px-6 text-center">
            <svg className="w-20 h-20 mb-4" style={{ color: '#d1d5db' }} fill="none"
              stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1}
                d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
            </svg>
            <p className="font-semibold text-gray-700 text-lg mb-1">Your cart is empty</p>
            <p className="text-sm text-gray-400 mb-6">Add some items to get started</p>
            <button onClick={closeCart}
              className="px-6 py-2.5 rounded-sm text-sm font-semibold text-white transition-colors"
              style={{ backgroundColor: BRAND.green }}>
              Continue Shopping
            </button>
          </div>
        ) : (
          <>
            {/* ── Items list ──────────────────────────────────────────── */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {items.map(item => (
                <CartItem
                  key={`${item.product_id}-${item.product_variant_id ?? 'base'}`}
                  item={item}
                  onRemove={() => remove(item.product_id, item.product_variant_id)}
                  onQtyChange={q => setQty(item.product_id, q, item.product_variant_id)}
                  onClose={closeCart}
                />
              ))}
            </div>

            {/* ── Footer ──────────────────────────────────────────────── */}
            <div className="border-t px-5 py-4 space-y-3" style={{ borderColor: BRAND.border }}>
              {/* Subtotal */}
              <div className="flex justify-between items-center">
                <span className="text-sm text-gray-500">Subtotal ({count} item{count !== 1 ? 's' : ''})</span>
                <span className="font-bold text-lg" style={{ color: BRAND.textDark }}>
                  Br {total.toFixed(2)}
                </span>
              </div>

              {/* CTA */}
              <Link href="/checkout" onClick={closeCart}
                className="block w-full text-center py-3 rounded-sm text-sm font-bold text-white transition-colors"
                style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
                Proceed to Checkout →
              </Link>
              <Link href="/cart" onClick={closeCart}
                className="block w-full text-center py-2.5 rounded-sm text-sm font-medium border transition-colors hover:bg-gray-50"
                style={{ borderColor: BRAND.border, color: BRAND.textDark }}>
                View Full Cart
              </Link>
              <ProformaButton
                items={items.map(item => ({
                  product_id: item.product_id,
                  product_variant_id: item.product_variant_id,
                  qty: item.qty,
                }))}
                label="Download proforma"
                className="w-full text-center py-2.5 rounded-sm text-sm font-semibold border disabled:opacity-60"
                style={{ borderColor: BRAND.green, color: BRAND.green }}
              />

              {/* Clear cart */}
              <button onClick={clear}
                className="w-full text-xs text-center py-1 transition-colors hover:underline"
                style={{ color: BRAND.textMuted }}>
                Clear cart
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}

/* ── Single cart item row ──────────────────────────────────────────────── */
function CartItem({
  item, onRemove, onQtyChange, onClose
}: {
  item:        ReturnType<typeof useCart>['items'][number]
  onRemove:    () => void
  onQtyChange: (q: number) => void
  onClose:     () => void
}) {
  return (
    <div className="flex gap-3 py-3 border-b last:border-b-0" style={{ borderColor: '#f0f0f0' }}>
      {/* Image */}
      <Link href={`/product/${item.slug}`} onClick={onClose}
        className="relative w-16 h-16 shrink-0 rounded-sm overflow-hidden bg-gray-100">
        {item.image
          ? <Image src={item.image} alt={item.name} fill className="object-contain p-1" sizes="64px"/>
          : <div className="w-full h-full flex items-center justify-center text-2xl">📦</div>
        }
      </Link>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <Link href={`/product/${item.slug}`} onClick={onClose}
          className="text-sm font-medium line-clamp-2 leading-snug hover:underline"
          style={{ color: BRAND.textDark }}>
          {item.name}
        </Link>
        {item.variant && (
          <p className="text-xs mt-0.5" style={{ color: BRAND.textMuted }}>{item.variant}</p>
        )}
        <p className="text-sm font-bold mt-1" style={{ color: BRAND.green }}>
          Br {(item.price * item.qty).toFixed(2)}
        </p>

        {/* Qty stepper + remove */}
        <div className="flex items-center gap-2 mt-2">
          <div className="flex items-center border rounded-sm overflow-hidden text-sm"
            style={{ borderColor: BRAND.border }}>
            <button
              onClick={() => onQtyChange(item.qty - 1)}
              className="px-2 py-1 font-bold text-gray-500 hover:bg-gray-100 transition-colors">
              −
            </button>
            <span className="px-2 py-1 font-semibold min-w-[28px] text-center">{item.qty}</span>
            <button
              onClick={() => onQtyChange(item.qty + 1)}
              className="px-2 py-1 font-bold text-gray-500 hover:bg-gray-100 transition-colors">
              +
            </button>
          </div>
          <button onClick={onRemove}
            className="text-xs hover:underline transition-colors"
            style={{ color: BRAND.danger }}>
            Remove
          </button>
          <ProformaButton
            items={[{
              product_id: item.product_id,
              product_variant_id: item.product_variant_id,
              qty: item.qty,
            }]}
            label="Get proforma"
            className="text-xs font-semibold underline disabled:opacity-60"
            style={{ color: BRAND.green }}
          />
        </div>
      </div>
    </div>
  )
}
