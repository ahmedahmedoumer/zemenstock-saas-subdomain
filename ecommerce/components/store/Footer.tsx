import Link from 'next/link'
import type { StoreSettings } from '@/lib/api'
import { BRAND } from '@/lib/brand'
import BackToTopButton from './BackToTopButton'

interface Props { settings: StoreSettings | null }

export default function Footer({ settings }: Props) {
  const year = new Date().getFullYear()
  const name = settings?.store_name ?? 'Ade Wire'

  return (
    <footer className="relative mt-16 overflow-hidden" style={{ backgroundColor: BRAND.green, color: 'rgba(255,255,255,0.85)' }}>
      {/* Stripe texture — translucent so the green background shows through */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          opacity: 0.55,
          backgroundImage: [
            'repeating-linear-gradient(90deg, transparent 0 22px, rgba(255,255,255,0.16) 22px 23px, transparent 23px 46px)',
            'repeating-linear-gradient(0deg, transparent 0 22px, rgba(255,255,255,0.10) 22px 23px, transparent 23px 46px)',
          ].join(', '),
        }}
      />

      {/* ── Main columns ───────────────────────────────────────────────── */}
      <div className="relative max-w-[1500px] mx-auto px-4 py-12">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-8">

          {/* Brand column */}
          <div className="col-span-2 sm:col-span-2 lg:col-span-1">
            <h3 className="text-white font-extrabold text-2xl tracking-tight mb-2">{name}</h3>
            {settings?.tagline && (
              <p className="text-sm mb-3 italic" style={{ color: BRAND.gold }}>{settings.tagline}</p>
            )}
            {settings?.footer_text && (
              <p className="text-xs leading-relaxed mb-4" style={{ color: 'rgba(255,255,255,0.65)' }}>
                {settings.footer_text}
              </p>
            )}

            {/* Contact info */}
            <ul className="space-y-1.5 text-sm mb-4">
              {settings?.email && (
                <li className="flex items-center gap-2">
                  <span style={{ color: BRAND.gold }}>✉</span>
                  <a href={`mailto:${settings.email}`} className="hover:text-white transition-colors">
                    {settings.email}
                  </a>
                </li>
              )}
              {settings?.phone && (
                <li className="flex items-center gap-2">
                  <span style={{ color: BRAND.gold }}>📞</span>
                  <a href={`tel:${settings.phone}`} className="hover:text-white transition-colors">
                    {settings.phone}
                  </a>
                </li>
              )}
              {settings?.address && (
                <li className="flex items-start gap-2">
                  <span style={{ color: BRAND.gold }}>📍</span>
                  <span style={{ color: 'rgba(255,255,255,0.75)' }}>{settings.address}</span>
                </li>
              )}
            </ul>

            {/* Social links */}
            <div className="flex gap-3">
              {settings?.facebook  && (
                <a href={settings.facebook} target="_blank" rel="noreferrer"
                  className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold
                    hover:bg-white/20 transition-colors"
                  style={{ borderColor: 'rgba(255,255,255,0.3)' }}>
                  f
                </a>
              )}
              {settings?.instagram && (
                <a href={settings.instagram} target="_blank" rel="noreferrer"
                  className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold
                    hover:bg-white/20 transition-colors"
                  style={{ borderColor: 'rgba(255,255,255,0.3)' }}>
                  in
                </a>
              )}
              {settings?.twitter   && (
                <a href={settings.twitter} target="_blank" rel="noreferrer"
                  className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold
                    hover:bg-white/20 transition-colors"
                  style={{ borderColor: 'rgba(255,255,255,0.3)' }}>
                  𝕏
                </a>
              )}
              {settings?.whatsapp  && (
                <a href={`https://wa.me/${settings.whatsapp}`} target="_blank" rel="noreferrer"
                  className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold
                    hover:bg-white/20 transition-colors"
                  style={{ borderColor: 'rgba(255,255,255,0.3)' }}>
                  W
                </a>
              )}
            </div>
          </div>

          {/* Get to Know Us */}
          <div>
            <h4 className="text-white font-semibold text-sm uppercase tracking-widest mb-4">
              Get to Know Us
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/pages/about"   className="hover:text-white transition-colors">About {name}</Link></li>
              <li><Link href="/contact"        className="hover:text-white transition-colors">Careers</Link></li>
              <li><Link href="/contact"        className="hover:text-white transition-colors">Press Releases</Link></li>
              <li><Link href="/contact"        className="hover:text-white transition-colors">Partner with Us</Link></li>
            </ul>
          </div>

          {/* Make Money with Us */}
          <div>
            <h4 className="text-white font-semibold text-sm uppercase tracking-widest mb-4">
              Make Money with Us
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/contact" className="hover:text-white transition-colors">Sell on {name}</Link></li>
              <li><Link href="/contact" className="hover:text-white transition-colors">Become an Affiliate</Link></li>
              <li><Link href="/contact" className="hover:text-white transition-colors">Advertise Your Products</Link></li>
              <li><Link href="/contact" className="hover:text-white transition-colors">Self-Publish with Us</Link></li>
            </ul>
          </div>

          {/* Let Us Help You */}
          <div>
            <h4 className="text-white font-semibold text-sm uppercase tracking-widest mb-4">
              Let Us Help You
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li><Link href="/account"        className="hover:text-white transition-colors">Your Account</Link></li>
              <li><Link href="/account/orders" className="hover:text-white transition-colors">Your Orders</Link></li>
              <li><Link href="/account/wishlist" className="hover:text-white transition-colors">Your Wishlist</Link></li>
              <li><Link href="/pages/returns" className="hover:text-white transition-colors">Returns &amp; Replacements</Link></li>
              <li><Link href="/pages/shipping" className="hover:text-white transition-colors">Shipping Rates</Link></li>
              <li><Link href="/pages/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
              <li><Link href="/pages/terms"    className="hover:text-white transition-colors">Terms &amp; Conditions</Link></li>
              <li><Link href="/contact"        className="hover:text-white transition-colors">Help / Contact Us</Link></li>
            </ul>
          </div>
        </div>
      </div>

      {/* ── Back to top + copyright bar ───────────────────────────────── */}
      <div className="relative" style={{ backgroundColor: 'rgba(0,0,0,0.22)' }}>
        {/* Back to top */}
        <BackToTopButton />

        {/* Copyright strip */}
        <div className="text-center text-xs py-5 px-4" style={{ color: 'rgba(255,255,255,0.6)' }}>
          <p>
            &copy; {year} {name}. All rights reserved. &nbsp;|&nbsp;{' '}
            <Link href="/pages/privacy-policy" className="hover:text-white transition-colors">Privacy</Link>
            &nbsp;|&nbsp;{' '}
            <Link href="/pages/terms" className="hover:text-white transition-colors">Terms</Link>
            &nbsp;|&nbsp;{' '}
            <Link href="/contact" className="hover:text-white transition-colors">Contact</Link>
          </p>
        </div>
      </div>
    </footer>
  )
}
