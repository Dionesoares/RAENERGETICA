import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL?.trim() || "";

const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: true },
      max: 5,
    })
  : null;

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

export const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET || "dev-only-change-me-raenergetica-32chars",
  // When using Vite proxy, this must match the browser origin (e.g. http://localhost:5173).
  baseURL: process.env.BETTER_AUTH_URL || process.env.APP_URL || "http://localhost:5173",
  trustedOrigins: [
    process.env.APP_URL,
    process.env.BETTER_AUTH_URL,
    "http://localhost:5173",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://127.0.0.1:5173",
  ].filter(Boolean),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    autoSignIn: true,
  },
  socialProviders:
    googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : undefined,
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
    },
  },
  advanced: {
    database: {
      generateId: () => randomUUID(),
    },
    crossSubDomainCookies: {
      enabled: false,
    },
  },
});

export function isAuthConfigured() {
  return Boolean(pool && process.env.BETTER_AUTH_SECRET);
}
