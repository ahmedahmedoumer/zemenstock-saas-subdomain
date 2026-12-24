import type { NextConfig } from 'next'

const isProd    = process.env.NODE_ENV === 'production'
const configuredBackend = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/$/, '')
const backendIsLoopback = !configuredBackend || /localhost|127\.0\.0\.1/.test(configuredBackend)
const BACKEND   = (isProd && backendIsLoopback
  ? 'https://api.adewire.com'
  : (configuredBackend ?? 'http://127.0.0.1:3001')
).replace(/\/$/, '')

/** Extract hostname + optional port from an URL string safely */
function parseHost(url: string): { hostname: string; port?: string; protocol: 'http' | 'https' } {
  try {
    const u = new URL(url)
    return {
      protocol: u.protocol.replace(':', '') as 'http' | 'https',
      hostname: u.hostname,
      port:     u.port || undefined,
    }
  } catch {
    return { protocol: 'http', hostname: '127.0.0.1' }
  }
}


const backendHost = parseHost(BACKEND)

const nextConfig: NextConfig = {
  // ── Output ────────────────────────────────────────────────────────────────
  outputFileTracingRoot: __dirname,
  poweredByHeader: false,

  // Compress responses in production
  compress: true,

  // ── Dev-only: allow HMR WebSocket from both localhost variants ─────────────
  ...(!isProd && {
    allowedDevOrigins: ['127.0.0.1', 'localhost'],
  }),

  // ── Images ────────────────────────────────────────────────────────────────
  images: {
    // dangerouslyAllowLocalIP is ONLY needed in local dev (127.0.0.1 is blocked in prod by SSRF guard)
    ...((!isProd) && { dangerouslyAllowLocalIP: true }),

    formats: ['image/avif', 'image/webp'],

    remotePatterns: [
      // ── Dev: Laravel on port 8000 ──────────────────────────────────────────
      ...(!isProd ? [
        { protocol: 'http' as const, hostname: '127.0.0.1', port: '8000', pathname: '/**' },
        { protocol: 'http' as const, hostname: 'localhost',  port: '8000', pathname: '/**' },
        { protocol: 'http' as const, hostname: '127.0.0.1', port: '3001', pathname: '/**' },
        { protocol: 'http' as const, hostname: 'localhost',  port: '3001', pathname: '/**' },
        { protocol: 'http' as const, hostname: '127.0.0.1',               pathname: '/**' },
        { protocol: 'http' as const, hostname: 'localhost',                pathname: '/**' },
      ] : []),

      // ── Prod: Nest API on api.adewire.com, storefront on adewire.com ──
      { protocol: 'https', hostname: 'api.adewire.com',   pathname: '/**' },
      { protocol: 'https', hostname: 'stock.adewire.com', pathname: '/**' },
      { protocol: 'https', hostname: 'adewire.com',       pathname: '/**' },
      { protocol: 'https', hostname: 'www.adewire.com',   pathname: '/**' },

      // ── Dynamic: whatever NEXT_PUBLIC_BACKEND_URL resolves to ──────────────
      ...(backendHost.hostname !== 'adewire.com'
        && backendHost.hostname !== 'www.adewire.com'
        && backendHost.hostname !== 'api.adewire.com'
        && backendHost.hostname !== 'stock.adewire.com'
        ? [{
            protocol: backendHost.protocol,
            hostname: backendHost.hostname,
            ...(backendHost.port ? { port: backendHost.port } : {}),
            pathname: '/**',
          }]
        : []),
    ],
  },

  // ── Security headers ──────────────────────────────────────────────────────
  ...(isProd && {
    headers: async () => [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options',  value: 'nosniff'          },
          { key: 'X-Frame-Options',          value: 'SAMEORIGIN'       },
          { key: 'X-XSS-Protection',         value: '1; mode=block'    },
          { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy',        value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
      {
        // Cache static Next.js assets for 1 year
        source: '/_next/static/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ],
  }),
}

export default nextConfig
