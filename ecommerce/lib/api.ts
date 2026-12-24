/**
 * Thin API client for the Laravel storefront API.
 *
 * Base URL: NEXT_PUBLIC_API_URL  (e.g. https://api.yourdomain.com/api/storefront)
 *
 * Usage (server components):
 *   import { api } from '@/lib/api'
 *   const home = await api.home()
 *
 * Usage (client components):
 *   const { data } = useSWR('/shop', api.shop)
 */

const PROD_API = 'https://api.adewire.com/api/storefront'
const DEV_API = 'http://127.0.0.1:3001/api/storefront'

function resolveApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '')
  const isLoopback = !configured || /localhost|127\.0\.0\.1/.test(configured)
  // .env.local overrides .env.production during `next build`. Never ship a
  // loopback API URL in the production bundle.
  if (process.env.NODE_ENV === 'production' && isLoopback) return PROD_API
  return configured || (process.env.NODE_ENV === 'production' ? PROD_API : DEV_API)
}

export const API_BASE = resolveApiBase()
const BASE = API_BASE

/** Read the token from localStorage (client-side only) */
function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('storefront_token')
}

type FetchOptions = RequestInit & { token?: string | null }

async function request<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const { token, ...init } = options
  const tok = token ?? getToken()

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
    'x-tenant-slug': process.env.NEXT_PUBLIC_TENANT_SLUG || 'zemen',
    ...(init.headers ?? {}),
  }

  const res = await fetch(`${BASE}${path}`, { ...init, headers })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const record = body as Record<string, unknown>
    const msg = (typeof record.message === 'string' && record.message)
      || (typeof record.error === 'string' && record.error)
      || undefined
    throw new ApiError(res.status, msg ?? `Request failed: ${res.status}`, body)
  }

  return res.json() as Promise<T>
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body: unknown = null,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/* ============================================================================
 | Public API methods
 * ========================================================================= */

export const api = {
  // ── Store meta & homepage ──────────────────────────────────────────────────
  settings:   ()                       => request<StoreSettings>('/settings'),
  home:       ()                       => request<HomePayload>('/home'),

  // ── Product catalogue ──────────────────────────────────────────────────────
  shop:       (params?: ShopParams)    => request<ShopResponse>(`/shop${buildQuery(params as Record<string,unknown>)}`),
  product:    (slug: string)           => request<ProductDetail>(`/products/${slug}`),
  search:     (q: string, limit = 8)  => request<SearchResponse>(`/search?q=${encodeURIComponent(q)}&limit=${limit}`),

  // ── Categories (departments) ───────────────────────────────────────────────
  categories:   ()                               => request<CategoriesResponse>('/categories'),

  // ── Collections ────────────────────────────────────────────────────────────
  collections:  ()                               => request<CollectionsResponse>('/collections'),
  collection:   (slug: string, params?: ShopParams) =>
                  request<CollectionResponse>(`/collections/${slug}${buildQuery(params as Record<string,unknown>)}`),

  // ── Cart utilities ─────────────────────────────────────────────────────────
  cartStock:  (items: CartStockItem[])  => request<CartStockResponse>('/cart/stock', {
    method: 'POST',
    body: JSON.stringify({ items }),
  }),

  shippingMethods: ()                  => request<ShippingResponse>('/shipping-methods'),

  // ── CMS pages ──────────────────────────────────────────────────────────────
  page:       (slug: string)           => request<CmsPage>(`/pages/${slug}`),

  // ── Public forms ───────────────────────────────────────────────────────────
  contact:    (data: ContactPayload)   => request<OkResponse>('/contact',   { method: 'POST', body: JSON.stringify(data) }),
  newsletter: (email: string)          => request<OkResponse>('/newsletter/subscribe', { method: 'POST', body: JSON.stringify({ email }) }),

  // ── Authentication ─────────────────────────────────────────────────────────
  auth: {
    register: (data: RegisterPayload) => request<AuthResponse>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
    login:    (data: LoginPayload)    => request<AuthResponse>('/auth/login',    { method: 'POST', body: JSON.stringify(data) }),
    logout:   (token: string)         => request<OkResponse>('/auth/logout',  { method: 'POST', token }),
    me:       (token: string)         => request<MeResponse>('/auth/me',       { token }),
    forgotPassword: (login: string)   => request<OkResponse>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ login }) }),
    resetPassword:  (data: ResetPasswordPayload) =>
                      request<OkResponse>('/auth/reset-password', { method: 'POST', body: JSON.stringify(data) }),
  },

  // ── Customer (requires bearer token) ──────────────────────────────────────
  customer: {
    orders:        (params?: OrderParams)  => request<OrdersResponse>(`/my/orders${buildQuery(params as Record<string,unknown>)}`),
    order:         (id: string | number)   => request<OrderDetail>(`/my/orders/${id}`),
    account:       ()                      => request<CustomerAccount>('/my/account'),
    updateAccount: (data: AccountPayload)  => request<OkResponse>('/my/account', { method: 'PUT', body: JSON.stringify(data) }),
    checkout:      (data: CheckoutPayload) => request<CheckoutResponse>('/my/checkout', { method: 'POST', body: JSON.stringify(data) }),
    wishlist:      ()                      => request<WishlistResponse>('/my/wishlist'),
    toggleWishlist:(product_id: number)    => request<ToggleWishlistResponse>('/my/wishlist/toggle', {
      method: 'POST', body: JSON.stringify({ product_id }),
    }),
  },
}

