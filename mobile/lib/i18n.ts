import { create } from "zustand";
import { setTextLanguage } from "@/lib/i18n-text";
import { apiUrl } from "@/lib/config";
import { readLanguage, writeLanguage } from "@/lib/prefs";
import { readTenantSlug } from "@/lib/tenant";

/** Offline fallback — keep aligned with api/src/i18n/catalog.ts. */
const builtin: Record<string, Record<string, string>> = {
  en: {
    language: "Language",
    theme: "Theme",
    light: "Light",
    dark: "Dark",
    system: "System",
    settings: "Settings",
    continue: "Continue",
    skip: "Skip",
    getStarted: "Get started",
    welcomeTitle: "Welcome to Zemen Stock",
    welcomeBody: "Track products, sales, and purchases from your phone.",
    onboardSalesTitle: "Sell faster",
    onboardSalesBody: "Create sales, take payments, and check stock in a few taps.",
    onboardStockTitle: "Know your stock",
    onboardStockBody: "See what is low, move stock between warehouses, and stay ready.",
    onboardReadyTitle: "You are ready",
    onboardReadyBody: "Sign in with your stock account and start working.",
    home: "Home",
    more: "More",
    products: "Products",
    sales: "Sales",
    purchases: "Purchases",
    openStock: "Open your stock",
    openStockHint: "Use the business name you created on the website, then the owner email and password.",
    businessName: "Business name",
    ownerEmail: "Owner email",
    password: "Password",
    signIn: "Sign in",
    signingIn: "Signing in...",
    registerStock: "Register a new stock",
    nameUniqueAddress: "The name becomes a private address, and it has to be unique.",
    subdomainChecking: "Checking if this address is available…",
    subdomainAvailable: "This address is available.",
    subdomainTaken: "This address already exists. Try another name.",
    businessNameTwoChars: "Use a business name with at least two letters or numbers.",
    company: "Company",
    allowNegativeSale: "Allow a sale when the warehouse does not have enough stock",
    negativeStockOn: "Allowed",
    negativeStockOff: "Not allowed",
    hideScanQr: "Hide scan QR",
    hideScanQrHint: "Removes the scan buttons from the dashboard, sales, purchases, and create screens.",
    scanQrHidden: "Hidden",
    scanQrShown: "Shown",
    "nav.dashboard": "Dashboard",
    "nav.products": "Products",
    "nav.sales": "Sales",
    "nav.purchases": "Purchases",
    "nav.settings": "Settings",
  },
  am: {
    language: "ቋንቋ",
    theme: "ገጽታ",
    light: "ብርሃን",
    dark: "ጨለማ",
    system: "ስርዓት",
    settings: "ቅንብሮች",
    continue: "ቀጥል",
    skip: "ዝለል",
    getStarted: "ጀምር",
    welcomeTitle: "እንኳን ወደ ዘመን ስቶክ በደህና መጡ",
    welcomeBody: "እቃዎችን፣ ሽያጭን እና ግዢን ከስልክዎ ይቆጣጠሩ።",
    onboardSalesTitle: "በፍጥነት ይሽጡ",
    onboardSalesBody: "ሽያጭ ይፍጠሩ፣ ክፍያ ይቀበሉ፣ እና ክምችት በጥቂት መንካቶች ይመልከቱ።",
    onboardStockTitle: "ክምችትዎን ይወቁ",
    onboardStockBody: "የቀነሰውን ይመልከቱ፣ በመጋዘኖች መካከል ያንቀሳቅሱ፣ እና ዝግጁ ይሁኑ።",
    onboardReadyTitle: "ዝግጁ ነዎት",
    onboardReadyBody: "በስቶክ መለያዎ ይግቡ እና ስራ ይጀምሩ።",
    home: "መነሻ",
    more: "ተጨማሪ",
    products: "እቃዎች",
    sales: "ሽያጭ",
    purchases: "ግዢ",
    openStock: "ስቶክዎን ይክፈቱ",
    openStockHint: "በድረ-ገጹ ላይ የፈጠሩትን የንግድ ስም፣ ከዚያ የባለቤት ኢሜይል እና የይለፍ ቃል ይጠቀሙ።",
    businessName: "የንግድ ስም",
    ownerEmail: "የባለቤት ኢሜይል",
    password: "የይለፍ ቃል",
    signIn: "ግባ",
    signingIn: "በመግባት ላይ...",
    registerStock: "አዲስ ስቶክ ይመዝገቡ",
    nameUniqueAddress: "ስሙ የግል አድራሻ ይሆናል እና ልዩ መሆን አለበት።",
    subdomainChecking: "አድራሻው መገኘቱን በመመርመር ላይ…",
    subdomainAvailable: "ይህ አድራሻ ተገኝቷል።",
    subdomainTaken: "ይህ አድራሻ ቀድሞውኑ አለ። ሌላ ስም ይሞክሩ።",
    businessNameTwoChars: "ቢያንስ ሁለት ፊደል ወይም ቁጥር ያለው የንግድ ስም ይጠቀሙ።",
    company: "ኩባንያ",
    allowNegativeSale: "መጋዘኑ በቂ ክምችት ሲያጣ ሽያጭ ፍቀድ",
    negativeStockOn: "ተፈቅዷል",
    negativeStockOff: "አልተፈቀደም",
    hideScanQr: "የQR ቅኝትን ደብቅ",
    hideScanQrHint: "የቅኝት ቁልፎችን ከዳሽቦርድ፣ ከሽያጭ፣ ከግዢ እና ከመፍጠሪያ ማያ ገጾች ያስወግዳል።",
    scanQrHidden: "ተደብቋል",
    scanQrShown: "ይታያል",
    "nav.dashboard": "ዳሽቦርድ",
    "nav.products": "እቃዎች",
    "nav.sales": "ሽያጭ",
    "nav.purchases": "ግዢ",
    "nav.settings": "ቅንብሮች",
  },
};

