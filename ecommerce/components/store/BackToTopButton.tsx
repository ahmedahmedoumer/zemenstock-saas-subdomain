'use client'
import { BRAND } from '@/lib/brand'

export default function BackToTopButton() {
  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="w-full py-3 text-sm font-medium text-white hover:bg-black/10 transition-colors border-t"
      style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
      Back to top ↑
    </button>
  )
}
