"use client";

import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { builtinCatalogs } from "@/lib/builtin-catalog";
import { CopyKey, Language, translate } from "@/lib/i18n";
import { i18nService } from "@/lib/i18n-service";
import { defaultSystemSettings, readSystemSettings, settingsEvent, type SystemSettings } from "@/lib/preferences";
import { contrast } from "@/lib/contrast";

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
  strings: Record<string, string>;
  t: (key: CopyKey | string) => string;
};

type AppearanceStore = StoreApi<Appearance>;

const AppearanceContext = createContext<AppearanceStore | null>(null);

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

function translator(language: Language, strings: Record<string, string>): Appearance["t"] {
  return (key) => {
    const translated =
      strings[key] || catalogFor(language)[key] || catalogFor("en")[key] || translate(language, key as CopyKey, strings);
    if (translated === key) return catalogFor("en")[key] ?? translate("en", key as CopyKey) ?? key;
    return translated;
  };
}

/** The language and its texts change together, so no page is drawn with half of each. */
function speak(language: Language, strings = catalogFor(language)) {
  return { language, strings, t: translator(language, strings) };
}

function createAppearance(startLanguage: Language): AppearanceStore {
  return createStore<Appearance>()((set) => {
    const change = (next: Language) => {
      const code = normalizeLanguage(next);
      localStorage.setItem(languageKey, code);
      writeLanguageCookie(code);
      set((state) => (state.language === code ? state : speak(code)));
    };
    return {
      settings: defaultSystemSettings,
      ...speak(startLanguage),
      colorMode: "system",
      resolvedTheme: "light",
      setLanguage: (next) => {
        localStorage.setItem(languageChosenKey, "1");
        change(next);
      },
      offerLanguage: (next) => {
        if (localStorage.getItem(languageChosenKey) !== "1") change(next);
      },
      setColorMode: (next) => {
        localStorage.setItem(colorModeKey, next);
        set({ colorMode: next });
      },
    };
  });
}

export function AppearanceProvider({
  children,
  initialLanguage = "en",
}: {
  children: React.ReactNode;
  initialLanguage?: Language;
}) {
  const startLanguage = normalizeLanguage(initialLanguage);
  // A store for each page load, not one for the module: the server answers many people at once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const store = useMemo(() => createAppearance(startLanguage), []);

  useEffect(() => {
    const storedLanguage = normalizeLanguage(localStorage.getItem(languageKey) || store.getState().language);
    // Before the stock had a language of its own, only a choice could have made it something else.
    if (storedLanguage !== "en") localStorage.setItem(languageChosenKey, "1");
    localStorage.setItem(languageKey, storedLanguage);
    writeLanguageCookie(storedLanguage);
    if (storedLanguage !== store.getState().language) store.setState(speak(storedLanguage));

    const storedMode = localStorage.getItem(colorModeKey);
    if (storedMode === "light" || storedMode === "dark" || storedMode === "system") store.setState({ colorMode: storedMode });

    const loadSettings = () => store.setState({ settings: readSystemSettings() });
    loadSettings();
    window.addEventListener(settingsEvent, loadSettings);
    return () => window.removeEventListener(settingsEvent, loadSettings);
  }, [store]);

  return (
    <AppearanceContext.Provider value={store}>
      <AppearanceEffects store={store} />
      {children}
    </AppearanceContext.Provider>
  );
}

/** Puts the look on the document. It draws nothing, so a change here does not draw the page again. */
function AppearanceEffects({ store }: { store: AppearanceStore }) {
  const colorMode = useStore(store, (state) => state.colorMode);
  const resolvedTheme = useStore(store, (state) => state.resolvedTheme);
  const settings = useStore(store, (state) => state.settings);
  const language = useStore(store, (state) => state.language);

  useEffect(() => {
    function apply() {
      const dark = colorMode === "dark" || (colorMode === "system" && systemDark());
      store.setState({ resolvedTheme: dark ? "dark" : "light" });
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    }
    apply();
    if (colorMode !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [colorMode, store]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--theme", settings.theme);
    const side = resolvedTheme === "dark" ? { bg: "#12151c", text: "#d7dbe7" } : { bg: settings.sidebarBg, text: settings.sidebarText };
    root.style.setProperty("--sidebar-bg", side.bg);
    root.style.setProperty("--sidebar-text", side.text);
    // The open tab takes the theme color, unless that would be hard to read on the color chosen for the sidebar.
    root.style.setProperty("--side-active", contrast(settings.theme, side.bg) >= 4 ? settings.theme : side.text);
    root.dataset.font = settings.font;
    root.lang = language === "am" ? "am" : language;
    root.dataset.lang = language;
    if (resolvedTheme === "dark") {
      root.style.setProperty("--background", "#0e1016");
      root.style.setProperty("--foreground", "#e8ecf4");
    } else {
      root.style.setProperty("--background", "#ffffff");
      root.style.setProperty("--foreground", "#30323d");
    }
  }, [language, resolvedTheme, settings]);

  return null;
}

/** The texts this stock has changed. Only a signed-in person may read them, so the portal draws this and the sign-in page does not. */
export function StockTexts() {
  const store = useContext(AppearanceContext);
  const language = useAppearance((state) => state.language);
  const { data } = useQuery({ queryKey: ["locales", "catalog", language], queryFn: () => i18nService.catalog(language), staleTime: 5 * 60_000 });
  useEffect(() => {
    if (data) store?.setState(speak(language, { ...catalogFor(language), ...data.strings }));
  }, [data, language, store]);
  return null;
}

/** Everything about the look. Give a selector to be drawn again only when that part changes. */
export function useAppearance(): Appearance;
export function useAppearance<T>(selector: (state: Appearance) => T): T;
export function useAppearance<T>(selector?: (state: Appearance) => T) {
  const store = useContext(AppearanceContext);
  if (!store) throw new Error("useAppearance must be used inside AppearanceProvider");
  return useStore(store, selector ?? ((state) => state as T));
}

/** Only the texts. */
export function useT() {
  return useAppearance(readTexts);
}

const readTexts = (state: Appearance) => state.t;
