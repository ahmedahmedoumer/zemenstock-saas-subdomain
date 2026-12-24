import { readStored, writeStored } from "@/lib/device-store";

const languageKey = "zemen-language";
const colorModeKey = "zemen-color-mode";
const onboardingKey = "zemen-onboarding-done";
const hideScanQrKey = "zemen-hide-scan-qr";

export type ColorMode = "light" | "dark" | "system";

export async function readLanguage() {
  return (await readStored(languageKey)) ?? "en";
}

export async function writeLanguage(value: string) {
  await writeStored(languageKey, value);
}

export async function readColorMode(): Promise<ColorMode> {
  const value = await readStored(colorModeKey);
  if (value === "light" || value === "dark" || value === "system") return value;
  return "system";
}

export async function writeColorMode(value: ColorMode) {
  await writeStored(colorModeKey, value);
}

export async function readOnboardingDone() {
  return (await readStored(onboardingKey)) === "1";
}

export async function writeOnboardingDone() {
  await writeStored(onboardingKey, "1");
}

export async function readHideScanQr() {
  return (await readStored(hideScanQrKey)) === "1";
}

export async function writeHideScanQr(hidden: boolean) {
  await writeStored(hideScanQrKey, hidden ? "1" : "0");
}