type I18nState = {
  language: string;
  locales: string[];
  strings: Record<string, string>;
  ready: boolean;
  hydrate: () => Promise<void>;
  setLanguage: (next: string) => Promise<void>;
  refreshLocales: () => Promise<void>;
  t: (key: string) => string;
};

async function tenantHeaders() {
  const slug = await readTenantSlug();
  return slug ? { "x-tenant-slug": slug } : null;
}

async function fetchCatalog(language: string) {
  const headers = await tenantHeaders();
  if (!headers) return builtin[language] ?? builtin.en;
  try {
    const response = await fetch(`${apiUrl()}/i18n/catalog?locale=${encodeURIComponent(language)}`, { headers });
    if (!response.ok) return builtin[language] ?? builtin.en;
    const body = (await response.json()) as { strings?: Record<string, string> };
    return { ...(builtin[language] ?? builtin.en), ...(body.strings ?? {}) };
  } catch {
    return builtin[language] ?? builtin.en;
  }
}

async function fetchLocales() {
  const headers = await tenantHeaders();
  if (!headers) return ["en", "am"];
  try {
    const response = await fetch(`${apiUrl()}/i18n/locales`, { headers });
    if (!response.ok) return ["en", "am"];
    const body = (await response.json()) as string[];
    return body.length ? body : ["en", "am"];
  } catch {
    return ["en", "am"];
  }
}

export const useI18n = create<I18nState>((set, get) => ({
  language: "en",
  locales: ["en", "am"],
  strings: builtin.en,
  ready: false,
  async hydrate() {
    const language = await readLanguage().catch(() => "en");
    setTextLanguage(language);
    // The words that come with the app show at once. The server's own wording follows when it answers.
    if (get().language !== language || !get().ready) set({ language, strings: builtin[language] ?? builtin.en, ready: true });
    const [strings, locales] = await Promise.all([fetchCatalog(language), fetchLocales()]);
    if (get().language === language) set({ strings, locales });
  },
  async setLanguage(next) {
    await writeLanguage(next);
    setTextLanguage(next);
    set({ language: next, strings: builtin[next] ?? builtin.en });
    const strings = await fetchCatalog(next);
    if (get().language === next) set({ strings });
  },
  async refreshLocales() {
    const locales = await fetchLocales();
    set({ locales });
  },
  t(key) {
    const { strings, language } = get();
    return strings[key] ?? builtin[language]?.[key] ?? builtin.en[key] ?? key;
  },
}));
