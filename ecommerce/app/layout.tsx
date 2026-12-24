import type { Metadata } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import './globals.css'
import { CartProvider } from '@/context/CartContext'
import { AuthProvider } from '@/context/AuthContext'
import Navbar from '@/components/store/Navbar'
import Footer from '@/components/store/Footer'
import CartDrawer from '@/components/store/CartDrawer'
import SupportButton from '@/components/store/SupportButton'
import { api } from '@/lib/api'

const jakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
})

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://adewire.com'

export async function generateMetadata(): Promise<Metadata> {
  const metadataBase = new URL(SITE_URL)
  try {
    const s = await api.settings()
    return {
      metadataBase,
      title:       { default: s.store_name, template: `%s | ${s.store_name}` },
      description: s.meta_description,
      icons:       s.favicon ? [{ url: s.favicon }] : [],
    }
  } catch {
    return { metadataBase, title: 'Ade Wire' }
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let settings = null
  try {
    settings = await api.settings()
  } catch { /* store offline → render without settings */ }

  return (
    <html lang="en">
        <body className={`${jakartaSans.variable} ${jakartaSans.className} antialiased`} style={{ backgroundColor: '#f4f6f0', color: '#111827' }}>
        <AuthProvider>
          <CartProvider>
            <Navbar settings={settings} />
            <CartDrawer />
            <main className="min-h-screen">{children}</main>
            <Footer settings={settings} />
            <SupportButton
              storeName={settings?.store_name}
              whatsapp={settings?.whatsapp}
              telegram={settings?.telegram}
            />
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  )
}
