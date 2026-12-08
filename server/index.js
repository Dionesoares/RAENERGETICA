import "dotenv/config";
import cors from "cors";
import express from "express";
import entitiesRouter from "./routes/entities.js";
import { isDatabaseConfigured, sql } from "./db.js";

const port = Number(process.env.PORT || 3001);
const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    if (!isDatabaseConfigured()) {
      return res.status(503).json({ ok: false, database: false, error: "DATABASE_URL missing" });
    }
    await sql("select 1 as ok");
    res.json({ ok: true, database: true, provider: "neon" });
  } catch (error) {
    res.status(500).json({ ok: false, database: false, error: error.message });
  }
});

app.use("/api/entities", entitiesRouter);

app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) {
    console.error("[api]", error);
  }
  res.status(status).json({ error: error.message || "Erro interno" });
});

app.listen(port, () => {
  console.log(`[ra-api] listening on http://localhost:${port}`);
  console.log(`[ra-api] database: ${isDatabaseConfigured() ? "configured" : "MISSING DATABASE_URL"}`);
});
