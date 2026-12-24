'use client'

import { Suspense } from 'react'
import { useAuth } from '@/context/AuthContext'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { BRAND } from '@/lib/brand'

/* ── Inner form (reads searchParams) ────────────────────────────────────── */
function SignInForm() {
  const { login }              = useAuth()
  const router                 = useRouter()
  const params                 = useSearchParams()
  const redirect               = params.get('redirect') ?? '/'

  const [loginVal,  setLoginVal]  = useState('')
  const [password,  setPassword]  = useState('')
  const [loading,   setLoading]   = useState(false)
  const [error,     setError]     = useState('')
  const [showPass,  setShowPass]  = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await login(loginVal, password)
      router.push(redirect)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium mb-1" style={{ color: BRAND.textDark }}>
          Email
        </label>
        <input
          type="email"
          value={loginVal}
          onChange={e => setLoginVal(e.target.value)}
          required autoFocus
          placeholder="email@example.com"
          className="w-full border rounded-sm px-4 py-3 text-sm focus:outline-none focus:ring-2 transition-colors"
          style={{ borderColor: BRAND.border }}
          onFocus={e => (e.target.style.borderColor = BRAND.green)}
          onBlur={e  => (e.target.style.borderColor = BRAND.border)}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-sm font-medium" style={{ color: BRAND.textDark }}>Password</label>
          <Link href="/forgot-password" className="text-xs hover:underline" style={{ color: BRAND.green }}>
            Forgot password?
          </Link>
        </div>
        <div className="relative">
          <input
            type={showPass ? 'text' : 'password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            placeholder="••••••••"
            className="w-full border rounded-sm px-4 py-3 text-sm focus:outline-none focus:ring-2 transition-colors pr-11"
            style={{ borderColor: BRAND.border }}
            onFocus={e => (e.target.style.borderColor = BRAND.green)}
            onBlur={e  => (e.target.style.borderColor = BRAND.border)}
          />
          <button type="button" tabIndex={-1}
            onClick={() => setShowPass(s => !s)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs"
            style={{ color: BRAND.textMuted }}>
            {showPass ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-sm text-sm font-medium"
          style={{ backgroundColor: '#fef2f2', color: BRAND.danger, border: `1px solid #fecaca` }}>
          {error}
        </div>
      )}

      <button type="submit" disabled={loading}
        className="w-full py-3 rounded-sm text-sm font-bold transition-colors disabled:opacity-60"
        style={{ backgroundColor: BRAND.green, color: '#fff' }}>
        {loading ? 'Signing in…' : 'Sign In'}
      </button>
    </form>
  )
}

/* ── Page shell ─────────────────────────────────────────────────────────── */
export default function SignInPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12"
      style={{ backgroundColor: BRAND.bg }}>
      <div className="w-full max-w-md bg-white rounded-sm shadow-sm p-8"
        style={{ border: `1px solid ${BRAND.border}` }}>

        {/* Logo + heading */}
        <div className="flex flex-col items-center mb-7">
          <Image src="/logo.png" alt="Ade Wire" width={64} height={64} className="object-contain mb-3" />
          <h1 className="text-2xl font-extrabold" style={{ color: BRAND.textDark }}>Welcome Back</h1>
          <p className="text-sm mt-1" style={{ color: BRAND.textMuted }}>Sign in to your Ade Wire account</p>
        </div>

        <Suspense fallback={<div className="py-8 text-center text-sm" style={{ color: BRAND.textMuted }}>Loading…</div>}>
          <SignInForm />
        </Suspense>

        <div className="mt-6 pt-6 border-t text-center" style={{ borderColor: BRAND.border }}>
          <p className="text-sm" style={{ color: BRAND.textMuted }}>
            New to Ade Wire?{' '}
            <Link href="/register" className="font-semibold hover:underline" style={{ color: BRAND.green }}>
              Create Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
