'use client'

import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import { api, type OrderSummary } from '@/lib/api'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BRAND } from '@/lib/brand'
import type { ShippingMethod } from '@/lib/api'

/* ============================================================================
 | Checkout page — requires auth. Unauthenticated users see an inline
 | Sign In / Create Account gate with ?redirect=/checkout passed through.
 * ========================================================================= */
export default function CheckoutPage() {
  const { items, total, clear, closeCart } = useCart()
  const { customer, loading: authLoading } = useAuth()
  const router                             = useRouter()

  // Close cart drawer if it was open
  useEffect(() => { closeCart() }, [closeCart])

  // ── Empty cart ────────────────────────────────────────────────────────────
  if (!authLoading && items.length === 0) {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-24 text-center">
        <p className="text-5xl mb-4">🛒</p>
        <p className="text-xl font-bold mb-3" style={{ color: BRAND.textDark }}>Your cart is empty</p>
        <Link href="/shop"
          className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
          style={{ color: BRAND.green }}>
          ← Continue shopping
        </Link>
      </div>
    )
  }

  // ── Loading auth ──────────────────────────────────────────────────────────
  if (authLoading) {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-24 text-center">
        <div className="inline-block w-8 h-8 border-4 border-t-green-600 rounded-full animate-spin"
          style={{ borderColor: `${BRAND.border} ${BRAND.border} ${BRAND.border} ${BRAND.green}` }} />
      </div>
    )
  }

  // ── Not authenticated → show inline auth gate ─────────────────────────────
  if (!customer) {
    return (
      <div className="max-w-[1500px] mx-auto px-4 py-10">
        <div className="grid lg:grid-cols-[1fr_380px] gap-8 items-start">
          <AuthGate />
          <OrderSummaryCard items={items} total={total} currency="Br" />
        </div>
      </div>
    )
  }

  // ── Authenticated → full checkout form ───────────────────────────────────
  return <CheckoutForm customer={customer} items={items} total={total} clear={clear} router={router} />
}

/* ============================================================================
 | Auth gate — tabs: Sign In / Create Account
 * ========================================================================= */
function AuthGate() {
  const [tab, setTab] = useState<'signin' | 'register'>('signin')

  return (
    <div className="bg-white rounded-sm p-8 shadow-sm" style={{ border: `1px solid ${BRAND.border}` }}>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Image src="/logo.png" alt="Ade Wire" width={48} height={48} className="object-contain" />
        <div>
          <h2 className="text-xl font-bold" style={{ color: BRAND.textDark }}>Almost there!</h2>
          <p className="text-sm" style={{ color: BRAND.textMuted }}>Sign in or create an account to complete your order.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b mb-6" style={{ borderColor: BRAND.border }}>
        {(['signin', 'register'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className="flex-1 py-2.5 text-sm font-semibold transition-colors"
            style={{
              borderBottom: tab === t ? `2px solid ${BRAND.green}` : '2px solid transparent',
              color: tab === t ? BRAND.green : BRAND.textMuted,
              marginBottom: '-1px',
            }}>
            {t === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        ))}
      </div>

      {tab === 'signin' ? <InlineSignIn /> : <InlineRegister />}
    </div>
  )
}

/* ── Inline sign-in form ──────────────────────────────────────────────────── */
function InlineSignIn() {
  const { login }             = useAuth()
  const router                = useRouter()
  const [loginVal, setLogin]  = useState('')
  const [password, setPass]   = useState('')
  const [loading,  setLoading]= useState(false)
  const [error,    setError]  = useState('')
  const [showPass, setShow]   = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      await login(loginVal, password)
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials.')
    } finally { setLoading(false) }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input label="Email" type="email" value={loginVal}
        onChange={setLogin} placeholder="email@example.com" required />

      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-medium" style={{ color: BRAND.textDark }}>Password</span>
          <Link href="/forgot-password" className="text-xs hover:underline" style={{ color: BRAND.green }}>Forgot?</Link>
        </div>
        <div className="relative">
          <input type={showPass ? 'text' : 'password'} value={password}
            onChange={e => setPass(e.target.value)} required placeholder="••••••••"
            className="w-full border rounded-sm px-4 py-2.5 text-sm focus:outline-none focus:ring-2 pr-11"
            style={{ borderColor: BRAND.border }}/>
          <button type="button" onClick={() => setShow(s => !s)} tabIndex={-1}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs"
            style={{ color: BRAND.textMuted }}>
            {showPass ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {error && <ErrorBox msg={error} />}

      <SubmitButton loading={loading} label="Sign In & Continue" />
    </form>
  )
}

