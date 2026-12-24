'use client'

import { Suspense } from 'react'
import { useAuth } from '@/context/AuthContext'
import { api, type OrderSummary } from '@/lib/api'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'

const STATUS_COLOR: Record<string, string> = {
  pending:   'bg-yellow-100 text-yellow-700',
  confirmed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-600',
}

/* ─── Inner component that reads search params ──────────────────────────── */
function OrdersContent() {
  const { customer, loading }     = useAuth()
  const params                    = useSearchParams()
  const success                   = params.get('success')
  const [orders, setOrders]       = useState<OrderSummary[]>([])
  const [fetching, setFetching]   = useState(true)
  const [error, setError]         = useState('')

  useEffect(() => {
    if (!customer) { setFetching(false); return }
    api.customer.orders()
      .then(r => setOrders(r.data))
      .catch(e => setError(e.message))
      .finally(() => setFetching(false))
  }, [customer])

  if (loading || fetching) {
    return <div className="py-24 text-center text-gray-400">Loading…</div>
  }

  if (!customer) {
    return (
      <div className="py-24 text-center">
        <p className="text-xl font-semibold text-gray-900 mb-4">Please sign in to view your orders</p>
        <Link href="/sign-in?redirect=/account/orders"
          className="inline-block bg-indigo-600 text-white px-8 py-3 rounded-full font-semibold hover:bg-indigo-700">
          Sign In
        </Link>
      </div>
    )
  }

  return (
    <>
      {success && (
        <div className="mb-6 bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm font-medium">
          ✓ Order <strong>{success}</strong> placed successfully!
        </div>
      )}

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
      )}

      <div className="flex flex-col sm:flex-row gap-8">
        {/* Sidebar */}
        <nav className="sm:w-48 shrink-0 space-y-1">
          <Link href="/account"        className="block px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-50 font-medium text-sm">Profile</Link>
          <Link href="/account/orders" className="block px-4 py-2 rounded-lg bg-indigo-50 text-indigo-700 font-medium text-sm">My Orders</Link>
        </nav>

        {/* Orders list */}
        <div className="flex-1">
          {orders.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <div className="text-5xl mb-4">📦</div>
              <p className="text-lg font-medium">No orders yet</p>
              <Link href="/shop" className="mt-4 inline-block text-sm text-indigo-600 hover:underline">Start shopping →</Link>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map(order => (
                <div key={order.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <span className="font-bold text-gray-900 text-sm">{order.ref}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                        {order.status.charAt(0).toUpperCase() + order.status.slice(1)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400">{order.date}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-gray-900">Br {order.total.toFixed(2)}</span>
                    <Link href={`/account/orders/${order.id}`}
                      className="text-xs text-indigo-600 hover:underline font-medium">
                      View →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/* ─── Page shell with Suspense boundary ─────────────────────────────────── */
export default function OrdersPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="text-3xl font-bold text-gray-900 mb-8">My Orders</h1>
      <Suspense fallback={<div className="py-24 text-center text-gray-400">Loading…</div>}>
        <OrdersContent />
      </Suspense>
    </div>
  )
}
