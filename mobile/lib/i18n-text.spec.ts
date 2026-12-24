import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dateTime, monthTitle, shortDay } from "@/lib/format";
import { setTextLanguage, tr, trMessage } from "@/lib/i18n-text";
import { am } from "@/lib/locales/am";
import { sourceFiles, textsIn, untranslated, type Found } from "../test/texts";

const root = path.resolve(__dirname, "..");
const mobile = ["app", "components", "lib"].flatMap((folder) => sourceFiles(path.join(root, folder)));
const screens = mobile.filter((file) => file.endsWith(".tsx"));

/** A sentence with its changing parts and full stop taken out, so "{a} is paid." matches "{name} is paid". */
const shape = (text: string) => text.replace(/\{\w+\}/g, "{}").replace(/\.$/, "");
const known = new Set(Object.keys(am).map(shape));
const missing = (found: Found[]) => found.filter((item) => /[A-Za-z]{2}/.test(item.text) && !known.has(shape(item.text))).map((item) => `${item.where} ${item.text}`);

afterEach(() => setTextLanguage("en"));

describe("the Amharic app", () => {
  it("shows no English straight from a screen", () => {
    const found = untranslated(screens.filter((file) => !file.endsWith("onboarding.tsx")));
    expect(found.map((item) => `${item.where} ${item.text}`)).toEqual([]);
  });

  it("has every label and every error of the app", () => {
    const { labels, errors } = textsIn(mobile);
    expect(labels.length).toBeGreaterThan(700);
    expect(missing(labels)).toEqual([]);
    expect(missing(errors).filter((text) => !text.includes("in a production build"))).toEqual([]);
  });

  /** Sentences the server puts together from pieces, checked below in their finished form. */
  const pieced = [/this role\. Give them another role first/, /This draft is already/, /\/(create|update)$/, /This stock's package ended/, /Your package allows/];

  it("has every error the server can answer the phone with", () => {
    // The online shop, translations, and production are used from the website only.
    const elsewhere = /storefront|i18n|production|database|\/tenancy\/|\/app\.|\/main\./;
    const files = sourceFiles(path.join(root, "../api/src"), /\.ts$/).filter((file) => !elsewhere.test(file));
    expect(missing(textsIn(files).errors).filter((text) => !pieced.some((piece) => piece.test(text)))).toEqual([]);
    setTextLanguage("am");
    for (const message of ["2 users have this role. Give them another role first", "This draft is already approved", "Unsupported sync operation bank/update", "This stock's package ended. Contact Zemen Stock to renew it.", "This stock's package ended on 1 May 2026. Contact Zemen Stock to renew it."]) {
      expect(trMessage(message)).not.toBe(message);
    }
  });

  it("keeps the changing parts of every sentence", () => {
    const parts = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();
    const broken = Object.entries(am).filter(([english, amharic]) => parts(english).join() !== parts(amharic).join());
    expect(broken).toEqual([]);
  });
});

describe("translating", () => {
  it("leaves English alone", () => {
    expect(tr("Delete {name}?", { name: "Soap" })).toBe("Delete Soap?");
    expect(trMessage("Choose a bank")).toBe("Choose a bank");
  });

  it("translates finished messages and keeps the names in them", () => {
    setTextLanguage("am");
    expect(tr("Delete {name}?", { name: "Soap" })).toBe("Soap ይሰረዝ?");
    expect(trMessage("Choose a bank.")).toBe("ባንክ ይምረጡ።");
    // A product may carry a name that is also a word of the app.
    expect(trMessage("Sales does not have enough stock in this warehouse")).toBe("በዚህ መጋዘን Sales በቂ ክምችት የለውም");
    expect(trMessage('Row 3: Unknown customer "Abebe"')).toBe('መስመር 3፦ ደንበኛው "Abebe" አይታወቅም');
    expect(trMessage("name should not be empty, email must be an email")).toBe("ስም ባዶ መሆን የለበትም፣ ኢሜይል ትክክለኛ ኢሜይል መሆን አለበት");
    expect(trMessage("Your package allows 5 products. You already have 5. Contact Zemen Stock to upgrade.")).toContain("5 እቃዎች");
    expect(trMessage("Something new")).toBe("Something new");
  });

  it("writes dates in the chosen language", () => {
    expect([shortDay("2026-12-24"), monthTitle("2026-12")]).toEqual(["24 Dec", "December 2026"]);
    setTextLanguage("am");
    expect([shortDay("2026-12-24"), monthTitle("2026-12")]).toEqual(["24 ዲሴም", "ዲሴምበር 2026"]);
    expect(dateTime("2026-12-24T09:05:00")).toBe("24 ዲሴም 2026, 09:05");
  });
});
