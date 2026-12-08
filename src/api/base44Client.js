import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { mapAuthError } from "@/lib/authErrors";
import { authClient } from "@/lib/neonAuth";
import {
  useNeonDataApi,
  listEntities,
  createEntity,
  updateEntity,
  deleteEntity,
  uploadViaApi,
  invokeAccess,
  dataApiRequest,
} from "@/lib/dataApi";

const TABLES = {
  Client: "clients",
  Contract: "contracts",
  Product: "products",
  Banner: "banners",
  Partner: "partners",
  Technician: "technicians",
  Task: "tasks",
  Transaction: "transactions",
  ServiceReport: "service_reports",
  QuoteRequest: "quote_requests",
};

const FALLBACK_ADMIN_EMAILS = ["dione2010@gmail.com", "prof-dione-soares@hotmail.com"];

const adminEmails = () => {
  const fromEnv = String(import.meta.env.VITE_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...fromEnv, ...FALLBACK_ADMIN_EMAILS])];
};

function isAdminEmail(email = "") {
  return adminEmails().includes(String(email).trim().toLowerCase());
}

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error("Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.");
  }
  return supabase;
}

function mapRow(row) {
  if (!row) return row;
  return {
    ...row,
    created_date: row.created_date || row.created_at,
    updated_date: row.updated_date || row.updated_at,
    full_name: row.full_name || row.name,
  };
}

function dbColumn(name) {
  if (name === "created_date") return "created_at";
  if (name === "updated_date") return "updated_at";
  return name;
}

function applySort(query, sort) {
  if (typeof sort !== "string" || !sort) return query;
  const descending = sort.startsWith("-");
  const column = dbColumn(descending ? sort.slice(1) : sort);
  return query.order(column, { ascending: !descending });
}

async function currentProfileNeon() {
  return dataApiRequest("/api/me");
}

async function currentProfileSupabase() {
  const client = requireSupabase();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) {
    throw Object.assign(new Error("Not authenticated"), { status: 401 });
  }

  const { data: profile } = await client.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const email = (user.email || profile?.email || "").toLowerCase();
  const { data: technician } = await client
    .from("technicians")
    .select("id,name,email")
    .ilike("email", email)
    .maybeSingle();

  const role =
    profile?.role === "admin" || isAdminEmail(email)
      ? "admin"
      : technician
        ? "technician"
        : "user";

  return {
    ...profile,
    id: user.id,
    email,
    role,
    technician_id: technician?.id || null,
    full_name: profile?.full_name || technician?.name || user.user_metadata?.full_name || email,
  };
}

function cleanEntityPayload(table, payload) {
  const body = { ...payload };
  delete body.id;
  delete body.created_date;
  delete body.updated_date;
  delete body.created_at;
  delete body.updated_at;
  delete body.created_by_id;
  if (table !== "profiles") delete body.full_name;
  return body;
}

function entityApi(table) {
  return {
    async list(sort) {
      if (useNeonDataApi) {
        try {
          return (await listEntities(table, { sort })).map(mapRow);
        } catch (error) {
          console.error(`[${table}.list]`, error);
          return [];
        }
      }
      if (!isSupabaseConfigured) return [];
      let query = applySort(supabase.from(table).select("*"), sort);
      const { data, error } = await query;
      if (error) {
        console.error(`[${table}.list]`, error);
        return [];
      }
      return (data || []).map(mapRow);
    },
    async filter(match = {}, sort) {
      if (useNeonDataApi) {
        try {
          return (await listEntities(table, { match, sort })).map(mapRow);
        } catch (error) {
          console.error(`[${table}.filter]`, error);
          return [];
        }
      }
      if (!isSupabaseConfigured) return [];
      let query = supabase.from(table).select("*");
      for (const [key, value] of Object.entries(match)) {
        if (typeof value === "string" && (key === "email" || key === "technician_email")) {
          query = query.ilike(key, value.trim());
        } else {
          query = query.eq(key, value);
        }
      }
      query = applySort(query, sort);
      const { data, error } = await query;
      if (error) {
        console.error(`[${table}.filter]`, error);
        return [];
      }
      return (data || []).map(mapRow);
    },
    async create(payload) {
      const body = cleanEntityPayload(table, payload);
      if (useNeonDataApi) {
        return mapRow(await createEntity(table, body));
      }
      const client = requireSupabase();
      const { data, error } = await client.from(table).insert(body).select().single();
      if (error) throw error;
      return mapRow(data);
    },
    async update(id, payload) {
      const body = cleanEntityPayload(table, payload);
      if (useNeonDataApi) {
        return mapRow(await updateEntity(table, id, body));
      }
      const client = requireSupabase();
      const { data, error } = await client.from(table).update(body).eq("id", id).select().single();
      if (error) throw error;
      return mapRow(data);
    },
    async delete(id) {
      if (useNeonDataApi) {
        await deleteEntity(table, id);
        return;
      }
      const client = requireSupabase();
      const { error } = await client.from(table).delete().eq("id", id);
      if (error) throw error;
    },
  };
}

