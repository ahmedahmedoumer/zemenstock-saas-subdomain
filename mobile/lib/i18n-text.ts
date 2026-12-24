import { desktop } from "@/lib/desktop/bridge";
import { am } from "@/lib/locales/am";

type Values = Record<string, string | number | null | undefined>;

let language = "en";

/** Set by the language store. The whole app draws again when it changes. */
export function setTextLanguage(next: string) {
  language = next;
}

export function textLanguage() {
  return language;
}

/** The Windows app shares the phone's texts, where the device is called a phone. */
function forDevice(text: string) {
  if (!desktop()) return text;
  return text.replace(/\b([Tt]his|[Tt]he) phone\b(?! number)/g, "$1 computer").replace(/(ዚህ |ከ)ስልክ(?! ቁጥር)/g, "$1ኮምፒውተር");
}

/** The English text itself is the key, so a sentence without a translation still reads well. */
export function tr(text: string, values?: Values): string {
  const template = language === "am" ? (am[text] ?? text) : text;
  if (!values) return forDevice(template);
  return forDevice(template).replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name] ?? "") : whole));
}

/** A message counts as known with or without its full stop. */
function known(message: string): string | null {
  if (am[message]) return am[message];
  const other = message.endsWith(".") ? message.slice(0, -1) : `${message}.`;
  if (!am[other]) return null;
  return message.endsWith(".") ? `${am[other]}።` : am[other].replace(/።$/, "");
}

function escaped(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const patterns = Object.keys(am)
  .filter((text) => text.includes("{"))
  .map((text) => ({
    text,
    names: [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]),
    // What stays fixed decides which sentence it is, so the most exact one is tried first.
    fixed: text.replace(/\{\w+\}/g, "").length,
    test: new RegExp(`^${escaped(text.replace(/\.$/, "")).replace(/\\\{(\w+)\\\}/g, (_, name) => (name === "field" ? "([\\w.]+)" : "([\\s\\S]+?)"))}\\.?$`),
  }))
  .filter((pattern) => pattern.fixed > 5)
  .sort((left, right) => right.fixed - left.fixed);

/** The parts of a message that are themselves words of the app. Names of people and products stay as they are. */
const WORDS = new Set(["label", "module", "field", "problem", "allowed", "detail"]);

function word(name: string, value: string) {
  if (!WORDS.has(name)) return value;
  if (name !== "field") return trMessage(value);
  const spaced = value.replace(/^.*\./, "").replace(/([A-Z])/g, " $1").toLowerCase();
  return am[spaced.charAt(0).toUpperCase() + spaced.slice(1)] ?? value;
}

/** Translates a finished message from the server or the phone's store, with the names and numbers already inside it. */
export function trMessage(message: string | null | undefined): string {
  if (!message) return "";
  if (language !== "am") return forDevice(message);
  const whole = known(message);
  if (whole) return forDevice(whole);
  for (const pattern of patterns) {
    const match = pattern.test.exec(message);
    if (match) return tr(pattern.text, Object.fromEntries(pattern.names.map((name, index) => [name, word(name, match[index + 1])])));
  }
  // The server joins several problems into one message.
  const parts = message.split(", ");
  if (parts.length < 2) return message;
  const translated = parts.map(trMessage);
  return translated.every((part, index) => part !== parts[index]) ? translated.join("፣ ") : message;
}
