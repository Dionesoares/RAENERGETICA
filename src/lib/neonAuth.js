import { createAuthClient } from "better-auth/react";

const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export const authClient = createAuthClient({
  baseURL: apiBase || undefined,
  fetchOptions: {
    credentials: "include",
  },
});

export async function getNeonSession() {
  const result = await authClient.getSession();
  return result?.data || null;
}