export const base44 = {
  auth: {
    async loginViaEmailPassword(email, password) {
      if (useNeonDataApi) {
        const { error } = await authClient.signIn.email({
          email: String(email || "").trim().toLowerCase(),
          password,
        });
        if (error) {
          throw Object.assign(new Error(mapAuthError(error.message || String(error))), {
            status: error.status,
          });
        }
        return authClient.getSession();
      }
      const client = requireSupabase();
      const { data, error } = await client.auth.signInWithPassword({
        email: String(email || "").trim().toLowerCase(),
        password,
      });
      if (error) {
        throw Object.assign(new Error(mapAuthError(error.message)), { status: error.status });
      }
      return data;
    },
    async me() {
      return useNeonDataApi ? currentProfileNeon() : currentProfileSupabase();
    },
    async logout(redirectUrl) {
      if (useNeonDataApi) {
        await authClient.signOut();
      } else if (supabase) {
        await supabase.auth.signOut();
      }
      if (redirectUrl) {
        window.location.href = "/";
      }
    },
    redirectToLogin() {
      window.location.href = "/login";
    },
    async register({ email, password }) {
      if (useNeonDataApi) {
        const name = String(email || "").split("@")[0] || "User";
        const { error } = await authClient.signUp.email({
          email: String(email || "").trim().toLowerCase(),
          password,
          name,
        });
        if (error) throw error;
        return;
      }
      const client = requireSupabase();
      const { error } = await client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
    },
    async verifyOtp({ email, otpCode }) {
      if (useNeonDataApi) {
        // Better Auth email/password auto-signs in; OTP step is a no-op success when already signed in.
        const session = await authClient.getSession();
        if (session?.data?.session) {
          return { access_token: session.data.session.token || "ok" };
        }
        throw new Error("Conta criada. Faça login com e-mail e senha.");
      }
      const client = requireSupabase();
      const { data, error } = await client.auth.verifyOtp({
        email,
        token: otpCode,
        type: "signup",
      });
      if (error) throw error;
      return { access_token: data.session?.access_token };
    },
    setToken() {
      return undefined;
    },
    async resendOtp(email) {
      if (useNeonDataApi) return undefined;
      const client = requireSupabase();
      const { error } = await client.auth.resend({ type: "signup", email });
      if (error) throw error;
    },
    loginWithProvider(provider, returnTo = "/") {
      if (useNeonDataApi) {
        const callbackURL = `${window.location.origin}${returnTo || "/"}`;
        authClient.signIn.social({ provider, callbackURL });
        return;
      }
      const client = requireSupabase();
      const redirectTo = `${window.location.origin}${returnTo || "/"}`;
      client.auth.signInWithOAuth({ provider, options: { redirectTo } });
    },
    async resetPasswordRequest(email) {
      if (useNeonDataApi) {
        const { error } = await authClient.requestPasswordReset({
          email: String(email || "").trim().toLowerCase(),
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        return;
      }
      const client = requireSupabase();
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
    },
    async resetPassword({ newPassword }) {
      if (useNeonDataApi) {
        const { error } = await authClient.resetPassword({
          newPassword,
        });
        if (error) throw error;
        return;
      }
      const client = requireSupabase();
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
  },
  entities: Object.fromEntries(
    Object.entries(TABLES).map(([name, table]) => [name, entityApi(table)])
  ),
  integrations: {
    Core: {
      async UploadFile({ file }) {
        if (useNeonDataApi) {
          return uploadViaApi(file);
        }
        const client = requireSupabase();
        const safeName = String(file?.name || "arquivo").replace(/[^\w.\-]+/g, "_");
        const path = `${Date.now()}-${crypto.randomUUID()}-${safeName}`;
        const { error } = await client.storage.from("uploads").upload(path, file, {
          upsert: false,
          contentType: file.type || undefined,
        });
        if (error) throw error;
        const { data } = client.storage.from("uploads").getPublicUrl(path);
        return { file_url: data.publicUrl };
      },
    },
  },
  functions: {
    async invoke(name, payload = {}) {
      if (useNeonDataApi) {
        if (name === "sendPasswordResetLink") {
          await base44.auth.resetPasswordRequest(payload.email);
          return { success: true };
        }
        return invokeAccess(name, payload);
      }
      if (name === "sendPasswordResetLink") {
        await base44.auth.resetPasswordRequest(payload.email);
        return { success: true };
      }
      if (name === "sendTechnicianAccess") {
        const client = requireSupabase();
        const { data, error } = await client.functions.invoke("send-technician-access", {
          body: payload,
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        return data;
      }
      if (name === "sendAdminAccess") {
        const client = requireSupabase();
        const { data, error } = await client.functions.invoke("send-admin-access", {
          body: payload,
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        return data;
      }
      throw new Error(`Function not found: ${name}`);
    },
  },
};
