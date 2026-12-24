"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { publicAppRouterInstance } from "next/dist/client/components/app-router-instance";
import { isTelegramPath, isTelegramTabRoot, scopeTelegramHref } from "@/lib/telegram";

type Navigate = (href: string, options?: { scroll?: boolean }) => void;

type RouterLike = {
  push: Navigate;
  replace: Navigate;
  prefetch: (href: string, options?: unknown) => void;
};

type MarkedNavigate = Navigate & { __zemenTelegram?: boolean };

export function installTelegramRouter() {
  if (typeof window === "undefined") return;
  const router = publicAppRouterInstance as RouterLike;
  if ((router.push as MarkedNavigate).__zemenTelegram) return;
  const push = router.push;
  const replace = router.replace;
  const prefetch = router.prefetch;
  const wrappedPush: MarkedNavigate = (href, options) => push(scopeTelegramHref(href), options);
  wrappedPush.__zemenTelegram = true;
  router.push = wrappedPush;
  router.replace = (href, options) => replace(scopeTelegramHref(href), options);
  router.prefetch = (href, options) => prefetch(scopeTelegramHref(href), options);
}

if (typeof window !== "undefined") installTelegramRouter();

type TelegramWebApp = {
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

function bootTelegramWebApp() {
  const app = window.Telegram?.WebApp;
  if (!app) return;
  app.ready();
  app.expand();
  app.disableVerticalSwipes?.();
  app.setHeaderColor?.("#ffffff");
  app.setBackgroundColor?.("#f4f6fb");
}

export function useTelegramWebApp(pathname: string) {
  const router = useRouter();

  useEffect(() => {
    if (window.Telegram?.WebApp) {
      bootTelegramWebApp();
      return;
    }
    const selector = "script[data-telegram-web-app]";
    let script = document.querySelector<HTMLScriptElement>(selector);
    if (!script) {
      script = document.createElement("script");
      script.src = "https://telegram.org/js/telegram-web-app.js";
      script.async = true;
      script.dataset.telegramWebApp = "true";
      document.head.appendChild(script);
    }
    script.addEventListener("load", bootTelegramWebApp);
    return () => script?.removeEventListener("load", bootTelegramWebApp);
  }, []);

  useEffect(() => {
    const back = window.Telegram?.WebApp?.BackButton;
    if (!back) return;
    const onBack = () => router.back();
    if (isTelegramTabRoot(pathname)) {
      back.hide();
      return;
    }
    back.show();
    back.onClick(onBack);
    return () => back.offClick(onBack);
  }, [pathname, router]);

  useEffect(() => {
    function anchorFrom(event: Event) {
      return (event.target as HTMLElement | null)?.closest("a") ?? null;
    }

    function rewrite(anchor: HTMLAnchorElement) {
      const href = anchor.getAttribute("href");
      if (!href) return;
      const next = scopeTelegramHref(href);
      if (next !== href) anchor.setAttribute("href", next);
    }

    function onIntent(event: Event) {
      const anchor = anchorFrom(event);
      if (anchor) rewrite(anchor);
    }

    function onClick(event: MouseEvent) {
      if (!isTelegramPath(window.location.pathname)) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = anchorFrom(event);
      if (!anchor || anchor.hasAttribute("download")) return;
      const target = anchor.getAttribute("target");
      if (target && target !== "_self") return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//")) return;
      event.preventDefault();
      router.push(scopeTelegramHref(href));
    }

    window.addEventListener("pointerdown", onIntent, true);
    window.addEventListener("mouseover", onIntent, true);
    window.addEventListener("focusin", onIntent, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("pointerdown", onIntent, true);
      window.removeEventListener("mouseover", onIntent, true);
      window.removeEventListener("focusin", onIntent, true);
      window.removeEventListener("click", onClick, true);
    };
  }, [router]);
}
