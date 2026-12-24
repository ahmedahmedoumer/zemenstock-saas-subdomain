'use client'

import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { BRAND } from '@/lib/brand'

const OPTIONS = [
  { value: 'latest',     label: 'Newest first'       },
  { value: 'price_asc',  label: 'Price: Low → High'  },
  { value: 'price_desc', label: 'Price: High → Low'  },
  { value: 'name_asc',   label: 'Name A–Z'           },
]

export default function SortSelect({ current }: { current: string }) {
  const router     = useRouter()
  const pathname   = usePathname()
  const rawParams  = useSearchParams()

  function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams(rawParams.toString())
    params.set('sort', e.target.value)
    params.delete('page')             // reset to page 1 on sort change
    router.push(`${pathname}?${params.toString()}`)
  }

  return (
    <select
      value={current}
      onChange={handleChange}
      className="text-sm border rounded-sm px-3 py-2 focus:outline-none focus:ring-2 cursor-pointer"
      style={{ borderColor: BRAND.border, color: BRAND.textDark }}>
      {OPTIONS.map(o => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  )
}
