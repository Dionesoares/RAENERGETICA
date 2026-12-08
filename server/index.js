import "dotenv/config";
import cors from "cors";
import express from "express";
import multer from "multer";
import { toNodeHandler } from "better-auth/node";
import { auth, isAuthConfigured } from "./betterAuth.js";
import entitiesRouter from "./routes/entities.js";
import adminAccessRouter from "./routes/adminAccess.js";
import { isDatabaseConfigured, sql } from "./db.js";
import { resolveCaller, ensureProfile } from "./auth.js";
import { uploadFile, getUploadsDir, storageDriver } from "./storage.js";
import { onChannel, startRealtimeListener } from "./realtime.js";

const port = Number(process.env.PORT || 3001);
const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);

// Better Auth must run before body parsers (Express 5 splat syntax).
app.all("/api/auth/*splat", toNodeHandler(auth));

app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(getUploadsDir()));

app.get("/api/health", async (_req, res) => {
  try {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({ ok: false, database: false, error: "DATABASE_URL missing" });
    }
    await sql("select 1 as ok");
    res.json({
      ok: true,
      database: true,
      provider: "neon",
      auth: isAuthConfigured(),
      storage: storageDriver(),
    });
  } catch (error) {
    res.status(500).json({ ok: false, database: false, error: error.message });
  }
});

app.get("/api/me", async (req, res, next) => {
  try {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: "Não autenticado" });
    }
    await ensureProfile({
      id: caller.id,
      email: caller.email,
      full_name: caller.full_name,
      role: caller.role === "admin" ? "admin" : "user",
    });
    res.json({
      id: caller.id,
      email: caller.email,
      role: caller.role,
      technician_id: caller.technician_id,
      full_name: caller.full_name,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/storage/upload", upload.single("file"), async (req, res, next) => {
  try {
    const caller = await resolveCaller(req);
    if (!caller) {
      throw Object.assign(new Error("Não autenticado"), { status: 401 });
    }
    if (!req.file) {
      throw Object.assign(new Error("Arquivo obrigatório"), { status: 400 });
    }
    const result = await uploadFile(req.file);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

app.get("/api/realtime/quote-requests", async (req, res, next) => {
  try {
    const caller = await resolveCaller(req);
    if (!caller || caller.role !== "admin") {
      throw Object.assign(new Error("Sem permissão"), { status: 401 });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const send = (payload) => {
      res.write(`event: quote_requests\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const unsubscribe = onChannel("quote_requests", send);
    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 15000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  } catch (error) {
    next(error);
  }
});

app.use("/api/entities", entitiesRouter);
app.use("/api/access", adminAccessRouter);

app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) console.error("[api]", error);
  res.status(status).json({ error: error.message || "Erro interno" });
});

app.listen(port, async () => {
  console.log(`[ra-api] listening on http://localhost:${port}`);
  console.log(`[ra-api] database: ${isDatabaseConfigured() ? "configured" : "MISSING DATABASE_URL"}`);
  console.log(`[ra-api] auth: ${isAuthConfigured() ? "better-auth" : "missing BETTER_AUTH_SECRET"}`);
  console.log(`[ra-api] storage: ${storageDriver()}`);
  try {
    await startRealtimeListener();
  } catch (error) {
    console.error("[realtime] failed to start listener:", error.message);
  }
});
