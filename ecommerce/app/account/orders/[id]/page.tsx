'use client'

import { useAuth } from '@/context/AuthContext'
import { api, type OrderDetail } from '@/lib/api'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BRAND } from '@/lib/brand'

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>()
  const orderId = Array.isArray(params.id) ? params.id[0] : params.id
  const { customer, loading } = useAuth()
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!customer || !orderId) return
    api.customer.order(orderId)
      .then(setOrder)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load this order'))
  }, [customer, orderId])

  if (loading) return <p className="max-w-3xl mx-auto px-4 py-16 text-sm" style={{ color: BRAND.textMuted }}>Loading…</p>
  if (!customer) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-lg font-semibold mb-4" style={{ color: BRAND.textDark }}>Sign in to see this order</p>
        <Link href={`/sign-in?redirect=/account/orders/${orderId ?? ''}`} className="font-semibold" style={{ color: BRAND.green }}>
          Sign in
        </Link>
      </div>
    )
  }
  if (error) return <p className="max-w-3xl mx-auto px-4 py-16 text-sm" style={{ color: BRAND.danger }}>{error}</p>
  if (!order) return <p className="max-w-3xl mx-auto px-4 py-16 text-sm" style={{ color: BRAND.textMuted }}>Loading order…</p>

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <Link href="/account/orders" className="text-sm font-semibold" style={{ color: BRAND.green }}>← My orders</Link>
      <h1 className="mt-3 text-2xl font-bold" style={{ color: BRAND.textDark }}>{order.ref}</h1>
      <p className="mt-1 text-sm capitalize" style={{ color: BRAND.textMuted }}>{order.status} · {order.date}</p>
      <ul className="mt-6 divide-y bg-white rounded-2xl border border-gray-100">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span style={{ color: BRAND.textDark }}>{item.name} × {item.qty}</span>
            <span className="font-semibold">Br {Number(item.subtotal).toFixed(2)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-right text-base font-bold" style={{ color: BRAND.textDark }}>
        Total Br {Number(order.total).toFixed(2)}
      </p>
    </div>
  )
}
