/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        canvas: "var(--color-canvas)",
        ink: "var(--color-ink)",
        muted: "var(--color-muted)",
        line: "var(--color-line)",
        card: "var(--color-card)",
        tint: "var(--color-tint)",
        brand: "#7c5cfc",
        good: "#22a35a",
        bad: "#ef5350",
      },
    },
  },
  plugins: [],
};