/* ── Inline register form ─────────────────────────────────────────────────── */
function InlineRegister() {
  const { register }  = useAuth()
  const router        = useRouter()
  const [form, setForm] = useState({ name:'', phone:'', email:'', password:'', password_confirmation:'' })
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')

  function update(k: keyof typeof form, v: string) { setForm(f => ({ ...f, [k]: v })) }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form.password !== form.password_confirmation) { setError('Passwords do not match.'); return }
    setLoading(true); setError('')
    try {
      await register(form)
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.')
    } finally { setLoading(false) }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Input label="Full Name"       type="text"     value={form.name}                  onChange={v => update('name', v)}                  placeholder="Your full name"       required />
      <Input label="Phone Number"    type="tel"      value={form.phone}                 onChange={v => update('phone', v)}                 placeholder="09xxxxxxxx"           required />
      <Input label="Email"           type="email"    value={form.email}                 onChange={v => update('email', v)}                 placeholder="email@example.com"    required />
      <Input label="Password"        type="password" value={form.password}              onChange={v => update('password', v)}              placeholder="Min 6 characters"     required />
      <Input label="Confirm Password"type="password" value={form.password_confirmation} onChange={v => update('password_confirmation', v)} placeholder="Repeat password"      required />

      {error && <ErrorBox msg={error} />}

      <SubmitButton loading={loading} label="Create Account & Continue" />
    </form>
  )
}

/* ============================================================================
 | Full checkout form (authenticated)
 * ========================================================================= */
