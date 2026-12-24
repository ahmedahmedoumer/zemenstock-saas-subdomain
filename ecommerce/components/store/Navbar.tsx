'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useCart } from '@/context/CartContext'
import { useAuth } from '@/context/AuthContext'
import type { StoreSettings } from '@/lib/api'
import { BRAND } from '@/lib/brand'
import SearchBar from './SearchBar'
import { useState, useRef, useEffect } from 'react'

interface Props { settings: StoreSettings | null }

/* Second-row nav links — matching the reference screenshot */
const NAV_LINKS = [
  { label: 'Departments',      href: '/shop',              hasArrow: true  },
  { label: 'Services',         href: '/contact',           hasArrow: true  },
  { label: "Today's Deals",    href: '/shop?sort=latest',  hasArrow: false },
  { label: 'Customer Service', href: '/contact',           hasArrow: false },
  { label: 'Registry',         href: '/shop',              hasArrow: false },
  { label: 'Gift Cards',       href: '/shop',              hasArrow: false },
  { label: 'Sell',             href: '/contact',           hasArrow: false },
]

export default function Navbar({ settings }: Props) {
  const { count, openCart }             = useCart()
  const { customer, logout }            = useAuth()
  const [menuOpen, setMenuOpen]         = useState(false)
  const [accountOpen, setAccountOpen]   = useState(false)
  const accountRef                      = useRef<HTMLDivElement>(null)

  /* Close account dropdown on outside click */
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (accountRef.current && !accountRef.current.contains(e.target as Node))
        setAccountOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const storeName = settings?.store_name ?? 'Ade Wire'

  return (
    <header className="sticky top-0 z-50" style={{ backgroundColor: BRAND.green }}>

      {/* ═══════════════════════════════════════════════════════════════════
          TOP ROW  –  Logo | Deliver to | Search bar | EN | Account | Returns | ♡ | Cart
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="max-w-[1500px] mx-auto px-3"
        style={{ display: 'grid', gridTemplateColumns: 'auto auto 1fr auto auto auto auto auto', alignItems: 'center', gap: '4px', paddingTop: '8px', paddingBottom: '8px' }}>

        {/* ── Logo ──────────────────────────────────────────────────────── */}
        <Link href="/"
          className="shrink-0 flex items-center gap-1.5 mr-1 border border-transparent
            hover:border-white/40 rounded px-1 py-0.5 transition-colors">
          <div className="relative overflow-hidden rounded" style={{ width: 44, height: 44 }}>
            <Image src="/logo.png" alt={storeName} fill className="object-contain" priority sizes="44px"/>
          </div>
        </Link>

        {/* ── Deliver to ────────────────────────────────────────────────── */}
        <div className="hidden lg:flex flex-col justify-center leading-tight mr-2 cursor-pointer
          border border-transparent hover:border-white/40 rounded px-2 py-1 transition-colors shrink-0">
          <span className="text-white/70 text-[10px]">Deliver to</span>
          <span className="text-white text-xs font-bold flex items-center gap-1">
            {/* Pin icon */}
            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd"/>
            </svg>
            Ethiopia
          </span>
        </div>

        {/* ── Search bar (stretches) ─────────────────────────────────────── */}
        <SearchBar placeholder={`Search ${storeName}…`} />

        {/* ── Language EN ───────────────────────────────────────────────── */}
        <div className="hidden md:flex items-center gap-0.5 cursor-pointer text-white text-sm font-semibold
          border border-transparent hover:border-white/40 rounded px-2 py-1 transition-colors ml-1 shrink-0">
          <span>🌐</span>
          <span className="text-xs">EN</span>
          <svg className="w-3 h-3 text-white/70" fill="currentColor" viewBox="0 0 20 20">
            <path d="M5.5 8l4.5 4.5L14.5 8H5.5z"/>
          </svg>
        </div>

        {/* ── Account dropdown ──────────────────────────────────────────── */}
        <div ref={accountRef} className="relative hidden sm:block shrink-0">
          <button onClick={() => setAccountOpen(o => !o)}
            className="text-white text-left hover:text-yellow-300 border border-transparent
              hover:border-white/40 rounded px-2 py-1 transition-colors leading-tight">
            <div className="text-[11px] text-white/80">
              {customer ? `Hello, ${customer.name.split(' ')[0]}` : 'Hello, sign in'}
            </div>
            <div className="text-xs font-bold flex items-center gap-0.5 whitespace-nowrap">
              Account &amp; Lists
              <svg className="w-3 h-3 mt-0.5 text-white/70" fill="currentColor" viewBox="0 0 20 20">
                <path d="M5.5 8l4.5 4.5L14.5 8H5.5z"/>
              </svg>
            </div>
          </button>

          {accountOpen && (
            <div className="absolute right-0 top-full mt-1 w-52 bg-white rounded shadow-xl
              border border-gray-200 py-2 z-[200]">
              {customer ? (
                <>
                  <div className="px-4 py-2 border-b border-gray-100">
                    <p className="text-xs font-semibold text-gray-800">{customer.name}</p>
                    <p className="text-xs text-gray-400 truncate">{customer.email ?? customer.phone}</p>
                  </div>
                  <Link href="/account"
                    className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                    onClick={() => setAccountOpen(false)}>
                    My Account
                  </Link>
                  <Link href="/account/orders"
                    className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                    onClick={() => setAccountOpen(false)}>
                    My Orders
                  </Link>
                  <hr className="my-1 border-gray-100"/>
                  <button onClick={() => { logout(); setAccountOpen(false) }}
                    className="block w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-gray-50">
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <div className="px-4 pb-3 pt-2">
                    <Link href="/sign-in"
                      className="block w-full text-center text-sm font-semibold py-2 rounded"
                      style={{ backgroundColor: BRAND.gold, color: BRAND.green }}
                      onClick={() => setAccountOpen(false)}>
                      Sign In
                    </Link>
                  </div>
                  <p className="text-xs text-gray-500 px-4 pb-2">
                    New customer?{' '}
                    <Link href="/register" className="text-blue-600 hover:underline"
                      onClick={() => setAccountOpen(false)}>
                      Start here
                    </Link>
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* ── Returns & Orders ──────────────────────────────────────────── */}
        <Link href="/account/orders"
          className="hidden md:flex flex-col justify-center leading-tight text-white hover:text-yellow-300
            border border-transparent hover:border-white/40 rounded px-2 py-1 transition-colors shrink-0">
          <span className="text-[11px] text-white/80">Returns</span>
          <span className="text-xs font-bold whitespace-nowrap">&amp; Orders</span>
        </Link>

        {/* ── Wishlist ──────────────────────────────────────────────────── */}
        <Link href="/wishlist"
          className="hidden sm:flex flex-col items-center justify-center text-white hover:text-yellow-300
            border border-transparent hover:border-white/40 rounded p-1.5 transition-colors shrink-0">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"/>
          </svg>
        </Link>

        {/* ── Cart ──────────────────────────────────────────────────────── */}
        <button onClick={openCart}
          className="relative flex items-end gap-1 text-white hover:text-yellow-300
            border border-transparent hover:border-white/40 rounded px-2 py-1 transition-colors shrink-0">
          <div className="relative">
            <svg className="w-9 h-9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"/>
            </svg>
            {count > 0 && (
              <span className="absolute -top-1 left-5 min-w-[20px] text-center font-extrabold text-xs
                leading-none px-1 py-0.5 rounded-full"
                style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
                {count > 99 ? '99+' : count}
              </span>
            )}
          </div>
          <span className="text-sm font-bold mb-0.5">Cart</span>
        </button>

        {/* ── Mobile burger ─────────────────────────────────────────────── */}
        <button className="sm:hidden text-white p-1 col-start-[-1]"
          onClick={() => setMenuOpen(o => !o)}>
          {menuOpen
            ? <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
              </svg>
            : <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16"/>
              </svg>
          }
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SECOND ROW  –  ≡ All | Departments ▾ | Services ▾ | links…
          ═══════════════════════════════════════════════════════════════════ */}
      <div className="hidden sm:block border-t"
        style={{ borderColor: 'rgba(255,255,255,0.12)', backgroundColor: BRAND.greenHover }}>
        <div className="max-w-[1500px] mx-auto px-3">
          <nav className="flex items-center gap-0 overflow-x-auto scrollbar-none">

            {/* ≡ All button */}
            <Link href="/shop"
              className="flex items-center gap-1.5 text-white text-sm px-3 py-2.5 whitespace-nowrap
                font-semibold hover:bg-white/10 transition-colors rounded-sm mr-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 6h16M4 12h16M4 18h16"/>
              </svg>
              All
            </Link>

            {/* Dynamic nav links */}
            {NAV_LINKS.map(l => (
              <Link key={l.label} href={l.href}
                className="flex items-center gap-0.5 text-white text-sm px-3 py-2.5 whitespace-nowrap
                  hover:bg-white/10 transition-colors rounded-sm">
                {l.label}
                {l.hasArrow && (
                  <svg className="w-3 h-3 text-white/60 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                    <path d="M5.5 8l4.5 4.5L14.5 8H5.5z"/>
                  </svg>
                )}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          MOBILE MENU
          ═══════════════════════════════════════════════════════════════════ */}
      {menuOpen && (
        <div className="sm:hidden border-t" style={{ borderColor: 'rgba(255,255,255,0.15)' }}>
          <div className="px-4 py-3 space-y-2">
            {!customer ? (
              <Link href="/sign-in" onClick={() => setMenuOpen(false)}
                className="block w-full text-center text-sm font-semibold py-2 rounded mb-3"
                style={{ backgroundColor: BRAND.gold, color: BRAND.green }}>
                Sign In
              </Link>
            ) : (
              <p className="text-white text-sm mb-2">Hello, {customer.name.split(' ')[0]}</p>
            )}
            {NAV_LINKS.map(l => (
              <Link key={l.label} href={l.href} onClick={() => setMenuOpen(false)}
                className="block text-white text-sm py-1.5 hover:text-yellow-300 transition-colors">
                {l.label}
              </Link>
            ))}
            <button onClick={() => { openCart(); setMenuOpen(false) }}
              className="flex items-center gap-2 text-white text-sm py-1.5 hover:text-yellow-300">
              🛒 Cart ({count})
            </button>
            {customer && (
              <button onClick={() => { logout(); setMenuOpen(false) }}
                className="block text-sm text-red-300 py-1.5">
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
