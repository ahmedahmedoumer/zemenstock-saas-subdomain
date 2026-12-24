'use client'

import { Suspense } from 'react'
import { useAuth } from '@/context/AuthContext'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { BRAND } from '@/lib/brand'

/* ── Inner form (reads searchParams) ────────────────────────────────────── */
function RegisterForm() {
  const { register }             = useAuth()
  const router                   = useRouter()
  const params                   = useSearchParams()
  const redirect                 = params.get('redirect') ?? '/'

  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', password_confirmation: '',
  })
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')

  function update(k: keyof typeof form, v: string) {
    setForm(f => ({ ...f, [k]: v }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form.password !== form.password_confirmation) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await register(form)
      router.push(redirect)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const fields: { key: keyof typeof form; label: string; type: string; placeholder: string; required: boolean }[] = [
    { key: 'name',                  label: 'Full Name',       type: 'text',     placeholder: 'Your full name',          required: true  },
    { key: 'phone',                 label: 'Phone Number',    type: 'tel',      placeholder: '09xxxxxxxx',              required: true  },
    { key: 'email',                 label: 'Email',           type: 'email',    placeholder: 'email@example.com',        required: true  },
    { key: 'password',              label: 'Password',        type: 'password', placeholder: 'At least 6 characters',   required: true  },
    { key: 'password_confirmation', label: 'Confirm Password',type: 'password', placeholder: 'Repeat password',         required: true  },
  ]

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {fields.map(f => (
        <div key={f.key}>
          <label className="block text-sm font-medium mb-1" style={{ color: BRAND.textDark }}>
            {f.label}
          </label>
          <input
            type={f.type}
            value={form[f.key]}
            onChange={e => update(f.key, e.target.value)}
            required={f.required}
            placeholder={f.placeholder}
            className="w-full border rounded-sm px-4 py-3 text-sm focus:outline-none focus:ring-2 transition-colors"
            style={{ borderColor: BRAND.border }}
            onFocus={e => (e.target.style.borderColor = BRAND.green)}
            onBlur={e  => (e.target.style.borderColor = BRAND.border)}
          />
        </div>
      ))}

      {error && (
        <div className="px-4 py-3 rounded-sm text-sm font-medium"
          style={{ backgroundColor: '#fef2f2', color: BRAND.danger, border: `1px solid #fecaca` }}>
          {error}
        </div>
      )}

      <button type="submit" disabled={loading}
        className="w-full py-3 rounded-sm text-sm font-bold transition-colors disabled:opacity-60"
        style={{ backgroundColor: BRAND.green, color: '#fff' }}>
        {loading ? 'Creating account…' : 'Create Account'}
      </button>

      <p className="text-xs text-center" style={{ color: BRAND.textMuted }}>
        By creating an account you agree to our{' '}
        <Link href="/pages/terms" className="underline hover:text-gray-600">Terms</Link>
        {' '}and{' '}
        <Link href="/pages/privacy-policy" className="underline hover:text-gray-600">Privacy Policy</Link>.
      </p>
    </form>
  )
}

/* ── Page shell ─────────────────────────────────────────────────────────── */
export default function RegisterPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12"
      style={{ backgroundColor: BRAND.bg }}>
      <div className="w-full max-w-md bg-white rounded-sm shadow-sm p-8"
        style={{ border: `1px solid ${BRAND.border}` }}>

        {/* Logo + heading */}
        <div className="flex flex-col items-center mb-7">
          <Image src="/logo.png" alt="Ade Wire" width={64} height={64} className="object-contain mb-3" />
          <h1 className="text-2xl font-extrabold" style={{ color: BRAND.textDark }}>Create Account</h1>
          <p className="text-sm mt-1" style={{ color: BRAND.textMuted }}>
            Join Ade Wire and start shopping
          </p>
        </div>

        <Suspense fallback={<div className="py-8 text-center text-sm" style={{ color: BRAND.textMuted }}>Loading…</div>}>
          <RegisterForm />
        </Suspense>

        <p className="text-sm text-center mt-6" style={{ color: BRAND.textMuted }}>
          Already have an account?{' '}
          <Link href="/sign-in" className="font-semibold hover:underline" style={{ color: BRAND.green }}>
            Sign In
          </Link>
        </p>
      </div>
    </div>
  )
}
