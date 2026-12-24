/** Public shop screens stay off unless a build turns them on. */
export function storefrontEnabled() {
  const value = process.env.EXPO_PUBLIC_STOREFRONT_ENABLED?.trim().toLowerCase() ?? "";
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return typeof __DEV__ !== "undefined" && __DEV__;
}
