const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

/** When true, entity/auth/storage/realtime go through the Neon-backed API. */
export const useNeonDataApi = String(import.meta.env.VITE_USE_NEON_API || "").toLowerCase() === "true";

function apiUrl(path) {
  return `${apiBase}${path}`;
}

export async function dataApiRequest(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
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

export async function uploadViaApi(file) {
  const form = new FormData();
  form.append("file", file);
  return dataApiRequest("/api/storage/upload", {
    method: "POST",
    body: form,
    headers: {},
  });
}

export async function invokeAccess(name, payload = {}) {
  if (name === "sendAdminAccess") {
    return dataApiRequest("/api/access/admin-access", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
  if (name === "sendTechnicianAccess") {
    return dataApiRequest("/api/access/technician-access", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }
  if (name === "sendPasswordResetLink") {
    return dataApiRequest("/api/auth/request-password-reset", {
      method: "POST",
      body: JSON.stringify({
        email: payload.email,
        redirectTo: `${window.location.origin}/reset-password`,
      }),
    });
  }
  throw new Error(`Function not found: ${name}`);
}

export function subscribeQuoteRequests(onEvent) {
  const url = apiUrl("/api/realtime/quote-requests");
  const source = new EventSource(url, { withCredentials: true });
  const handler = (event) => {
    try {
      onEvent(JSON.parse(event.data || "{}"));
    } catch {
      onEvent({});
    }
  };
  source.addEventListener("quote_requests", handler);
  source.onerror = () => {
    // browser auto-reconnects EventSource
  };
  return () => source.close();
}
