"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { builtinCatalogs } from "@/lib/builtin-catalog";
import { CopyKey, Language, translate } from "@/lib/i18n";
import { i18nService } from "@/lib/i18n-service";
import { defaultSystemSettings, readSystemSettings, settingsEvent, type SystemSettings } from "@/lib/preferences";

const languageKey = "zemen-language";
const colorModeKey = "zemen-color-mode";
const languageCookie = "zemen-language";
/** Set once a person picks a language here. Until then the language of the stock is used. */
const languageChosenKey = "zemen-language-chosen";

export type ColorMode = "light" | "dark" | "system";

type Appearance = {
  settings: SystemSettings;
  language: Language;
  setLanguage: (next: Language) => void;
  /** The language the stock is set to. It never replaces one the person picked. */
  offerLanguage: (next: Language) => void;
  colorMode: ColorMode;
  setColorMode: (next: ColorMode) => void;
  resolvedTheme: "light" | "dark";
  sidebarOpen: boolean;
  setSidebarOpen: (next: boolean | ((value: boolean) => boolean)) => void;
  strings: Record<string, string>;
  t: (key: CopyKey | string) => string;
};

const AppearanceContext = createContext<Appearance | null>(null);

function systemDark() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function catalogFor(language: Language) {
  return builtinCatalogs[language] ?? builtinCatalogs.en ?? {};
}

function writeLanguageCookie(language: Language) {
  document.cookie = `${languageCookie}=${encodeURIComponent(language)}; path=/; max-age=31536000; samesite=lax`;
}

function normalizeLanguage(value: string | null | undefined): Language {
  const code = (value ?? "en").trim().toLowerCase();
  return code || "en";
}

export function AppearanceProvider({
  children,
  initialLanguage = "en",
}: {
  children: React.ReactNode;
  initialLanguage?: Language;
}) {
  const startLanguage = normalizeLanguage(initialLanguage);
  const [settings, setSettings] = useState<SystemSettings>(defaultSystemSettings);
  const [language, setLanguageState] = useState<Language>(startLanguage);
  const [colorMode, setColorModeState] = useState<ColorMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [strings, setStrings] = useState<Record<string, string>>(() => catalogFor(startLanguage));
  const [, startTransition] = useTransition();

  useEffect(() => {
    const storedLanguage = normalizeLanguage(localStorage.getItem(languageKey) || startLanguage);
    // Before the stock had a language of its own, only a choice could have made it something else.
    if (storedLanguage !== "en") localStorage.setItem(languageChosenKey, "1");
    localStorage.setItem(languageKey, storedLanguage);
    writeLanguageCookie(storedLanguage);
    if (storedLanguage !== language) setLanguageState(storedLanguage);

    const storedMode = localStorage.getItem(colorModeKey);
    if (storedMode === "light" || storedMode === "dark" || storedMode === "system") setColorModeState(storedMode);

    function loadSettings() {
      setSettings(readSystemSettings());
    }
    loadSettings();
    window.addEventListener(settingsEvent, loadSettings);
    return () => window.removeEventListener(settingsEvent, loadSettings);
    // Only run on mount — sync cookie/localStorage once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function apply() {
      const dark = colorMode === "dark" || (colorMode === "system" && systemDark());
      setResolvedTheme(dark ? "dark" : "light");
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    }
    apply();
    if (colorMode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [colorMode]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--theme", settings.theme);
    root.style.setProperty("--sidebar-bg", resolvedTheme === "dark" ? "#12151c" : settings.sidebarBg);
    root.style.setProperty("--sidebar-text", resolvedTheme === "dark" ? "#d7dbe7" : settings.sidebarText);
    root.dataset.font = settings.font;
    root.lang = language === "am" ? "am" : language;
    root.dataset.lang = language;
    if (resolvedTheme === "dark") {
      root.style.setProperty("--background", "#0e1016");
      root.style.setProperty("--foreground", "#e8ecf4");
    } else {
      root.style.setProperty("--background", "#f6f7fb");
      root.style.setProperty("--foreground", "#30323d");
    }
  }, [language, resolvedTheme, settings]);

  useEffect(() => {
    let cancelled = false;
    const fallback = catalogFor(language);
    setStrings(fallback);
    startTransition(() => {
      void i18nService
        .catalog(language)
        .then((catalog) => {
          if (cancelled) return;
          const remote = catalog?.strings && typeof catalog.strings === "object" ? catalog.strings : {};
          setStrings({ ...fallback, ...remote });
        })
        .catch(() => {
          if (!cancelled) setStrings(fallback);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    const code = normalizeLanguage(next);
    localStorage.setItem(languageKey, code);
    localStorage.setItem(languageChosenKey, "1");
    writeLanguageCookie(code);
    setLanguageState(code);
  }, []);

  const offerLanguage = useCallback((next: Language) => {
    if (localStorage.getItem(languageChosenKey) === "1") return;
    const code = normalizeLanguage(next);
    localStorage.setItem(languageKey, code);
    writeLanguageCookie(code);
    setLanguageState(code);
  }, []);

  const setColorMode = useCallback((next: ColorMode) => {
    localStorage.setItem(colorModeKey, next);
    setColorModeState(next);
  }, []);

  const value = useMemo<Appearance>(
    () => ({
      settings,
      language,
      setLanguage,
      offerLanguage,
      colorMode,
      setColorMode,
      resolvedTheme,
      sidebarOpen,
      setSidebarOpen,
      strings,
      t: (key) => {
        const translated =
          strings[key] ||
          catalogFor(language)[key] ||
          catalogFor("en")[key] ||
          translate(language, key as CopyKey, strings);
        if (translated === key) return catalogFor("en")[key] ?? translate("en", key as CopyKey) ?? key;
        return translated;
      },
    }),
    [colorMode, language, resolvedTheme, setColorMode, setLanguage, offerLanguage, settings, sidebarOpen, strings],
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("useAppearance must be used inside AppearanceProvider");
  return value;
}
