import type { BetterAuthOptions } from "better-auth";

/** The addresses Cloudflare sends visitors from, https://www.cloudflare.com/ips. */
const cloudflare = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

/**
 * A request comes through Cloudflare and nginx, so it carries the visitor's address and Cloudflare's. Without this
 * list the two cannot be told apart, and everybody shares one limit.
 */
export const visitorAddress = { trustedProxies: ["127.0.0.1", "::1", ...cloudflare] };

/** The people of one shop often share an address, so a handful may sign in together. The rate is the usual one. */
export const visitorLimit = {
  customRules: { "/sign-in/email": { window: 60, max: 20 } },
} satisfies BetterAuthOptions["rateLimit"];
