import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { authUrl } from "@/lib/config";
import { serverUnreachableMessage } from "@/lib/tenant";

const webTokenKey = "zemen-session-token";

function readWebToken() {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;
  return localStorage.getItem(webTokenKey);
}

function writeWebToken(token: string | null) {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(webTokenKey, token);
  else localStorage.removeItem(webTokenKey);
}

const webStorage = {
  getItem: (key: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(key)),
  setItem: (key: string, value: string) => {
    localStorage.setItem(key, value);
  },
  getItemAsync: async (key: string) => (typeof localStorage === "undefined" ? null : localStorage.getItem(key)),
  setItemAsync: async (key: string, value: string) => {
    localStorage.setItem(key, value);
  },
  deleteItemAsync: async (key: string) => {
    localStorage.removeItem(key);
  },
};

export const authClient = createAuthClient({
  baseURL: authUrl(),
  fetchOptions: {
    customFetchImpl: async (input, init) => {
      try {
        const response = await fetch(input, init);
        if (Platform.OS === "web") {
          const headerToken = response.headers.get("set-auth-token");
          if (headerToken) writeWebToken(headerToken);
          const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          if (url.includes("/sign-out")) writeWebToken(null);
        }
        return response;
      } catch {
        return Response.json({ message: serverUnreachableMessage() }, { status: 503 });
      }
    },
  },
  plugins: [
    expoClient({
      scheme: "zemenstock",
      storagePrefix: "zemenstock",
      storage: Platform.OS === "web" ? webStorage : SecureStore,
    }),
  ],
});

export async function sessionToken() {
  const webToken = readWebToken();
  if (webToken) return webToken;
  const cookie = await authClient.getCookie();
  const match = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=([^;]+)/.exec(cookie);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
