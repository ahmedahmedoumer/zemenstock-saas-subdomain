import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { webStore } from "@/lib/web-store";

/** SecureStore is native-only. The web build and the Windows app keep the same keys in their own store. */
export async function readStored(key: string) {
  if (Platform.OS === "web") return webStore()?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

export async function writeStored(key: string, value: string) {
  if (Platform.OS === "web") {
    webStore()?.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function deleteStored(key: string) {
  if (Platform.OS === "web") {
    webStore()?.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
