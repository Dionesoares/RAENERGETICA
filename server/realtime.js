import { EventEmitter } from "node:events";
import pg from "pg";

const bus = new EventEmitter();
bus.setMaxListeners(100);

/** @type {pg.Client | null} */
let listener = null;

export function publishLocal(channel, payload) {
  bus.emit(channel, payload);
}

export function onChannel(channel, handler) {
  bus.on(channel, handler);
  return () => bus.off(channel, handler);
}

export async function startRealtimeListener() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return;

  // Prefer direct (non-pooler) connection for LISTEN/NOTIFY.
  const directUrl = databaseUrl.replace("-pooler.", ".");

  const client = new pg.Client({
    connectionString: directUrl,
    ssl: { rejectUnauthorized: true },
  });

  client.on("error", (error) => {
    console.error("[realtime] listener error", error.message);
  });

  client.on("notification", (msg) => {
    if (!msg.channel) return;
    let payload = msg.payload;
    try {
      payload = JSON.parse(msg.payload || "{}");
    } catch {
      // keep raw
    }
    bus.emit(msg.channel, payload);
  });

  await client.connect();
  await client.query("listen quote_requests");
  listener = client;
  console.log("[realtime] listening on channel quote_requests");
}

export async function stopRealtimeListener() {
  if (!listener) return;
  try {
    await listener.end();
  } catch {
    // ignore
  }
  listener = null;
}
