'use client'

import { useAuth } from '@/context/AuthContext'
import { api } from '@/lib/api'
import Link from 'next/link'
import { useEffect, useState } from 'react'

export default function AccountPage() {
  const { customer, loading } = useAuth()
  const [form, setForm]       = useState({ name: '', email: '', password: '', password_confirmation: '' })
  const [saving, setSaving]   = useState(false)
  const [msg, setMsg]         = useState('')
  const [err, setErr]         = useState('')

  useEffect(() => {
    if (customer) {
      setForm(f => ({ ...f, name: customer.name, email: customer.email ?? '' }))
    }
  }, [customer])

  if (loading) return <div className="max-w-2xl mx-auto px-4 py-24 text-center text-gray-400">Loading…</div>

  if (!customer) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <p className="text-xl font-semibold text-gray-900 mb-4">Please sign in to view your account</p>
        <Link href="/sign-in?redirect=/account"
          className="inline-block bg-indigo-600 text-white px-8 py-3 rounded-full font-semibold hover:bg-indigo-700">
          Sign In
        </Link>
      </div>
    )
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg('')
    setErr('')
    try {
      await api.customer.updateAccount({ name: form.name, email: form.email || undefined, password: form.password || undefined, password_confirmation: form.password_confirmation || undefined })
      setMsg('Account updated successfully.')
      setForm(f => ({ ...f, password: '', password_confirmation: '' }))
    } catch (e_: unknown) {
      setErr(e_ instanceof Error ? e_.message : 'Update failed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="text-3xl font-bold text-gray-900 mb-8">My Account</h1>

      <div className="flex flex-col sm:flex-row gap-8">
        {/* Sidebar nav */}
        <nav className="sm:w-48 shrink-0 space-y-1">
          <Link href="/account"        className="block px-4 py-2 rounded-lg bg-indigo-50 text-indigo-700 font-medium text-sm">Profile</Link>
          <Link href="/account/orders" className="block px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-50 font-medium text-sm">My Orders</Link>
        </nav>

        {/* Form */}
        <div className="flex-1 bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
          <h2 className="font-bold text-gray-900 mb-5">Edit Profile</h2>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                required className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">New Password (leave blank to keep current)</label>
              <input type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="••••••••"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Confirm New Password</label>
              <input type="password" value={form.password_confirmation} onChange={e => setForm(f => ({ ...f, password_confirmation: e.target.value }))} placeholder="••••••••"
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
            </div>

            {msg && <p className="text-sm text-green-600 bg-green-50 px-3 py-2 rounded-lg">{msg}</p>}
            {err && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{err}</p>}

            <button type="submit" disabled={saving}
              className="w-full bg-indigo-600 text-white py-3 rounded-xl font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-60">
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