function CheckoutForm({
  customer, items, total, clear, router,
}: {
  customer: NonNullable<ReturnType<typeof useAuth>['customer']>
  items:    ReturnType<typeof useCart>['items']
  total:    number
  clear:    () => void
  router:   ReturnType<typeof useRouter>
}) {
  const [notes,    setNotes]    = useState('')
  const [shipping, setShipping] = useState<number | null>(null)
  const [methods,  setMethods]  = useState<ShippingMethod[]>([])
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')

  // Load shipping methods on mount
  useEffect(() => {
    api.shippingMethods().then(r => {
      setMethods(r.data)
      if (r.data.length > 0) setShipping(r.data[0].id)
    }).catch(() => {})
  }, [])

  const selectedMethod  = methods.find(m => m.id === shipping)
  const shippingCost    = selectedMethod
    ? (total >= (selectedMethod.free_above ?? Infinity) ? 0 : selectedMethod.price)
    : 0
  const grandTotal      = total + shippingCost
  const currency        = 'Br'

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const order = await api.customer.checkout({
        items: items.map(i => ({
          product_id:         i.product_id,
          product_variant_id: i.product_variant_id ?? null,
          qty:                i.qty,
          price:              i.price,
        })),
        shipping_method_id: shipping ?? undefined,
        order_notes:        notes || undefined,
      })
      clear()
      router.push(`/account/orders?success=${order.ref}`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to place order. Please try again.')
    } finally { setLoading(false) }
  }

  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 py-10">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-sm mb-6" style={{ color: BRAND.textMuted }}>
        <Link href="/" className="hover:underline" style={{ color: BRAND.green }}>Ade Wire</Link>
        <span>/</span>
        <Link href="/cart" className="hover:underline" style={{ color: BRAND.green }}>Cart</Link>
        <span>/</span>
        <span style={{ color: BRAND.textDark }}>Checkout</span>
      </nav>

      <h1 className="text-2xl font-bold mb-8" style={{ color: BRAND.textDark }}>Checkout</h1>

      <form onSubmit={placeOrder}>
        <div className="grid lg:grid-cols-[1fr_380px] gap-8 items-start">

          {/* ── Left column ─────────────────────────────────────────── */}
          <div className="space-y-5">

            {/* Customer info */}
            <Section title="Customer Information">
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 rounded-full flex items-center justify-center text-white font-bold text-lg"
                  style={{ backgroundColor: BRAND.green }}>
                  {customer.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="font-semibold text-sm" style={{ color: BRAND.textDark }}>{customer.name}</p>
                  <p className="text-xs" style={{ color: BRAND.textMuted }}>{customer.email ?? customer.phone}</p>
                </div>
                <Link href="/account" className="ml-auto text-xs hover:underline" style={{ color: BRAND.green }}>
                  Edit
                </Link>
              </div>
            </Section>

            <PreviousOrders />

            {/* Shipping method */}
            {methods.length > 0 && (
              <Section title="Shipping Method">
                <div className="space-y-2">
                  {methods.map(m => {
                    const cost = total >= (m.free_above ?? Infinity) ? 0 : m.price
                    return (
                      <label key={m.id}
                        className="flex items-start gap-3 p-3 rounded-sm cursor-pointer transition-colors"
                        style={{
                          border: `1px solid ${shipping === m.id ? BRAND.green : BRAND.border}`,
                          backgroundColor: shipping === m.id ? `${BRAND.green}08` : '#fff',
                        }}>
                        <input type="radio" name="shipping" value={m.id}
                          checked={shipping === m.id}
                          onChange={() => setShipping(m.id)}
                          className="mt-0.5 accent-green-700" />
                        <div className="flex-1">
                          <p className="text-sm font-semibold" style={{ color: BRAND.textDark }}>{m.name}</p>
                          {m.description && (
                            <p className="text-xs mt-0.5" style={{ color: BRAND.textMuted }}>{m.description}</p>
                          )}
                          {m.estimated && (
                            <p className="text-xs mt-0.5" style={{ color: BRAND.textMuted }}>Est: {m.estimated}</p>
                          )}
                        </div>
                        <span className="text-sm font-bold shrink-0" style={{ color: cost === 0 ? BRAND.success : BRAND.textDark }}>
                          {cost === 0 ? 'FREE' : `${currency}${cost.toFixed(2)}`}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </Section>
            )}

            {/* Order notes */}
            <Section title="Order Notes (optional)">
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={3}
                placeholder="Special instructions, delivery notes…"
                className="w-full border rounded-sm px-4 py-3 text-sm focus:outline-none focus:ring-2 resize-none"
                style={{ borderColor: BRAND.border }}
              />
            </Section>

            {error && <ErrorBox msg={error} />}
          </div>

          {/* ── Right column: order summary ──────────────────────────── */}
          <OrderSummaryCard
            items={items} total={total} currency={currency}
            shippingCost={shippingCost} shippingLabel={selectedMethod?.name}
            grandTotal={grandTotal}>
            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-sm text-sm font-bold transition-colors disabled:opacity-60"
              style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
              {loading ? 'Placing order…' : `Place Order · ${currency}${grandTotal.toFixed(2)}`}
            </button>
          </OrderSummaryCard>
        </div>
      </form>
    </div>
  )
}

/* ============================================================================
 | Shared: Order Summary Card
 * ========================================================================= */
function OrderSummaryCard({
  items, total, currency, shippingCost, shippingLabel, grandTotal, children
}: {
  items:         ReturnType<typeof useCart>['items']
  total:         number
  currency:      string
  shippingCost?: number
  shippingLabel?: string
  grandTotal?:   number
  children?:     React.ReactNode
}) {
  const gt = grandTotal ?? total

  return (
    <div className="bg-white rounded-sm p-6 sticky top-24"
      style={{ border: `1px solid ${BRAND.border}` }}>
      <h2 className="font-bold text-base mb-4" style={{ color: BRAND.textDark }}>
        Order Summary ({items.length} item{items.length !== 1 ? 's' : ''})
      </h2>

      {/* Items */}
      <ul className="space-y-3 mb-4 text-sm max-h-64 overflow-y-auto pr-1">
        {items.map(item => (
          <li key={`${item.product_id}-${item.product_variant_id ?? 'base'}`}
            className="flex items-center gap-3">
            <div className="relative w-12 h-12 shrink-0 rounded-sm overflow-hidden bg-gray-100">
              {item.image
                ? <Image src={item.image} alt={item.name} fill className="object-contain p-1" sizes="48px"/>
                : <div className="w-full h-full flex items-center justify-center text-xl">📦</div>
              }
              <span className="absolute -top-1.5 -right-1.5 w-5 h-5 text-xs font-bold flex items-center
                justify-center rounded-full text-white"
                style={{ backgroundColor: BRAND.green }}>
                {item.qty}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium line-clamp-1" style={{ color: BRAND.textDark }}>{item.name}</p>
              {item.variant && <p className="text-xs" style={{ color: BRAND.textMuted }}>{item.variant}</p>}
            </div>
            <span className="text-xs font-semibold shrink-0" style={{ color: BRAND.textDark }}>
              {currency}{(item.price * item.qty).toFixed(2)}
            </span>
          </li>
        ))}
      </ul>

      {/* Totals */}
      <div className="border-t pt-4 space-y-2 text-sm" style={{ borderColor: BRAND.border }}>
        <div className="flex justify-between" style={{ color: BRAND.textMuted }}>
          <span>Subtotal</span>
          <span>{currency}{total.toFixed(2)}</span>
        </div>
        {shippingCost !== undefined && (
          <div className="flex justify-between" style={{ color: BRAND.textMuted }}>
            <span>{shippingLabel ?? 'Shipping'}</span>
            <span style={{ color: shippingCost === 0 ? BRAND.success : BRAND.textMuted }}>
              {shippingCost === 0 ? 'FREE' : `${currency}${shippingCost.toFixed(2)}`}
            </span>
          </div>
        )}
        <div className="flex justify-between font-bold text-base pt-2 border-t"
          style={{ borderColor: BRAND.border, color: BRAND.textDark }}>
          <span>Total</span>
          <span>{currency}{gt.toFixed(2)}</span>
        </div>
      </div>

      {children && <div className="mt-5">{children}</div>}

      {!children && (
        <p className="text-xs text-center mt-4" style={{ color: BRAND.textMuted }}>
          Sign in above to place your order
        </p>
      )}
    </div>
  )
}

/* ============================================================================
 | Tiny shared components
 * ========================================================================= */
function PreviousOrders() {
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    api.customer.orders({ per_page: 5 })
      .then((result) => setOrders(result.data))
      .catch(() => setOrders([]))
      .finally(() => setReady(true))
  }, [])

  return (
    <Section title="Your previous orders">
      {!ready ? (
        <p className="text-sm" style={{ color: BRAND.textMuted }}>Loading your orders…</p>
      ) : orders.length === 0 ? (
        <p className="text-sm" style={{ color: BRAND.textMuted }}>You have no earlier orders yet.</p>
      ) : (
        <ul className="space-y-2">
          {orders.map((order) => (
            <li key={order.id} className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-semibold" style={{ color: BRAND.textDark }}>{order.ref}</span>
                <span className="ml-2" style={{ color: BRAND.textMuted }}>{order.date}</span>
              </span>
              <span className="font-semibold" style={{ color: BRAND.textDark }}>Br {Number(order.total).toFixed(2)}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/account/orders" className="mt-3 inline-block text-sm font-semibold hover:underline" style={{ color: BRAND.green }}>
        See all orders
      </Link>
    </Section>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-sm p-6" style={{ border: `1px solid ${BRAND.border}` }}>
      <h3 className="font-bold text-sm mb-4 pb-3 border-b"
        style={{ color: BRAND.textDark, borderColor: BRAND.border }}>
        {title}
      </h3>
      {children}
    </div>
  )
}

function Input({
  label, type, value, onChange, placeholder, required = true,
}: {
  label: string; type: string; value: string
  onChange: (v: string) => void; placeholder: string; required?: boolean
}) {
  return (
    <div>
      <label className="block text-sm font-medium mb-1" style={{ color: BRAND.textDark }}>
        {label}
      </label>
      <input
        type={type} value={value}
        onChange={e => onChange(e.target.value)}
        required={required} placeholder={placeholder}
        className="w-full border rounded-sm px-4 py-2.5 text-sm focus:outline-none focus:ring-2"
        style={{ borderColor: BRAND.border }}
      />
    </div>
  )
}

function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="px-4 py-3 rounded-sm text-sm font-medium"
      style={{ backgroundColor: '#fef2f2', color: BRAND.danger, border: `1px solid #fecaca` }}>
      {msg}
    </div>
  )
}

function SubmitButton({ loading, label }: { loading: boolean; label: string }) {
  return (
    <button type="submit" disabled={loading}
      className="w-full py-3 rounded-sm text-sm font-bold transition-colors disabled:opacity-60"
      style={{ backgroundColor: BRAND.green, color: '#fff' }}>
      {loading ? 'Please wait…' : label}
    </button>
  )
}
