import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { accountDisabledMessage, staffOfMembership } from "@/lib/membership-rules";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { bearer } from "better-auth/plugins";
import { Pool } from "pg";
import { requestOriginAllowed } from "@/lib/origin";
import { stripEnvQuotes } from "@/lib/production";
import { stockRootDomain } from "@/lib/tenant";
import { visitorAddress, visitorLimit } from "@/lib/visitor-limit";

const connectionString =
  process.env.DATABASE_URL ??
  (process.env.NODE_ENV === "production" ? "" : "postgresql://myuser:StrongPassword123@localhost:5432/mydb");

export const pool = new Pool({ connectionString });

function trustedAuthOrigins(request?: { headers: Headers } | null) {
  const origin = request?.headers.get("origin");
  const expoOrigin = request?.headers.get("expo-origin");
  const host = request?.headers.get("x-forwarded-host") ?? request?.headers.get("host");
  const proto = request?.headers.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  const root = stockRootDomain();
  const extras = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    "zemenstock://",
    "zemenstock://*",
    ...(process.env.NODE_ENV === "development"
      ? ["http://localhost:3000", "http://127.0.0.1:3000", "http://192.168.1.8:3000", "http://192.168.1.14:3000", "exp://", "exp://**", "exp://192.168.*.*:*/**"]
      : []),
    root ? `${proto}://${root}` : null,
    root ? `${proto}://*.${root}` : null,
    origin && requestOriginAllowed(origin) ? origin : null,
    expoOrigin,
    host ? `${proto}://${host}` : null,
  ];
  return extras.filter((value): value is string => Boolean(value));
}

/** True when the login belongs to at least one stock and is switched off in every one of them. */
async function isSwitchedOff(userId: string) {
  const found = await pool.query<{ off: boolean | null }>(
    `select bool_and(p."disabledAt" is not null and m.role <> 'owner') as off
     from memberships m join "user" u on u.id = m."userId" ${staffOfMembership}
     where m."userId" = $1`,
    [userId],
  );
  return found.rows[0]?.off === true;
}

export const auth = betterAuth({
  appName: "Zemen Stock",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: stripEnvQuotes(process.env.BETTER_AUTH_SECRET) || undefined,
  database: pool,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  databaseHooks: {
    session: {
      create: {
        // The password is right by now, so saying why the login is refused tells nobody else anything.
        before: async (session) => {
          if (await isSwitchedOff(session.userId)) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: accountDisabledMessage });
          }
        },
      },
    },
  },
  trustedOrigins: (request) => trustedAuthOrigins(request),
  rateLimit: visitorLimit,
  advanced: {
    ipAddress: visitorAddress,
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
  },
  plugins: [expo(), bearer()],
});

export async function ensureAdmin() {
  const production = process.env.NODE_ENV === "production";
  const email = (process.env.ADMIN_EMAIL ?? (production ? "" : "admin@zemenstock.local")).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? (production ? "" : "ZemenAdmin123");
  const name = process.env.ADMIN_NAME ?? "Zemen Stock";

  try {
    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();

    if (!email || !password) {
      if (production) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required to create the first admin.");
      return;
    }

    const existing = await pool.query(
      `select id from "user" where email = $1 limit 1`,
      [email],
    );
    if (!existing.rowCount) {
      await auth.api.signUpEmail({
        body: { email, password, name },
      });
    }
    const { attachUnassignedUsers } = await import("./tenant-store");
    await attachUnassignedUsers();
  } catch (error) {
    if (production) throw error;
    console.error("Default admin setup skipped:", error);
  }
}