/* ============================================================================
 | Helpers
 * ========================================================================= */

function buildQuery(params?: Record<string, unknown> | Record<string, string | number | boolean | undefined | null> | null): string {
  if (! params) return ''
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v))
    }
  }
  const str = qs.toString()
  return str ? `?${str}` : ''
}

/* ============================================================================
 | Types
 * ========================================================================= */

export interface StoreSettings {
  store_name: string
  tagline: string
  currency_code: string
  currency_symbol: string
  logo: string | null
  favicon: string | null
  email: string
  phone: string
  address: string
  facebook: string
  instagram: string
  twitter: string
  whatsapp: string
  telegram?: string
  tiktok: string
  youtube: string
  homepage_lineup: unknown[]
  footer_text: string
  meta_title: string
  meta_description: string
}

export interface Banner {
  id: number
  title: string
  position: string
  image: string | null
  link: string | null
}

export interface ProductCard {
  id: number
  name: string
  slug: string
  price: number
  original_price?: number
  image: string | null
  currency: string
  in_stock: boolean
  rating?: number
  badges?: string[]
}

export interface HomeSection {
  type: 'collection' | 'newsletter' | 'banner'
  slug?: string
  title?: string
  layout?: string
  products?: ProductCard[]
  image?: string | null
  link?: string | null
}

export interface HomePayload {
  settings: Partial<StoreSettings>
  banners: Banner[]
  sections: HomeSection[]
}

export interface ShopParams {
  q?: string
  collection?: string
  category?: string | number
  sort?: string
  min?: number
  max?: number
  page?: number
  per_page?: number
}

export interface ShopResponse {
  data: ProductCard[]
  meta: { total: number; page: number; pages: number; per_page: number }
  filters: {
    categories: { id: number; label: string }[]
    price: { min: number; max: number; currency: string }
  }
}

export interface ProductVariant {
  id: number
  name: string
  price: number
  stock: number
}

export interface ProductDetail {
  id: number
  name: string
  slug: string
  description: string
  note: string
  price: number
  base_price: number
  currency: string
  discount: number
  discount_method: string
  tax_rate: number
  tax_method: string
  sku: string
  unit: string | null
  category: string | null
  brand: string | null
  image: string | null
  images: { id: number; url: string }[]
  variants: ProductVariant[]
  collections: string[]
  meta_title: string
  meta_description: string
  related: ProductCard[]
}

export interface SearchSuggestion {
  id: number
  name: string
  slug: string
  image?: string | null
  price?: number
  type: 'product' | 'collection'
}

export interface SearchResponse {
  suggestions: SearchSuggestion[]
}

export interface StoreCollection {
  id: number
  title: string
  slug: string
  description: string
  products_count: number
  /** Lowest numbers appear first on the homepage. */
  order?: number
  /** How many products from this collection the homepage shows. */
  limit?: number
}

