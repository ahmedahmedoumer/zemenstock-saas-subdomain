'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

interface FilterOptions {
  categories: { id: number; label: string }[]
  price: { min: number; max: number; currency: string }
}

interface Props {
  filters: FilterOptions
  currentParams: Record<string, string | undefined>
}

export default function ShopFilters({ filters, currentParams }: Props) {
  const router = useRouter()
  const [minPrice, setMinPrice] = useState(currentParams.min ?? '')
  const [maxPrice, setMaxPrice] = useState(currentParams.max ?? '')

  function applyFilter(key: string, value: string) {
    const p = new URLSearchParams(currentParams as Record<string, string>)
    if (value) p.set(key, value); else p.delete(key)
    p.delete('page')
    router.push(`/shop?${p.toString()}`)
  }

  function clearAll() {
    router.push('/shop')
  }

  return (
    <div className="space-y-6">
      {/* Search */}
      <div>
        <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Search</label>
        <form onSubmit={e => { e.preventDefault(); applyFilter('q', (e.currentTarget.elements.namedItem('q') as HTMLInputElement).value) }}
          className="flex mt-2">
          <input name="q" defaultValue={currentParams.q ?? ''} placeholder="Search products…"
            className="flex-1 border border-gray-200 rounded-l-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
          <button type="submit" className="bg-indigo-600 text-white px-3 rounded-r-lg hover:bg-indigo-700">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
        </form>
      </div>

      {/* Categories */}
      {filters.categories.length > 0 && (
        <div>
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Category</label>
          <ul className="mt-2 space-y-1">
            <li>
              <button onClick={() => applyFilter('category', '')}
                className={`text-sm w-full text-left px-2 py-1 rounded transition-colors
                  ${!currentParams.category ? 'text-indigo-600 font-semibold' : 'text-gray-600 hover:text-gray-900'}`}>
                All
              </button>
            </li>
            {filters.categories.map(cat => (
              <li key={cat.id}>
                <button onClick={() => applyFilter('category', String(cat.id))}
                  className={`text-sm w-full text-left px-2 py-1 rounded transition-colors
                    ${currentParams.category === String(cat.id) ? 'text-indigo-600 font-semibold' : 'text-gray-600 hover:text-gray-900'}`}>
                  {cat.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Price range */}
      <div>
        <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Price Range</label>
        <div className="flex gap-2 mt-2">
          <input type="number" placeholder={`Min`} value={minPrice}
            onChange={e => setMinPrice(e.target.value)} min={0}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
          <input type="number" placeholder={`Max`} value={maxPrice}
            onChange={e => setMaxPrice(e.target.value)} min={0}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
        </div>
        <button onClick={() => { applyFilter('min', minPrice); applyFilter('max', maxPrice) }}
          className="mt-2 w-full bg-gray-100 text-gray-700 hover:bg-gray-200 py-2 rounded-lg text-sm font-medium transition-colors">
          Apply
        </button>
      </div>

      {/* Clear */}
      {(currentParams.q || currentParams.category || currentParams.min || currentParams.max) && (
        <button onClick={clearAll}
          className="w-full text-sm text-red-500 hover:text-red-700 underline text-left">
          Clear all filters
        </button>
      )}
    </div>
  )
}
