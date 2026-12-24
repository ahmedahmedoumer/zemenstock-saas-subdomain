"use client";

import { useAppearance } from "@/lib/appearance";

const choices = [
  { code: "en", label: "EN", name: "English" },
  { code: "am", label: "አማ", name: "አማርኛ" },
];

/** The two languages side by side, for pages without the portal's menu. */
export function LanguageToggle() {
  const { language, setLanguage, t } = useAppearance();
  return (
    <div role="group" aria-label={t("language")} className="inline-flex rounded-full border border-border bg-card p-0.5 text-xs font-semibold">
      {choices.map((choice) => (
        <button
          key={choice.code}
          type="button"
          aria-pressed={language === choice.code}
          aria-label={choice.name}
          onClick={() => setLanguage(choice.code)}
          className={`rounded-full px-2.5 py-1 transition-colors ${
            language === choice.code ? "bg-[var(--theme)] text-white" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
