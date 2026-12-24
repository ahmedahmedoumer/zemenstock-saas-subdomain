'use client'

import { useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { downloadProforma, type ProformaItem } from '@/lib/api'
import { BRAND } from '@/lib/brand'

interface Props {
  items: ProformaItem[]
  label?: string
  className?: string
  style?: React.CSSProperties
}

export default function ProformaButton({
  items,
  label = 'Get proforma',
  className = '',
  style,
}: Props) {
  const { customer } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    if (items.length === 0 || loading) return
    setLoading(true)
    setError('')
    try {
      await downloadProforma(items, {
        customer_name: customer?.name,
        customer_phone: customer?.phone,
        customer_email: customer?.email ?? undefined,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not download the proforma.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={download}
        disabled={loading || items.length === 0}
        className={className}
        style={style}
      >
        {loading ? 'Preparing…' : label}
      </button>
      {error && (
        <p className="text-xs mt-1" style={{ color: BRAND.danger }}>{error}</p>
      )}
    </div>
  )
}
