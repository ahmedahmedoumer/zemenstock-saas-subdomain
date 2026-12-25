import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: {}, pool: {} }));
const { demoSettings } = await import("./demo-stock");

describe("the demo shop", () => {
  it("is on by default, takes its login from the settings, and can be switched off", () => {
    expect(demoSettings({})).toMatchObject({ slug: "demo", email: "demo@gmail.com", password: "demo1234" });
    expect(demoSettings({ DEMO_EMAIL: " Look@Shop.test ", DEMO_PASSWORD: "another-one" })).toMatchObject({ email: "look@shop.test", password: "another-one" });
    expect(demoSettings({ DEMO_STOCK: "false" })).toBeNull();
  });
});
