/** Public shop screens stay off unless the production build turns them on. */
export function storefrontEnabled() {
  const value = (process.env.NEXT_PUBLIC_STOREFRONT_ENABLED ?? process.env.STOREFRONT_ENABLED ?? "").trim().toLowerCase();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return process.env.NODE_ENV !== "production";
}

export function isStorefrontPage(pathname: string) {
  return (
    pathname === "/store" ||
    pathname.startsWith("/store/") ||
    pathname === "/products/collections" ||
    pathname.startsWith("/products/collections/") ||
    pathname === "/products/orders" ||
    pathname.startsWith("/products/orders/")
  );
}
