export function isTelegramPath(pathname: string) {
  return pathname === "/tg" || pathname.startsWith("/tg/");
}

export function toAppPath(pathname: string) {
  if (pathname === "/tg") return "/";
  if (pathname.startsWith("/tg/")) return pathname.slice(3);
  return pathname;
}

export function telegramHref(href: string) {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const hashIndex = href.indexOf("#");
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const pathOnly = withoutHash.split("?")[0] ?? withoutHash;
  if (pathOnly === "/tg" || pathOnly.startsWith("/tg/")) return href;
  return `/tg${withoutHash === "/" ? "" : withoutHash}${hash}`;
}

export function scopeTelegramHref(href: string) {
  if (typeof window === "undefined") return href;
  if (!isTelegramPath(window.location.pathname)) return href;
  return telegramHref(href);
}

const tabRoots = new Set(["/", "/products", "/sales", "/purchases"]);

export function isTelegramTabRoot(pathname: string) {
  return tabRoots.has(toAppPath(pathname));
}
