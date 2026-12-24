'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { api, type SearchSuggestion } from '@/lib/api'
import { BRAND } from '@/lib/brand'

const CATEGORIES = [
  { label: 'All', value: '' },
  { label: 'Electronics', value: 'electronics' },
  { label: 'Computers', value: 'computers' },
  { label: 'Networking', value: 'networking' },
  { label: 'Accessories', value: 'accessories' },
  { label: 'Software', value: 'software' },
]

export default function SearchBar({ placeholder = 'Search products…' }: { placeholder?: string }) {
  const router                            = useRouter()
  const [query, setQuery]                 = useState('')
  const [suggestions, setSuggestions]     = useState<SearchSuggestion[]>([])
  const [open, setOpen]                   = useState(false)
  const [loading, setLoading]             = useState(false)
  const [activeIdx, setActiveIdx]         = useState(-1)
  const [catOpen, setCatOpen]             = useState(false)
  const [selCat, setSelCat]               = useState(CATEGORIES[0])
  const inputRef                          = useRef<HTMLInputElement>(null)
  const containerRef                      = useRef<HTMLDivElement>(null)
  const catRef                            = useRef<HTMLDivElement>(null)
  const debounceRef                       = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── Fetch suggestions on query change (debounced 250 ms) ─────────────────
  const fetchSuggestions = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setSuggestions([])
      setOpen(false)
      return
    }
    setLoading(true)
    try {
      const res = await api.search(q.trim(), 8)
      setSuggestions(res.suggestions)
      setOpen(res.suggestions.length > 0)
    } catch {
      setSuggestions([])
      setOpen(false)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchSuggestions(query), 250)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query, fetchSuggestions])

  // ── Close both dropdowns on outside click ────────────────────────────────
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setActiveIdx(-1)
        setCatOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  // ── Keyboard navigation ───────────────────────────────────────────────────
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') { setOpen(false); setCatOpen(false); setActiveIdx(-1); return }
    if (!open) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx(i => Math.min(i + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx(i => Math.max(i - 1, -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activeIdx >= 0 && suggestions[activeIdx]) navigate(suggestions[activeIdx])
      else goToShop()
    }
  }

  function navigate(s: SearchSuggestion) {
    setOpen(false)
    setQuery(s.name)
    if (s.type === 'collection') router.push(`/shop/collection/${s.slug}`)
    else router.push(`/product/${s.slug}`)
  }

  function goToShop() {
    if (!query.trim()) return
    setOpen(false)
    const catParam = selCat.value ? `&category=${selCat.value}` : ''
    router.push(`/shop?q=${encodeURIComponent(query.trim())}${catParam}`)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    goToShop()
  }

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0" style={{ maxWidth: '860px' }}>
      <form onSubmit={handleSubmit} className="flex items-stretch h-10 rounded-sm overflow-hidden">

        {/* ── Category dropdown pill ───────────────────────────────────── */}
        <div ref={catRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCatOpen(o => !o)}
            className="h-full flex items-center gap-1 px-3 text-xs font-medium text-gray-700
              bg-gray-100 hover:bg-gray-200 border-r border-gray-300 transition-colors whitespace-nowrap"
            style={{ minWidth: '60px', maxWidth: '110px', borderTopLeftRadius: '4px', borderBottomLeftRadius: '4px' }}>
            <span className="truncate">{selCat.label}</span>
            <svg className="w-3 h-3 shrink-0 text-gray-500" fill="currentColor" viewBox="0 0 20 20">
              <path d="M5.5 8l4.5 4.5L14.5 8H5.5z"/>
            </svg>
          </button>

          {/* Category dropdown list */}
          {catOpen && (
            <div className="absolute top-full left-0 mt-0.5 bg-white border border-gray-200
              rounded shadow-xl z-[300] min-w-[160px] py-1">
              {CATEGORIES.map(cat => (
                <button key={cat.value} type="button"
                  onClick={() => { setSelCat(cat); setCatOpen(false); inputRef.current?.focus() }}
                  className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  style={{ fontWeight: selCat.value === cat.value ? 600 : 400,
                    color: selCat.value === cat.value ? BRAND.green : undefined }}>
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Text input ───────────────────────────────────────────────── */}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); setActiveIdx(-1) }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className="flex-1 min-w-0 h-full px-3 text-sm text-gray-900 bg-white
            focus:outline-none focus:ring-2 focus:ring-inset"
          style={{ '--tw-ring-color': BRAND.gold } as React.CSSProperties}
        />

        {/* ── Search button ─────────────────────────────────────────────── */}
        <button type="submit"
          className="shrink-0 h-full px-4 flex items-center justify-center transition-colors"
          style={{ backgroundColor: BRAND.gold, color: BRAND.green,
            borderTopRightRadius: '4px', borderBottomRightRadius: '4px' }}>
          {loading
            ? <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
            : <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
              </svg>
          }
        </button>
      </form>

      {/* ── Autocomplete dropdown ─────────────────────────────────────────── */}
      {open && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white rounded shadow-2xl
          border border-gray-200 overflow-hidden z-[200]" style={{ maxHeight: '420px', overflowY: 'auto' }}>

          {/* Group: Products */}
          {suggestions.some(s => s.type === 'product') && (
            <>
              <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b"
                style={{ backgroundColor: '#f8f8f8', color: BRAND.textMuted, borderColor: '#eee' }}>
                Products
              </div>
              {suggestions.filter(s => s.type === 'product').map(s => {
                const globalIdx = suggestions.indexOf(s)
                return (
                  <button key={s.id} onClick={() => navigate(s)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors"
                    style={{ backgroundColor: activeIdx === globalIdx ? `${BRAND.green}10` : 'transparent' }}
                    onMouseEnter={() => setActiveIdx(globalIdx)}>
                    <div className="w-10 h-10 shrink-0 rounded overflow-hidden bg-gray-100 relative">
                      {s.image
                        ? <Image src={s.image} alt={s.name} fill className="object-contain p-0.5" sizes="40px"/>
                        : <div className="w-full h-full flex items-center justify-center text-gray-300 text-lg">📦</div>
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{s.name}</p>
                      {s.price != null && (
                        <p className="text-xs" style={{ color: BRAND.green }}>
                          ETB {s.price.toFixed(2)}
                        </p>
                      )}
                    </div>
                    <svg className="w-4 h-4 shrink-0 text-gray-400" fill="none"
                      stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7"/>
                    </svg>
                  </button>
                )
              })}
            </>
          )}

          {/* Group: Collections */}
          {suggestions.some(s => s.type === 'collection') && (
            <>
              <div className="px-3 py-1.5 text-xs font-bold uppercase tracking-wider border-b border-t"
                style={{ backgroundColor: '#f8f8f8', color: BRAND.textMuted, borderColor: '#eee' }}>
                Collections
              </div>
              {suggestions.filter(s => s.type === 'collection').map(s => {
                const globalIdx = suggestions.indexOf(s)
                return (
                  <button key={s.id} onClick={() => navigate(s)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors"
                    style={{ backgroundColor: activeIdx === globalIdx ? `${BRAND.green}10` : 'transparent' }}
                    onMouseEnter={() => setActiveIdx(globalIdx)}>
                    <div className="w-10 h-10 shrink-0 rounded bg-green-50 flex items-center justify-center"
                      style={{ color: BRAND.green }}>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/>
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{s.name}</p>
                      <p className="text-xs text-gray-400">Collection</p>
                    </div>
                  </button>
                )
              })}
            </>
          )}

          {/* Footer */}
          <div className="border-t border-gray-100">
            <button onClick={goToShop}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium
                hover:bg-gray-50 transition-colors"
              style={{ color: BRAND.green }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
              </svg>
              Search all results for &quot;{query}&quot;
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
