import { api } from '@/lib/api'
import type { Metadata } from 'next'
import Link from 'next/link'
import { BRAND } from '@/lib/brand'

interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const { slug } = await params
    const page = await api.page(slug)
    return { title: page.title }
  } catch {
    return { title: 'Page' }
  }
}

export default async function CmsPage({ params }: Props) {
  const { slug } = await params
  let page = null
  try {
    page = await api.page(slug)
  } catch {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center">
        <h1 className="text-2xl font-bold mb-3" style={{ color: BRAND.textDark }}>Page not found</h1>
        <Link href="/" className="text-sm font-medium" style={{ color: BRAND.green }}>Back home</Link>
      </div>
    )
  }

  return (
    <article className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-6" style={{ color: BRAND.textDark }}>{page.title}</h1>
      <p className="text-base leading-7 whitespace-pre-line" style={{ color: BRAND.textMuted }}>{page.content}</p>
    </article>
  )
}
