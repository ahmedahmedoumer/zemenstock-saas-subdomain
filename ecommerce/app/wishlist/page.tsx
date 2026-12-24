'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'
import { api, type WishlistItem } from '@/lib/api'
import { BRAND } from '@/lib/brand'

export default function WishlistPage() {
  const { customer, loading } = useAuth()
  const [items, setItems] = useState<WishlistItem[]>([])
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<number | null>(null)

  useEffect(() => {
    if (loading) return
    if (!customer) {
      setFetching(false)
      return
    }
    api.customer.wishlist()
      .then(r => setItems(r.data))
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load your wishlist.'))
      .finally(() => setFetching(false))
  }, [customer, loading])

  async function remove(productId: number) {
    setRemoving(productId)
    setError('')
    try {
      await api.customer.toggleWishlist(productId)
      setItems(list => list.filter(item => item.product_id !== productId))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that item.')
    } finally {
      setRemoving(null)
    }
  }

  if (loading || fetching) {
    return <div className="max-w-[1500px] mx-auto px-4 py-24 text-center" style={{ color: BRAND.textMuted }}>Loading…</div>
  }

  if (!customer) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center">
        <h1 className="text-2xl font-bold mb-3" style={{ color: BRAND.textDark }}>Your wishlist</h1>
        <p className="mb-6" style={{ color: BRAND.textMuted }}>Sign in to see items you have saved.</p>
        <Link href="/sign-in?redirect=/wishlist"
          className="inline-block px-8 py-3 rounded-sm text-sm font-bold text-white"
          style={{ backgroundColor: BRAND.green }}>
          Sign in
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-[900px] mx-auto px-4 py-10">
      <h1 className="text-2xl font-bold mb-6" style={{ color: BRAND.textDark }}>Your wishlist</h1>
      {error && (
        <p className="mb-4 text-sm px-4 py-3 rounded-sm" style={{ backgroundColor: '#fef2f2', color: BRAND.danger }}>
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-lg font-medium mb-3" style={{ color: BRAND.textDark }}>No saved items yet</p>
          <Link href="/shop" className="text-sm font-semibold hover:underline" style={{ color: BRAND.green }}>
            Browse the shop
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map(item => (
            <li key={item.product_id}
              className="flex items-center gap-4 bg-white p-4 rounded-sm"
              style={{ border: `1px solid ${BRAND.border}` }}>
              <Link href={`/product/${item.slug}`} className="relative w-16 h-16 shrink-0 bg-gray-50 rounded-sm overflow-hidden">
                {item.image
                  ? <Image src={item.image} alt={item.name} fill className="object-contain p-1" sizes="64px" />
                  : <span className="flex h-full items-center justify-center text-2xl">📦</span>}
              </Link>
              <div className="flex-1 min-w-0">
                <Link href={`/product/${item.slug}`} className="font-semibold text-sm hover:underline" style={{ color: BRAND.textDark }}>
                  {item.name}
                </Link>
                <p className="text-sm font-bold mt-1" style={{ color: BRAND.green }}>
                  Br {Number(item.price).toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => remove(item.product_id)}
                disabled={removing === item.product_id}
                className="text-xs font-medium disabled:opacity-50"
                style={{ color: BRAND.danger }}>
                {removing === item.product_id ? 'Removing…' : 'Remove'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
