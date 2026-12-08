import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./betterAuth.js";
import { sqlOne } from "./db.js";

const FALLBACK_ADMIN_EMAILS = ["dione2010@gmail.com", "prof-dione-soares@hotmail.com"];

function adminEmails() {
  const fromEnv = String(process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...fromEnv, ...FALLBACK_ADMIN_EMAILS]);
}

/**
 * Resolve caller from Better Auth session cookie / bearer token.
 * @param {import('express').Request} req
 */
export async function resolveCaller(req) {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });

  if (!session?.user) return null;

  const user = session.user;
  const email = String(user.email || "").trim().toLowerCase();
  const profile = await sqlOne("select * from public.profiles where id::text = $1 or lower(email) = lower($2) limit 1", [
    user.id,
    email,
  ]);
  const technician = email
    ? await sqlOne(
        "select id, name, email from public.technicians where lower(email) = lower($1) limit 1",
        [email],
      )
    : null;

  const role =
    user.role === "admin" || profile?.role === "admin" || adminEmails().has(email)
      ? "admin"
      : technician
        ? "technician"
        : "user";

  return {
    id: user.id,
    email,
    role,
    technician_id: technician?.id || null,
    full_name: profile?.full_name || technician?.name || user.name || email,
    profile,
    session,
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

/**
 * Ensure public.profiles row exists for a Better Auth user.
 */
export async function ensureProfile({ id, email, full_name, role = "user" }) {
  await sqlOne(
    `insert into public.profiles (id, email, full_name, role)
     values ($1::uuid, $2, $3, $4)
     on conflict (id) do update set
       email = excluded.email,
       full_name = coalesce(excluded.full_name, public.profiles.full_name),
       role = case
         when excluded.role = 'admin' then 'admin'
         else public.profiles.role
       end,
       updated_at = now()
     returning *`,
    [id, email, full_name || email, role],
  );
}
