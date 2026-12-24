import { Appearance, Platform } from "react-native";
import { vars } from "nativewind";
import { create } from "zustand";
import { readColorMode, writeColorMode, type ColorMode } from "@/lib/prefs";

export type { ColorMode };

export type ThemeColors = {
  canvas: string;
  ink: string;
  muted: string;
  brand: string;
  line: string;
  card: string;
  header: string;
  headerText: string;
};

const light: ThemeColors = {
  canvas: "#f4f6fb",
  ink: "#243041",
  muted: "#6b7280",
  brand: "#0B3D91",
  line: "#e6e8ef",
  card: "#ffffff",
  header: "#0B3D91",
  headerText: "#ffffff",
};

const dark: ThemeColors = {
  canvas: "#0f1218",
  ink: "#e8ecf4",
  muted: "#9aa3b5",
  brand: "#4f8cff",
  line: "#2a3140",
  card: "#171a22",
  header: "#12151c",
  headerText: "#e8ecf4",
};

/** NativeWind colors read these variables, so every card, field, and sheet follows the mode. */
export const themeVars = {
  light: vars({
    "--color-canvas": light.canvas,
    "--color-ink": light.ink,
    "--color-muted": light.muted,
    "--color-line": light.line,
    "--color-card": light.card,
    "--color-tint": "#f3effe",
  }),
  dark: vars({
    "--color-canvas": dark.canvas,
    "--color-ink": dark.ink,
    "--color-muted": dark.muted,
    "--color-line": dark.line,
    "--color-card": dark.card,
    "--color-tint": "#241c3d",
  }),
};

type ThemeState = {
  colorMode: ColorMode;
  resolved: "light" | "dark";
  colors: ThemeColors;
  ready: boolean;
  hydrate: () => Promise<void>;
  setColorMode: (next: ColorMode) => Promise<void>;
};

function resolve(mode: ColorMode): "light" | "dark" {
  if (mode === "system") return Appearance.getColorScheme() === "dark" ? "dark" : "light";
  return mode;
}

export const useTheme = create<ThemeState>((set) => ({
  colorMode: "system",
  resolved: "light",
  colors: light,
  ready: false,
  async hydrate() {
    const colorMode = await readColorMode().catch(() => "system" as const);
    const resolved = resolve(colorMode);
    set({ colorMode, resolved, colors: resolved === "dark" ? dark : light, ready: true });
  },
  async setColorMode(next) {
    await writeColorMode(next);
    const resolved = resolve(next);
    set({ colorMode: next, resolved, colors: resolved === "dark" ? dark : light });
  },
}));

/** In a browser window, pop-ups are drawn beside the app and not inside it, so the page itself carries the colors too. */
if (Platform.OS === "web" && typeof document !== "undefined") {
  const paint = (resolved: "light" | "dark") => {
    const values = {
      ...(resolved === "dark" ? dark : light),
      tint: resolved === "dark" ? "#241c3d" : "#f3effe",
    };
    for (const name of ["canvas", "ink", "muted", "line", "card", "tint"] as const) {
      document.documentElement.style.setProperty(`--color-${name}`, values[name]);
    }
  };
  paint(useTheme.getState().resolved);
  useTheme.subscribe((state) => paint(state.resolved));
}

Appearance.addChangeListener(() => {
  const mode = useTheme.getState().colorMode;
  if (mode !== "system") return;
  const resolved = resolve("system");
  useTheme.setState({ resolved, colors: resolved === "dark" ? dark : light });
});
