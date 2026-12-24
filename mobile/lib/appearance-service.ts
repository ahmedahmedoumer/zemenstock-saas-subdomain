import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

/** Shared appearance helpers for mobile screens. */
export function useAppearance() {
  const i18n = useI18n();
  const theme = useTheme();
  return {
    t: i18n.t,
    language: i18n.language,
    locales: i18n.locales,
    setLanguage: i18n.setLanguage,
    colorMode: theme.colorMode,
    setColorMode: theme.setColorMode,
    colors: theme.colors,
    resolved: theme.resolved,
  };
}
