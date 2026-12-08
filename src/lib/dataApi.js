import { supabase } from "@/lib/supabaseClient";

const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

/** When true, entity CRUD goes through the Neon API instead of Supabase PostgREST. */
export const useNeonDataApi = String(import.meta.env.VITE_USE_NEON_API || "").toLowerCase() === "true";

async function authHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (!supabase) return headers;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  return headers;
}

function apiUrl(path) {
  return `${apiBase}${path}`;
}

export async function dataApiRequest(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      ...(await authHeaders()),
      ...(options.headers || {}),
    },
  });

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(payload.error || `API error ${response.status}`), {
      status: response.status,
    });
  }
  return payload;
}

export async function listEntities(table, { match = {}, sort } = {}) {
  const params = new URLSearchParams();
  if (sort) params.set("sort", sort);
  for (const [key, value] of Object.entries(match)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const query = params.toString();
  return dataApiRequest(`/api/entities/${table}${query ? `?${query}` : ""}`);
}

export async function createEntity(table, body) {
  return dataApiRequest(`/api/entities/${table}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateEntity(table, id, body) {
  return dataApiRequest(`/api/entities/${table}/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function deleteEntity(table, id) {
  return dataApiRequest(`/api/entities/${table}/${id}`, { method: "DELETE" });
}
