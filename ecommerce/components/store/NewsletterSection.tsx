'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { BRAND } from '@/lib/brand'

export default function NewsletterSection() {
  const [email,   setEmail]   = useState('')
  const [status,  setStatus]  = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setStatus('loading')
    try {
      await api.newsletter(email)
      setStatus('success')
      setMessage('You\'re subscribed! 🎉')
      setEmail('')
    } catch (err: any) {
      setStatus('error')
      setMessage(err?.message ?? 'Something went wrong. Try again.')
    }
  }

  return (
    <section className="border-t" style={{ borderColor: BRAND.border, backgroundColor: '#f8faf6' }}>
      <div className="max-w-2xl mx-auto px-4 py-14 text-center">
        <p className="text-xs font-bold tracking-widest uppercase mb-2" style={{ color: BRAND.green }}>
          Stay in the loop
        </p>
        <h2 className="text-2xl font-bold mb-2" style={{ color: BRAND.textDark }}>
          Subscribe to our newsletter
        </h2>
        <p className="text-sm mb-6" style={{ color: BRAND.textMuted }}>
          Get the latest deals, tech news, and product launches delivered straight to your inbox.
        </p>

        {status === 'success' ? (
          <p className="text-sm font-medium px-6 py-3 rounded-sm inline-block"
            style={{ backgroundColor: '#dcfce7', color: BRAND.success }}>
            {message}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex max-w-md mx-auto gap-0">
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
              className="flex-1 h-11 px-4 text-sm text-gray-900 border rounded-l-sm
                focus:outline-none focus:ring-2 focus:ring-green-600"
              style={{ borderColor: BRAND.border }}
            />
            <button type="submit" disabled={status === 'loading'}
              className="h-11 px-6 text-sm font-semibold rounded-r-sm transition-colors
                disabled:opacity-60"
              style={{ backgroundColor: BRAND.green, color: '#fff' }}
              onMouseOver={e => (e.currentTarget.style.backgroundColor = BRAND.greenHover)}
              onMouseOut={e => (e.currentTarget.style.backgroundColor = BRAND.green)}>
              {status === 'loading' ? '…' : 'Subscribe'}
            </button>
          </form>
        )}

        {status === 'error' && (
          <p className="text-xs mt-3" style={{ color: BRAND.danger }}>{message}</p>
        )}
      </div>
    </section>
  )
}
