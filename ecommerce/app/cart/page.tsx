'use client'

import { useCart } from '@/context/CartContext'
import Image from 'next/image'
import Link from 'next/link'
import ProformaButton from '@/components/store/ProformaButton'
import { BRAND } from '@/lib/brand'

export default function CartPage() {
  const { items, total, remove, setQty } = useCart()

  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <div className="text-6xl mb-6">🛒</div>
        <h1 className="text-2xl font-bold text-gray-900 mb-3">Your cart is empty</h1>
        <p className="text-gray-500 mb-8">Looks like you haven&apos;t added anything yet.</p>
        <Link href="/shop" className="inline-block bg-indigo-600 text-white px-8 py-3 rounded-full font-semibold hover:bg-indigo-700 transition-colors">
          Start Shopping
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="text-3xl font-bold text-gray-900 mb-8">Your Cart</h1>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Items */}
        <div className="flex-1 space-y-4">
          {items.map(item => (
            <div key={`${item.product_id}-${item.product_variant_id}`}
              className="flex gap-4 p-4 bg-white rounded-xl border border-gray-100 shadow-sm">
              {/* Image */}
              <Link href={`/product/${item.slug}`} className="relative w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-gray-50">
                {item.image
                  ? <Image src={item.image} alt={item.name} fill className="object-cover" sizes="80px" />
                  : <div className="w-full h-full flex items-center justify-center text-2xl">📦</div>
                }
              </Link>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <Link href={`/product/${item.slug}`} className="font-semibold text-gray-900 hover:text-indigo-600 line-clamp-2 text-sm">
                  {item.name}
                </Link>
                {item.variant && <p className="text-xs text-gray-400 mt-0.5">{item.variant}</p>}
                <p className="text-sm font-bold text-gray-900 mt-1">
                  Br {item.price.toFixed(2)} × {item.qty} = Br {(item.price * item.qty).toFixed(2)}
                </p>
              </div>

              {/* Controls */}
              <div className="flex flex-col items-end gap-2 shrink-0">
                <button onClick={() => remove(item.product_id, item.product_variant_id)}
                  className="text-red-400 hover:text-red-600 text-xs font-medium">Remove</button>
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
                <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden">
                  <button onClick={() => setQty(item.product_id, item.qty - 1, item.product_variant_id)}
                    className="px-2 py-1 text-gray-500 hover:bg-gray-50 font-bold">−</button>
                  <span className="px-3 py-1 text-sm font-semibold">{item.qty}</span>
                  <button onClick={() => setQty(item.product_id, item.qty + 1, item.product_variant_id)}
                    className="px-2 py-1 text-gray-500 hover:bg-gray-50 font-bold">+</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Summary */}
        <div className="lg:w-72 shrink-0">
          <div className="bg-gray-50 rounded-2xl p-6 border border-gray-100 sticky top-24">
            <h2 className="font-bold text-lg text-gray-900 mb-4">Order Summary</h2>
            <div className="space-y-2 text-sm text-gray-600 mb-4">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-gray-900">Br {total.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>Shipping</span>
                <span>Calculated at checkout</span>
              </div>
            </div>
            <div className="border-t pt-4 flex justify-between font-bold text-gray-900 mb-6">
              <span>Estimated Total</span>
              <span>Br {total.toFixed(2)}</span>
            </div>
            <Link href="/checkout"
              className="block w-full text-center bg-indigo-600 text-white py-3 rounded-xl font-semibold hover:bg-indigo-700 transition-colors">
              Proceed to Checkout
            </Link>
            <ProformaButton
              items={items.map(item => ({
                product_id: item.product_id,
                product_variant_id: item.product_variant_id,
                qty: item.qty,
              }))}
              label="Download proforma"
              className="mt-2 w-full text-center py-2.5 rounded-xl text-sm font-semibold border disabled:opacity-60"
              style={{ borderColor: BRAND.green, color: BRAND.green }}
            />
            <Link href="/shop" className="block text-center text-sm text-gray-500 hover:text-gray-700 mt-3 transition-colors">
              ← Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
