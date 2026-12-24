import Constants from "expo-constants";
import { Platform } from "react-native";
import { desktop } from "@/lib/desktop/bridge";

function hostName(value: string | null | undefined) {
  if (!value) return null;
  const withoutScheme = value.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
  const hostPort = withoutScheme.split("/")[0] ?? "";
  const host = hostPort.startsWith("[") ? hostPort.slice(1, hostPort.indexOf("]")) : hostPort.split(":")[0];
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "exp") return null;
  return host;
}

function androidEmulator() {
  if (Platform.OS !== "android") return false;
  const info = Platform.constants as { Fingerprint?: string; Model?: string; Brand?: string; Manufacturer?: string };
  const haystack = [info.Fingerprint, info.Model, info.Brand, info.Manufacturer].filter(Boolean).join(" ").toLowerCase();
  return /generic|emulator|sdk_gphone|google_sdk|android sdk|genymotion/.test(haystack);
}

function packagerHost() {
  // The Android emulator cannot open the computer's Wi-Fi address. 10.0.2.2 is that computer.
  if (androidEmulator()) return "10.0.2.2";
  const go = Constants.expoGoConfig as { debuggerHost?: string } | null;
  const candidates = [Constants.experienceUrl, Constants.linkingUri, Constants.expoConfig?.hostUri, go?.debuggerHost];
  for (const candidate of candidates) {
    const host = hostName(candidate);
    if (host) return host;
  }
  return Platform.OS === "android" ? "10.0.2.2" : "localhost";
}

function configuredUrl(name: "EXPO_PUBLIC_API_URL" | "EXPO_PUBLIC_AUTH_URL") {
  const value = process.env[name]?.trim().replace(/\/$/, "") ?? "";
  return value || null;
}

function productionUrl(name: "EXPO_PUBLIC_API_URL" | "EXPO_PUBLIC_AUTH_URL") {
  const value = configuredUrl(name);
  if (!value) {
    throw new Error(`${name} is required in a production build.`);
  }
  if (!value.startsWith("https://")) {
    throw new Error(`${name} must use https in a production build.`);
  }
  return value;
}

export function apiUrl() {
  const app = desktop();
  if (app) return app.apiUrl;
  if (!__DEV__) return productionUrl("EXPO_PUBLIC_API_URL");
  return configuredUrl("EXPO_PUBLIC_API_URL") || `http://${packagerHost()}:3001`;
}

export function authUrl() {
  const app = desktop();
  if (app) return app.authUrl;
  if (!__DEV__) return productionUrl("EXPO_PUBLIC_AUTH_URL");
  return configuredUrl("EXPO_PUBLIC_AUTH_URL") || `http://${packagerHost()}:3000`;
}
