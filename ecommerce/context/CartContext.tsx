'use client'

import { createContext, useContext, useEffect, useReducer, useState } from 'react'
import type { CartStockItem } from '@/lib/api'
import { api } from '@/lib/api'

export interface CartItem {
  product_id: number
  product_variant_id?: number | null
  name: string
  variant?: string | null
  price: number
  qty: number
  image: string | null
  slug: string
}

interface CartState {
  items: CartItem[]
}

type CartAction =
  | { type: 'ADD'; item: CartItem }
  | { type: 'REMOVE'; product_id: number; product_variant_id?: number | null }
  | { type: 'SET_QTY'; product_id: number; product_variant_id?: number | null; qty: number }
  | { type: 'CLEAR' }
  | { type: 'LOAD'; items: CartItem[] }

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'LOAD':
      return { items: action.items }
    case 'ADD': {
      const existing = state.items.find(
        i => i.product_id === action.item.product_id &&
             i.product_variant_id === action.item.product_variant_id
      )
      if (existing) {
        return {
          items: state.items.map(i =>
            i.product_id === action.item.product_id &&
            i.product_variant_id === action.item.product_variant_id
              ? { ...i, qty: i.qty + action.item.qty }
              : i
          ),
        }
      }
      return { items: [...state.items, action.item] }
    }
    case 'REMOVE':
      return {
        items: state.items.filter(
          i => !(i.product_id === action.product_id && i.product_variant_id === action.product_variant_id)
        ),
      }
    case 'SET_QTY':
      return {
        items: action.qty <= 0
          ? state.items.filter(i => !(i.product_id === action.product_id && i.product_variant_id === action.product_variant_id))
          : state.items.map(i =>
              i.product_id === action.product_id && i.product_variant_id === action.product_variant_id
                ? { ...i, qty: action.qty }
                : i
            ),
      }
    case 'CLEAR':
      return { items: [] }
    default:
      return state
  }
}

interface CartContextValue {
  items:      CartItem[]
  count:      number
  total:      number
  isOpen:     boolean
  openCart:   () => void
  closeCart:  () => void
  add:    (item: CartItem) => void
  remove: (product_id: number, product_variant_id?: number | null) => void
  setQty: (product_id: number, qty: number, product_variant_id?: number | null) => void
  clear:  () => void
}

const CartContext = createContext<CartContextValue | null>(null)

const STORAGE_KEY = 'adewire_cart'

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [] })
  const [hydrated, setHydrated] = useState(false)
  const [isOpen,   setIsOpen]   = useState(false)

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) dispatch({ type: 'LOAD', items: JSON.parse(raw) })
    } catch { /* ignore */ }
    setHydrated(true)
  }, [])

  // Persist on change
  useEffect(() => {
    if (hydrated) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items))
    }
  }, [state.items, hydrated])

  const count = state.items.reduce((s, i) => s + i.qty, 0)
  const total = state.items.reduce((s, i) => s + i.price * i.qty, 0)

  return (
    <CartContext.Provider value={{
      items:     state.items,
      count,
      total,
      isOpen,
      openCart:  () => setIsOpen(true),
      closeCart: () => setIsOpen(false),
      add:    item => dispatch({ type: 'ADD', item }),
      remove: (pid, pvid) => dispatch({ type: 'REMOVE', product_id: pid, product_variant_id: pvid }),
      setQty: (pid, qty, pvid) => dispatch({ type: 'SET_QTY', product_id: pid, product_variant_id: pvid ?? null, qty }),
      clear:  () => dispatch({ type: 'CLEAR' }),
    }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
