import { sessionToken } from "@/lib/auth-client";
import { authUrl } from "@/lib/config";
import { serverUnreachableMessage } from "@/lib/tenant";

type Stock = { slug: string; name: string };
export type AccountSummary = { email: string; owned: Stock[]; joined: Stock[] };

export const privacyPolicyUrl = () => `${authUrl()}/privacy`;

async function ask(method: "GET" | "DELETE", body?: object) {
  let response: Response;
  try {
    response = await fetch(`${authUrl()}/api/account`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await sessionToken()}` },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error(serverUnreachableMessage());
  }
  const answer = (await response.json().catch(() => ({}))) as { message?: string | string[] };
  if (response.ok) return answer;
  if (response.status === 401) throw new Error("Sign in again to delete your account.");
  throw new Error([answer.message].flat().filter(Boolean).join(", ") || "Could not reach your account. Try again in a moment.");
}

/** What closing this account would delete. */
export async function accountSummary() {
  return (await ask("GET")) as AccountSummary;
}

export async function deleteAccount(password: string, stocks: string[]) {
  await ask("DELETE", { password, stocks });
}
