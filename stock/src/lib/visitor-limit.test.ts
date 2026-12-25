import { betterAuth } from "better-auth";
import { describe, expect, it } from "vitest";
import { visitorAddress, visitorLimit } from "./visitor-limit";

const auth = betterAuth({
  baseURL: "https://shop.test",
  secret: "a-secret-that-is-only-for-this-test-0123456789",
  emailAndPassword: { enabled: true },
  rateLimit: { ...visitorLimit, enabled: true },
  advanced: { ipAddress: visitorAddress },
  logger: { disabled: true },
});

/** As nginx passes it on: what Cloudflare said, then the address Cloudflare called from. */
async function signIn(forwarded: string) {
  const response = await auth.handler(
    new Request("https://shop.test/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://shop.test", "x-forwarded-for": forwarded },
      body: JSON.stringify({ email: "nobody@shop.test", password: "not-the-password" }),
    }),
  );
  return response.status;
}

describe("the sign-in limit", () => {
  it("counts each visitor apart, and cannot be escaped with a made-up address", async () => {
    for (let i = 0; i < 20; i += 1) expect(await signIn(`10.9.8.${i}, 196.188.1.1, 172.70.127.${i}`)).toBe(401);
    expect(await signIn("196.188.1.1, 104.23.208.132")).toBe(429);
    expect(await signIn("196.188.1.2, 104.23.208.132")).toBe(401);
    expect(await signIn("2a02:1:2:3::4, 162.158.10.10")).toBe(401);
  }, 30_000);
});
