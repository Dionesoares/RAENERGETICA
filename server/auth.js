import { createClient } from "@supabase/supabase-js";
import { sqlOne } from "./db.js";

const FALLBACK_ADMIN_EMAILS = ["dione2010@gmail.com", "prof-dione-soares@hotmail.com"];

function adminEmails() {
  const fromEnv = String(process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...fromEnv, ...FALLBACK_ADMIN_EMAILS]);
}

function supabaseAuthClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Resolve the caller from a Supabase access token (bridge while Auth stays on Supabase).
 * @param {string | undefined} authorizationHeader
 */
export async function resolveCaller(authorizationHeader) {
  const token = String(authorizationHeader || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const client = supabaseAuthClient();
  if (!client) {
    throw Object.assign(new Error("Auth bridge não configurado (SUPABASE_URL / SUPABASE_ANON_KEY)."), {
      status: 500,
    });
  }

  const {
    data: { user },
    error,
  } = await client.auth.getUser(token);
  if (error || !user) return null;

  const email = String(user.email || "").trim().toLowerCase();
  const profile = await sqlOne("select * from public.profiles where id = $1", [user.id]);
  const technician = email
    ? await sqlOne(
        "select id, name, email from public.technicians where lower(email) = lower($1) limit 1",
        [email],
      )
    : null;

  const role =
    profile?.role === "admin" || adminEmails().has(email)
      ? "admin"
      : technician
        ? "technician"
        : "user";

  return {
    id: user.id,
    email,
    role,
    technician_id: technician?.id || null,
    full_name: profile?.full_name || technician?.name || user.user_metadata?.full_name || email,
    profile,
  };
}

export function requireRole(caller, roles = ["admin"]) {
  if (!caller) {
    throw Object.assign(new Error("Não autenticado"), { status: 401 });
  }
  if (!roles.includes(caller.role)) {
    throw Object.assign(new Error("Sem permissão"), { status: 403 });
  }
}
