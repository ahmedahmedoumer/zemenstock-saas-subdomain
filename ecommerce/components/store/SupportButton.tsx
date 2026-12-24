'use client'

import { useEffect, useId, useState } from 'react'
import { BRAND } from '@/lib/brand'

export default function SupportButton({
  storeName = 'Ade Wire',
  whatsapp = '',
  telegram = '',
}: {
  storeName?: string
  whatsapp?: string
  telegram?: string
}) {
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const message = `Hello ${storeName}, I need some help.`

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="fixed right-4 bottom-4 z-[80] flex flex-col items-end gap-3 sm:right-6 sm:bottom-6">
      {open ? (
        <section
          aria-labelledby={titleId}
          className="w-[min(100vw-2rem,340px)] overflow-hidden rounded-3xl text-white shadow-[0_18px_50px_rgba(0,0,0,0.28)]"
          style={{ background: 'linear-gradient(160deg, #1a120c 0%, #2a2118 48%, #145c38 140%)' }}
        >
          <div className="px-5 pt-5 pb-4">
            <p className="text-[11px] font-semibold tracking-wide text-white/70">Ade Wire support</p>
            <h2 id={titleId} className="mt-2 text-xl font-extrabold leading-tight">
              Talk with us on <span style={{ color: '#f5a623' }}>WhatsApp</span> or Telegram
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-white/75">
              Pick a chat and we will help with products, orders, and delivery.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 px-4 pb-4">
            <a
              href={whatsappHref(whatsapp, message)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-full bg-black px-3 py-2.5 text-sm font-semibold text-white hover:bg-neutral-900"
            >
              <WhatsAppIcon />
              WhatsApp
            </a>
            <a
              href={telegramHref(telegram)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-full bg-black px-3 py-2.5 text-sm font-semibold text-white hover:bg-neutral-900"
            >
              <TelegramIcon />
              Telegram
            </a>
          </div>
        </section>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Close support' : 'Open support'}
        onClick={() => setOpen((current) => !current)}
        className="flex h-14 w-14 items-center justify-center rounded-full text-white shadow-[0_10px_24px_rgba(20,92,56,0.35)]"
        style={{ backgroundColor: open ? '#1a120c' : BRAND.green }}
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>
    </div>
  )
}

function whatsappHref(value: string, message: string) {
  const text = encodeURIComponent(message)
  if (value.startsWith('http')) return value
  const digits = value.replace(/[^\d]/g, '')
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`
}

function telegramHref(value: string) {
  if (!value) return 'https://t.me/'
  if (value.startsWith('http')) return value
  return `https://t.me/${value.replace(/^@/, '')}`
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M7 18.5 3.5 21V6.5A2.5 2.5 0 0 1 6 4h12a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 18 18H7Z" />
      <path d="M8 9.5h8M8 13h5" strokeLinecap="round" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  )
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M12.04 3C7.32 3 3.5 6.74 3.5 11.36c0 1.46.39 2.88 1.13 4.13L3.4 21l5.66-1.18a8.7 8.7 0 0 0 2.98.52h.01c4.72 0 8.55-3.74 8.55-8.36C20.6 6.74 16.76 3 12.04 3Zm4.9 11.84c-.2.57-1.17 1.04-1.63 1.1-.42.06-.95.08-1.53-.1-.35-.1-.8-.26-1.38-.51-2.43-1.05-4.01-3.5-4.13-3.66-.12-.17-.98-1.3-.98-2.48 0-1.18.62-1.76.84-2 .22-.24.48-.3.64-.3h.46c.15 0 .35-.06.54.41.2.5.68 1.72.74 1.84.06.13.1.27.02.44-.08.17-.12.27-.24.42-.12.14-.25.32-.36.43-.12.12-.24.24-.1.47.14.23.62 1.02 1.33 1.65.91.81 1.68 1.06 1.92 1.18.24.12.38.1.52-.06.14-.17.6-.7.76-.94.16-.24.32-.2.54-.12.22.08 1.4.66 1.64.78.24.12.4.18.46.28.06.1.06.58-.14 1.15Z" />
    </svg>
  )
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
      <path d="M21.5 4.4 2.7 11.6c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.9 5.8c.2.7.1.9.8.9.5 0 .7-.2 1-.5l2.2-2.1 4.6 3.4c.8.5 1.5.2 1.7-.8l3.1-14.6c.3-1.2-.5-1.8-1.4-1.4ZM8.8 14.3l8.7-5.5c.4-.3.8-.1.5.2l-7.4 6.7-.3 3.2-1.5-4.6Z" />
    </svg>
  )
}