export interface CollectionsResponse {
  data: StoreCollection[]
}

export interface Category {
  id:             number
  name:           string
  slug:           string
  icon:           string | null
  image:          string | null
  products_count: number
}

export interface CategoriesResponse { data: Category[] }

export interface CollectionResponse {
  collection: { id: number; title: string; slug: string; description: string; order?: number; limit?: number }
  data: ProductCard[]
  meta: { total: number; page: number; pages: number; per_page: number }
}

export interface CartStockItem {
  product_id: number
  product_variant_id?: number | null
}

export interface CartStockResponse {
  data: { product_id: number; product_variant_id: number | null; in_stock: boolean; qty: number }[]
}

export interface ShippingMethod {
  id: number
  name: string
  description: string
  price: number
  free_above: number | null
  estimated: string
}

export interface ShippingResponse { data: ShippingMethod[] }

export interface CmsPage {
  id: number
  title: string
  slug: string
  content: string
  created_at: string
}

export interface ContactPayload {
  name: string; email: string; phone?: string; subject?: string; message: string
}

export interface OkResponse { ok?: boolean; message?: string }

export interface RegisterPayload {
  name: string; email: string; phone: string; password: string; password_confirmation: string
}

export interface LoginPayload { login: string; password: string }

export interface ResetPasswordPayload {
  login: string; otp: string; password: string; password_confirmation: string
}

export interface AuthResponse { token: string; customer: CustomerInfo }
export interface MeResponse   { customer: CustomerInfo }

export interface CustomerInfo {
  id: number; name: string; email: string | null; phone: string; status: number
}

export interface CustomerAccount extends CustomerInfo { address: string }

export interface AccountPayload {
  name: string; email?: string; password?: string; password_confirmation?: string
}

export interface OrderSummary {
  id: number; ref: string; status: string; total: number; date: string; created_at: string
}

export interface OrderParams { page?: number; per_page?: number; q?: string; status?: string }

export interface OrdersResponse {
  data: OrderSummary[]
  meta: { total: number; page: number; pages: number }
}

export interface OrderItem {
  id: number; name: string; variant: string | null; qty: number; price: number; subtotal: number
}

export interface OrderDetail extends OrderSummary {
  warehouse: string | null
  subtotal: number; shipping: number; discount: number
  items: OrderItem[]
}

export interface CheckoutItem {
  product_id: number; product_variant_id?: number | null; qty: number; price: number
}

export interface CheckoutPayload {
  items: CheckoutItem[]
  warehouse_id?: number
  shipping_method_id?: number
  order_notes?: string
}

export interface CheckoutResponse {
  id: number; ref: string; status: string; total: number
  subtotal?: number; shipping?: number
}

export interface ProformaItem {
  product_id: number
  product_variant_id?: number | null
  qty: number
}

export interface ProformaCustomer {
  customer_name?: string
  customer_phone?: string
  customer_email?: string
  notes?: string
}

/** Download a proforma PDF for the given lines. Triggers a browser save. */
export async function downloadProforma(items: ProformaItem[], customer: ProformaCustomer = {}): Promise<void> {
  const tok = getToken()
  const res = await fetch(`${BASE}/proforma`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/pdf',
      ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      'x-tenant-slug': process.env.NEXT_PUBLIC_TENANT_SLUG || 'zemen',
    },
    body: JSON.stringify({
      items: items.map(i => ({
        product_id: i.product_id,
        product_variant_id: i.product_variant_id ?? null,
        qty: i.qty,
      })),
      ...customer,
    }),
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const record = body as Record<string, unknown>
    const msg = (typeof record.error === 'string' && record.error)
      || (typeof record.message === 'string' && record.message)
      || `Could not download proforma (${res.status})`
    throw new ApiError(res.status, msg, body)
  }

  const blob = await res.blob()
  const header = res.headers.get('Content-Disposition') ?? ''
  const match = /filename="?([^"]+)"?/.exec(header)
  const filename = match?.[1] ?? 'proforma.pdf'
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export interface WishlistItem { product_id: number; name: string; slug: string; price: number; image: string | null }
export interface WishlistResponse { data: WishlistItem[] }
export interface ToggleWishlistResponse { added: boolean; product_id: number }
